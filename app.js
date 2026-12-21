import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { renderStockGame, questData, icon, stockLevel, CAT } from './stock-game.js?v=6';
import { renderAddStock } from './addstock.js?v=2';
import { renderDaily } from './daily.js?v=2';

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

// ---------- router ----------
const pages = { dashboard, daily, preorders, purchases, stock, settings };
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
async function dashboard() {
  const today = todayISO(), tomorrow = (() => { const d = new Date(today + 'T00:00:00'); d.setDate(d.getDate() + 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
  const [pnl, costs, stockRows, logs, days, set, ingPrices, pre] = await Promise.all([
    q(db.from('monthly_pnl').select('*').order('month')),
    q(db.from('filling_cost').select('*').eq('active', true).order('sort_order')),
    q(db.from('stock_status').select('*').eq('archived', false).order('sort_order')),
    q(db.from('daily_log').select('made, sold, filling_id, log_date')),
    q(db.from('daily_summary').select('*').order('log_date')),
    getSettings(),
    q(db.from('ingredients').select('id, unit_price').eq('archived', false)),
    q(db.from('preorders').select('id, pickup_date, status, preorder_items(filling_id, qty)').in('pickup_date', [today, tomorrow])),
  ]);
  const months = new Set(pnl.map((r) => monthKey(r.month)));
  months.add(monthKey(today));
  const monthList = [...months].sort();
  if (!selectedMonth || !months.has(selectedMonth)) selectedMonth = monthKey(today);
  const isNow = selectedMonth === monthKey(today);
  const fixed = (set.rent_per_month || 0) + (set.other_fixed_cost || 0);
  const m = pnl.find((r) => monthKey(r.month) === selectedMonth) || { made: 0, sold: 0, waste: 0, revenue: 0, purchase_cost: 0, net_profit: -fixed, waste_value: 0 };
  const mLogs = logs.filter((l) => monthKey(l.log_date) === selectedMonth);
  const buffer = set.stock_buffer_days || 7;

  // ต้นทุนเฉลี่ยถ่วงน้ำหนักตามจำนวนที่ทำจริง -> จุดคุ้มทุน
  const costById = Object.fromEntries(costs.map((c) => [c.filling_id, c]));
  let madeTot = 0, costTot = 0, priceTot = 0;
  for (const l of logs) { const c = costById[l.filling_id]; if (!c) continue; madeTot += l.made; costTot += l.made * c.cost_per_piece; priceTot += l.made * c.sell_price; }
  const avgCost = madeTot ? costTot / madeTot : (costs[0]?.cost_per_piece || 0);
  const avgPrice = madeTot ? priceTot / madeTot : (costs[0]?.sell_price || 25);
  const contrib = avgPrice - avgCost;
  const breakeven = contrib > 0 ? Math.ceil(fixed / contrib) : 0;

  // กำไรจากการขายจริง = รายรับ − ต้นทุนของที่ใช้ปั้น (ตามสูตรปัจจุบัน) − ค่าใช้จ่ายคงที่
  const cogs = mLogs.reduce((t, l) => t + l.made * (costById[l.filling_id]?.cost_per_piece || 0), 0);
  const salesProfit = m.revenue - cogs - fixed;
  const priceById = Object.fromEntries(ingPrices.map((i) => [i.id, Number(i.unit_price) || 0]));
  const stockValue = stockRows.reduce((t, s) => t + Math.max(0, s.balance) * (priceById[s.ingredient_id] || 0), 0);

  // คาดการณ์สิ้นเดือน (เฉพาะเดือนปัจจุบัน)
  const [yy, mm] = selectedMonth.split('-').map(Number);
  const dim = new Date(yy, mm, 0).getDate(), elapsed = isNow ? Number(today.slice(8)) : dim;
  const perPiece = m.sold ? (m.revenue - cogs) / m.sold : contrib;
  const projSold = Math.round((m.sold / elapsed) * dim);
  const projProfit = perPiece * projSold - fixed;
  const goal = set.profit_goal_per_month || 20000;
  const needPerDay = perPiece > 0 && dim - elapsed > 0 ? Math.max(0, Math.ceil(((goal + fixed) / perPiece - m.sold) / (dim - elapsed))) : null;

  // วันนี้
  const qd = questData({ rows: stockRows, logs, set, monthProfit: salesProfit, today });
  const urgent = stockRows.map((s) => ({ ...s, lv: stockLevel(s, buffer) })).filter((s) => ['neg', 'red', 'yellow'].includes(s.lv)).sort((a, b) => ({ neg: 0, red: 1, yellow: 2 })[a.lv] - ({ neg: 0, red: 1, yellow: 2 })[b.lv]);
  const fillName = Object.fromEntries(costs.map((c) => [c.filling_id, c.name]));
  const preDay = (d) => {
    const os = pre.filter((o) => o.pickup_date === d && o.status !== 'picked' && o.status !== 'cancelled');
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
  const [catM, catT] = !m.sold ? ['look', `${monthLabel(selectedMonth)} ยังไม่มียอดขาย`]
    : m.sold >= breakeven ? ['king', `${isNow ? 'เดือนนี้' : monthLabel(selectedMonth)}ชนะบอสจุดคุ้มทุนแล้ว! กำไรจากการขายจริง ${salesProfit >= 0 ? '+' : ''}${num(salesProfit)} ฿${isNow ? (left ? ` • วันนี้เหลืออีก ${left} ภารกิจ` : ' • ภารกิจวันนี้ครบแล้ว') : ''}`]
    : ['ok', `ขายอีก ${num(breakeven - m.sold)} ลูกจะคุ้มค่าเช่าเดือนนี้ สู้ๆ เมี้ยว!${isNow && left ? ` • วันนี้เหลืออีก ${left} ภารกิจ` : ''}`];

  const sign = (v) => (v > 0 ? '+' : '') + num(v);
  const chartMode = localStorage.getItem('khaopan-chart') === 'line' ? 'line' : 'bar';
  const box = document.createElement('div'); app.replaceChildren(box);
  box.innerHTML = `<div class="sg db">
    <div class="db-top">
      <div class="sg-manager"><div class="sg-cat"><img src="${CAT(catM)}" alt="น้องแมวผู้จัดการร้าน"></div><div class="sg-bubble-wrap"><div class="sg-role">🐾 ผู้จัดการร้าน</div><div class="sg-bubble">${esc(catT)}</div></div></div>
      <label class="db-month"><span class="muted small">ดูข้อมูลเดือน</span><select id="month">${monthList.map((k) => `<option value="${k}" ${k === selectedMonth ? 'selected' : ''}>${monthLabel(k)}</option>`).join('')}</select></label>
    </div>

    <section class="db-sec s-today"><h2>📋 วันนี้ต้องทำอะไร <small>${dateLabel(today)}</small></h2><div class="db-body g3">
      <div class="db-box"><h3>⭐ ภารกิจวันนี้ <span class="sg-stars sm">${'★'.repeat(qd.stars)}<span class="off">${'★'.repeat(4 - qd.stars)}</span></span></h3>
        ${qd.quests.map((x) => `<div class="sg-q ${x.done ? 'done' : ''}"><span class="sg-check">${x.done ? '✓' : ''}</span><span style="flex:1">${esc(x.t)}</span><span class="muted small">${esc(x.p)}</span></div>`).join('')}</div>
      <div class="db-box"><h3>🧾 พรีออเดอร์ที่ต้องเตรียม</h3>
        <div class="row spread small" style="align-items:flex-start"><span>วันนี้</span><span style="text-align:right">${preDay(today)}</span></div>
        <div class="row spread small" style="align-items:flex-start;margin-top:8px"><span>พรุ่งนี้</span><span style="text-align:right">${preDay(tomorrow)}</span></div>
        <a href="#preorders" class="db-link">ดูพรีออเดอร์ทั้งหมด →</a></div>
      <div class="db-box"><h3>🚨 ของที่ต้องรีบซื้อ</h3>
        ${urgent.length ? urgent.map((s) => `<a href="#stock" class="db-chip lv-${s.lv}">${icon(s.name)} ${esc(s.name)} ${s.lv === 'neg' ? 'ติดลบ' : `พอ ${num(s.days_left, 0)} วัน`} →</a>`).join('') : '<p class="pos small" style="margin:0">ของพอทุกอย่าง 👍</p>'}</div>
    </div></section>

    <section class="db-sec s-money"><h2>💰 การเงิน <small>${monthLabel(selectedMonth)}</small></h2><div class="db-body g4">
      <div class="db-box k main"><span class="l">✅ กำไรจากการขายจริง</span><b class="${salesProfit < 0 ? 'neg' : ''}">${sign(salesProfit)} ฿</b><span class="s">รายรับ − ต้นทุนของที่ใช้ปั้น ${num(cogs)} − ค่าเช่า/คงที่ ${num(fixed)}</span></div>
      <div class="db-box k"><span class="l">💰 รายรับ</span><b>${num(m.revenue)} ฿</b><span class="s">ขาย ${num(m.sold)} ลูก</span></div>
      <div class="db-box k"><span class="l">🛒 จ่ายซื้อของ</span><b>${num(m.purchase_cost)} ฿</b><span class="s">ตามบิลซื้อเดือนนี้</span></div>
      <div class="db-box k"><span class="l">💸 เงินสดสุทธิ</span><b class="${m.net_profit < 0 ? 'neg' : 'pos'}">${sign(m.net_profit)} ฿</b><span class="s">รายรับ − จ่ายซื้อของ − ค่าเช่า • ของในสต็อกตอนนี้ ${num(stockValue)} ฿</span></div>
    </div></section>

    <section class="db-sec s-sales"><h2>🍙 ยอดขาย <small>${monthLabel(selectedMonth)}</small></h2><div class="db-body">
      <div class="g4 db-grid">
        <div class="db-box k"><span class="l">ขาย / ปั้น</span><b>${num(m.sold)} / ${num(m.made)}</b><span class="s">ลูก</span></div>
        <div class="db-box k"><span class="l">🗑️ ของเสีย</span><b class="neg">${num(m.waste)}</b><span class="s">ลูก • มูลค่า ${num(m.waste_value)} ฿</span></div>
        <div class="db-box k"><span class="l">👹 จุดคุ้มทุน ${m.sold >= breakeven && breakeven ? '<span class="db-pill">ชนะแล้ว</span>' : ''}</span><b>${num(m.sold)} / ${num(breakeven)}</b><div class="db-hp"><span style="width:${breakeven ? Math.min(100, (m.sold / breakeven) * 100) : 0}%"></span></div><span class="s">${m.sold >= breakeven ? `เกินมา ${num(m.sold - breakeven)} ลูก` : `ขาดอีก ${num(breakeven - m.sold)} ลูก`} • กำไรเฉลี่ย ${baht(contrib)} ฿/ลูก</span></div>
        <div class="db-box k"><span class="l">🎯 เป้าขาย ${num(set.target_per_month)} ลูก</span><b>${num(m.sold)} / ${num(set.target_per_month)}</b><div class="db-hp blue"><span style="width:${set.target_per_month ? Math.min(100, (m.sold / set.target_per_month) * 100) : 0}%"></span></div></div>
      </div>
      <div class="g21 db-grid">
        <div class="db-box chart" id="dchart"></div>
        <div class="db-box"><h3>🏆 อันดับไส้ขายดี <span class="muted small">กำไร/ลูก</span></h3>
          ${rank.map((r, i) => `<div class="db-rank"><span class="md">${r.sold ? medal[i] || i + 1 : '–'}</span><span class="e">${fillIcon(r.name)}</span><div style="flex:1;min-width:0"><b>${esc(r.name)}</b> <span class="muted small">ขาย ${num(r.sold)} • เสีย ${num(r.made - r.sold)}</span><div class="db-bar"><span style="width:${(r.sold / maxSold) * 100}%"></span></div></div><b class="${r.margin_per_piece < 0 ? 'neg' : 'pos'}">${r.margin_per_piece > 0 ? '+' : ''}${baht(r.margin_per_piece)}</b></div>`).join('')}
          <div class="muted small" style="margin-top:6px">ต้นทุน/ลูก: ${costs.map((c) => `${esc(c.name)} ${baht(c.cost_per_piece)}`).join(' • ')}</div></div>
      </div>
    </div></section>

    <section class="db-sec s-goal"><h2>🎯 เป้าหมายและเลเวลร้าน</h2><div class="db-body g3">
      <div class="db-box"><h3>🏅 เลเวลร้าน</h3><div class="row" style="gap:12px;flex-wrap:nowrap"><div class="sg-lv">Lv.${qd.lv}</div><div style="flex:1"><div class="row spread small"><span>ขายรวม ${num(qd.totalSold)} ลูก</span><span>${qd.xp}/100 XP</span></div><div class="sg-xp"><span style="width:${qd.xp}%"></span></div></div></div></div>
      <div class="db-box"><h3>💰 เป้ากำไร ${num(goal)} ฿/เดือน</h3><div class="row spread small"><span>กำไรจากการขายจริง</span><b>${sign(salesProfit)} / ${num(goal)} ฿</b></div><div class="sg-xp gold"><span style="width:${Math.max(0, Math.min(100, (salesProfit / goal) * 100))}%"></span></div>
        <div class="muted small" style="margin-top:6px">${!isNow ? '' : needPerDay == null ? '' : salesProfit >= goal ? 'ถึงเป้าแล้ว! 🎉' : `ต้องขายประมาณ ${num(needPerDay)} ลูก/วัน ในวันที่เหลือของเดือนถึงจะถึงเป้า`}</div></div>
      <div class="db-box"><h3>🔮 ${isNow ? 'คาดการณ์สิ้นเดือน' : 'สรุปทั้งเดือน'}</h3><div class="row spread small"><span>${isNow ? 'ขายได้ประมาณ' : 'ขายได้'}</span><b>${isNow ? '~' : ''}${num(projSold)} ลูก</b></div><div class="row spread small"><span>กำไรจากการขายจริง</span><b class="${projProfit < 0 ? 'neg' : 'pos'}">${isNow ? '~' : ''}${sign(isNow ? projProfit : salesProfit)} ฿</b></div>
        ${isNow ? `<div class="muted small" style="margin-top:6px">คิดจากยอดเฉลี่ยตอนนี้ ~${num(m.sold / elapsed, 1)} ลูก/วัน (รวมวันที่ปิดร้าน)</div>` : ''}</div>
    </div></section>
  </div>`;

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
  const [fillings, logs, note, recent] = await Promise.all([
    q(db.from('filling_cost').select('*').eq('active', true).order('sort_order')),
    q(db.from('daily_log').select('*').eq('log_date', dailyDate)),
    q(db.from('day_notes').select('*').eq('log_date', dailyDate).maybeSingle()),
    q(db.from('daily_summary').select('*').order('log_date', { ascending: false }).limit(30)),
  ]);
  renderDaily(app, { date: dailyDate, today: todayISO(), fillings, logs, note, recent }, {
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
  const [ings, rows, recent, set] = await Promise.all([
    q(db.from('ingredients').select('*').eq('archived', false).order('sort_order')),
    q(db.from('stock_status').select('*').eq('archived', false)),
    q(db.from('purchases').select('*, ingredients(name)').gte('purchase_date', since.toISOString().slice(0, 10)).order('purchase_date', { ascending: false }).order('id', { ascending: false }).limit(300)),
    getSettings(),
  ]);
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
  const [rows, set, ings, fills, recipe, logs, pnl] = await Promise.all([
    q(db.from('stock_status').select('*').eq('archived', false).order('sort_order')),
    getSettings(),
    q(db.from('ingredients').select('id, pack_qty, pack_price, shop').eq('archived', false)),
    q(db.from('fillings').select('id, name, active, sort_order').eq('archived', false).order('sort_order')),
    q(db.from('recipe_items').select('*')),
    q(db.from('daily_log').select('made, sold, log_date')),
    q(db.from('monthly_pnl').select('month, net_profit')),
  ]);
  const today = todayISO();
  const monthProfit = Number(pnl.find((r) => monthKey(r.month) === monthKey(today))?.net_profit ?? -((set.rent_per_month || 0) + (set.other_fixed_cost || 0)));
  const tableEl = renderStockGame(app, { rows, ings, fills, recipe, logs, set, monthProfit, today });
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
async function settings() {
  const [setRows, ings, fills, recipe] = await Promise.all([
    q(db.from('settings').select('*').order('key')),
    q(db.from('ingredients').select('*').eq('archived', false).order('sort_order')),
    q(db.from('fillings').select('*').eq('archived', false).order('sort_order')),
    q(db.from('recipe_items').select('*')),
  ]);
  const rq = (f, i) => recipe.find((r) => r.filling_id === f && r.ingredient_id === i)?.qty_per_piece ?? '';
  app.innerHTML = `
    <h1>ตั้งค่า</h1>
    <div class="card"><h2>ค่าทั่วไป</h2><div class="form-grid">
      ${setRows.map((s) => `<label class="field">${esc(s.label || s.key)}<input type="number" step="any" data-set="${esc(s.key)}" value="${s.value}"></label>`).join('')}
      <button class="primary" id="saveSet">บันทึก</button></div></div>

    <div class="card"><h2>วัตถุดิบ (ราคาแพ็กที่ซื้อประจำ)</h2>
      <p class="muted small">ใช้คำนวณต้นทุนต่อชิ้น และเติมข้อมูลอัตโนมัติในหน้า "Add Stock" • ช่อง "ใช้ต่อข้าวสุก 1 กก." (เช่น น้ำปรุงข้าว 45 มล. ต่อข้าว 1.4 กก. = 32.14) ทำให้สต็อกคิดจากข้าวที่หุงจริงในวันนั้น ส่วนต้นทุนต่อชิ้นยังใช้สูตรต่อชิ้น</p>
      <div class="table-wrap"><table><thead><tr><th>ชื่อ</th><th>หน่วย</th><th class="num">ปริมาณ/แพ็ก</th><th class="num">ราคา/แพ็ก</th><th class="num">ราคา/หน่วย</th><th>ร้าน</th><th class="num">ยอดยกมา</th><th class="num">ส่งของ (วัน)</th><th class="num">สำรอง (วัน)</th><th class="num" title="ถ้าใส่ วันที่กรอกข้าวที่หุงจะคิดการใช้จากข้าว แทนสูตรต่อชิ้น">ใช้ต่อข้าวสุก 1 กก.</th><th></th></tr></thead><tbody>
      ${ings.map((i) => `<tr data-ing="${i.id}"><td><input type="text" class="name" value="${esc(i.name)}"></td><td><input type="text" class="unit" value="${esc(i.unit)}" style="width:70px"></td>
        <td><input type="number" step="any" class="pack_qty" value="${i.pack_qty}"></td><td><input type="number" step="any" class="pack_price" value="${i.pack_price}"></td>
        <td class="num">${num(i.unit_price, 4)}</td><td><input type="text" class="shop" value="${esc(i.shop ?? '')}"></td>
        <td><input type="number" step="any" class="opening_stock" value="${i.opening_stock}"></td><td><input type="number" step="any" class="lead_days" value="${i.lead_days}"></td><td><input type="number" step="any" class="safety_days" value="${i.safety_days}"></td><td><input type="number" step="any" class="per_kg_rice" value="${i.per_kg_rice == null ? '' : +Number(i.per_kg_rice).toFixed(4)}"></td><td><button class="link" data-del-ing="${i.id}">ลบ</button></td></tr>`).join('')}
      <tr data-ing="new"><td><input type="text" class="name" placeholder="+ วัตถุดิบใหม่"></td><td><input type="text" class="unit" placeholder="กรัม" style="width:70px"></td><td><input type="number" step="any" class="pack_qty"></td><td><input type="number" step="any" class="pack_price"></td><td></td><td><input type="text" class="shop"></td><td><input type="number" step="any" class="opening_stock"></td><td><input type="number" step="any" class="lead_days"></td><td><input type="number" step="any" class="safety_days"></td><td><input type="number" step="any" class="per_kg_rice"></td><td></td></tr>
      </tbody></table></div>
      <div class="row" style="margin-top:12px"><button class="primary" id="saveIng">บันทึกวัตถุดิบ</button></div></div>

    <div class="card"><h2>ไส้และสูตรต่อชิ้น</h2>
      <p class="muted small">ปริมาณวัตถุดิบที่ใช้ต่อ 1 ชิ้น (ตามหน่วยของวัตถุดิบ) • ไส้ที่ไม่ติ๊ก "ขายอยู่" จะไม่แสดงในหน้าบันทึก</p>
      <ul class="muted small" style="margin:0 0 10px;padding-left:18px">
        <li><b>ใส่วัตถุดิบเข้าสูตร</b>: พิมพ์ตัวเลขในช่องของไส้นั้น • <b>เอาออกจากสูตร</b>: ลบตัวเลขให้ช่องว่าง แล้วกด "บันทึกสูตร"</li>
        <li><b>เพิ่มไส้ใหม่</b>: กรอกชื่อและราคาในคอลัมน์ "ไส้ใหม่" ขวาสุด • <b>ลบไส้</b>: กดปุ่ม "ลบไส้" ใต้ชื่อไส้</li>
        <li>วัตถุดิบหรือไส้ที่เคยมีประวัติซื้อ/ขาย จะถูกซ่อนแทนการลบ ตัวเลขย้อนหลังจึงไม่เปลี่ยน</li>
      </ul>
      <div class="table-wrap"><table><thead><tr><th>วัตถุดิบ</th>${fills.map((f) => `<th class="num">${esc(f.name)}</th>`).join('')}<th class="num">ไส้ใหม่</th></tr></thead><tbody>
        <tr><td class="muted">ชื่อไส้</td>${fills.map((f) => `<td><input type="text" data-fname="${f.id}" value="${esc(f.name)}"></td>`).join('')}<td><input type="text" data-fname="new" placeholder="+ ชื่อไส้"></td></tr>
        <tr><td class="muted">ราคาขาย</td>${fills.map((f) => `<td><input type="number" step="any" data-fprice="${f.id}" value="${f.sell_price}"></td>`).join('')}<td><input type="number" step="any" data-fprice="new" placeholder="25"></td></tr>
        <tr><td></td>${fills.map((f) => `<td class="num"><button class="link" data-del-fill="${f.id}">ลบไส้</button></td>`).join('')}<td></td></tr>
        <tr><td class="muted">ขายอยู่</td>${fills.map((f) => `<td class="num"><input type="checkbox" data-factive="${f.id}" ${f.active ? 'checked' : ''}></td>`).join('')}<td></td></tr>
        ${ings.map((i) => `<tr><td>${esc(i.name)} <span class="muted small">(${esc(i.unit)})</span></td>${fills.map((f) => `<td><input type="number" step="any" data-r="${f.id}:${i.id}" value="${rq(f.id, i.id)}"></td>`).join('')}<td><input type="number" step="any" data-r="new:${i.id}"></td></tr>`).join('')}
      </tbody></table></div>
      <div class="row" style="margin-top:12px"><button class="primary" id="saveRecipe">บันทึกสูตร</button></div></div>`;

  document.getElementById('saveSet').onclick = async () => {
    const rows = [...app.querySelectorAll('[data-set]')].map((i) => ({ key: i.dataset.set, value: Number(i.value) || 0, label: setRows.find((s) => s.key === i.dataset.set)?.label }));
    await q(db.from('settings').upsert(rows)); toast('บันทึกแล้ว');
  };

  app.querySelectorAll('[data-del-ing]').forEach((b) => (b.onclick = async () => {
    const ing = ings.find((i) => i.id === Number(b.dataset.delIng));
    if (!confirm(`ลบวัตถุดิบ "${ing.name}"?\nจะถูกเอาออกจากสูตรของทุกไส้ด้วย`)) return;
    b.disabled = true;
    try {
      // มีประวัติซื้ออ้างอยู่ → ซ่อนแทนลบ และเอาออกจากสูตร
      const { error } = await db.from('ingredients').delete().eq('id', ing.id);
      if (error) {
        if (error.code !== '23503') { toast('ผิดพลาด: ' + error.message, true); return; }
        await q(db.from('recipe_items').delete().eq('ingredient_id', ing.id));
        await q(db.from('ingredients').update({ archived: true }).eq('id', ing.id));
      }
      toast('ลบวัตถุดิบแล้ว'); settings();
    } finally { b.disabled = false; }
  }));

  app.querySelectorAll('[data-del-fill]').forEach((b) => (b.onclick = async () => {
    const f = fills.find((x) => x.id === Number(b.dataset.delFill));
    if (!confirm(`ลบไส้ "${f.name}"?\nจะไม่แสดงในหน้าบันทึกรายวันและหน้าสั่งซื้ออีก`)) return;
    b.disabled = true;
    try {
      // ลบจริงไม่ได้ถ้ามีประวัติขาย/พรีออเดอร์อ้างอยู่ → ซ่อนแทน ตัวเลขย้อนหลังจะได้ไม่หาย
      const { error } = await db.from('fillings').delete().eq('id', f.id);
      if (error) {
        if (error.code !== '23503') { toast('ผิดพลาด: ' + error.message, true); return; }
        await q(db.from('fillings').update({ archived: true, active: false }).eq('id', f.id));
      }
      toast('ลบไส้แล้ว'); settings();
    } finally { b.disabled = false; }
  }));

  document.getElementById('saveIng').onclick = async () => {
    const fields = ['name', 'unit', 'pack_qty', 'pack_price', 'shop', 'opening_stock', 'lead_days', 'safety_days'];
    const numeric = new Set(['pack_qty', 'pack_price', 'opening_stock', 'lead_days', 'safety_days']);
    for (const tr of app.querySelectorAll('tr[data-ing]')) {
      const row = {};
      for (const f of fields) { const v = tr.querySelector('.' + f).value.trim(); row[f] = numeric.has(f) ? (v === '' ? undefined : Number(v)) : (v || null); }
      Object.keys(row).forEach((k) => row[k] === undefined && delete row[k]);
      const pkr = tr.querySelector('.per_kg_rice').value.trim(); row.per_kg_rice = pkr === '' ? null : Number(pkr);
      if (tr.dataset.ing === 'new') {
        if (!row.name) continue;
        if (!row.unit) return toast('ใส่หน่วยของวัตถุดิบใหม่', true);
        await q(db.from('ingredients').insert({ ...row, sort_order: ings.length + 1 }));
      } else {
        if (!row.name || !row.unit) return toast('ชื่อและหน่วยห้ามว่าง', true);
        await q(db.from('ingredients').update(row).eq('id', tr.dataset.ing));
      }
    }
    toast('บันทึกวัตถุดิบแล้ว'); settings();
  };

  document.getElementById('saveRecipe').onclick = async () => {
    let newId = null;
    const newName = app.querySelector('[data-fname="new"]').value.trim();
    if (newName) {
      const price = Number(app.querySelector('[data-fprice="new"]').value) || 25;
      newId = (await q(db.from('fillings').insert({ name: newName, sell_price: price, sort_order: fills.length + 1 }).select().single())).id;
    }
    for (const f of fills) {
      const name = app.querySelector(`[data-fname="${f.id}"]`).value.trim();
      if (!name) return toast('ชื่อไส้ห้ามว่าง', true);
      await q(db.from('fillings').update({
        name, sell_price: Number(app.querySelector(`[data-fprice="${f.id}"]`).value) || 0,
        active: app.querySelector(`[data-factive="${f.id}"]`).checked,
      }).eq('id', f.id));
    }
    const upserts = [], deletes = [];
    for (const inp of app.querySelectorAll('[data-r]')) {
      let [fid, iid] = inp.dataset.r.split(':');
      if (fid === 'new') { if (!newId) continue; fid = newId; }
      const v = inp.value.trim();
      if (v === '' || Number(v) === 0) deletes.push([Number(fid), Number(iid)]);
      else upserts.push({ filling_id: Number(fid), ingredient_id: Number(iid), qty_per_piece: Number(v) });
    }
    if (upserts.length) await q(db.from('recipe_items').upsert(upserts));
    for (const [fid, iid] of deletes) {
      if (recipe.some((r) => r.filling_id === fid && r.ingredient_id === iid)) await q(db.from('recipe_items').delete().eq('filling_id', fid).eq('ingredient_id', iid));
    }
    toast('บันทึกสูตรแล้ว'); settings();
  };
}


// ---------- พรีออเดอร์ ----------
const PO_STATUS = { pending: ['รอทำ', 'warn'], ready: ['ทำเสร็จ รอรับ', 'ok'], picked: ['รับแล้ว', 'ok'], cancelled: ['ยกเลิก', 'bad'] };
let poShowPast = false, poEditId = null;
async function preorders() {
  const today = todayISO();
  let ordQ = db.from('preorders').select('*, preorder_items(filling_id, qty, unit_price)').order('pickup_date').order('pickup_time', { nullsFirst: false }).order('id');
  ordQ = poShowPast ? ordQ.lt('pickup_date', today).limit(100) : ordQ.gte('pickup_date', today);
  const [orders, fills, set] = await Promise.all([q(ordQ), q(db.from('fillings').select('*').eq('active', true).order('sort_order')), getSettings()]);
  if (poShowPast) orders.reverse();
  const fname = Object.fromEntries(fills.map((f) => [f.id, f.name]));
  const riceG = set.rice_g_per_piece || 70;
  const total = (o) => o.preorder_items.reduce((t, i) => t + i.qty * i.unit_price, 0);
  const pieces = (o) => o.preorder_items.reduce((t, i) => t + i.qty, 0);
  const editing = poEditId ? orders.find((o) => o.id === poEditId) : null;
  if (poEditId && !editing) poEditId = null;
  const eq = (fid) => editing?.preorder_items.find((i) => i.filling_id === fid)?.qty ?? '';

  // สรุปยอดที่ต้องเตรียมต่อวัน (เฉพาะที่ยังไม่รับ/ไม่ยกเลิก)
  const prep = {};
  if (!poShowPast) for (const o of orders) {
    if (o.status === 'picked' || o.status === 'cancelled') continue;
    const d = (prep[o.pickup_date] ??= { n: 0, byF: {} });
    for (const i of o.preorder_items) { d.byF[i.filling_id] = (d.byF[i.filling_id] || 0) + i.qty; d.n += i.qty; }
  }
  const prepDates = Object.keys(prep).sort();
  const byDate = {};
  for (const o of orders) (byDate[o.pickup_date] ??= []).push(o);

  app.innerHTML = `
    <h1>พรีออเดอร์</h1>
    <p class="muted small">กรอกออเดอร์ที่ลูกค้าสั่งทาง LINE • พอลูกค้ามารับ กด "รับแล้ว" ยอดจะบวกเข้าบันทึกรายวัน (ทั้งช่องทำและขาย) ให้เอง ไม่ต้องกรอกซ้ำ</p>
    <div class="card" id="poForm">
      <h2>${editing ? `แก้ออเดอร์ของ ${esc(editing.customer)}` : 'เพิ่มออเดอร์'}</h2>
      <div class="form-grid">
        <label class="field">ชื่อลูกค้า<input type="text" id="poCust" value="${esc(editing?.customer ?? '')}"></label>
        <label class="field">LINE / เบอร์<input type="text" id="poContact" value="${esc(editing?.contact ?? '')}"></label>
        <label class="field">วันรับ<input type="date" id="poDate" value="${editing?.pickup_date ?? today}"></label>
        <label class="field">เวลารับ<input type="text" id="poTime" placeholder="เช่น 12:00" value="${esc(editing?.pickup_time ?? '')}"></label>
      </div>
      <div class="form-grid" style="margin-top:12px">
        ${fills.map((f) => `<label class="field">${esc(f.name)} <span class="small">(${baht(f.sell_price)})</span><input type="number" min="0" class="poQty" data-f="${f.id}" data-p="${f.sell_price}" value="${eq(f.id)}"></label>`).join('')}
      </div>
      <div class="form-grid" style="margin-top:12px">
        <label class="field">มัดจำที่รับแล้ว (บาท)<input type="number" min="0" step="any" id="poDep" value="${editing?.deposit ?? ''}"></label>
        <label class="field">หมายเหตุ<input type="text" id="poNote" value="${esc(editing?.note ?? '')}"></label>
        <label class="field" style="flex-direction:row;align-items:center;gap:8px;margin-top:22px"><input type="checkbox" id="poPaid" ${editing?.paid ? 'checked' : ''}> จ่ายครบแล้ว</label>
      </div>
      <div class="row spread" style="margin-top:12px">
        <div id="poSum" class="muted"></div>
        <div class="row">${editing ? '<button id="poCancelEdit">ยกเลิกการแก้</button>' : ''}<button class="primary" id="poSave">${editing ? 'บันทึกการแก้' : 'เพิ่มออเดอร์'}</button></div>
      </div>
    </div>

    ${prepDates.length ? `<div class="card"><h2>ต้องเตรียม</h2><div class="table-wrap"><table><thead><tr><th>วันรับ</th>${fills.map((f) => `<th class="num">${esc(f.name)}</th>`).join('')}<th class="num">รวม</th><th class="num">ข้าวสุกที่ต้องหุง</th></tr></thead><tbody>
      ${prepDates.map((d) => `<tr><td>${dateLabel(d)}</td>${fills.map((f) => `<td class="num">${num(prep[d].byF[f.id] || 0)}</td>`).join('')}<td class="num"><b>${num(prep[d].n)}</b></td><td class="num">${num(prep[d].n * riceG)} ก.</td></tr>`).join('')}
      </tbody></table></div><p class="muted small">ข้าวคิดปั้นละ ${num(riceG)} กรัม (แก้ได้ในหน้าตั้งค่า) • นับเฉพาะออเดอร์ที่ยังไม่รับและไม่ยกเลิก</p></div>` : ''}

    <div class="card">
      <div class="row spread"><h2>${poShowPast ? 'ออเดอร์ที่ผ่านมา' : 'ออเดอร์ตั้งแต่วันนี้'}</h2><button id="poPast">${poShowPast ? 'ดูออเดอร์ที่จะถึง' : 'ดูออเดอร์ที่ผ่านมา'}</button></div>
      ${Object.keys(byDate).length ? Object.entries(byDate).map(([d, list]) => `
        <h3 style="margin:14px 0 6px">${dateLabel(d)} <span class="muted small">${list.filter((o) => o.status !== 'cancelled').length} ออเดอร์ • ${num(list.filter((o) => o.status !== 'cancelled').reduce((t, o) => t + pieces(o), 0))} ชิ้น</span></h3>
        <div class="table-wrap"><table><thead><tr><th>เวลา</th><th>ลูกค้า</th><th>รายการ</th><th class="num">ยอด</th><th class="num">ค้างจ่าย</th><th>สถานะ</th><th></th></tr></thead><tbody>
        ${list.map((o) => { const t = total(o), due = o.paid ? 0 : Math.max(t - Number(o.deposit), 0), [sl, sc] = PO_STATUS[o.status];
          return `<tr${o.status === 'cancelled' ? ' class="muted"' : ''}><td>${esc(o.pickup_time ?? '')}</td>
          <td>${o.seen ? '' : '<span class="badge bad">ใหม่</span> '}${esc(o.customer)}${o.source === 'customer' ? ' <span class="badge ok">สั่งผ่านเว็บ</span>' : ''}${o.contact ? `<div class="small muted">${esc(o.contact)}</div>` : ''}${o.note ? `<div class="small muted">${esc(o.note)}</div>` : ''}</td>
          <td class="small">${o.preorder_items.map((i) => `${esc(fname[i.filling_id] ?? 'ไส้ที่ปิดขาย')} ×${i.qty}`).join('<br>')}</td>
          <td class="num">${baht(t)}</td><td class="num ${due > 0 ? 'neg' : 'pos'}">${due > 0 ? baht(due) : 'ครบ'}</td>
          <td><span class="badge ${sc}">${sl}</span></td>
          <td class="small" style="white-space:nowrap">${o.status === 'picked' || o.status === 'cancelled' ? '' : `${o.status === 'pending' ? `<button class="link pos" data-po-ready="${o.id}">ทำเสร็จ</button>` : ''}<button class="link pos" data-po-pick="${o.id}">รับแล้ว</button><button class="link" style="color:var(--ink)" data-po-edit="${o.id}">แก้</button><button class="link" data-po-cancel="${o.id}">ยกเลิก</button>`}${o.status === 'cancelled' ? `<button class="link" data-po-del="${o.id}">ลบ</button>` : ''}</td></tr>`; }).join('')}
        </tbody></table></div>`).join('') : '<p class="muted">ยังไม่มีออเดอร์</p>'}
    </div>`;

  if (orders.some((o) => !o.seen)) db.from('preorders').update({ seen: true }).eq('seen', false).then(() => refreshNewBadge());
  const $ = (id) => document.getElementById(id);
  const calc = () => {
    let n = 0, t = 0;
    app.querySelectorAll('.poQty').forEach((i) => { const v = Number(i.value) || 0; n += v; t += v * Number(i.dataset.p); });
    const dep = Number($('poDep').value) || 0;
    $('poSum').innerHTML = n ? `${num(n)} ชิ้น • รวม <b>${baht(t)}</b> บาท${dep ? ` • ค้างจ่าย ${baht(Math.max(t - dep, 0))}` : ''}` : '';
  };
  app.querySelectorAll('.poQty, #poDep').forEach((i) => (i.oninput = calc)); calc();
  $('poPast').onclick = () => { poShowPast = !poShowPast; poEditId = null; preorders(); };
  if ($('poCancelEdit')) $('poCancelEdit').onclick = () => { poEditId = null; preorders(); };

  $('poSave').onclick = async () => {
    const customer = $('poCust').value.trim(), pickup_date = $('poDate').value;
    const items = [...app.querySelectorAll('.poQty')].map((i) => ({ filling_id: Number(i.dataset.f), qty: Math.round(Number(i.value) || 0), unit_price: Number(i.dataset.p) })).filter((i) => i.qty > 0);
    if (!customer) return toast('ใส่ชื่อลูกค้า', true);
    if (!pickup_date) return toast('เลือกวันรับ', true);
    if (!items.length) return toast('ใส่จำนวนอย่างน้อย 1 ไส้', true);
    const row = { customer, contact: $('poContact').value.trim() || null, pickup_date, pickup_time: $('poTime').value.trim() || null,
      deposit: Number($('poDep').value) || 0, paid: $('poPaid').checked, note: $('poNote').value.trim() || null };
    let id = poEditId;
    if (id) {
      // ราคาเดิมของไส้ที่มีอยู่แล้วคงไว้
      const old = Object.fromEntries(editing.preorder_items.map((i) => [i.filling_id, i.unit_price]));
      items.forEach((i) => { if (old[i.filling_id] != null) i.unit_price = old[i.filling_id]; });
      await q(db.from('preorders').update(row).eq('id', id));
      await q(db.from('preorder_items').delete().eq('preorder_id', id));
    } else id = (await q(db.from('preorders').insert(row).select().single())).id;
    await q(db.from('preorder_items').insert(items.map((i) => ({ ...i, preorder_id: id }))));
    toast(poEditId ? 'แก้ออเดอร์แล้ว' : 'เพิ่มออเดอร์แล้ว'); poEditId = null; preorders();
  };

  const find = (id) => orders.find((o) => o.id === Number(id));
  app.querySelectorAll('[data-po-edit]').forEach((b) => (b.onclick = () => { poEditId = Number(b.dataset.poEdit); preorders().then(() => $('poForm').scrollIntoView({ behavior: 'smooth' })); }));
  app.querySelectorAll('[data-po-ready]').forEach((b) => (b.onclick = async () => { await q(db.from('preorders').update({ status: 'ready' }).eq('id', b.dataset.poReady)); preorders(); }));
  app.querySelectorAll('[data-po-cancel]').forEach((b) => (b.onclick = async () => {
    if (!confirm(`ยกเลิกออเดอร์ของ ${find(b.dataset.poCancel).customer}?`)) return;
    await q(db.from('preorders').update({ status: 'cancelled' }).eq('id', b.dataset.poCancel)); preorders();
  }));
  app.querySelectorAll('[data-po-del]').forEach((b) => (b.onclick = async () => {
    if (!confirm('ลบออเดอร์นี้ถาวร?')) return;
    await q(db.from('preorders').delete().eq('id', b.dataset.poDel)); preorders();
  }));
  app.querySelectorAll('[data-po-pick]').forEach((b) => (b.onclick = async () => {
    const o = find(b.dataset.poPick);
    if (!confirm(`${o.customer} รับของแล้ว?\nยอด ${pieces(o)} ชิ้น จะบวกเข้าบันทึกวันที่ ${dateLabel(o.pickup_date)} ทั้งช่องทำและขาย`)) return;
    // กันกดซ้ำ: เปลี่ยนสถานะเฉพาะถ้ายังไม่เคยบันทึก
    const upd = await q(db.from('preorders').update({ status: 'picked', paid: true, logged: true }).eq('id', o.id).eq('logged', false).select());
    if (!upd.length) { toast('ออเดอร์นี้บันทึกไปแล้ว'); return preorders(); }
    const existing = await q(db.from('daily_log').select('*').eq('log_date', o.pickup_date));
    const ex = Object.fromEntries(existing.map((l) => [l.filling_id, l]));
    const rows = o.preorder_items.map((i) => ({ log_date: o.pickup_date, filling_id: i.filling_id,
      made: (ex[i.filling_id]?.made || 0) + i.qty, sold: (ex[i.filling_id]?.sold || 0) + i.qty, special_price: ex[i.filling_id]?.special_price ?? null }));
    await q(db.from('daily_log').upsert(rows, { onConflict: 'log_date,filling_id' }));
    toast('บันทึกยอดขายแล้ว'); preorders();
  }));
}
