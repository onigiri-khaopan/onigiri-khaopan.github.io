import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { renderStockGame, questData, icon, stockLevel, CAT } from './stock-game.js?v=6';
import { renderAddStock } from './addstock.js?v=2';
import { renderDaily } from './daily.js?v=4';
import { renderSettings, openTab } from './settings.js?v=7';
import { renderPreorders, payState, countsForPrep } from './preorders.js?v=4';
import { salesMix, extras, plan, monthProfit, targetHTML, costHTML, profitHTML } from './cost.js?v=2';
import { renderCustomers } from './customers.js?v=1';

const db = createClient(SUPABASE_URL, SUPABASE_KEY);
const app = document.getElementById('app');

// ---------- helpers ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v, d = 0) => (v == null || v === '' || isNaN(v)) ? '-' : Number(v).toLocaleString('th-TH', { minimumFractionDigits: d, maximumFractionDigits: d });
const baht = (v) => num(v, 2);
const signCls = (v) => (Number(v) < 0 ? 'neg' : 'pos');
const todayISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const monthKey = (iso) => iso.slice(0, 7);
const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const monthLabel = (key) => { const [y, m] = key.split('-').map(Number); return `${TH_MONTHS[m - 1]} ${y}`; };
const dateLabel = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${d} ${TH_MONTHS[m - 1]} ${y}`; };

function toast(msg, isError = false) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.className = 'toast' + (isError ? ' error' : ''); t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), isError ? 5000 : 2200);
}
async function q(promise) {
  const { data, error } = await promise;
  if (error) { toast('ผิดพลาด: ' + error.message, true); throw error; }
  return data;
}
const getSettings = async () => Object.fromEntries((await q(db.from('settings').select('*'))).map((r) => [r.key, Number(r.value)]));

// ราคาต่อหน่วยที่ใช้คิดต้นทุน (ตามบิลล่าสุด ดู view ingredient_price) แยกตาม ingredient_id
const getPrices = async () => Object.fromEntries((await q(db.from('ingredient_price').select('*'))).map((p) => [p.ingredient_id, p]));
// ราคาแพ็กที่เติมให้ในหน้า Add Stock และสต็อก ใช้ราคาบิลล่าสุดด้วย
const withBillPrice = (ings, prices) => ings.map((i) => { const p = prices[i.id]; return p?.from_bill ? { ...i, unit_price: Number(p.unit_price), pack_price: +(p.unit_price * i.pack_qty).toFixed(2) } : i; });

// ---------- router ----------
const pages = { dashboard, finance, daily, preorders, customers, purchases, stock, settings };
let session = null;
async function route() {
  if (!session) session = (await db.auth.getSession()).data.session;
  document.getElementById('nav').hidden = !session;
  document.getElementById('logout').hidden = !session;
  if (!session) return login();
  refreshNewBadge();
  const page = (location.hash.slice(1) || 'dashboard').split('?')[0];
  document.querySelectorAll('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.page === page));
  app.innerHTML = '<p class="muted">กำลังโหลด…</p>';
  try { await (pages[page] || dashboard)(); } catch (e) { console.error(e); app.innerHTML = `<div class="card neg">โหลดไม่สำเร็จ: ${esc(e.message)}</div>`; }
}
window.addEventListener('hashchange', route);
db.auth.onAuthStateChange((_e, s) => { const had = !!session; session = s; if (had !== !!s) route(); });
document.getElementById('logout').onclick = async () => { if (confirm('ออกจากระบบ?')) { await db.auth.signOut(); session = null; route(); } };
route();

// ---------- ล็อกอินฝั่งร้าน ----------
function login() {
  app.innerHTML = `
    <div class="card" style="max-width:380px;margin:40px auto">
      <h1 style="margin-top:0">เข้าสู่ระบบร้าน</h1>
      <p class="muted small">หน้านี้สำหรับเจ้าของร้านเท่านั้น</p>
      <form id="lf" style="display:flex;flex-direction:column;gap:10px">
        <label class="field">ชื่อผู้ใช้<input type="text" id="le" autocomplete="username" autocapitalize="none" required></label>
        <label class="field">รหัสผ่าน<input type="password" id="lp" autocomplete="current-password" required></label>
        <button class="primary" type="submit">เข้าสู่ระบบ</button>
        <div id="lmsg" class="small"></div>
      </form>
    </div>`;
  const msg = (t, bad) => { const m = document.getElementById('lmsg'); m.textContent = t; m.className = 'small ' + (bad ? 'neg' : 'pos'); };
  const creds = () => { const u = document.getElementById('le').value.trim().toLowerCase(); return { email: u.includes('@') ? u : `${u}@khaopan.local`, password: document.getElementById('lp').value }; };
  document.getElementById('lf').onsubmit = async (e) => {
    e.preventDefault();
    const { data, error } = await db.auth.signInWithPassword(creds());
    if (error) return msg(/confirm/i.test(error.message) ? 'บัญชียังไม่ได้ยืนยัน' : 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง', true);
    session = data.session; route();
  };
}

// จำนวนออเดอร์ใหม่จากลูกค้าที่ยังไม่ได้เปิดดู
async function refreshNewBadge() {
  const { count } = await db.from('preorders').select('id', { count: 'exact', head: true }).eq('seen', false);
  const a = document.querySelector('#nav a[data-page="preorders"]');
  if (a) a.innerHTML = 'พรีออเดอร์' + (count ? ` <span class="badge bad">${count} ใหม่</span>` : '');
}

// ---------- ภาพรวม (แบ่ง 4 หมวด: วันนี้ / การเงิน / ยอดขาย / เป้าหมาย) ----------
let selectedMonth = null;

// ข้อมูลและตัวเลขเงินที่หน้าภาพรวมกับหน้าการเงินใช้ร่วมกัน (สูตรคำนวณอยู่ใน cost.js)
async function loadMoney() {
  const today = todayISO();
  const [pnl, allCosts, logs, set, ings, prices, recipe] = await Promise.all([
    q(db.from('monthly_pnl').select('*').order('month')),
    q(db.from('filling_cost').select('*').order('sort_order')),
    q(db.from('daily_log').select('made, sold, filling_id, log_date, special_price')),
    getSettings(),
    q(db.from('ingredients').select('id, name, unit, pack_qty').eq('archived', false)),
    getPrices(),
    q(db.from('recipe_items').select('*')),
  ]);
  const costs = allCosts.filter((c) => c.active);
  const months = new Set(pnl.map((r) => monthKey(r.month)));
  months.add(monthKey(today));
  if (!selectedMonth || !months.has(selectedMonth)) selectedMonth = monthKey(today);
  const isNow = selectedMonth === monthKey(today);
  const fixed = (set.rent_per_month || 0) + (set.other_fixed_cost || 0);
  const goal = set.profit_goal_per_month || 20000;
  const rentName = set.other_fixed_cost > 0 ? 'ค่าเช่าและค่าคงที่' : 'ค่าเช่า';
  const m = pnl.find((r) => monthKey(r.month) === selectedMonth) || { made: 0, sold: 0, waste: 0, revenue: 0, waste_value: 0 };
  const mLogs = logs.filter((l) => monthKey(l.log_date) === selectedMonth);
  const mixInfo = salesMix(logs), ex = extras({ ings, prices, recipe, set });
  const days = () => Math.max(1, set.open_days_per_month || 30), perDay = () => Math.max(1, set.plan_pieces_per_day || 33);
  const makePlan = () => plan({ costs, mix: mixInfo.mix, ex, fixed, goal, days: days(), perDay: perDay() });
  const month = monthProfit({ logs: mLogs, costs: allCosts, ings, prices, recipe, ex, fixed });
  const monthPicker = `<label class="db-month"><span class="muted small">ดูข้อมูลเดือน</span><select id="month">${[...months].sort().map((k) => `<option value="${k}" ${k === selectedMonth ? 'selected' : ''}>${monthLabel(k)}</option>`).join('')}</select></label>`;
  // เปลี่ยนค่าแล้ววาดใหม่ทันที ค่อยบันทึกตามหลัง
  const timers = {};
  const save = (key, value, label, redraw) => {
    set[key] = value; redraw();
    clearTimeout(timers[key]); timers[key] = setTimeout(() => q(db.from('settings').upsert({ key, value, label })).catch(() => {}), 500);
  };
  return { today, costs, logs, mLogs, set, ings, prices, isNow, fixed, goal, rentName, m, ex, month, mixInfo, makePlan, days, perDay, monthPicker, save };
}
const catHead = (mood, text) => `<div class="sg-manager"><div class="sg-cat"><img src="${CAT(mood)}" alt="น้องแมวผู้จัดการร้าน"></div><div class="sg-bubble-wrap"><div class="sg-role">🐾 ผู้จัดการร้าน</div><div class="sg-bubble">${esc(text)}</div></div></div>`;

// ---------- การเงิน (กำไรแบบละเอียด + ต้นทุนต่อลูก) ----------
async function finance() {
  const d = await loadMoney();
  const { month, ex, costs, fixed, goal, rentName } = d;
  const label = monthLabel(selectedMonth);
  const box = document.createElement('div'); app.replaceChildren(box);
  const left = d.makePlan().left;
  const [mood, line] = !month.sold ? ['look', `${label} ยังไม่มียอดขาย`]
    : [month.profit >= 0 ? 'cool' : 'hungry', `${d.isNow ? 'เดือนนี้' : label}${month.profit >= 0 ? `ขายได้กำไร ${num(month.profit)} ฿` : `ยังขาดทุน ${num(-month.profit)} ฿`} • ขาย 1 ลูกเหลือ ${baht(left)} ฿ เมี้ยว`];
  box.innerHTML = `<div class="sg db"><div class="db-top">${catHead(mood, line)}${d.monthPicker}</div>
    ${profitHTML({ month, fixed, goal, rentName, label, icon, fillIcon })}
    <div id="ct-cost"></div></div>`;
  const draw = () => {
    const el = box.querySelector('#ct-cost'), perDay = d.perDay();
    el.innerHTML = costHTML({ p: d.makePlan(), ex, costs, icon: fillIcon, fixed, days: d.days(), perDay, avg3: d.mixInfo.avg3, avg7: d.mixInfo.avg7, rentName });
    const set = (v) => d.save('plan_pieces_per_day', Math.min(999, Math.max(1, Math.round(v) || 1)), 'คิดค่าเช่าต่อลูกจากขายวันละกี่ลูก', draw);
    el.querySelectorAll('[data-step]').forEach((b) => (b.onclick = () => set(perDay + Number(b.dataset.step))));
    el.querySelector('#ct-perday').onchange = (e) => set(Number(e.target.value));
  };
  draw();
  box.querySelector('#month').onchange = (e) => { selectedMonth = e.target.value; finance(); };
}

async function dashboard() {
  const today = todayISO(), tomorrow = (() => { const d = new Date(today + 'T00:00:00'); d.setDate(d.getDate() + 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
  const [money, stockRows, days, pre] = await Promise.all([
    loadMoney(),
    q(db.from('stock_status').select('*').eq('archived', false).order('sort_order')),
    q(db.from('daily_summary').select('*').order('log_date')),
    q(db.from('preorders').select('id, pickup_date, status, source, paid, slip_path, created_at, preorder_items(filling_id, qty)').in('pickup_date', [today, tomorrow])),
  ]);
  const { costs, logs, mLogs, set, ings, prices, isNow, fixed, goal, rentName, m, ex, month } = money;
  const buffer = set.stock_buffer_days || 7;
  let p = money.makePlan();
  const { breakeven, contrib } = p;
  const salesProfit = month.profit;
  const soldToday = logs.filter((l) => l.log_date === today).reduce((t, l) => t + l.sold, 0);

  // คาดการณ์สิ้นเดือน (เฉพาะเดือนปัจจุบัน)
  const [yy, mm] = selectedMonth.split('-').map(Number);
  const dim = new Date(yy, mm, 0).getDate(), elapsed = isNow ? Number(today.slice(8)) : dim;
  const perPiece = m.sold ? (month.revenue - month.variable) / m.sold : contrib;
  const projSold = Math.round((m.sold / elapsed) * dim);
  const projProfit = perPiece * projSold - fixed - ex.bagMonth;

  // วันนี้
  const qd = questData({ rows: stockRows, logs, set, monthProfit: salesProfit, today });
  const urgent = stockRows.map((s) => ({ ...s, lv: stockLevel(s, buffer) })).filter((s) => ['neg', 'red', 'yellow'].includes(s.lv)).sort((a, b) => ({ neg: 0, red: 1, yellow: 2 })[a.lv] - ({ neg: 0, red: 1, yellow: 2 })[b.lv]);
  const fillName = Object.fromEntries(costs.map((c) => [c.filling_id, c.name]));
  const preDay = (d) => {
    const os = pre.filter((o) => o.pickup_date === d && o.status !== 'picked' && o.status !== 'cancelled' && countsForPrep(o));
    if (!os.length) return '<span class="muted">ไม่มีออเดอร์</span>';
    const by = {}; for (const o of os) for (const it of o.preorder_items || []) by[it.filling_id] = (by[it.filling_id] || 0) + it.qty;
    const parts = Object.entries(by).map(([f, n]) => `${fillIcon(fillName[f] || '')} ${esc(fillName[f] || '')} ${n}`);
    return `<b>${os.length} ออเดอร์</b>${parts.length ? `<div class="small">${parts.join(' • ')}</div>` : ''}`;
  };

  // อันดับไส้
  const byF = {}; for (const l of mLogs) { byF[l.filling_id] ??= { sold: 0, made: 0 }; byF[l.filling_id].sold += l.sold; byF[l.filling_id].made += l.made; }
  const rank = costs.map((c) => ({ ...c, ...(byF[c.filling_id] || { sold: 0, made: 0 }) })).sort((a, b) => b.sold - a.sold || b.margin_per_piece - a.margin_per_piece);
  const maxSold = Math.max(1, ...rank.map((r) => r.sold));
  const medal = ['🥇', '🥈', '🥉'];

  // น้องแมว
  const left = 4 - qd.stars;
  const [catM, catT] = isNow && soldToday > 0 && p.even != null
    ? [soldToday >= p.goalDay ? 'king' : soldToday >= p.even ? 'cool' : 'ok', `วันนี้ขายได้ ${num(soldToday)} ลูก ${soldToday >= p.goalDay ? 'ถึงเป้าของวันแล้ว เก่งมาก!' : soldToday >= p.even ? `คุ้มทุนแล้ว! อีก ${num(p.goalDay - soldToday)} ลูกจะถึงเป้าของวัน` : `อีก ${num(p.even - soldToday)} ลูกจะคุ้มทุนของวัน`}${left ? ` • เหลืออีก ${left} ภารกิจ` : ''}`]
    : !m.sold ? ['look', `${monthLabel(selectedMonth)} ยังไม่มียอดขาย`]
    : m.sold >= breakeven ? ['king', `${isNow ? 'เดือนนี้' : monthLabel(selectedMonth)}ชนะบอสจุดคุ้มทุนแล้ว! กำไรจากการขาย ${salesProfit >= 0 ? '+' : ''}${num(salesProfit)} ฿${isNow ? (left ? ` • วันนี้เหลืออีก ${left} ภารกิจ` : ' • ภารกิจวันนี้ครบแล้ว') : ''}`]
    : ['ok', `ขายอีก ${num(breakeven - m.sold)} ลูกจะคุ้มทุนเดือนนี้ สู้ๆ เมี้ยว!${isNow && left ? ` • วันนี้เหลืออีก ${left} ภารกิจ` : ''}`];

  const sign = (v) => (v > 0 ? '+' : '') + num(v);
  const chartMode = localStorage.getItem('khaopan-chart') === 'line' ? 'line' : 'bar';
  const box = document.createElement('div'); app.replaceChildren(box);
  box.innerHTML = `<div class="sg db">
    <div class="db-top">
      ${catHead(catM, catT)}
      ${money.monthPicker}
    </div>

    <div id="ct-target"></div>
    <div class="db-pair">
      <section class="db-sec s-money"><h2>💰 ${isNow ? 'กำไรเดือนนี้' : 'กำไรจากการขาย'} <small>${monthLabel(selectedMonth)}</small></h2><div class="db-body">
        <div class="ct-tot flat"><div class="v ${salesProfit < 0 ? 'neg' : 'pos'}">${sign(salesProfit)} ฿</div></div>
        <div><div class="sg-xp gold"><span style="width:${Math.max(0, Math.min(100, (salesProfit / goal) * 100))}%"></span></div><div class="muted small">${salesProfit >= goal ? 'ถึงเป้าแล้ว! 🎉' : 'จาก'}เป้า ${num(goal)} ฿</div></div>
        <a href="#finance" class="db-link" style="margin:0">ดูแบบละเอียดที่หน้าการเงิน →</a></div></section>
      <section class="db-sec s-today"><h2>📋 วันนี้ต้องทำอะไร <small>${dateLabel(today)}</small></h2><div class="db-body" style="gap:10px">
        <div><div class="row spread small"><b>⭐ ภารกิจวันนี้</b><span>${left ? `เหลือ ${left} ข้อ` : 'ครบ 4 ข้อ 🎉'}</span></div>
          ${qd.quests.filter((x) => !x.done).map((x) => `<div class="sg-q small"><span class="sg-check"></span><span style="flex:1">${esc(x.t)}</span><span class="muted small">${esc(x.p)}</span></div>`).join('')}</div>
        <div class="row spread small" style="align-items:flex-start;flex-wrap:nowrap"><a href="#preorders" class="db-link" style="margin:0">🧾 พรีออเดอร์วันนี้</a><span style="text-align:right">${preDay(today)}</span></div>
        <div class="row spread small" style="align-items:flex-start;flex-wrap:nowrap"><a href="#preorders" class="db-link" style="margin:0">🧾 พรีออเดอร์พรุ่งนี้</a><span style="text-align:right">${preDay(tomorrow)}</span></div>
        <div class="small"><b>🚨 ของที่ต้องรีบซื้อ</b> ${urgent.length ? `<div style="margin-top:6px">${urgent.map((s) => `<a href="#stock" class="db-chip lv-${s.lv}">${icon(s.name)} ${esc(s.name)} ${s.lv === 'neg' ? 'ติดลบ' : `พอ ${num(s.days_left, 0)} วัน`} →</a>`).join('')}</div>` : '<span class="pos">ของพอทุกอย่าง 👍</span>'}
          ${ings.filter((i) => prices[i.id]?.jump).map((i) => `<a href="#settings?ing" class="db-chip">🧾 ราคา${esc(i.name)}แปลกไป เช็กบิล →</a>`).join('')}</div>
      </div></section>
    </div>

    <section class="db-sec s-sales"><h2>🍙 ยอดขาย <small>${monthLabel(selectedMonth)}</small></h2><div class="db-body">
      <div class="g4 db-grid">
        <div class="db-box k"><span class="l">ขาย / ปั้น</span><b>${num(m.sold)} / ${num(m.made)}</b><span class="s">ลูก</span></div>
        <div class="db-box k"><span class="l">🗑️ ของเสีย</span><b class="neg">${num(m.waste)}</b><span class="s">ลูก • มูลค่า ${num(m.waste_value)} ฿</span></div>
        <div class="db-box k"><span class="l">👹 จุดคุ้มทุน ${m.sold >= breakeven && breakeven ? '<span class="db-pill">ชนะแล้ว</span>' : ''}</span><b>${num(m.sold)} / ${num(breakeven)}</b><div class="db-hp"><span style="width:${breakeven ? Math.min(100, (m.sold / breakeven) * 100) : 0}%"></span></div><span class="s">${m.sold >= breakeven ? `เกินมา ${num(m.sold - breakeven)} ลูก` : `ขาดอีก ${num(breakeven - m.sold)} ลูก`} • ขายเพิ่ม 1 ลูก ได้เพิ่ม ${baht(contrib)} ฿</span></div>
        <div class="db-box k"><span class="l">🎯 เป้าขาย ${num(set.target_per_month)} ลูก</span><b>${num(m.sold)} / ${num(set.target_per_month)}</b><div class="db-hp blue"><span style="width:${set.target_per_month ? Math.min(100, (m.sold / set.target_per_month) * 100) : 0}%"></span></div></div>
      </div>
      <div class="g21 db-grid">
        <div class="db-box chart" id="dchart"></div>
        <div class="db-box"><h3>🏆 อันดับไส้ขายดี <span class="muted small">เหลือ/ลูก หลังหักต้นทุนรวม</span></h3>
          ${rank.map((r, i) => `<div class="db-rank"><span class="md">${r.sold ? medal[i] || i + 1 : '–'}</span><span class="e">${fillIcon(r.name)}</span><div style="flex:1;min-width:0"><b>${esc(r.name)}</b> <span class="muted small">ขาย ${num(r.sold)} • เสีย ${num(r.made - r.sold)}</span><div class="db-bar"><span style="width:${(r.sold / maxSold) * 100}%"></span></div></div><b data-left="${r.margin_per_piece}"></b></div>`).join('')}</div>
      </div>
    </div></section>

    <section class="db-sec s-goal"><h2>🎯 เลเวลร้านและคาดการณ์</h2><div class="db-body ct-two">
      <div class="db-box"><h3>🏅 เลเวลร้าน</h3><div class="row" style="gap:12px;flex-wrap:nowrap"><div class="sg-lv">Lv.${qd.lv}</div><div style="flex:1"><div class="row spread small"><span>ขายรวม ${num(qd.totalSold)} ลูก</span><span>${qd.xp}/100 XP</span></div><div class="sg-xp"><span style="width:${qd.xp}%"></span></div></div></div></div>
      <div class="db-box"><h3>🔮 ${isNow ? 'คาดการณ์สิ้นเดือน' : 'สรุปทั้งเดือน'}</h3><div class="row spread small"><span>${isNow ? 'ขายได้ประมาณ' : 'ขายได้'}</span><b>${isNow ? '~' : ''}${num(projSold)} ลูก</b></div><div class="row spread small"><span>กำไรจากการขาย</span><b class="${projProfit < 0 ? 'neg' : 'pos'}">${isNow ? '~' : ''}${sign(isNow ? projProfit : salesProfit)} ฿</b></div>
        ${isNow ? `<div class="muted small" style="margin-top:6px">คิดจากยอดเฉลี่ยตอนนี้ ~${num(m.sold / elapsed, 1)} ลูก/วัน (รวมวันที่ปิดร้าน)</div>` : ''}</div>
    </div></section>
  </div>`;

  // เป้าต่อวัน วาดใหม่ทันทีที่เปลี่ยนจำนวนวันที่เปิดร้าน
  const other = p.total - p.mat;
  box.querySelectorAll('[data-left]').forEach((b) => { const v = Number(b.dataset.left) - other; b.textContent = (v > 0 ? '+' : '') + baht(v); b.className = v < 0 ? 'neg' : 'pos'; });
  const drawTarget = (open) => {
    if (!isNow) return;
    p = money.makePlan();
    const el = box.querySelector('#ct-target');
    el.innerHTML = targetHTML({ p, days: money.days(), goal, sold: soldToday, todayLabel: dateLabel(today), rentName, open });
    el.querySelectorAll('[data-days]').forEach((b) => (b.onclick = () => money.save('open_days_per_month', Number(b.dataset.days), 'เปิดร้านเดือนละกี่วัน', () => drawTarget(true))));
  };
  drawTarget(false);

  const drawChart = (mode) => {
    const el = box.querySelector('#dchart');
    el.innerHTML = dailyChart(days.filter((d) => monthKey(d.log_date) === selectedMonth), mode);
    el.querySelectorAll('[data-mode]').forEach((b) => (b.onclick = () => { localStorage.setItem('khaopan-chart', b.dataset.mode); drawChart(b.dataset.mode); }));
    bindTips(el);
  };
  drawChart(chartMode);
  box.querySelector('#month').onchange = (e) => { selectedMonth = e.target.value; dashboard(); };
}
function fillIcon(name) { return /ปู/.test(name) ? '🦀' : /กุ้ง|ไข่/.test(name) ? '🍤' : /ไก่/.test(name) ? '🍗' : /ทูน่า|ปลา/.test(name) ? '🐟' : '🍙'; }

// ---------- กราฟ ----------
const C_SOLD = '#4caf6a', C_WASTE = '#e0533d';
const niceMax = (v) => { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))); for (const m of [1, 2, 5, 10]) if (m * p >= v) return m * p; return 10 * p; };
// สี่เหลี่ยมมุมบนโค้ง 4px ส่วนล่างติดฐาน
const topRound = (x, y, w, h, r = 4) => { r = Math.min(r, w / 2, h); return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`; };
const rightRound = (x, y, w, h, r = 4) => { r = Math.min(r, h / 2, w); return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`; };
const legend = (items) => `<div class="legend">${items.map(([c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join('')}</div>`;

function dailyChart(rows, mode = 'bar') {
  const toggle = `<div class="db-toggle" role="group" aria-label="รูปแบบกราฟ"><button data-mode="bar" class="${mode === 'bar' ? 'on' : ''}">📊 แท่ง</button><button data-mode="line" class="${mode === 'line' ? 'on' : ''}">📈 เส้น</button></div>`;
  const head = `<div class="row spread"><h3 style="margin:0">ขายและของเสียรายวัน (ลูก)</h3>${toggle}</div>${legend([[C_SOLD, 'ขาย'], [C_WASTE, 'เสีย']])}`;
  if (!rows.length) return `${head}<p class="muted">ยังไม่มีข้อมูลเดือนนี้</p>`;
  const W = 720, H = 240, L = 36, R = 8, T = 10, B = 26;
  const max = niceMax(Math.max(...rows.map((r) => (mode === 'line' ? Math.max(r.sold, r.waste) : r.sold + r.waste))) / 4) * 4;
  const pw = W - L - R, ph = H - T - B, step = pw / rows.length, bw = Math.max(4, Math.min(28, step * 0.6));
  const y = (v) => T + ph - (v / max) * ph;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  const every = Math.ceil(rows.length / 12);
  const tipOf = (r) => `<b>${dateLabel(r.log_date)}</b><br>ทำ ${num(r.made)} ลูก<br><i style="background:${C_SOLD}"></i>ขาย ${num(r.sold)} ลูก<br><i style="background:${C_WASTE}"></i>เสีย ${num(r.waste)} ลูก<br>รายรับ ${baht(r.revenue)} บาท`;
  let marks;
  if (mode === 'line') {
    const cx = (i) => L + i * step + step / 2;
    const path = (k) => rows.map((r, i) => `${i ? 'L' : 'M'}${cx(i).toFixed(1)},${y(r[k]).toFixed(1)}`).join('');
    marks = `<path d="${path('sold')}" fill="none" stroke="${C_SOLD}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>
      <path d="${path('waste')}" fill="none" stroke="${C_WASTE}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" stroke-dasharray="1 0"/>
      ${rows.map((r, i) => `<circle cx="${cx(i)}" cy="${y(r.sold)}" r="4" fill="#fff" stroke="${C_SOLD}" stroke-width="2.5"/><circle cx="${cx(i)}" cy="${y(r.waste)}" r="3.5" fill="#fff" stroke="${C_WASTE}" stroke-width="2.5"/>${i % every === 0 ? `<text x="${cx(i)}" y="${H - 8}" text-anchor="middle" class="ax">${Number(r.log_date.slice(8))}</text>` : ''}<rect x="${L + i * step}" y="${T}" width="${step}" height="${ph}" fill="transparent" class="hit" data-tip="${esc(tipOf(r))}"/>`).join('')}`;
  } else {
    marks = rows.map((r, i) => {
      const x = L + i * step + (step - bw) / 2, ys = y(r.sold), hs = T + ph - ys, hw = (r.waste / max) * ph;
      const soldPath = r.waste > 0 ? `<rect x="${x}" y="${ys}" width="${bw}" height="${hs}" fill="${C_SOLD}"/>` : (hs > 0 ? `<path d="${topRound(x, ys, bw, hs)}" fill="${C_SOLD}"/>` : '');
      const wastePath = r.waste > 0 ? `<path d="${topRound(x, ys - hw, bw, Math.max(hw - 2, 1))}" fill="${C_WASTE}"/>` : '';
      const lbl = i % every === 0 ? `<text x="${x + bw / 2}" y="${H - 8}" text-anchor="middle" class="ax">${Number(r.log_date.slice(8))}</text>` : '';
      return `${soldPath}${wastePath}${lbl}<rect x="${L + i * step}" y="${T}" width="${step}" height="${ph}" fill="transparent" class="hit" data-tip="${esc(tipOf(r))}"/>`;
    }).join('');
  }
  const grid = ticks.map((t) => `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" class="gl"/><text x="${L - 6}" y="${y(t) + 4}" text-anchor="end" class="ax">${num(t)}</text>`).join('');
  const table = `<details class="small"><summary class="muted">ดูเป็นตาราง</summary><div class="table-wrap"><table><thead><tr><th>วันที่</th><th class="num">ทำ</th><th class="num">ขาย</th><th class="num">เสีย</th><th class="num">รายรับ</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${dateLabel(r.log_date)}</td><td class="num">${num(r.made)}</td><td class="num">${num(r.sold)}</td><td class="num">${num(r.waste)}</td><td class="num">${baht(r.revenue)}</td></tr>`).join('')}</tbody></table></div></details>`;
  return `${head}<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="กราฟจำนวนขายและของเสียรายวัน">${grid}${marks}</svg><div class="tip" hidden></div>${table}`;
}

function fillingChart(costs, logs) {
  const by = {};
  for (const l of logs) { by[l.filling_id] ??= { sold: 0, made: 0 }; by[l.filling_id].sold += l.sold; by[l.filling_id].made += l.made; }
  const rows = costs.map((c) => ({ name: c.name, ...(by[c.filling_id] || { sold: 0, made: 0 }), margin: c.margin_per_piece })).sort((a, b) => b.sold - a.sold);
  if (!rows.some((r) => r.made)) return '';
  const W = 720, rowH = 34, L = 110, R = 60, H = rows.length * rowH + 8;
  const max = Math.max(...rows.map((r) => r.sold)) || 1;
  const bars = rows.map((r, i) => {
    const yy = 4 + i * rowH, w = (r.sold / max) * (W - L - R), bh = 18;
    const tip = `<b>${esc(r.name)}</b><br>ทำ ${num(r.made)} • ขาย ${num(r.sold)} • ทิ้ง ${num(r.made - r.sold)} ชิ้น<br>กำไรขั้นต้นประมาณ ${baht(r.sold * r.margin)} บาท`;
    return `<text x="${L - 10}" y="${yy + bh / 2 + 5}" text-anchor="end" class="lb">${esc(r.name)}</text>
      ${w > 0 ? `<path d="${rightRound(L, yy, w, bh)}" fill="${C_SOLD}"/>` : ''}
      <text x="${L + w + 6}" y="${yy + bh / 2 + 5}" class="lb">${num(r.sold)}</text>
      <rect x="0" y="${yy - 6}" width="${W}" height="${rowH}" fill="transparent" class="hit" data-tip="${esc(tip)}"/>`;
  }).join('');
  return `<div class="card chart"><h2>ขายแยกตามไส้ (ชิ้น)</h2><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="กราฟจำนวนขายแยกตามไส้">${bars}</svg><div class="tip" hidden></div></div>`;
}

function bindTips(root = app) {
  for (const card of root.matches?.('.chart') ? [root] : root.querySelectorAll('.chart')) {
    const tip = card.querySelector('.tip');
    card.querySelectorAll('.hit').forEach((h) => {
      h.addEventListener('pointerenter', () => { tip.innerHTML = h.dataset.tip; tip.hidden = false; h.classList.add('on'); });
      h.addEventListener('pointermove', (e) => {
        const b = card.getBoundingClientRect(); let x = e.clientX - b.left + 14;
        if (x + tip.offsetWidth > b.width - 8) x = e.clientX - b.left - tip.offsetWidth - 14;
        tip.style.left = Math.max(8, x) + 'px'; tip.style.top = (e.clientY - b.top + 14) + 'px';
      });
      h.addEventListener('pointerleave', () => { tip.hidden = true; h.classList.remove('on'); });
    });
  }
}

// ---------- บันทึกรายวัน (หน้าแบบเกมอยู่ใน daily.js) ----------
let dailyDate = null;
async function daily() {
  dailyDate = dailyDate || todayISO();
  const [set, fillings, logs, note, recent] = await Promise.all([
    getSettings(),
    q(db.from('filling_cost').select('*').eq('active', true).order('sort_order')),
    q(db.from('daily_log').select('*').eq('log_date', dailyDate)),
    q(db.from('day_notes').select('*').eq('log_date', dailyDate).maybeSingle()),
    q(db.from('daily_summary').select('*').order('log_date', { ascending: false }).limit(30)),
  ]);
  renderDaily(app, { cupG: set.rice_g_per_cup || 175, date: dailyDate, today: todayISO(), fillings, logs, note, recent }, {
    toast,
    go: (d) => { dailyDate = d; daily(); },
    deleteDay: async (date) => {
      await q(db.from('daily_log').delete().eq('log_date', date));
      await q(db.from('day_notes').delete().eq('log_date', date));
    },
    save: async ({ rows, emptyIds, rice, note: nt }) => {
      if (rows.length) await q(db.from('daily_log').upsert(rows, { onConflict: 'log_date,filling_id' }));
      if (emptyIds.length) await q(db.from('daily_log').delete().eq('log_date', dailyDate).in('filling_id', emptyIds));
      if (rice == null && !nt) await q(db.from('day_notes').delete().eq('log_date', dailyDate));
      else await q(db.from('day_notes').upsert({ log_date: dailyDate, rice_cooked_g: rice, note: nt }));
    },
  });
}

// ---------- Add Stock (ซื้อวัตถุดิบ) — หน้าแบบเกมอยู่ใน addstock.js ----------
async function purchases() {
  const today = todayISO();
  const since = new Date(); since.setDate(since.getDate() - 90);
  const [rawIngs, rows, recent, set, prices] = await Promise.all([
    q(db.from('ingredients').select('*').eq('archived', false).order('sort_order')),
    q(db.from('stock_status').select('*').eq('archived', false)),
    q(db.from('purchases').select('*, ingredients(name)').gte('purchase_date', since.toISOString().slice(0, 10)).order('purchase_date', { ascending: false }).order('id', { ascending: false }).limit(300)),
    getSettings(),
    getPrices(),
  ]);
  const ings = withBillPrice(rawIngs, prices);
  const mine = recent.filter((p) => monthKey(p.purchase_date) === monthKey(today));
  renderAddStock(app, {
    ings, rows, recent, today, buffer: set.stock_buffer_days || 7,
    monthSpend: mine.reduce((a, p) => a + Number(p.total_price || 0), 0), monthCount: mine.length,
  }, {
    insertPurchases: (list) => q(db.from('purchases').insert(list)),
    deletePurchase: (id) => q(db.from('purchases').delete().eq('id', id)),
    toast, reload: purchases, legacy: purchasesLegacy,
  });
}

// ฟอร์มกับตารางเดิม (อยู่ใน "ดูแบบละเอียด")
async function purchasesLegacy(root) {
  const [ings, list] = await Promise.all([
    q(db.from('ingredients').select('*').eq('archived', false).order('sort_order')),
    q(db.from('purchases').select('*, ingredients(name)').order('purchase_date', { ascending: false }).order('id', { ascending: false }).limit(100)),
  ]);
  const ingById = Object.fromEntries(ings.map((i) => [i.id, i]));
  root.innerHTML = `
    <p class="muted small">เลือกรายการแล้ว จำนวน หน่วย ราคา และร้านจะเติมให้เองจากหน้า "ตั้งค่า" แก้ทับได้ถ้าบิลจริงต่างไป</p>
    <div class="card">
      <div class="form-grid">
        <label class="field">วันที่<input type="date" id="pd" value="${todayISO()}"></label>
        <label class="field">รายการ<select id="pi"><option value="">— เลือก —</option>${ings.map((i) => `<option value="${i.id}">${esc(i.name)}</option>`).join('')}</select></label>
        <label class="field">จำนวน<input type="number" id="pq" min="0" step="any"></label>
        <label class="field">หน่วย<input type="text" id="pu"></label>
        <label class="field">ราคาต่อหน่วย (บาท)<input type="number" id="pp" min="0" step="any"></label>
        <label class="field">ราคารวม (บาท)<input type="number" id="pt" min="0" step="any"></label>
        <label class="field" style="grid-column: span 2">ร้าน / ใบเสร็จ<input type="text" id="ps"></label>
        <button class="primary" id="padd">เพิ่มรายการ</button>
      </div>
    </div>
    <div class="card"><h2>รายการล่าสุด</h2><div class="table-wrap"><table>
      <thead><tr><th>วันที่</th><th>รายการ</th><th class="num">จำนวน</th><th>หน่วย</th><th class="num">ราคารวม</th><th class="num">ราคา/หน่วย</th><th>ร้าน / ใบเสร็จ</th><th></th></tr></thead><tbody>
      ${list.map((p) => `<tr><td>${dateLabel(p.purchase_date)}</td><td>${esc(p.ingredients?.name)}</td><td class="num">${num(p.qty, 0)}</td><td>${esc(p.unit)}</td><td class="num">${baht(p.total_price)}</td><td class="num">${num(p.unit_price, 4)}</td><td class="small">${esc(p.shop)}</td><td><button class="link" data-del="${p.id}">ลบ</button></td></tr>`).join('') || '<tr><td colspan="8" class="muted">ยังไม่มีข้อมูล</td></tr>'}
      </tbody></table></div></div>`;

  const $ = (id) => document.getElementById(id);
  const calcTotal = () => { const qv = +$('pq').value, pv = +$('pp').value; if (qv && pv >= 0) $('pt').value = +(qv * pv).toFixed(2); };
  $('pi').onchange = () => {
    const i = ingById[$('pi').value];
    for (const id of ['pq', 'pu', 'pp', 'pt', 'ps']) $(id).classList.toggle('auto', !!i);
    if (!i) return;
    $('pq').value = i.pack_qty; $('pu').value = i.unit; $('pp').value = +Number(i.unit_price).toFixed(4); $('ps').value = i.shop ?? '';
    calcTotal();
  };
  $('pq').oninput = calcTotal; $('pp').oninput = calcTotal;
  $('pt').oninput = () => { const qv = +$('pq').value; if (qv) $('pp').value = +($('pt').value / qv).toFixed(4); };
  $('padd').onclick = async (e) => {
    if (!$('pi').value || !$('pd').value) return toast('เลือกวันที่และรายการก่อน', true);
    if (!(+$('pq').value > 0)) return toast('ใส่จำนวนที่ซื้อ', true);
    e.target.disabled = true;
    try {
      await q(db.from('purchases').insert({
        purchase_date: $('pd').value, ingredient_id: Number($('pi').value), qty: Number($('pq').value),
        unit: $('pu').value || null, total_price: Number($('pt').value) || 0, shop: $('ps').value.trim() || null,
      }));
      toast('เพิ่มแล้ว'); purchases();
    } finally { e.target.disabled = false; }
  };
  root.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
    if (!confirm('ลบรายการซื้อนี้?')) return;
    await q(db.from('purchases').delete().eq('id', b.dataset.del)); toast('ลบแล้ว'); purchases();
  }));
}

// ---------- สต็อก (แบบเกม มีแมวผู้จัดการ ดู stock-game.js) ----------
async function stock() {
  const [rows, set, rawIngs, fills, recipe, logs, prices] = await Promise.all([
    q(db.from('stock_status').select('*').eq('archived', false).order('sort_order')),
    getSettings(),
    q(db.from('ingredients').select('id, pack_qty, pack_price, shop').eq('archived', false)),
    q(db.from('fillings').select('id, name, active, sort_order').eq('archived', false).order('sort_order')),
    q(db.from('recipe_items').select('*')),
    q(db.from('daily_log').select('made, sold, log_date')),
    getPrices(),
  ]);
  const today = todayISO();
  const ings = withBillPrice(rawIngs, prices);
  const tableEl = renderStockGame(app, { rows, ings, fills, recipe, logs, set, monthProfit: 0, today });
  const buffer = set.stock_buffer_days || 7;
  tableEl.innerHTML = `
    <p class="muted small">คงเหลือ = ยอดยกมา + Add Stock − ใช้ไป (คิดจากจำนวนที่ทำ × สูตรต่อชิ้น) • ใช้เฉลี่ยต่อวันคิดจากวันที่มีการทำ</p>
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th>วัตถุดิบ</th><th class="num">ยกมา</th><th class="num">รับเข้า</th><th class="num">ใช้ไป</th><th class="num">คงเหลือ</th><th class="num">ใช้/วัน</th><th class="num">พอใช้ (วัน)</th><th class="num">จุดสั่งซื้อ</th><th>สถานะ</th></tr></thead><tbody>
      ${rows.map((s) => {
        const status = s.balance < 0 ? ['bad', 'ติดลบ — เช็กบิลซื้อ'] : (s.avg_per_day > 0 && s.balance <= s.reorder_point) ? ['bad', 'ควรสั่งเพิ่ม'] : (s.avg_per_day > 0 && s.balance < s.avg_per_day * buffer) ? ['warn', `ไม่ถึง ${buffer} วัน`] : ['ok', s.avg_per_day > 0 ? 'พอ' : 'ยังไม่มีการใช้'];
        return `<tr><td>${esc(s.name)} <span class="muted small">(${esc(s.unit)})</span></td><td class="num">${num(s.opening_stock, 0)}</td><td class="num">${num(s.received, 0)}</td><td class="num">${num(s.used, 1)}</td><td class="num ${signCls(s.balance)}"><b>${num(s.balance, 1)}</b></td><td class="num">${num(s.avg_per_day, 1)}</td><td class="num">${s.days_left == null ? '-' : num(s.days_left, 1)}</td><td class="num">${num(s.reorder_point, 1)}</td><td><span class="badge ${status[0]}">${status[1]}</span></td></tr>`;
      }).join('')}
      </tbody></table></div></div>
    <p class="muted small">แก้ยอดยกมา ระยะเวลาส่งของ และวันสำรองได้ที่หน้า "ตั้งค่า"</p>`;
}

// ---------- ตั้งค่า ----------
// ---------- ตั้งค่า — หน้าแบบเกมอยู่ใน settings.js ----------
async function settings() {
  if (location.hash === '#settings?ing') openTab('ing');
  const [setRows, ings, fills, costs, recipe, prices, logs] = await Promise.all([
    q(db.from('settings').select('*').order('key')),
    q(db.from('ingredients').select('*').eq('archived', false).order('sort_order')),
    q(db.from('fillings').select('*').eq('archived', false).order('sort_order')),
    q(db.from('filling_cost').select('*')),
    q(db.from('recipe_items').select('*')),
    getPrices(),
    q(db.from('daily_log').select('made, sold, filling_id, log_date')),
  ]);
  renderSettings(app, { setRows, ings, fills, costs, recipe, prices, mix: salesMix(logs).mix }, {
    toast, reload: () => { if (location.hash === '#settings?ing') history.replaceState(null, '', '#settings'); return settings(); },
    saveSettings: (rows) => q(db.from('settings').upsert(rows)),
    savePurchase: (id, row) => q(db.from('purchases').update(row).eq('id', id)),
    // มีประวัติซื้ออ้างอยู่ → ซ่อนแทนลบ และเอาออกจากสูตร
    deleteIngredient: async (ing) => {
      const { error } = await db.from('ingredients').delete().eq('id', ing.id);
      if (error) {
        if (error.code !== '23503') throw (toast('ผิดพลาด: ' + error.message, true), error);
        await q(db.from('recipe_items').delete().eq('ingredient_id', ing.id));
        await q(db.from('ingredients').update({ archived: true }).eq('id', ing.id));
      }
    },
    saveIngredient: (id, row, sort) => (id === 'new'
      ? q(db.from('ingredients').insert({ ...row, sort_order: sort }))
      : q(db.from('ingredients').update(row).eq('id', id))),
    // ลบจริงไม่ได้ถ้ามีประวัติขาย/พรีออเดอร์อ้างอยู่ → ซ่อนแทน ตัวเลขย้อนหลังจะได้ไม่หาย
    deleteFilling: async (f) => {
      const { error } = await db.from('fillings').delete().eq('id', f.id);
      if (error) {
        if (error.code !== '23503') throw (toast('ผิดพลาด: ' + error.message, true), error);
        await q(db.from('fillings').update({ archived: true, active: false }).eq('id', f.id));
      }
    },
    saveFillings: async ({ fills: list, newFill, upserts, deletes }) => {
      for (const f of list) await q(db.from('fillings').update({ name: f.name, sell_price: f.sell_price, active: f.active }).eq('id', f.id));
      if (newFill) {
        const { recipe: items, ...row } = newFill;
        const id = (await q(db.from('fillings').insert(row).select().single())).id;
        upserts = upserts.concat(items.map((r) => ({ ...r, filling_id: id })));
      }
      if (upserts.length) await q(db.from('recipe_items').upsert(upserts));
      for (const [fid, iid] of deletes) await q(db.from('recipe_items').delete().eq('filling_id', fid).eq('ingredient_id', iid));
    },
  });
}


// ---------- ลูกค้าใน LINE — หน้าแบบเกมอยู่ใน customers.js ----------
async function lineCustomers(body) {
  const { data, error } = await db.functions.invoke('line-customers', { body });
  if (!error) return data;
  let msg = 'เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง';
  try { msg = (await error.context.json()).error || msg; } catch { /* ไม่มีคำตอบจากเซิร์ฟเวอร์ */ }
  throw new Error(msg);
}
const agoLabel = (iso) => {
  const min = Math.floor((Date.now() - new Date(iso)) / 60000);
  if (min < 1) return 'เมื่อสักครู่';
  if (min < 60) return `เมื่อ ${min} นาทีที่แล้ว`;
  if (min < 1440) return `เมื่อ ${Math.floor(min / 60)} ชั่วโมงที่แล้ว`;
  const d = new Date(iso);
  return `${d.getDate()} ${TH_MONTHS[d.getMonth()]}`;
};
async function customers() {
  const res = await lineCustomers({ action: 'list' });
  if (location.hash.slice(1).split('?')[0] !== 'customers') return; // เปลี่ยนหน้าไประหว่างโหลด
  const list = res.customers.map((c) => ({ id: c.ref, name: c.display_name, added: c.first_seen, owner: c.is_owner, replied: !!c.replied_at, last_text: c.last_text, sent_text: c.sent_text }))
    .sort((a, b) => a.owner - b.owner);
  renderCustomers(app, { customers: list, quota: res.quota }, {
    ago: agoLabel,
    send: async (ref, text) => {
      try { await lineCustomers({ action: 'send', ref, text }); toast('ส่งเข้า LINE แล้ว'); } catch (e) { toast(e.message, true); throw e; }
    },
  });
}

// ---------- พรีออเดอร์ — หน้าแบบเกมอยู่ใน preorders.js ----------
let poView = 'up';
async function preorders() {
  const today = todayISO();
  let ordQ = db.from('preorders').select('*, preorder_items(filling_id, qty, unit_price)').order('pickup_date').order('pickup_time', { nullsFirst: false }).order('id');
  ordQ = poView === 'past' ? ordQ.lt('pickup_date', today).limit(100) : ordQ.gte('pickup_date', today);
  const [orders, fills, set] = await Promise.all([q(ordQ), q(db.from('fillings').select('*').eq('active', true).order('sort_order')), getSettings()]);
  const reload = () => preorders();
  // ย้อน/บวกยอดเข้าบันทึกรายวัน
  const addToLog = async (o, sign) => {
    const existing = await q(db.from('daily_log').select('*').eq('log_date', o.pickup_date));
    const ex = Object.fromEntries(existing.map((l) => [l.filling_id, l]));
    const rows = o.preorder_items.filter((i) => sign > 0 || ex[i.filling_id]).map((i) => ({ log_date: o.pickup_date, filling_id: i.filling_id,
      made: Math.max((ex[i.filling_id]?.made || 0) + sign * i.qty, 0), sold: Math.max((ex[i.filling_id]?.sold || 0) + sign * i.qty, 0), special_price: ex[i.filling_id]?.special_price ?? null }));
    if (rows.length) await q(db.from('daily_log').upsert(rows, { onConflict: 'log_date,filling_id' }));
  };
  renderPreorders(app, { orders, fills, riceG: set.rice_g_per_piece || 70, today, view: poView }, {
    toast, reload,
    setView: (v) => { poView = v; preorders(); },
    save: async (row, items, editing) => {
      let id = editing?.id;
      if (id) {
        // ราคาเดิมของไส้ที่มีอยู่แล้วคงไว้
        const old = Object.fromEntries(editing.preorder_items.map((i) => [i.filling_id, i.unit_price]));
        items.forEach((i) => { if (old[i.filling_id] != null) i.unit_price = old[i.filling_id]; });
        await q(db.from('preorders').update(row).eq('id', id));
        await q(db.from('preorder_items').delete().eq('preorder_id', id));
      } else id = (await q(db.from('preorders').insert(row).select().single())).id;
      await q(db.from('preorder_items').insert(items.map((i) => ({ ...i, preorder_id: id }))));
    },
    slip: async (o) => {
      const w = window.open('', '_blank');
      const { data, error } = await db.storage.from('slips').createSignedUrl(o.slip_path, 600);
      if (error) { w?.close(); return toast('เปิดสลิปไม่ได้: ' + error.message, true); }
      if (w) w.location = data.signedUrl; else location.href = data.signedUrl;
    },
    markPaid: async (o) => {
      await q(db.from('preorders').update({ paid: true, paid_at: new Date().toISOString() }).eq('id', o.id));
      toast('ยืนยันการจ่ายแล้ว ลูกค้าจะเห็นในหน้าออเดอร์ของเขา'); reload();
    },
    payLater: async (o) => { await q(db.from('preorders').update({ pay_later: true }).eq('id', o.id)); toast('รับออเดอร์แล้ว จ่ายสดตอนมารับ'); reload(); },
    ready: async (o) => { await q(db.from('preorders').update({ status: 'ready' }).eq('id', o.id)); reload(); },
    cancel: async (o) => { await q(db.from('preorders').update({ status: 'cancelled' }).eq('id', o.id)); reload(); },
    del: async (o) => { await q(db.from('preorders').delete().eq('id', o.id)); reload(); },
    restore: async (o) => { await q(db.from('preorders').update({ status: 'pending' }).eq('id', o.id)); toast('กู้คืนออเดอร์แล้ว'); reload(); },
    unpick: async (o) => {
      // กันกดซ้ำ: ย้อนเฉพาะถ้ายังบันทึกอยู่
      const upd = await q(db.from('preorders').update({ status: 'ready', logged: false }).eq('id', o.id).eq('logged', true).select());
      if (!upd.length) { toast('ออเดอร์นี้ยกเลิกการรับไปแล้ว'); return reload(); }
      await addToLog(o, -1);
      toast('ยกเลิกการรับแล้ว หักยอดออกจากบันทึกแล้ว'); reload();
    },
    pick: async (o) => {
      // กันกดซ้ำ: เปลี่ยนสถานะเฉพาะถ้ายังไม่เคยบันทึก
      const upd = await q(db.from('preorders').update({ status: 'picked', paid: true, logged: true }).eq('id', o.id).eq('logged', false).select());
      if (!upd.length) { toast('ออเดอร์นี้บันทึกไปแล้ว'); return reload(); }
      await addToLog(o, 1);
      toast('บันทึกยอดขายแล้ว'); reload();
    },
  });
  if (orders.some((o) => !o.seen)) db.from('preorders').update({ seen: true }).eq('seen', false).then(() => refreshNewBadge());
}
