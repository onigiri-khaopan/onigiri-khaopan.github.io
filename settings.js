// หน้าตั้งค่าแบบเกม: 3 แท็บ (ร้าน / วัตถุดิบ / ไส้และสูตร) มีน้องแมวผู้จัดการร้าน
import { icon as baseIcon, CAT } from './stock-game.js?v=6';
import { weighted } from './cost.js?v=2';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v, d = 0) => (v == null || v === '' || isNaN(v)) ? '-' : Number(v).toLocaleString('th-TH', { minimumFractionDigits: d, maximumFractionDigits: d });
const smart = (v) => { const n = Number(v); if (!isFinite(n)) return '-'; const a = Math.abs(n); return num(n, a === 0 || n % 1 === 0 ? 0 : a < 0.1 ? 4 : a < 10 ? 2 : 1); };
const fillIcon = (name) => (/ปู/.test(name) ? '🦀' : /กุ้ง|ไข่/.test(name) ? '🍤' : /ไก่/.test(name) ? '🍗' : /ทูน่า|ปลา/.test(name) ? '🐟' : '🍙');
const icon = (name) => (/น้ำปรุง|น้ำส้ม/.test(name) ? '🍶' : baseIcon(name));
const r2 = (v) => (v == null ? '' : +Number(v).toFixed(2));
const val = (v) => (v == null ? '' : +Number(v).toFixed(4));

// การตั้งค่าร้าน จัดเป็นหมวด (key ที่ไม่อยู่ในนี้จะไปอยู่หมวด "อื่นๆ")
const GROUPS = [
  ['💸 ค่าใช้จ่ายประจำเดือน', [['rent_per_month', 'ค่าเช่า', 'บาท/เดือน'], ['other_fixed_cost', 'ค่าแรงและค่าใช้จ่ายคงที่อื่น', 'บาท/เดือน']]],
  ['🎯 เป้าหมาย', [['target_per_month', 'ยอดขายเป้าหมาย', 'ลูก/เดือน'], ['profit_goal_per_month', 'เป้ากำไร', 'บาท/เดือน', 20000, 'เป้ากำไรต่อเดือน (บาท)'], ['open_days_per_month', 'เปิดร้าน', 'วัน/เดือน', 30, 'เปิดร้านเดือนละกี่วัน'], ['plan_pieces_per_day', 'คิดค่าเช่าต่อลูกจากขาย', 'ลูก/วัน', 33, 'คิดค่าเช่าต่อลูกจากขายวันละกี่ลูก']]],
  ['🏷️ ของที่ใช้กับทุกลูก', [['sticker_per_piece', 'สติ๊กเกอร์ต่อ 1 ลูก', 'ดวง', 1, 'สติ๊กเกอร์ต่อ 1 ลูก (ดวง)'], ['bag_packs_per_month', 'ถุงใช้เดือนละ', 'แพ็ก', 1, 'ถุงใช้เดือนละกี่แพ็ก']]],
  ['📦 สต็อกและการหุงข้าว', [['stock_buffer_days', 'อยากมีของเผื่อ', 'วัน'], ['rice_g_per_piece', 'ข้าวสุกต่อ 1 ลูก', 'กรัม'], ['rice_g_per_cup', 'ข้าว 1 แก้วที่ใช้ตวง', 'กรัม', 175, 'ข้าว 1 แก้วหนักกี่กรัม ใช้แปลงช่องข้าวที่หุงในหน้าบันทึกรายวัน']]],
  ['🧾 พรีออเดอร์', [['max_pieces_per_day', 'รับออเดอร์สูงสุด', 'ลูก/วัน'], ['order_cutoff_hour', 'ปิดรับออเดอร์ของพรุ่งนี้หลัง', 'โมง (0-23)']]],
];

// ตั้งค่าราคาตามบิล มีสวิตช์ของตัวเองในแท็บวัตถุดิบ
const PRICE_KEYS = ['price_from_bill', 'price_jump_pct'];
const TH_M = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const dayLabel = (iso) => { const [, m, d] = iso.split('-').map(Number); return `${d} ${TH_M[m - 1]}`; };

const CAT_LINES = {
  shop: ['roger', 'ห้องตั้งค่าของร้าน แก้แล้วอย่าลืมกดบันทึกนะเมี้ยว'],
  ing: ['look', 'ลงบิลใน Add Stock แล้ว ต้นทุนจะเปลี่ยนตามบิลล่าสุดให้เองเมี้ยว'],
  fill: ['mmm', 'สูตรไหนกำไรดี ดูได้ที่นี่เลย อืมมม~'],
};

let tab = 'shop';
let openRecipe = new Set();
export const openTab = (t) => { tab = t; };

/**
 * data: { setRows, ings, fills (fillings), costs (filling_cost), recipe (recipe_items) }
 *       prices (ingredient_price แยกตาม id), mix (ยอดขายต่อไส้ 7 วันล่าสุด)
 * api:  { savePurchase(id, row), saveSettings(rows), deleteIngredient(ing), saveIngredient(id|'new', row, sort), deleteFilling(f),
 *         saveFillings({ fills: [{id,name,sell_price,active}], newFill, upserts, deletes }), toast, reload }
 */
export function renderSettings(el, data, api) {
  // วาดลงกล่องใหม่ทุกครั้ง ไม่ให้ตัวดักการกดของหน้าเก่าค้างอยู่
  { const box = document.createElement('div'); el.replaceChildren(box); el = box; }
  const { setRows, ings, fills, costs, recipe, prices, mix } = data;
  const setVal = Object.fromEntries(setRows.map((s) => [s.key, s]));
  const costById = Object.fromEntries(costs.map((c) => [c.filling_id, c]));
  const ingById = Object.fromEntries(ings.map((i) => [i.id, i]));
  const rq = (f, i) => recipe.find((r) => r.filling_id === f && r.ingredient_id === i)?.qty_per_piece;
  const known = new Set(GROUPS.flatMap(([, fs]) => fs.map((f) => f[0])));
  const extra = setRows.filter((s) => !known.has(s.key) && !PRICE_KEYS.includes(s.key));
  const autoPrice = Number(setVal.price_from_bill?.value ?? 1) > 0, jumpPct = Number(setVal.price_jump_pct?.value ?? 50);
  const jumps = ings.filter((i) => prices[i.id]?.jump);

  const field = ([key, label, unit, def]) => {
    const v = setVal[key]?.value ?? def ?? '';
    return `<div class="st-fl"><span>${esc(label)}${!setVal[key] && def != null ? ' <span class="st-new">ใหม่</span>' : ''}</span>
      <label class="st-inp"><input type="number" step="any" inputmode="decimal" data-set="${esc(key)}" value="${esc(v === '' ? '' : Number(v))}"><i>${esc(unit)}</i></label></div>`;
  };
  const shopTab = () => `<div class="st-g2">
      ${GROUPS.map(([h, fs]) => `<div class="st-card"><h3>${h}</h3>${fs.map(field).join('')}</div>`).join('')}
      ${extra.length ? `<div class="st-card"><h3>⚙️ อื่นๆ</h3>${extra.map((s) => field([s.key, s.label || s.key, ''])).join('')}</div>` : ''}
    </div>
    <button class="st-save" id="st-save-set">💾 บันทึกการตั้งค่าร้าน</button>`;

  const ingCard = (i) => {
    const isNew = i.id === 'new';
    const up = i.pack_qty > 0 ? i.pack_price / i.pack_qty : null;
    return `<div class="st-card st-ing" data-ing="${i.id}" ${isNew ? 'hidden' : ''}>
      <div class="st-head"><span class="st-e">${isNew ? '🆕' : icon(i.name)}</span>
        <div class="st-names"><input class="st-title name" value="${esc(i.name)}" placeholder="ชื่อวัตถุดิบ"><input class="st-sub shop" value="${esc(i.shop ?? '')}" placeholder="ร้านที่ซื้อ"></div>
        ${isNew ? '' : `<button class="st-x" data-del-ing="${i.id}" title="ลบวัตถุดิบ">✕</button>`}</div>
      <div class="st-money">
        <label class="b"><span>แพ็กละ</span><span class="pair"><input type="number" step="any" inputmode="decimal" class="pack_qty" value="${val(i.pack_qty)}" placeholder="0"><input class="unit" value="${esc(i.unit ?? '')}" placeholder="หน่วย"></span></label>
        <label class="b"><span>ราคา/แพ็ก ฿</span><input type="number" step="any" inputmode="decimal" class="pack_price" value="${val(i.pack_price)}" placeholder="0"></label>
        <div class="g"><span>ต่อหน่วย</span><b class="uprice">${up == null ? '-' : smart(up) + ' ฿'}</b></div>
      </div>
      ${prices[i.id]?.from_bill ? `<div class="st-src">🧾 ต้นทุนใช้ราคาบิล ${smart(prices[i.id].unit_price)} ฿/${esc(i.unit)} แทนราคานี้</div>` : ''}
      <details class="st-more"><summary>ตั้งค่าเพิ่มเติม</summary>
        <div class="st-fl"><span>ยอดยกมา</span><label class="st-inp"><input type="number" step="any" class="opening_stock" value="${val(i.opening_stock)}"><i class="u">${esc(i.unit ?? '')}</i></label></div>
        <div class="st-fl"><span>รอส่งของ</span><label class="st-inp"><input type="number" step="any" class="lead_days" value="${val(i.lead_days)}"><i>วัน</i></label></div>
        <div class="st-fl"><span>สำรองเผื่อ</span><label class="st-inp"><input type="number" step="any" class="safety_days" value="${val(i.safety_days)}"><i>วัน</i></label></div>
        <div class="st-fl"><span title="ถ้าใส่ วันที่กรอกข้าวที่หุงจะคิดการใช้จากข้าว แทนสูตรต่อชิ้น">ใช้ต่อข้าวสุก 1 กก.</span><label class="st-inp"><input type="number" step="any" class="per_kg_rice" value="${val(i.per_kg_rice)}" placeholder="-"><i class="u">${esc(i.unit ?? '')}</i></label></div>
      </details>
      <button type="button" class="st-csave" hidden>💾 บันทึก</button>
    </div>`;
  };
  const blankIng = { id: 'new', name: '', shop: '', unit: '', pack_qty: null, pack_price: null, opening_stock: null, lead_days: null, safety_days: null, per_kg_rice: null };
  // ราคาตามบิลล่าสุด: ถามก่อนเมื่อราคากระโดด แล้วแสดงราคาบิลก่อน → บิลล่าสุดของทุกอย่าง
  const warnCard = (i) => {
    const p = prices[i.id], x = p.bill_price / p.prev_price;
    return `<div class="pb-warn" data-jump="${p.bill_id}"><b>${icon(i.name)} ${esc(i.name)}${x > 1 ? 'แพงขึ้น' : 'ถูกลง'} ${num(Math.abs(x - 1) * 100)}% ใช่ไหม?</b>
      <div class="ct-scroll"><table class="ct-tb"><tr><th>บิล</th><th>จำนวน</th><th>ราคา</th><th>ต่อ 1 ${esc(i.unit)}</th></tr>
        <tr><td>${dayLabel(p.prev_date)}</td><td>${num(p.prev_qty)}</td><td>${num(p.prev_total)} ฿</td><td>${smart(p.prev_price)} ฿</td></tr>
        <tr><td><b>${dayLabel(p.bill_date)}</b></td><td><b>${num(p.bill_qty)}</b></td><td>${num(p.bill_total)} ฿</td><td class="neg"><b>${smart(p.bill_price)} ฿</b></td></tr></table></div>
      <div class="pb-act"><label>จำนวน (${esc(i.unit)})<input type="number" step="any" min="0" inputmode="decimal" class="jq" value="${val(p.bill_qty)}"></label><label>ราคารวม ฿<input type="number" step="any" min="0" inputmode="decimal" class="jp" value="${val(p.bill_total)}"></label>
        <button type="button" class="ok" data-fix>✏️ แก้บิลตามนี้</button><button type="button" data-ok>ราคานี้ถูกแล้ว ใช้เลย</button></div>
      <div class="muted small" style="margin-top:8px">ระหว่างรอคำตอบ เว็บยังคิดต้นทุนที่ ${smart(p.prev_price)} ฿ ตามบิลก่อน</div></div>`;
  };
  const billRow = (i) => {
    const p = prices[i.id], size = Number(i.pack_qty) > 1 ? Number(i.pack_qty) : Number(p.bill_qty);
    const now = p.unit_price * size, was = p.prev_price != null && !p.jump ? p.prev_price * size : null;
    const pct = was ? Math.round((now / was - 1) * 100) : 0;
    const money = (v) => num(v, Math.abs(v - Math.round(v)) < 0.005 ? 0 : 2);
    return `<div class="pb-row"><span class="e">${icon(i.name)}</span><span><b>${esc(i.name)}</b><small>${p.jump ? 'รอเช็กบิล ' : 'บิล '}${dayLabel(p.bill_date)}</small></span>
      <span class="p">${was != null && pct ? `<s>${money(was)}</s> → ` : ''}${money(now)} ฿<small>${num(size)} ${esc(i.unit)}</small></span>
      <span class="pb-ch ${pct < 0 ? 'dn' : pct > 0 ? 'up' : ''}">${p.jump ? 'ใช้ราคาบิลก่อน' : was == null ? 'บิลแรก' : pct < 0 ? `▼ ถูกลง ${-pct}%` : pct > 0 ? `▲ แพงขึ้น ${pct}%` : 'เท่าเดิม'}</span></div>`;
  };
  const billBlock = () => {
    const billed = ings.filter((i) => prices[i.id]?.from_bill);
    const live = costs.filter((c) => c.active);
    const setCost = live.map((c) => ({ filling_id: c.filling_id, v: recipe.filter((r) => r.filling_id === c.filling_id).reduce((t, r) => t + r.qty_per_piece * Number(prices[r.ingredient_id]?.set_price || 0), 0) }));
    const was = weighted(setCost, mix, 'v'), now = weighted(live, mix, 'cost_per_piece');
    return `${jumps.map(warnCard).join('')}
      ${autoPrice && billed.length ? `<section class="db-sec s-money"><h2>🧾 ราคาตามบิลล่าสุด <small>บิลก่อน → บิลล่าสุด</small></h2><div class="db-body" style="gap:0">${billed.map(billRow).join('')}</div></section>
      <div class="db-box k main" style="margin-bottom:16px"><span class="l">ค่าวัตถุดิบเฉลี่ยต่อลูก</span><b>${num(now, 2)} ฿</b><span class="s">ถ้าใช้ราคาที่ตั้งเองจะเป็น ${num(was, 2)} ฿</span></div>` : ''}
      <div class="st-card" style="margin-bottom:16px"><h3>⚙️ วิธีเปลี่ยนราคา</h3>
        <div class="st-fl"><span>ใช้ราคาจากบิลล่าสุดเอง ทุกครั้งที่ลงบิล</span><label class="st-sw"><input type="checkbox" data-pk="price_from_bill" ${autoPrice ? 'checked' : ''}><i></i></label></div>
        <div class="st-fl"><span>ถ้าราคาต่างจากบิลก่อนเกิน ${num(jumpPct || 50)}% ให้ถามก่อนใช้</span><label class="st-sw"><input type="checkbox" data-pk="price_jump_pct" ${jumpPct > 0 ? 'checked' : ''}><i></i></label></div></div>`;
  };
  const ingTab = () => `${billBlock()}<p class="muted small">แตะที่ตัวเลขหรือชื่อเพื่อแก้ แล้วกดบันทึกด้านล่าง • ราคาแพ็กในการ์ดใช้คิดต้นทุนเฉพาะของที่ยังไม่มีบิล หรือตอนปิดการใช้ราคาตามบิล</p>
    <div class="st-g3">${ings.map(ingCard).join('')}${ingCard(blankIng)}<button class="st-add" id="st-add-ing">＋ เพิ่มวัตถุดิบ</button></div>
    <button class="st-save" id="st-save-ing">💾 บันทึกวัตถุดิบ <span id="st-dirty-ing"></span></button>`;

  const fillCard = (f) => {
    const isNew = f.id === 'new';
    const c = costById[f.id];
    const items = isNew ? [] : ings.filter((i) => rq(f.id, i.id) != null);
    const open = isNew || openRecipe.has(f.id);
    return `<div class="st-card st-fill ${f.active === false ? 'off' : ''}" data-fill="${f.id}" ${isNew ? 'hidden' : ''}>
      <div class="st-head"><span class="st-e">${isNew ? '🆕' : fillIcon(f.name)}</span>
        <div class="st-names"><input class="st-title fname" value="${esc(f.name)}" placeholder="ชื่อไส้"></div>
        ${isNew ? '' : `<label class="st-sw" title="ไส้ที่ปิดจะไม่แสดงในหน้าบันทึก"><span class="small">ขายอยู่</span><input type="checkbox" class="factive" ${f.active ? 'checked' : ''}><i></i></label>
        <button class="st-x" data-del-fill="${f.id}" title="ลบไส้">✕</button>`}</div>
      <div class="st-money">
        <label class="b"><span>ราคาขาย ฿</span><input type="number" step="any" inputmode="decimal" class="fprice" value="${val(f.sell_price ?? 25)}"></label>
        <div class="r"><span>ค่าวัตถุดิบ</span><b class="fcost">${c ? smart(c.cost_per_piece) : '0'} ฿</b></div>
        <div class="g"><span>เหลือ/ลูก</span><b class="fmargin">${c ? (c.margin_per_piece >= 0 ? '+' : '') + smart(c.margin_per_piece) : '-'}</b></div>
      </div>
      <div class="small"><b>สูตรต่อ 1 ลูก</b></div>
      <div class="st-chips">${items.length ? items.map((i) => `<span class="st-chip">${icon(i.name)} ${esc(i.name)} ${smart(rq(f.id, i.id))} ${esc(i.unit)}</span>`).join('') : '<span class="muted small">ยังไม่มีวัตถุดิบในสูตร</span>'}</div>
      <details class="st-more st-recipe" ${open ? 'open' : ''}><summary>✎ แก้สูตร</summary>
        <div class="st-rgrid">
          <span class="h">วัตถุดิบ</span><span class="h num">ต่อ 1 ลูก</span><span class="h">หน่วย</span><span></span>
          ${ings.map((i) => { const q = isNew ? null : rq(f.id, i.id); return `<div class="st-rrow" data-row="${i.id}" ${q == null ? 'hidden' : ''}>
            <span class="nm">${icon(i.name)} ${esc(i.name)}</span>
            <input type="number" step="any" inputmode="decimal" data-r="${i.id}" value="${r2(q)}" placeholder="0">
            <span class="un">${esc(i.unit)}</span>
            <button type="button" class="st-x" data-rm="${i.id}" title="เอาออกจากสูตร">✕</button></div>`; }).join('')}
        </div>
        <div class="st-addr"><span class="muted small">＋ เพิ่มเข้าสูตร:</span>
          ${ings.map((i) => `<button type="button" class="st-chip add" data-addr="${i.id}" ${!isNew && rq(f.id, i.id) != null ? 'hidden' : ''}>${icon(i.name)} ${esc(i.name)}</button>`).join('')}</div>
      </details>
      <button type="button" class="st-csave" hidden>💾 บันทึก</button>
    </div>`;
  };
  const fillTab = () => `<p class="muted small">ในการ์ดหักเฉพาะค่าวัตถุดิบ ต้นทุนที่รวมสติ๊กเกอร์ ถุง และค่าเช่าดูได้ที่หน้าการเงิน • ไส้ที่ปิด "ขายอยู่" จะไม่แสดงในหน้าบันทึกรายวัน • ไส้หรือวัตถุดิบที่เคยมีประวัติขาย/ซื้อ จะถูกซ่อนแทนการลบ ตัวเลขย้อนหลังไม่เปลี่ยน</p>
    <div class="st-g3">${fills.map(fillCard).join('')}${fillCard({ id: 'new', name: '', sell_price: 25, active: true })}<button class="st-add" id="st-add-fill">＋ เพิ่มไส้ใหม่</button></div>
    <button class="st-save" id="st-save-fill">💾 บันทึกไส้และสูตร</button>`;

  const [mood, line] = tab === 'ing' && jumps.length ? ['look', `มี ${jumps.map((i) => i.name).join(' ')} ที่ราคาแปลกไป ช่วยดูก่อนนะเมี้ยว`] : CAT_LINES[tab];
  el.innerHTML = `<div class="sg st">
    <div class="sg-manager">
      <div class="sg-cat"><img src="${CAT(mood)}" alt="น้องแมวผู้จัดการร้าน"></div>
      <div class="sg-bubble-wrap"><div class="sg-role">🐾 ผู้จัดการร้าน</div><div class="sg-bubble">${esc(line)}</div></div>
    </div>
    <div class="st-tabs">
      <button data-tab="shop" class="${tab === 'shop' ? 'on' : ''}">🏠 ร้าน</button>
      <button data-tab="ing" class="${tab === 'ing' ? 'on' : ''}">🧺 วัตถุดิบ (${ings.length})</button>
      <button data-tab="fill" class="${tab === 'fill' ? 'on' : ''}">🍙 ไส้และสูตร (${fills.length})</button>
    </div>
    <div id="st-body">${tab === 'shop' ? shopTab() : tab === 'ing' ? ingTab() : fillTab()}</div>
  </div>`;

  const dirty = new Set();
  // การ์ดที่แก้แล้วจะมีปุ่มบันทึกของตัวเองโผล่ขึ้นมา (กดแล้วบันทึกทุกการ์ดที่แก้ไว้)
  el.addEventListener('input', (e) => { const c = e.target.closest('.st-card'); const b = c?.querySelector('.st-csave'); if (b) b.hidden = false; });
  el.addEventListener('change', (e) => { const c = e.target.closest('.st-card'); const b = c?.querySelector('.st-csave'); if (b) b.hidden = false; });
  el.addEventListener('click', (e) => { if (e.target.closest('.st-csave')) el.querySelector('#st-save-ing, #st-save-fill')?.click(); });
  const isDirty = () => dirty.size > 0;
  el.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => {
    if (b.dataset.tab === tab) return;
    if (isDirty() && !confirm('มีที่แก้ไว้แต่ยังไม่ได้บันทึก จะเปลี่ยนแท็บเลยไหม?')) return;
    tab = b.dataset.tab; openRecipe = new Set(); renderSettings(el.parentElement, data, api);
  }));

  // ---------- แท็บร้าน ----------
  if (tab === 'shop') {
    el.querySelectorAll('[data-set]').forEach((i) => (i.oninput = () => dirty.add(i.dataset.set)));
    el.querySelector('#st-save-set').onclick = async (ev) => {
      const b = ev.currentTarget; b.disabled = true;
      try {
        const labelOf = Object.fromEntries(GROUPS.flatMap(([, fs]) => fs.map((f) => [f[0], f[4]])));
        const rows = [...el.querySelectorAll('[data-set]')].map((i) => ({ key: i.dataset.set, value: Number(i.value) || 0, label: setVal[i.dataset.set]?.label ?? labelOf[i.dataset.set] ?? null }));
        const h = rows.find((r) => r.key === 'order_cutoff_hour');
        if (h && (h.value < 0 || h.value > 23)) return api.toast('เวลาปิดรับออเดอร์ต้องอยู่ระหว่าง 0-23', true);
        await api.saveSettings(rows); dirty.clear(); api.toast('บันทึกการตั้งค่าร้านแล้ว'); api.reload();
      } finally { b.disabled = false; }
    };
  }

  // ---------- แท็บวัตถุดิบ ----------
  if (tab === 'ing') {
    // สวิตช์และกล่องถามราคา บันทึกทันที (ถ้าแก้การ์ดค้างไว้ ให้บันทึกก่อน ไม่งั้นที่แก้จะหาย)
    const act = async (b, job, msg) => {
      if (isDirty()) { api.toast('กดบันทึกวัตถุดิบที่แก้ไว้ก่อน', true); return false; }
      b.disabled = true;
      try { await job(); api.toast(msg); api.reload(); return true; } finally { b.disabled = false; }
    };
    el.querySelectorAll('[data-pk]').forEach((c) => (c.onchange = async () => {
      const key = c.dataset.pk, value = c.checked ? (key === 'price_jump_pct' ? 50 : 1) : 0;
      if (!await act(c, () => api.saveSettings([{ key, value, label: setVal[key]?.label ?? null }]), 'บันทึกแล้ว')) c.checked = !c.checked;
    }));
    el.querySelectorAll('[data-jump]').forEach((w) => {
      const id = Number(w.dataset.jump);
      w.querySelector('[data-ok]').onclick = (e) => act(e.currentTarget, () => api.savePurchase(id, { price_ok: true }), 'ใช้ราคานี้แล้ว');
      w.querySelector('[data-fix]').onclick = (e) => {
        const qty = Number(w.querySelector('.jq').value), total_price = Number(w.querySelector('.jp').value);
        if (!(qty > 0 && total_price > 0)) return api.toast('ใส่จำนวนและราคาให้มากกว่า 0', true);
        act(e.currentTarget, () => api.savePurchase(id, { qty, total_price }), 'แก้บิลแล้ว');
      };
    });
    const dirtyLabel = el.querySelector('#st-dirty-ing');
    const mark = (card) => { dirty.add(card.dataset.ing); dirtyLabel.textContent = `(${dirty.size} รายการ)`; };
    el.querySelectorAll('.st-ing').forEach((card) => {
      card.addEventListener('input', (e) => {
        mark(card);
        const q = Number(card.querySelector('.pack_qty').value), p = Number(card.querySelector('.pack_price').value);
        card.querySelector('.uprice').textContent = q > 0 && card.querySelector('.pack_price').value !== '' ? smart(p / q) + ' ฿' : '-';
        if (e.target.classList.contains('unit')) card.querySelectorAll('.u').forEach((u) => (u.textContent = e.target.value));
      });
    });
    el.querySelector('#st-add-ing').onclick = (ev) => {
      const card = el.querySelector('[data-ing="new"]'); card.hidden = false; ev.currentTarget.hidden = true; card.querySelector('.name').focus();
    };
    el.querySelectorAll('[data-del-ing]').forEach((b) => (b.onclick = async () => {
      const ing = ingById[Number(b.dataset.delIng)];
      if (!confirm(`ลบวัตถุดิบ "${ing.name}"?\nจะถูกเอาออกจากสูตรของทุกไส้ด้วย`)) return;
      b.disabled = true;
      try { await api.deleteIngredient(ing); api.toast('ลบวัตถุดิบแล้ว'); api.reload(); } finally { b.disabled = false; }
    }));
    el.querySelector('#st-save-ing').onclick = async (ev) => {
      if (!dirty.size) return api.toast('ยังไม่มีอะไรเปลี่ยน');
      const numeric = ['pack_qty', 'pack_price', 'opening_stock', 'lead_days', 'safety_days'];
      const jobs = [];
      for (const id of dirty) {
        const card = el.querySelector(`[data-ing="${id}"]`);
        const g = (c) => card.querySelector('.' + c).value.trim();
        const row = { name: g('name'), unit: g('unit'), shop: g('shop') || null };
        for (const f of numeric) if (g(f) !== '') row[f] = Number(g(f));
        row.per_kg_rice = g('per_kg_rice') === '' ? null : Number(g('per_kg_rice'));
        if (id === 'new') {
          if (!row.name) continue;
          if (!row.unit) return api.toast('ใส่หน่วยของวัตถุดิบใหม่ (เช่น กรัม)', true);
        } else if (!row.name || !row.unit) return api.toast('ชื่อและหน่วยห้ามว่าง', true);
        jobs.push([id, row]);
      }
      const b = ev.currentTarget; b.disabled = true;
      try {
        for (const [id, row] of jobs) await api.saveIngredient(id, row, ings.length + 1);
        dirty.clear(); api.toast('บันทึกวัตถุดิบแล้ว'); api.reload();
      } finally { b.disabled = false; }
    };
  }

  // ---------- แท็บไส้และสูตร ----------
  if (tab === 'fill') {
    const recalc = (card) => {
      let cost = 0;
      card.querySelectorAll('[data-r]').forEach((i) => { const q = Number(i.value); if (q > 0) cost += q * Number(prices[i.dataset.r]?.unit_price || 0); });
      const m = Number(card.querySelector('.fprice').value || 0) - cost;
      card.querySelector('.fcost').textContent = smart(cost) + ' ฿';
      const fm = card.querySelector('.fmargin'); fm.textContent = (m >= 0 ? '+' : '') + smart(m); fm.closest('div').className = m >= 0 ? 'g' : 'r';
    };
    el.querySelectorAll('.st-fill').forEach((card) => {
      card.addEventListener('input', (e) => { dirty.add(card.dataset.fill); if (e.target.matches('[data-r], .fprice')) recalc(card); });
      card.addEventListener('change', (e) => { if (e.target.classList.contains('factive')) { dirty.add(card.dataset.fill); card.classList.toggle('off', !e.target.checked); } });
      card.querySelectorAll('[data-addr]').forEach((b) => (b.onclick = () => {
        const row = card.querySelector(`[data-row="${b.dataset.addr}"]`); row.hidden = false; b.hidden = true; row.querySelector('input').focus();
      }));
      card.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => {
        const row = card.querySelector(`[data-row="${b.dataset.rm}"]`); row.hidden = true; row.querySelector('input').value = '';
        card.querySelector(`[data-addr="${b.dataset.rm}"]`).hidden = false; dirty.add(card.dataset.fill); recalc(card); card.querySelector('.st-csave').hidden = false;
      }));
      const d = card.querySelector('.st-recipe');
      d.addEventListener('toggle', () => { const id = Number(card.dataset.fill); if (d.open) openRecipe.add(id); else openRecipe.delete(id); });
    });
    el.querySelector('#st-add-fill').onclick = (ev) => {
      const card = el.querySelector('[data-fill="new"]'); card.hidden = false; ev.currentTarget.hidden = true; card.querySelector('.fname').focus();
    };
    el.querySelectorAll('[data-del-fill]').forEach((b) => (b.onclick = async () => {
      const f = fills.find((x) => x.id === Number(b.dataset.delFill));
      if (!confirm(`ลบไส้ "${f.name}"?\nจะไม่แสดงในหน้าบันทึกรายวันและหน้าสั่งซื้ออีก`)) return;
      b.disabled = true;
      try { await api.deleteFilling(f); api.toast('ลบไส้แล้ว'); api.reload(); } finally { b.disabled = false; }
    }));
    el.querySelector('#st-save-fill').onclick = async (ev) => {
      const out = { fills: [], newFill: null, upserts: [], deletes: [] };
      for (const card of el.querySelectorAll('.st-fill')) {
        const id = card.dataset.fill;
        const name = card.querySelector('.fname').value.trim();
        const price = Number(card.querySelector('.fprice').value) || 0;
        const qtys = [...card.querySelectorAll('[data-r]')].map((i) => [Number(i.dataset.r), i.value.trim()]);
        if (id === 'new') {
          if (card.hidden || !name) continue;
          out.newFill = { name, sell_price: price || 25, sort_order: fills.length + 1, recipe: qtys.filter(([, v]) => v !== '' && Number(v) > 0).map(([iid, v]) => ({ ingredient_id: iid, qty_per_piece: Number(v) })) };
          continue;
        }
        if (!name) return api.toast('ชื่อไส้ห้ามว่าง', true);
        const fid = Number(id);
        out.fills.push({ id: fid, name, sell_price: price, active: card.querySelector('.factive').checked });
        for (const [iid, v] of qtys) {
          if (v === '' || Number(v) === 0) { if (rq(fid, iid) != null) out.deletes.push([fid, iid]); }
          else if (Number(v) !== Number(r2(rq(fid, iid)))) out.upserts.push({ filling_id: fid, ingredient_id: iid, qty_per_piece: Number(v) });
        }
      }
      const b = ev.currentTarget; b.disabled = true;
      try { await api.saveFillings(out); dirty.clear(); openRecipe = new Set(); api.toast('บันทึกไส้และสูตรแล้ว'); api.reload(); } finally { b.disabled = false; }
    };
  }
}
