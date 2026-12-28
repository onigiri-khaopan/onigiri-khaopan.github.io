// ต้นทุนเต็มต่อลูก (วัตถุดิบ + สติ๊กเกอร์ + ถุง + ค่าเช่า) เป้าต่อวัน และกำไรของเดือน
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

/**
 * กำไรจากการขายของเดือน แยกเป็นยอดขายต่อไส้และของที่ใช้ทีละอย่าง
 * หักเฉพาะของที่ใช้ปั้นไปแล้ว ของที่ซื้อแล้วยังไม่ใช้นับเป็นสต็อก ไม่หักจากกำไร
 */
export function monthProfit({ logs, costs, ings, prices, recipe, ex, fixed }) {
  const by = {};
  for (const l of logs) { const f = (by[l.filling_id] ??= { made: 0, sold: 0 }); f.made += l.made; f.sold += l.sold; }
  const priceOf = Object.fromEntries(costs.map((c) => [c.filling_id, Number(c.sell_price)]));
  const sales = costs.filter((c) => by[c.filling_id]?.sold).map((c) => ({ name: c.name, qty: by[c.filling_id].sold,
    value: logs.filter((l) => l.filling_id === c.filling_id).reduce((t, l) => t + l.sold * Number(l.special_price ?? priceOf[l.filling_id]), 0) })).sort((a, b) => b.value - a.value);
  const made = logs.reduce((t, l) => t + l.made, 0), sold = logs.reduce((t, l) => t + l.sold, 0);
  const nameOf = Object.fromEntries(ings.map((i) => [i.id, i])), acc = {};
  for (const r of recipe) { const n = by[r.filling_id]?.made; if (n) acc[r.ingredient_id] = (acc[r.ingredient_id] || 0) + n * Number(r.qty_per_piece); }
  const used = Object.entries(acc).map(([id, qty]) => ({ name: nameOf[id]?.name ?? 'วัตถุดิบที่ลบแล้ว', unit: nameOf[id]?.unit ?? '', qty, value: qty * (Number(prices[id]?.unit_price) || 0) }));
  if (made && ex.sticker) used.push({ name: 'สติ๊กเกอร์', unit: 'ดวง', qty: made * ex.stickerPerPiece, value: made * ex.sticker });
  const variable = used.reduce((t, u) => t + u.value, 0);
  if (made && ex.bagMonth) used.push({ name: 'ถุง', unit: 'แพ็ก', qty: ex.bagPacks, value: ex.bagMonth });
  const usedTotal = used.reduce((t, u) => t + u.value, 0), revenue = sales.reduce((t, s) => t + s.value, 0);
  return { made, sold, sales, revenue, used: used.filter((u) => u.value > 0).sort((a, b) => b.value - a.value), usedTotal, variable, profit: revenue - usedTotal - fixed };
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
export function targetHTML({ p, days, goal, sold, todayLabel, rentName, open }) {
  if (p.even == null) return `<section class="db-sec s-goal"><h2>🎯 วันนี้ต้องขายกี่ลูก</h2><div class="db-body"><p class="neg" style="margin:0">ราคาขายยังไม่พอค่าวัตถุดิบ จึงคิดเป้าไม่ได้ ลองเช็กราคาขายและสูตรที่หน้าตั้งค่า</p></div></section>`;
  const choices = DAY_CHOICES.includes(days) ? DAY_CHOICES : [days, ...DAY_CHOICES].sort((a, b) => b - a);
  const scale = Math.max(p.goalDay, sold) * 1.1 || 1;
  const pos = (v) => `${Math.min(100, (v / scale) * 100)}%`;
  return `<section class="db-sec s-goal"><h2>🎯 วันนี้ต้องขายกี่ลูก <small>${esc(todayLabel)}</small></h2><div class="db-body">
      <div class="ct-big"><span>คุ้ม${rentName}ที่ <b>${num(p.even)}</b> ลูก</span><span>กำไรเดือนละ ${num(goal)} ที่ <b>${num(p.goalDay)}</b> ลูก</span><span>วันนี้ได้ <b class="${sold >= p.even ? 'pos' : ''}">${num(sold)}</b></span></div>
      <div class="ct-track" role="img" aria-label="วันนี้ขายได้ ${num(sold)} จากเป้า ${num(p.goalDay)} ลูก"><i style="width:${pos(sold)}"></i>
        <span class="ct-mk" style="left:${pos(p.even)}"><em class="u first">🏠 คุ้มทุน ${num(p.even)}</em></span>
        <span class="ct-mk" style="left:${pos(p.goalDay)}"><em class="u last">🎯 เป้า ${num(p.goalDay)}</em></span></div>
      <details class="db-box ct-more" ${open ? 'open' : ''}><summary>คิดที่เปิดร้านเดือนละ ${days} วัน <span>เปลี่ยน</span></summary>
        <div class="ct-days"><div class="h"><span>เปิดเดือนละ</span><span>คุ้ม${rentName}</span><span>กำไร ${num(goal)} ฿</span></div>
        ${choices.map((d) => `<button type="button" data-days="${d}" class="${d === days ? 'on' : ''}" aria-pressed="${d === days}"><span>${d === days ? '●' : '○'} ${d} วัน</span><span>วันละ ${num(p.need(0, d))} ลูก</span><span>วันละ ${num(p.need(goal, d))} ลูก</span></button>`).join('')}</div></details>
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

/** หมวดกำไรจากการขายแบบละเอียด */
export function profitHTML({ month, fixed, goal, rentName, label, icon, fillIcon }) {
  const qty = (u) => (u.unit === 'กรัม' && u.qty >= 1000 ? `${num(u.qty / 1000, 1)} กก.` : `${num(u.qty, u.qty % 1 && u.qty < 10 ? 1 : 0)} ${esc(u.unit)}`);
  const pct = (v) => (v / month.usedTotal < 0.005 ? 'น้อยกว่า 1' : num((v / month.usedTotal) * 100));
  const { profit } = month;
  return `<section class="db-sec s-money"><h2>✅ กำไรจากการขาย <small>${esc(label)}</small></h2><div class="db-body">
      <div class="db-box"><div class="ct-hd"><b>1. ขายได้ <span class="muted small">${num(month.sold)} ลูก</span></b><b>${signed(month.revenue)} ฿</b></div>
        ${month.sales.length ? `<table class="ct-tb">${month.sales.map((s) => `<tr><td>${fillIcon(s.name)} ${esc(s.name)}</td><td>${num(s.qty)} ลูก</td><td>${num(s.value)} ฿</td></tr>`).join('')}</table>` : '<p class="muted small" style="margin:6px 0 0">ยังไม่มียอดขาย</p>'}</div>
      <div class="db-box"><div class="ct-hd"><b>2. หักของที่ใช้ปั้น <span class="muted small">ปั้น ${num(month.made)} ลูก</span></b><b class="neg">${month.usedTotal ? '−' : ''}${num(month.usedTotal)} ฿</b></div>
        ${month.used.length ? `<table class="ct-tb"><tr><th>วัตถุดิบ</th><th>ใช้ไป</th><th>เป็นเงิน</th><th>คิดเป็น</th></tr>${month.used.map((u) => `<tr><td>${icon(u.name)} ${esc(u.name)}</td><td>${qty(u)}</td><td>${num(u.value)} ฿</td><td>${esc(pct(u.value))}%</td></tr>`).join('')}</table>` : ''}</div>
      <div class="db-box"><div class="ct-hd only"><b>3. หัก${rentName} <span class="muted small">เต็มเดือน</span></b><b class="neg">−${num(fixed)} ฿</b></div></div>
      <div class="db-box k main"><span class="l">กำไรจากการขาย</span><b class="${profit < 0 ? 'neg' : ''}">${signed(profit)} ฿</b><span class="s">${num(month.revenue)} − ${num(month.usedTotal)} − ${num(fixed)} • เป้า ${num(goal)} ฿${rentName === 'ค่าเช่า' ? ' • ยังไม่หักค่าแรง' : ''}</span></div>
      <div class="muted small">หักเฉพาะของที่ใช้ปั้นไปแล้ว คิดจากสูตรและราคาบิลล่าสุด ไม่ใช่ของที่ชั่งจริง</div>
    </div></section>`;
}
