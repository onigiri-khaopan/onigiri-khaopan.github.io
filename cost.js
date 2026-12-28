// ต้นทุนเต็มต่อลูก (วัตถุดิบ + สติ๊กเกอร์ + ถุง + ค่าเช่า) เป้าต่อวัน และหน้าการเงินในหน้าภาพรวม
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v, d = 0) => (v == null || v === '' || isNaN(v)) ? '-' : Number(v).toLocaleString('th-TH', { minimumFractionDigits: d, maximumFractionDigits: d });
const signed = (v) => (v > 0 ? '+' : '') + num(v);
const orDef = (v, d) => (v == null || isNaN(v) ? d : Number(v));

const isSticker = (n) => /^สติ๊?กเกอร์$/.test(n.trim());
const isBag = (n) => n.trim() === 'ถุง';

/** นับยอดขายต่อไส้จาก 7 วันล่าสุดที่ขายได้ และยอดเฉลี่ยต่อวัน */
export function salesMix(logs) {
  const byDay = {};
  for (const l of logs) (byDay[l.log_date] ??= []).push(l);
  const soldOf = (d) => byDay[d].reduce((t, l) => t + l.sold, 0);
  const dates = Object.keys(byDay).filter((d) => soldOf(d) > 0).sort();
  const last = dates.slice(-7), last3 = dates.slice(-3);
  const avg = (ds) => (ds.length ? ds.reduce((t, d) => t + soldOf(d), 0) / ds.length : 0);
  const mix = {};
  for (const d of last) for (const l of byDay[d]) mix[l.filling_id] = (mix[l.filling_id] || 0) + l.sold;
  return { mix, avg7: avg(last), avg3: avg(last3) };
}

/** ค่าเฉลี่ยของ key ใน costs ถ่วงน้ำหนักตามยอดขาย (ยังไม่มียอดขาย = เฉลี่ยเท่ากันทุกไส้) */
export function weighted(costs, mix, key) {
  const total = costs.reduce((t, c) => t + (mix[c.filling_id] || 0), 0);
  if (!costs.length) return 0;
  return total ? costs.reduce((t, c) => t + Number(c[key]) * (mix[c.filling_id] || 0), 0) / total
    : costs.reduce((t, c) => t + Number(c[key]), 0) / costs.length;
}

/**
 * ของที่ใช้กับทุกลูกแต่ไม่ได้อยู่ในสูตร: สติ๊กเกอร์คิดต่อลูก ถุงคิดเป็นแพ็กต่อเดือน
 * ถ้าใส่ไว้ในสูตรแล้ว จะไม่บวกซ้ำ
 */
export function extras({ ings, prices, recipe, set }) {
  const inRecipe = new Set(recipe.map((r) => r.ingredient_id));
  const pick = (test) => ings.find((i) => test(i.name) && !inRecipe.has(i.id));
  const priceOf = (i) => (i ? Number(prices[i.id]?.unit_price) || 0 : 0);
  const sticker = pick(isSticker), bag = pick(isBag);
  const perPiece = orDef(set.sticker_per_piece, 1), packs = orDef(set.bag_packs_per_month, 1);
  return {
    sticker: priceOf(sticker) * perPiece, stickerId: sticker?.id, stickerPerPiece: perPiece, stickerPrice: prices[sticker?.id],
    bagMonth: priceOf(bag) * Number(bag?.pack_qty || 0) * packs, bagId: bag?.id, bagUnits: Number(bag?.pack_qty || 0) * packs, bagPacks: packs,
  };
}

/** มูลค่าของที่ยังไม่ได้ใช้ (สติ๊กเกอร์กับถุงหักส่วนที่ใช้ไปแล้วออก เพราะไม่ได้ตัดสต็อกตามสูตร) */
export function stockOnHand({ stockRows, prices, ex, logs }) {
  const made = logs.reduce((t, l) => t + l.made, 0);
  const months = new Set(logs.filter((l) => l.made > 0).map((l) => l.log_date.slice(0, 7))).size;
  return stockRows.map((s) => {
    let left = Number(s.balance);
    if (s.ingredient_id === ex.stickerId) left -= made * ex.stickerPerPiece;
    if (s.ingredient_id === ex.bagId) left -= months * ex.bagUnits;
    return { name: s.name, value: Math.max(0, left) * (Number(prices[s.ingredient_id]?.unit_price) || 0) };
  }).filter((s) => s.value >= 0.5).sort((a, b) => b.value - a.value);
}

/** ตัวเลขต้นทุนและเป้าต่อวัน */
export function plan({ costs, mix, ex, fixed, goal, days, perDay }) {
  const price = weighted(costs, mix, 'sell_price'), mat = weighted(costs, mix, 'cost_per_piece');
  const contrib = price - mat - ex.sticker;           // ขายเพิ่ม 1 ลูก ได้เพิ่มเท่าไร
  const month = fixed + ex.bagMonth;                   // จ่ายเท่าเดิมทุกเดือนไม่ว่าขายกี่ลูก
  const pieces = Math.max(1, days * perDay);
  const rent = fixed / pieces, bag = ex.bagMonth / pieces;
  const total = mat + ex.sticker + bag + rent;
  const need = (profit, d) => (contrib > 0 ? Math.ceil((month + profit) / contrib / d) : null);
  return { price, mat, contrib, month, pieces, rent, bag, total, left: price - total, need, breakeven: contrib > 0 ? Math.ceil(month / contrib) : 0, even: need(0, days), goalDay: need(goal, days) };
}

const DAY_CHOICES = [30, 26, 22];

/** หมวด "วันนี้ต้องขายกี่ลูก" */
export function targetHTML({ p, days, goal, sold, todayLabel, rentName }) {
  if (p.even == null) return `<section class="db-sec s-goal"><h2>🎯 วันนี้ต้องขายกี่ลูก</h2><div class="db-body"><p class="neg" style="margin:0">ราคาขายยังไม่พอค่าวัตถุดิบ จึงคิดเป้าไม่ได้ ลองเช็กราคาขายและสูตรที่หน้าตั้งค่า</p></div></section>`;
  const choices = DAY_CHOICES.includes(days) ? DAY_CHOICES : [days, ...DAY_CHOICES].sort((a, b) => b - a);
  const scale = Math.max(p.goalDay, sold) * 1.1 || 1;
  const pos = (v) => `${Math.min(100, (v / scale) * 100)}%`;
  return `<section class="db-sec s-goal"><h2>🎯 วันนี้ต้องขายกี่ลูก <small>${esc(todayLabel)}</small></h2><div class="db-body">
      <div class="ct-big"><span>คุ้ม${rentName}ที่ <b>${num(p.even)}</b> ลูก</span><span>กำไรเดือนละ ${num(goal)} ที่ <b>${num(p.goalDay)}</b> ลูก</span><span>วันนี้ได้ <b class="${sold >= p.even ? 'pos' : ''}">${num(sold)}</b></span></div>
      <div class="ct-track" role="img" aria-label="วันนี้ขายได้ ${num(sold)} จากเป้า ${num(p.goalDay)} ลูก"><i style="width:${pos(sold)}"></i>
        <span class="ct-mk" style="left:${pos(p.even)}"><em class="u first">🏠 คุ้มทุน ${num(p.even)}</em></span>
        <span class="ct-mk" style="left:${pos(p.goalDay)}"><em class="u last">🎯 เป้า ${num(p.goalDay)}</em></span></div>
      <div class="db-box"><h3>เปิดร้านเดือนละกี่วัน? <span class="muted small">แตะเลือกได้ เป้าต่อวันเปลี่ยนตาม</span></h3>
        <div class="ct-days"><div class="h"><span>เปิดเดือนละ</span><span>คุ้ม${rentName}</span><span>กำไร ${num(goal)} ฿</span></div>
        ${choices.map((d) => `<button type="button" data-days="${d}" class="${d === days ? 'on' : ''}" aria-pressed="${d === days}"><span>${d === days ? '●' : '○'} ${d} วัน</span><span>วันละ ${num(p.need(0, d))} ลูก</span><span>วันละ ${num(p.need(goal, d))} ลูก</span></button>`).join('')}</div></div>
      <div class="muted small">ขายเพิ่ม 1 ลูกหลังคุ้มทุน ได้เพิ่มประมาณ ${num(p.contrib, 2)} ฿ • คิดแบบขายหมดทุกลูก${rentName === 'ค่าเช่า' ? ' ยังไม่หักค่าแรง' : ''}</div>
    </div></section>`;
}

/** หมวด "ขาย 1 ลูก เงินไปไหนบ้าง" */
export function costHTML({ p, ex, costs, icon, fixed, days, perDay, avg3, avg7, rentName }) {
  const w = (v) => `${Math.max(0, (v / Math.max(p.price, p.total)) * 100)}%`;
  const line = (cls, t, s, v) => `<div class="ct-ln"><i class="${cls}"></i><span>${t}<small>${s}</small></span><b>${num(v, 2)} ฿</b></div>`;
  const other = p.total - p.mat;
  const st = ex.stickerPrice;
  return `<section class="db-sec s-money"><h2>🍙 ขาย 1 ลูก ${num(p.price, p.price % 1 ? 2 : 0)} ฿ เงินไปไหนบ้าง <small>เฉลี่ยทุกไส้</small></h2><div class="db-body">
      <div class="ct-bar"><span class="c1" style="width:${w(p.mat)}">${num(p.mat, 2)}</span><span class="c2" style="width:${w(ex.sticker + p.bag)}"></span><span class="c3" style="width:${w(p.rent)}">${p.rent / p.price > 0.07 ? num(p.rent, 2) : ''}</span>${p.left > 0 ? `<span class="c4">เหลือ ${num(p.left, 2)} ฿</span>` : ''}</div>
      <div>${line('c1', 'วัตถุดิบ', 'ข้าว สาหร่าย ไส้ ซอส ตามสูตร', p.mat)}
        ${ex.sticker ? line('c2', 'สติ๊กเกอร์', `ลูกละ ${num(ex.stickerPerPiece, ex.stickerPerPiece % 1 ? 1 : 0)} ดวง${st?.from_bill ? ` (บิลล่าสุด ${num(st.bill_total)} ฿ / ${num(st.bill_qty)} ดวง)` : ''}`, ex.sticker) : ''}
        ${ex.bagMonth ? line('c2', 'ถุง', `เดือนละ ${num(ex.bagMonth)} ฿`, p.bag) : ''}
        ${line('c3', rentName, `${num(fixed)} ฿ หาร ${num(p.pieces)} ลูก`, p.rent)}
        <div class="ct-ln sum"><span></span><span>รวมต้นทุน</span><b>${num(p.total, 2)} ฿</b></div>
        <div class="ct-ln left"><i class="c4"></i><span>เหลือกำไรต่อลูก</span><b class="${p.left < 0 ? 'neg' : 'pos'}">${num(p.left, 2)} ฿</b></div></div>
      <div class="ct-vol"><span>${rentName}ต่อลูกคิดจากขายวันละ</span><span class="ct-step"><button type="button" data-step="-1" aria-label="ลด">−</button><input type="number" min="1" inputmode="numeric" id="ct-perday" value="${perDay}" aria-label="ขายวันละกี่ลูก"><button type="button" data-step="1" aria-label="เพิ่ม">+</button></span><span>ลูก × ${days} วัน</span>
        <span class="muted small">ขายจริงเฉลี่ย 3 วันล่าสุด ${num(avg3)} • 7 วันล่าสุด ${num(avg7)} ลูก ยิ่งขายเยอะ ${rentName}ต่อลูกยิ่งถูก</span></div>
      <div class="db-box"><h3>แยกตามไส้</h3><div class="ct-scroll"><table class="ct-tb"><tr><th>ไส้</th><th>วัตถุดิบ</th><th>อย่างอื่น</th><th>รวม</th><th>เหลือ</th></tr>
        ${[...costs].sort((a, b) => (b.sell_price - b.cost_per_piece) - (a.sell_price - a.cost_per_piece)).map((c) => { const all = Number(c.cost_per_piece) + other, l = c.sell_price - all; return `<tr><td>${icon(c.name)} ${esc(c.name)}</td><td>${num(c.cost_per_piece, 2)}</td><td>${num(other, 2)}</td><td><b>${num(all, 2)}</b></td><td class="${l < 0 ? 'neg' : 'pos'}"><b>${l > 0 ? '+' : ''}${num(l, 2)}</b></td></tr>`; }).join('')}</table></div></div>
      <div class="muted small">อย่างอื่น = สติ๊กเกอร์ ถุง ${rentName} • ยังไม่รวม${rentName === 'ค่าเช่า' ? 'ค่าแรงและ' : ''}ถุงมือ</div>
    </div></section>`;
}

/** หมวดการเงิน: กำไรจากการขาย / เงินสด / ของในสต็อก */
export function moneyHTML({ m, used, profit, fixed, stock, icon, label, isNow, goal, rentName }) {
  const stockTotal = stock.reduce((t, s) => t + s.value, 0);
  const top = stock.slice(0, 5), rest = stockTotal - top.reduce((t, s) => t + s.value, 0);
  const cash = Number(m.net_profit), diff = Number(m.purchase_cost) - used;
  const row = (a, v, n) => `<div class="ct-row"><span>${a}<small>${n}</small></span><b>${v} ฿</b></div>`;
  const col = (h, ask, rows, t, v, note) => `<div class="db-box ct-col"><h3>${h}</h3><div class="muted small">${ask}</div>${rows.join('')}<div class="ct-tot"><b>${t}</b><div class="v ${v < 0 ? 'neg' : 'pos'}">${signed(v)} ฿</div><div class="muted small">${note}</div></div></div>`;
  const why = diff >= 0
    ? `<b>ทำไมกำไรกับเงินสดต่างกัน ${num(diff)} ฿?</b><br>ซื้อของมา ${num(m.purchase_cost)} ฿ แต่ใช้ปั้นไป ${num(used)} ฿ ส่วนที่ต่างกันส่วนใหญ่ยังเป็นของในสต็อก`
    : `<b>ทำไมกำไรกับเงินสดต่างกัน ${num(-diff)} ฿?</b><br>ใช้ของไป ${num(used)} ฿ แต่ซื้อเพิ่มแค่ ${num(m.purchase_cost)} ฿ เพราะหยิบของเก่าในสต็อกมาใช้`;
  return `<section class="db-sec s-money"><h2>💰 การเงิน <small>${esc(label)}</small></h2><div class="db-body">
      <div class="ct-two">
        ${col('✅ กำไรจากการขาย', 'ขายแล้วคุ้มไหม? หักเฉพาะของที่ใช้ปั้นไปแล้ว', [row('ขายได้', signed(m.revenue), `${num(m.sold)} ลูก`), row('ของที่ใช้ปั้น', '−' + num(used), `${num(m.made)} ลูก รวมที่ขายไม่หมด`), row(rentName, '−' + num(fixed), 'เต็มเดือน')], 'กำไรจากการขาย', profit, `ใช้เลขนี้เทียบกับเป้า ${num(goal)}`)}
        ${col('💸 เงินสดเข้าออก', 'เงินในมือเพิ่มหรือลด? หักทั้งบิลที่จ่าย', [row('ขายได้', signed(m.revenue), `${num(m.sold)} ลูก`), row('จ่ายซื้อของ', '−' + num(m.purchase_cost), 'ทุกบิล รวมของที่ยังไม่ได้ใช้'), row(rentName, '−' + num(fixed), 'เต็มเดือน')], 'เงินสดสุทธิ', cash, 'ใช้เลขนี้ดูว่าพอซื้อของรอบหน้าไหม')}
      </div>
      <div class="db-box ct-stock"><div class="hd"><div><h3>📦 ของในสต็อกตอนนี้</h3><div class="muted small">ซื้อแล้วแต่ยังไม่ใช้ ยังไม่หักจากกำไร จะหักตอนหยิบมาปั้น</div></div><div class="v">${num(stockTotal)} ฿</div></div>
        <div>${top.map((s) => `<span class="st-chip">${icon(s.name)} ${esc(s.name)} <b>${num(s.value)} ฿</b></span>`).join('')}${rest >= 1 ? `<span class="st-chip">🧺 อื่นๆ <b>${num(rest)} ฿</b></span>` : ''}</div></div>
      ${isNow ? `<div class="ct-vol why">${why}</div>` : ''}
      <div class="muted small">${rentName === 'ค่าเช่า' ? 'ยังไม่หักค่าแรง • ' : ''}ของที่ใช้และของในสต็อกคิดจากสูตรและราคาบิลล่าสุด ไม่ใช่ของที่นับจริง</div>
    </div></section>`;
}
