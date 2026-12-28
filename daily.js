// หน้าบันทึกรายวันแบบเกม: แถบเลือกวัน สกอร์บอร์ด การ์ดไส้ −/+ กราฟ 14 วัน
import { CAT } from './stock-game.js?v=6';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v, d = 0) => (v == null || v === '' || isNaN(v)) ? '-' : Number(v).toLocaleString('th-TH', { minimumFractionDigits: d, maximumFractionDigits: d });
const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const TH_DAY = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
const parse = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
const iso = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
const dLabel = (s) => { const d = parse(s); return `${d.getDate()} ${TH_MONTHS[d.getMonth()]}`; };
function fillIcon(name) {
  return /ปู/.test(name) ? '🦀' : /กุ้ง|ไข่/.test(name) ? '🍤' : /ไก่/.test(name) ? '🍗' : /ทูน่า|ปลา/.test(name) ? '🐟' : '🍙';
}

// ข้าวสารที่ใช้: ช่องกรอกเป็นถ้วย แต่ฐานข้อมูลเก็บเป็นกรัมเหมือนเดิม (สต็อกข้าวสารและน้ำปรุงข้าวคิดจากกรัม)
const toCups = (g, cup) => (g == null ? '' : String(+(g / cup).toFixed(2)));
const toGrams = (cups, cup) => (cups === '' ? null : +(Number(cups) * cup).toFixed(1));

/**
 * data: { cupG (กรัมต่อข้าว 1 ถ้วย), date, today, fillings (filling_cost), logs (daily_log ของวันที่เลือก), note (day_notes), recent (daily_summary ล่าสุด เรียงใหม่→เก่า) }
 * api:  { save({ rows, emptyIds, rice, note }), deleteDay(date), toast(msg, isError), go(date) }
 */
export function renderDaily(el, data, api) {
  // วาดลงกล่องใหม่ทุกครั้ง ไม่ให้ตัวดักการกดของหน้าเก่าค้างอยู่ (เคยทำให้บันทึกทับวันอื่น)
  { const box = document.createElement('div'); el.replaceChildren(box); el = box; }
  const { cupG, date, today, fillings, logs, note, recent } = data;
  const byF = Object.fromEntries(logs.map((l) => [l.filling_id, l]));
  const st = fillings.map((f) => {
    const l = byF[f.filling_id];
    return { id: f.filling_id, name: f.name, price: Number(f.sell_price) || 0, cost: Number(f.cost_per_piece) || 0, made: l?.made ?? 0, sold: l?.sold ?? 0, sp: l?.special_price ?? null, had: !!l };
  });
  let dirty = false;
  const sumBy = Object.fromEntries(recent.map((r) => [r.log_date, r]));

  // ขายหมดติดกันกี่วัน (นับจากวันล่าสุดที่บันทึก)
  let streak = 0;
  for (const r of recent) { if (r.made > 0 && r.waste === 0) streak++; else break; }

  const totals = () => {
    let m = 0, s = 0, rev = 0, cost = 0;
    for (const x of st) { m += x.made; s += x.sold; rev += x.sold * (x.sp ?? x.price); cost += x.made * x.cost; }
    return { m, s, w: Math.max(0, m - s), rev, gp: rev - cost };
  };
  const catLine = () => {
    const t = totals(); const nm = dLabel(date) + (date === today ? ' (วันนี้)' : '');
    if (!t.m) return date === today ? ['look', 'วันนี้ปั้นกี่ลูก? กด + ที่การ์ดไส้ได้เลยเมี้ยว'] : ['sleep', `${nm} ยังไม่มีบันทึก`];
    if (t.w) return ['sigh', `${nm} เหลือ ${t.w} ลูก ${t.w >= 3 ? 'ลองปั้นน้อยลงหน่อยไหม' : 'เกือบหมดแล้ว สู้ๆ'}`];
    return ['cool', `${nm} ขายหมดเกลี้ยง ${t.s} ลูก ไม่มีของเสียเลย เท่จัด!`];
  };

  // แถบ 7 วันล่าสุด (ถ้าวันที่เลือกเก่ากว่านั้นให้แสดงด้วย)
  const strip = () => {
    const days = []; for (let i = 6; i >= 0; i--) days.push(addDays(today, -i));
    if (!days.includes(date)) days.unshift(date);
    return days.map((d) => {
      const r = sumBy[d]; const dt = parse(d);
      return `<button class="dl-day ${d === date ? 'on' : ''} ${r ? '' : 'miss'}" data-go="${d}">${d === today ? 'วันนี้' : TH_DAY[dt.getDay()]}<b>${dt.getDate()}</b><span class="ok">${r ? '✓ ' + r.sold : d === today ? 'ยังไม่กรอก' : '—'}</span></button>`;
    }).join('') + `<label class="dl-day dl-cal" title="เลือกวันอื่น">📅<input type="date" id="dl-date" value="${date}" max="${today}"></label>`;
  };

  const score = () => {
    const t = totals();
    return `<div>ปั้น<b>${t.m}</b>ลูก</div><div>ขาย<b>${t.s}</b>ลูก</div><div class="w">ของเสีย<b>${t.w}</b>ลูก</div>
      <div class="full"><span>💰 รายรับ <b>${num(t.rev)} ฿</b></span><span>กำไรขั้นต้น ~<b>${num(t.gp)} ฿</b></span></div>`;
  };

  const card = (x) => {
    const left = x.made - x.sold;
    return `<div class="fc" data-card="${x.id}"><div class="hd"><span class="e">${fillIcon(x.name)}</span>${esc(x.name)}</div>
      <div class="ctr"><span class="lb">ปั้น</span><div class="big-step"><button data-d="-1" data-k="made" data-id="${x.id}" aria-label="ลดจำนวนปั้น">−</button><input type="number" min="0" inputmode="numeric" data-in="made" data-id="${x.id}" value="${x.made}"><button data-d="1" data-k="made" data-id="${x.id}" aria-label="เพิ่มจำนวนปั้น">+</button></div></div>
      <div class="ctr"><span class="lb">ขาย</span><div class="big-step"><button data-d="-1" data-k="sold" data-id="${x.id}" aria-label="ลดจำนวนขาย">−</button><input type="number" min="0" inputmode="numeric" data-in="sold" data-id="${x.id}" value="${x.sold}"><button data-d="1" data-k="sold" data-id="${x.id}" aria-label="เพิ่มจำนวนขาย">+</button></div></div>
      ${left > 0 ? `<button class="sold-all" data-all="${x.id}">✓ ขายหมด</button>` : ''}
      <div class="ft">${!x.made ? '<span class="muted">ยังไม่ได้ปั้น</span>' : left > 0 ? `<span class="badge-w">เหลือ ${left} ลูก</span>` : '<span class="badge-k">ขายหมด ✓</span>'}
        <button class="link dl-price ${x.sp != null ? 'sp' : ''}" data-sp="${x.id}">${num(x.sp ?? x.price, (x.sp ?? x.price) % 1 ? 2 : 0)} ฿/ลูก ✎</button></div></div>`;
  };

  const chart = () => {
    const days = recent.slice(0, 14).reverse();
    if (!days.length) return '<p class="muted small">ยังไม่มีข้อมูล</p>';
    const max = Math.max(...days.map((d) => d.made), 1);
    return `<div class="dl-chart">${days.map((d) => `<button class="c ${d.log_date === date ? 'on' : ''}" data-go="${d.log_date}" title="${dLabel(d.log_date)}: ปั้น ${d.made} ขาย ${d.sold} เสีย ${d.waste}"><span class="v">${d.sold}</span><div class="bar" style="height:${(d.made / max) * 100}%"><div class="w" style="height:${d.made ? (d.waste / d.made) * 100 : 0}%"></div></div></button>`).join('')}</div>
      <div class="dl-chart-x">${days.map((d) => `<span>${parse(d.log_date).getDate()}</span>`).join('')}</div>`;
  };

  const table = () => `<div class="card"><div class="table-wrap"><table>
      <thead><tr><th>วันที่</th><th class="num">ทำ</th><th class="num">ขาย</th><th class="num">ทิ้ง</th><th class="num">รายรับ</th><th class="num">มูลค่าของเสีย</th><th></th></tr></thead><tbody>
      ${recent.slice(0, 14).map((r) => `<tr><td><a href="#daily" data-go="${r.log_date}">${dLabel(r.log_date)}</a></td><td class="num">${num(r.made)}</td><td class="num">${num(r.sold)}</td><td class="num ${r.waste ? 'neg' : ''}">${num(r.waste)}</td><td class="num">${num(r.revenue, 2)}</td><td class="num">${num(r.waste_value, 2)}</td><td><button class="link" data-del-day="${r.log_date}">ลบ</button></td></tr>`).join('') || '<tr><td colspan="7" class="muted">ยังไม่มีข้อมูล</td></tr>'}
      </tbody></table></div></div>`;

  const riceHint = (cups) => (cups === '' ? `1 ถ้วย = ${num(cupG)} กรัม` : `= ${num(riceGrams(cups))} กรัม`);
  // ไม่ได้แก้จำนวนถ้วย = คงกรัมเดิมไว้ ไม่ให้เพี้ยนจากการปัดเศษ
  const riceGrams = (cups) => (cups === toCups(note?.rice_cooked_g, cupG) ? note?.rice_cooked_g ?? null : toGrams(cups, cupG));

  const [m0, t0] = catLine();
  el.innerHTML = `<div class="sg dl">
    <div class="sg-manager"><div class="sg-cat"><img id="dl-cat" src="${CAT(m0)}" alt="น้องแมวผู้จัดการร้าน"></div>
      <div class="sg-bubble-wrap"><div class="sg-role">🐾 ผู้จัดการร้าน</div><div class="sg-bubble" id="dl-say">${esc(t0)}</div></div></div>
    <div class="dl-days">${strip()}</div>
    <div class="dl-score" id="dl-score">${score()}</div>
    <div class="row spread" style="margin:18px 0 10px"><h2 style="margin:0">🍙 ไส้ของ${date === today ? 'วันนี้' : 'วันที่ ' + dLabel(date)}</h2>${streak >= 2 ? `<span class="streak">🔥 ขายหมด ${streak} วันติด</span>` : ''}</div>
    <div class="fg" id="dl-cards">${st.map(card).join('')}</div>
    <div class="extra"><label>🍚 ข้าวสารที่ใช้ (ถ้วย)<input type="number" min="0" step="any" inputmode="decimal" id="dl-rice" value="${toCups(note?.rice_cooked_g, cupG)}" placeholder="เช่น 8"><span class="hint" id="dl-rice-g">${riceHint(toCups(note?.rice_cooked_g, cupG))}</span></label>
      <label>📝 หมายเหตุ<input type="text" id="dl-note" value="${esc(note?.note ?? '')}" placeholder="เช่น ฝนตก ขายช้า"></label></div>
    <button class="as-save" id="dl-save">💾 บันทึก${date === today ? 'วันนี้' : 'วันที่ ' + dLabel(date)}</button>
    <div class="row spread" style="margin:24px 0 10px"><h2 style="margin:0">📈 14 วันล่าสุด</h2><span class="muted small">🟩 ขาย 🟥 เสีย • แตะแท่งเพื่อเปิดวันนั้น</span></div>
    ${chart()}
    <details class="sg-detail"><summary>📊 ดูแบบละเอียด (ตาราง 14 วัน + ปุ่มลบ)</summary>${table()}
      ${logs.length || note ? `<button class="link" id="dl-delday">ลบบันทึกทั้งวันที่ ${dLabel(date)}</button>` : ''}</details>
  </div>`;

  // เลื่อนแถบวันให้วันที่เลือกอยู่กลางจอ
  const ds = el.querySelector('.dl-days'), on = ds.querySelector('.on');
  const center = () => { if (on) ds.scrollLeft = on.getBoundingClientRect().left - ds.getBoundingClientRect().left + ds.scrollLeft - ds.clientWidth / 2 + on.offsetWidth / 2; };
  center(); requestAnimationFrame(center);

  const say = () => { const [m, t] = catLine(); const img = el.querySelector('#dl-cat'); if (!img.src.endsWith(CAT(m))) { img.src = CAT(m); img.classList.remove('pop'); void img.offsetWidth; img.classList.add('pop'); } el.querySelector('#dl-say').textContent = t; };
  const redrawCard = (id) => { const x = st.find((s) => s.id === id); const c = el.querySelector(`[data-card="${id}"]`); c.outerHTML = card(x); };
  const update = (id) => { dirty = true; redrawCard(id); el.querySelector('#dl-score').innerHTML = score(); say(); };
  const setVal = (x, k, v) => { v = Math.max(0, Math.round(v) || 0); x[k] = v; if (k === 'made' && x.sold > v) x.sold = v; if (k === 'sold' && v > x.made) x.made = v; };
  const go = (d) => { if (d === date) return; if (dirty && !confirm('ยังไม่ได้บันทึก จะเปลี่ยนวันเลยไหม? (ตัวเลขที่แก้จะหาย)')) return; api.go(d); };

  el.addEventListener('click', async (e) => {
    const t = e.target;
    const g = t.closest('[data-go]'); if (g) { e.preventDefault(); go(g.dataset.go); return; }
    const s = t.closest('[data-d]'); if (s) { const x = st.find((v) => v.id === Number(s.dataset.id)); setVal(x, s.dataset.k, x[s.dataset.k] + Number(s.dataset.d)); update(x.id); return; }
    const a = t.closest('[data-all]'); if (a) { const x = st.find((v) => v.id === Number(a.dataset.all)); x.sold = x.made; update(x.id); return; }
    const p = t.closest('[data-sp]');
    if (p) {
      const x = st.find((v) => v.id === Number(p.dataset.sp));
      const v = prompt(`ราคาพิเศษของไส้${x.name}วันนี้ (บาท/ลูก)\nเว้นว่าง = ราคาปกติ ${x.price} บาท`, x.sp ?? '');
      if (v == null) return;
      x.sp = v.trim() === '' ? null : Math.max(0, Number(v)) || null; update(x.id); return;
    }
    const dd = t.closest('[data-del-day]') || (t.id === 'dl-delday' ? t : null);
    if (dd) {
      const d = dd.dataset.delDay || date;
      if (!confirm(`ลบบันทึกทั้งหมดของวันที่ ${dLabel(d)}?\nทั้งจำนวนทำ/ขายทุกไส้ ข้าวสารที่ใช้ และหมายเหตุ จะหายถาวร`)) return;
      dd.disabled = true; try { await api.deleteDay(d); api.toast('ลบแล้ว'); dirty = false; api.go(date, true); } finally { dd.disabled = false; }
      return;
    }
    if (t.id === 'dl-save') {
      const rows = [], emptyIds = [];
      for (const x of st) {
        if (!x.made && !x.sold) { if (x.had) emptyIds.push(x.id); continue; }
        rows.push({ log_date: date, filling_id: x.id, made: x.made, sold: x.sold, special_price: x.sp });
      }
      const rice = el.querySelector('#dl-rice').value, nt = el.querySelector('#dl-note').value.trim();
      const riceG = riceGrams(rice);
      if (Number(rice) > 50 && riceG !== note?.rice_cooked_g && !confirm(`ข้าว ${num(rice)} ถ้วย = ${num(riceG)} กรัม ถูกต้องไหม?\nช่องนี้กรอกเป็นถ้วยแล้ว ไม่ใช่กรัม`)) return;
      t.disabled = true;
      try {
        await api.save({ rows, emptyIds, rice: riceG, note: nt || null });
        dirty = false; api.toast('บันทึกแล้ว'); api.go(date, true);
      } catch { t.disabled = false; }
    }
  });
  el.addEventListener('input', (e) => {
    if (e.target.id === 'dl-rice') el.querySelector('#dl-rice-g').textContent = riceHint(e.target.value);
  });
  el.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'dl-date') { if (t.value) go(t.value); return; }
    if (t.dataset.in) { const x = st.find((v) => v.id === Number(t.dataset.id)); setVal(x, t.dataset.in, Number(t.value)); update(x.id); return; }
    if (t.id === 'dl-rice' || t.id === 'dl-note') dirty = true;
  });
}
