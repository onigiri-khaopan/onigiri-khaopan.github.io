// หน้าสต็อกแบบเกมร้านค้า มีน้องแมวเป็นผู้จัดการร้าน
// renderStockGame(el, data) — data มาจาก Supabase (ดู stock() ใน app.js)

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v, d = 0) => (v == null || v === '' || isNaN(v)) ? '-' : Number(v).toLocaleString('th-TH', { minimumFractionDigits: d, maximumFractionDigits: d });
const CART_KEY = 'khaopan-cart';
const FULL_DAYS = 14; // หลอดเต็มเมื่อของพอใช้ 14 วัน และตะกร้าแนะนำให้ซื้อพอ 14 วัน
const WARN_DAYS = 7;

const CAT = (m) => `img/cat/cat-${m}.webp`;
const CAT_IDLE = [
  ['roger', 'รับทราบ! ผู้จัดการพร้อมทำงานแล้ว'],
  ['love', 'วันนี้ก็ปั้นข้าวให้อร่อยนะ'],
  ['look', 'มองไร? ไปเช็กของในตู้เย็นสิ'],
  ['mmm', 'อืมมม~ ข้าวปั้นวันนี้น่ากินจัง'],
  ['cool', 'ร้านนี้มีผู้จัดการเท่ที่สุดในย่าน'],
  ['peek', 'แอบดูอยู่นะ ว่าวันนี้ขายได้กี่ลูก'],
  ['lazy', 'ขี้เกียจจัง แต่สต็อกต้องไม่ขาดนะ'],
];

function icon(name) {
  const rules = [[/ข้าว(?!.*น้ำ)/, '🍚'], [/ปู/, '🦀'], [/สาหร่าย/, '🟩'], [/เทอริยากิ/, '🥢'], [/ศรีราชา|พริก/, '🌶️'], [/มายอง/, '🥚'],
    [/ไข่กุ้ง|ไข่ปลา/, '🍤'], [/ไก่/, '🍗'], [/ทูน่า|ปลา/, '🐟'], [/น้ำปรุง|น้ำส้ม/, '🍶'], [/ถุงมือ/, '🧤'], [/ถุง/, '🛍️'], [/สติ๊กเกอร์|สติกเกอร์/, '🏷️'], [/บรรจุ|กล่อง/, '📦']];
  for (const [re, e] of rules) if (re.test(name)) return e;
  return '🧺';
}
function fillIcon(name) {
  return /ปู/.test(name) ? '🦀' : /กุ้ง|ไข่/.test(name) ? '🍤' : /ไก่/.test(name) ? '🍗' : /ทูน่า|ปลา/.test(name) ? '🐟' : '🍙';
}

const loadCart = () => { try { return new Set(JSON.parse(localStorage.getItem(CART_KEY) || '[]')); } catch { return new Set(); } };
const saveCart = (c) => localStorage.setItem(CART_KEY, JSON.stringify([...c]));

// ---- ภารกิจวันนี้ / เลเวลร้าน (ใช้ทั้งหน้าภาพรวมและหน้าสต็อก) ----
function stockLevel(s, buffer) {
  if (s.balance < 0) return 'neg';
  if (!(s.avg_per_day > 0)) return 'idle';
  if (s.balance <= s.reorder_point) return 'red';
  return s.days_left < Math.max(WARN_DAYS, buffer) ? 'yellow' : 'green';
}
export function questData({ rows, logs, set, monthProfit, today }) {
  const buffer = set.stock_buffer_days || 7;
  const lvls = rows.map((s) => stockLevel(s, buffer));
  const negN = lvls.filter((l) => l === 'neg').length, redN = lvls.filter((l) => l === 'red').length;
  const todayLogs = logs.filter((l) => l.log_date === today);
  const madeToday = todayLogs.reduce((a, l) => a + (l.made || 0), 0);
  const soldToday = todayLogs.reduce((a, l) => a + (l.sold || 0), 0);
  const dailyTarget = Math.max(1, Math.ceil((set.target_per_month || 500) / 30));
  const quests = [
    { t: `ปั้นวันนี้ให้ได้ ${dailyTarget} ลูก`, done: madeToday >= dailyTarget, p: `${madeToday}/${dailyTarget}` },
    { t: 'ขายหมดเกลี้ยง ของเสีย 0 ชิ้น', done: madeToday > 0 && soldToday >= madeToday, p: madeToday ? `เสีย ${Math.max(0, madeToday - soldToday)}` : 'ยังไม่ได้บันทึก' },
    { t: 'ไม่มีของติดลบในสต็อก', done: negN === 0, p: negN ? `${negN} อย่าง` : '' },
    { t: 'ไม่มีของใกล้หมด (การ์ดแดง)', done: negN + redN === 0, p: negN + redN ? `${negN + redN} อย่าง` : '' },
  ];
  const stars = quests.filter((q) => q.done).length;
  const totalSold = logs.reduce((a, l) => a + (l.sold || 0), 0);
  const goal = set.profit_goal_per_month || 20000;
  return { quests, stars, totalSold, lv: Math.floor(totalSold / 100) + 1, xp: totalSold % 100, goal, monthProfit, goalPct: Math.max(0, Math.min(100, (monthProfit / goal) * 100)) };
}
export function questHTML(input) {
  const { quests, stars, totalSold, lv, xp, goal, monthProfit, goalPct } = questData(input);
  return `<div class="sg"><div class="sg-quest">
      <div class="sg-level">
        <div class="sg-lv">Lv.${lv}</div>
        <div style="flex:1">
          <div class="row spread small"><span>เลเวลร้าน (ขายรวม ${num(totalSold)} ลูก)</span><span>${xp}/100 XP</span></div>
          <div class="sg-xp"><span style="width:${xp}%"></span></div>
          <div class="row spread small" style="margin-top:8px"><span>💰 เป้ากำไรเดือนนี้</span><span>${num(monthProfit)} / ${num(goal)} ฿</span></div>
          <div class="sg-xp gold"><span style="width:${goalPct}%"></span></div>
        </div>
      </div>
      <div class="sg-quest-head"><b>ภารกิจวันนี้</b><span class="sg-stars">${'★'.repeat(stars)}<span class="off">${'★'.repeat(quests.length - stars)}</span></span></div>
      ${quests.map((q) => `<div class="sg-q ${q.done ? 'done' : ''}"><span class="sg-check">${q.done ? '✓' : ''}</span><span style="flex:1">${esc(q.t)}</span><span class="muted small">${esc(q.p)}</span></div>`).join('')}
    </div></div>`;
}

export function renderStockGame(el, data) {
  const { rows, ings, fills, recipe, logs, set, monthProfit, today } = data;
  const buffer = set.stock_buffer_days || 7;
  const ingById = Object.fromEntries(ings.map((i) => [i.ingredient_id ?? i.id, i]));

  // ---- สถานะของแต่ละอย่าง ----
  const items = rows.map((s) => {
    const used = s.avg_per_day > 0;
    const level = stockLevel(s, buffer);
    const pct = s.balance <= 0 ? 0 : !used ? 100 : Math.max(4, Math.min(100, (s.days_left / FULL_DAYS) * 100));
    return { ...s, used, level, pct, ing: ingById[s.ingredient_id] || {} };
  });
  const rank = { neg: 0, red: 1, yellow: 2, green: 3, idle: 4 };
  items.sort((a, b) => rank[a.level] - rank[b.level] || (a.days_left ?? 1e9) - (b.days_left ?? 1e9));
  const byId = Object.fromEntries(items.map((i) => [i.ingredient_id, i]));

  // ---- ปั้นได้อีกกี่ลูก ----
  const active = fills.filter((f) => f.active);
  const perFill = active.map((f) => {
    const rs = recipe.filter((r) => r.filling_id === f.id && r.qty_per_piece > 0 && byId[r.ingredient_id]);
    let best = Infinity, limit = null;
    for (const r of rs) { const n = Math.floor(Math.max(0, byId[r.ingredient_id].balance) / r.qty_per_piece); if (n < best) { best = n; limit = byId[r.ingredient_id]; } }
    return { ...f, n: rs.length ? best : 0, limit };
  });
  const sharedIds = active.length ? [...new Set(recipe.map((r) => r.ingredient_id))].filter((id) => byId[id] && active.every((f) => recipe.some((r) => r.filling_id === f.id && r.ingredient_id === id && r.qty_per_piece > 0))) : [];
  let shared = Infinity, sharedLimit = null;
  for (const id of sharedIds) {
    const q = Math.max(...recipe.filter((r) => r.ingredient_id === id).map((r) => r.qty_per_piece));
    const n = Math.floor(Math.max(0, byId[id].balance) / q);
    if (n < shared) { shared = n; sharedLimit = byId[id]; }
  }
  const sumFill = perFill.reduce((a, f) => a + f.n, 0);
  const total = Math.min(shared, sumFill);
  const firstOut = perFill.filter((f) => f.n === 0);

  const negs = items.filter((i) => i.level === 'neg');
  const reds = items.filter((i) => i.level === 'red');
  const yellows = items.filter((i) => i.level === 'yellow');
  const { quests, stars } = questData({ rows, logs, set, monthProfit, today });

  // ---- บทพูดของผู้จัดการ ----
  const lines = [];
  for (const i of negs) lines.push({ m: 'hungry', t: `${i.name}ติดลบ ${num(Math.abs(i.balance), 0)} ${i.unit} แล้วเมี้ยว! มีบิลซื้อที่ยังไม่ได้บันทึกหรือเปล่า`, act: ['#purchases', 'ไปบันทึกซื้อเข้า'] });
  for (const i of reds) lines.push({ m: 'sigh', t: `เห้อ… ${i.name}เหลือพออีกแค่ ${num(i.days_left, 0)} วันเอง ไปซื้อด่วนเลย`, cart: i.ingredient_id });
  for (const i of yellows) lines.push({ m: 'bored', t: `${i.name}เหลือพอ ${num(i.days_left, 0)} วันแล้วนะ เตรียมใส่ตะกร้าไว้ได้เลย`, cart: i.ingredient_id });
  if (stars === quests.length) lines.push({ m: 'thanks', t: 'ภารกิจวันนี้ครบทุกข้อ ขอบคุณที่ดูแลร้านนะ ♥' });
  if (!negs.length && !reds.length && !yellows.length) lines.push({ m: 'king', t: 'ของครบทุกอย่าง ร้านนี้ไม่มีอะไรต้องห่วง เพราะมีผู้จัดการเก่ง' });
  if (firstOut.length && !negs.length) lines.push({ m: 'huh', t: `ไส้${firstOut.map((f) => f.name).join(', ')}ปั้นไม่ได้แล้วนะ ของหมด` });
  lines.push(...CAT_IDLE.map(([m, t]) => ({ m, t })));
  let lineIdx = 0;
  const urgent = lines.length - CAT_IDLE.length;

  let cart = loadCart();
  for (const id of [...cart]) if (!byId[id]) cart.delete(id);

  const suggest = (i) => {
    const pq = Number(i.ing.pack_qty) || 1;
    const need = i.used ? i.avg_per_day * FULL_DAYS - Math.max(0, i.balance) : pq;
    const packs = Math.max(1, Math.ceil(need / pq));
    return { packs, pq, cost: packs * (Number(i.ing.pack_price) || 0), shop: i.ing.shop || '' };
  };

  const card = (i) => {
    const tag = { neg: 'ติดลบ!', red: 'ใกล้หมด', yellow: 'เริ่มน้อย', green: 'เต็มพลัง', idle: 'ยังไม่ใช้' }[i.level];
    const days = i.level === 'neg' ? `ขาด ${num(Math.abs(i.balance), 0)} ${esc(i.unit)}` : !i.used ? `มี ${num(i.balance, 0)} ${esc(i.unit)}` : `พอ ${num(i.days_left, i.days_left < 10 ? 1 : 0)} วัน`;
    const inCart = cart.has(i.ingredient_id);
    return `<div class="sg-item lv-${i.level}">
      <div class="sg-item-top"><span class="sg-emoji">${icon(i.name)}</span><span class="sg-tag">${tag}</span></div>
      <div class="sg-name">${esc(i.name)}</div>
      <div class="sg-hp"><span style="width:${i.pct}%"></span></div>
      <div class="sg-days">${days}</div>
      <div class="sg-left muted small">เหลือ ${num(i.balance, 0)} ${esc(i.unit)}${i.used ? ` • ใช้วันละ ${num(i.avg_per_day, i.avg_per_day < 10 ? 1 : 0)}` : ''}</div>
      <button class="sg-add ${inCart ? 'in' : ''}" data-cart="${i.ingredient_id}">${inCart ? '✓ อยู่ในตะกร้า' : '🧺 ใส่ตะกร้า'}</button>
    </div>`;
  };

  const cartHTML = () => {
    const list = items.filter((i) => cart.has(i.ingredient_id));
    if (!list.length) return '<p class="muted small" style="margin:0">ยังไม่มีของในตะกร้า กด "ใส่ตะกร้า" ที่การ์ดของที่จะซื้อ</p>';
    let sum = 0;
    const rowsH = list.map((i) => {
      const s = suggest(i); sum += s.cost;
      return `<div class="sg-cart-row"><span class="sg-emoji sm">${icon(i.name)}</span><div style="flex:1;min-width:0"><b>${esc(i.name)}</b> × ${s.packs} แพ็ก <span class="muted small">(แพ็กละ ${num(s.pq)} ${esc(i.unit)})</span>${s.shop ? `<div class="muted small sg-shop">${esc(s.shop)}</div>` : ''}</div><b>${num(s.cost)} ฿</b><button class="link" data-uncart="${i.ingredient_id}" aria-label="เอาออก">✕</button></div>`;
    }).join('');
    return `${rowsH}<div class="sg-cart-total"><span>รวมประมาณ</span><b>${num(sum)} บาท</b></div>
      <p class="muted small" style="margin:4px 0 10px">จำนวนแพ็กคิดให้พอใช้ ${FULL_DAYS} วัน ราคาจากหน้าตั้งค่า</p>
      <div class="row"><button class="primary" id="sg-copy">📋 คัดลอกรายการซื้อ</button><button id="sg-clear">ล้างตะกร้า</button></div>`;
  };

  el.innerHTML = `
  <div class="sg">
    <div class="sg-manager">
      <button class="sg-cat" id="sg-cat" aria-label="คุยกับผู้จัดการ"><img id="sg-cat-img" src="${CAT(lines[0].m)}" alt="น้องแมวผู้จัดการร้าน"></button>
      <div class="sg-bubble-wrap">
        <div class="sg-role">🐾 ผู้จัดการร้าน</div>
        <div class="sg-bubble"><div id="sg-say"></div><div class="sg-say-act" id="sg-act"></div></div>
        <div class="muted small sg-hint">${urgent > 1 ? `มีเรื่องจะบอก ${urgent} เรื่อง • ` : ''}แตะที่แมวเพื่อฟังต่อ</div>
      </div>
    </div>

    <div class="sg-hero">
      <div class="sg-hero-main">
        <div class="sg-hero-label">ของที่มีตอนนี้ปั้นได้อีก</div>
        <div class="sg-hero-num">${num(total)} <span>ลูก</span></div>
        <div class="sg-hero-sub">${sharedLimit && shared <= sumFill ? `${icon(sharedLimit.name)} ${esc(sharedLimit.name)}จะหมดก่อน` : ''}${firstOut.length ? ` • ไส้${esc(firstOut.map((f) => f.name).join(', '))}ปั้นไม่ได้` : ''}</div>
      </div>
      <div class="sg-coins">${perFill.map((f) => `<div class="sg-coin ${f.n === 0 ? 'zero' : ''}" title="${f.limit ? 'ติดที่ ' + esc(f.limit.name) : ''}"><span class="sg-emoji sm">${fillIcon(f.name)}</span><div><div class="small">${esc(f.name)}</div><b>${num(Math.min(f.n, shared))}</b></div></div>`).join('')}</div>
    </div>

    <a class="sg-quest-link" href="#dashboard">⭐ ภารกิจวันนี้ ${stars}/${quests.length} ดาว • ดูเลเวลร้านที่หน้าภาพรวม →</a>

    <div class="row spread" style="margin:22px 0 10px"><h2 style="margin:0">🏪 ชั้นวางวัตถุดิบ</h2><span class="muted small">เรียงจากของที่ต้องรีบซื้อ</span></div>
    <div class="sg-shelf">${items.map(card).join('')}</div>

    <div class="sg-cart card" id="sg-cart"><h2>🧺 ตะกร้าเติมของ</h2><div id="sg-cart-body">${cartHTML()}</div></div>

    <details class="sg-detail"><summary>📊 ดูแบบละเอียด (ตารางตัวเลข)</summary><div id="sg-table"></div></details>

    <button class="sg-fab" id="sg-fab" ${cart.size ? '' : 'hidden'}>🧺 <span id="sg-fab-n">${cart.size}</span></button>
  </div>`;

  // ---- การโต้ตอบ ----
  const say = (line) => {
    const img = el.querySelector('#sg-cat-img');
    img.src = CAT(line.m); img.classList.remove('pop'); void img.offsetWidth; img.classList.add('pop');
    el.querySelector('#sg-say').textContent = line.t;
    const act = el.querySelector('#sg-act');
    act.innerHTML = line.act ? `<a href="${line.act[0]}" class="sg-say-btn">${esc(line.act[1])} →</a>`
      : line.cart ? `<button class="sg-say-btn" data-cart="${line.cart}">${cart.has(line.cart) ? '✓ อยู่ในตะกร้าแล้ว' : '🧺 ใส่ตะกร้าเลย'}</button>` : '';
  };
  say(lines[0]);
  el.querySelector('#sg-cat').onclick = () => { lineIdx = (lineIdx + 1) % lines.length; say(lines[lineIdx]); };

  const refreshCart = () => {
    saveCart(cart);
    el.querySelector('#sg-cart-body').innerHTML = cartHTML();
    el.querySelectorAll('.sg-add').forEach((b) => { const on = cart.has(Number(b.dataset.cart)); b.classList.toggle('in', on); b.textContent = on ? '✓ อยู่ในตะกร้า' : '🧺 ใส่ตะกร้า'; });
    const fab = el.querySelector('#sg-fab'); fab.hidden = !cart.size; el.querySelector('#sg-fab-n').textContent = cart.size;
  };
  el.addEventListener('click', async (e) => {
    const add = e.target.closest('[data-cart]');
    if (add) {
      const id = Number(add.dataset.cart);
      if (cart.has(id)) cart.delete(id); else { cart.add(id); say({ m: 'roger', t: `รับทราบ! ใส่${byId[id].name}ลงตะกร้าแล้ว` }); }
      refreshCart(); return;
    }
    const rm = e.target.closest('[data-uncart]');
    if (rm) { cart.delete(Number(rm.dataset.uncart)); refreshCart(); return; }
    if (e.target.id === 'sg-clear') { cart.clear(); refreshCart(); return; }
    if (e.target.id === 'sg-fab') { el.querySelector('#sg-cart').scrollIntoView({ behavior: 'smooth' }); return; }
    if (e.target.id === 'sg-copy') {
      const list = items.filter((i) => cart.has(i.ingredient_id));
      let sum = 0;
      const txt = ['🧺 รายการซื้อของ ข้าวปั้น', ...list.map((i) => { const s = suggest(i); sum += s.cost; return `- ${i.name} × ${s.packs} แพ็ก (~${num(s.cost)} บาท)${s.shop ? ' @ ' + s.shop : ''}`; }), `รวมประมาณ ${num(sum)} บาท`].join('\n');
      try { await navigator.clipboard.writeText(txt); say({ m: 'ok', t: 'คัดลอกรายการแล้ว เอาไปวางใน LINE ได้เลย' }); }
      catch { say({ m: 'huh', t: 'คัดลอกไม่ได้ ลองกดค้างที่รายการแล้วคัดลอกเองนะ' }); }
    }
  });
  return el.querySelector('#sg-table');
}
