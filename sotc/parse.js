/* Sổ thu chi: bộ đọc tin nhắn kiểu "sáng nay uống cà phê 30k".
   Dùng chung cho app (index.html) và bot Telegram (bot/src/index.js).
   Không phụ thuộc thư viện nào, chạy được trong trình duyệt lẫn Cloudflare Workers. */

export const CATS = [
  // ---- Khoản chi ----
  { id:'an-uong',  type:'chi', name:'Ăn uống',     icon:'🍜', kw:['an','an sang','an trua','an toi','an vat','an dem','com','com tam','pho','bun','bun bo','banh mi','banh cuon','hu tieu','mi','mi cay','chao','xoi','lau','nuong','oc','do an','an uong','tra sua','nuoc ngot','nuoc mia','sinh to','bia','nhau','tra da','kem','grabfood','shopeefood','baemin','be food','pizza','kfc','lotteria','jollibee','mcdonald','gion'] },
  { id:'ca-phe',   type:'chi', name:'Cà phê',      icon:'☕', kw:['ca phe','cafe','caphe','cf','coffee','highlands','highland','starbucks','phuc long','cong ca phe','katinat','trung nguyen','the coffee house','tch','bac xiu','ca phe sua','cafe sua'] },
  { id:'cho',      type:'chi', name:'Đi chợ',      icon:'🛒', kw:['di cho','sieu thi','bach hoa xanh','bhx','winmart','coopmart','co op','lotte mart','aeon','emart','thit','rau','ca','trai cay','gao','trung','sua tuoi','do kho','gia vi'] },
  { id:'di-lai',   type:'chi', name:'Đi lại',      icon:'🛵', kw:['xang','do xang','grab','grabbike','grabcar','be bike','be car','xanh sm','taxi','gui xe','sua xe','rua xe','thay nhot','ve xe','xe buyt','xe khach','ve may bay','ve tau','cau duong','phi duong','bai xe','gojek'] },
  { id:'hoa-don',  type:'chi', name:'Hoá đơn',     icon:'🧾', kw:['dien','tien dien','nuoc','tien nuoc','internet','wifi','mang','4g','5g','nap dien thoai','nap card','nap tien dien thoai','cuoc','truyen hinh','netflix','spotify','youtube premium','icloud','google one','chatgpt','claude','gemini','apple music','vtv','fpt','viettel','vnpt','mobifone','vinaphone'] },
  { id:'nha-o',    type:'chi', name:'Nhà ở',       icon:'🏠', kw:['tien nha','tien phong','thue nha','thue phong','tien tro','phi quan ly','chung cu','tien phong thang'] },
  { id:'mua-sam',  type:'chi', name:'Mua sắm',     icon:'🛍️', kw:['mua','shopee','lazada','tiki','tiktok shop','ao','quan','giay','dep','tui','dien thoai','tai nghe','sac','cap sac','op lung','my pham','son','nuoc hoa','do dung','do gia dung'] },
  { id:'giai-tri', type:'chi', name:'Giải trí',    icon:'🎮', kw:['xem phim','phim','cgv','lotte cinema','bhd','game','nap game','steam','karaoke','du lich','choi','bida','bowling','concert','ve xem'] },
  { id:'suc-khoe', type:'chi', name:'Sức khoẻ',    icon:'💊', kw:['thuoc','kham','kham benh','benh vien','phong kham','nha khoa','rang','gym','the hinh','yoga','vitamin','bao hiem y te'] },
  { id:'hoc-tap',  type:'chi', name:'Học tập',     icon:'📚', kw:['sach','hoc phi','khoa hoc','hoc','udemy','tieng anh'] },
  { id:'qua-tang', type:'chi', name:'Quà & biếu',  icon:'🎁', kw:['qua','mua qua','sinh nhat','dam cuoi','dam gio','dam ma','mung','li xi','lixi','bieu','tang','tu thien','ung ho'] },
  { id:'khac',     type:'chi', name:'Khác',        icon:'📦', kw:[] },
  // ---- Khoản thu ----
  { id:'luong',     type:'thu', name:'Lương',       icon:'💰', kw:['luong','nhan luong','tien luong'] },
  { id:'thuong',    type:'thu', name:'Thưởng',      icon:'🎉', kw:['thuong','tien thuong','bonus','nhuan but','hoa hong'] },
  { id:'ban-do',    type:'thu', name:'Bán đồ',      icon:'🏷️', kw:['ban do','thanh ly','pass do','ban lai'] },
  { id:'thu-khac',  type:'thu', name:'Thu khác',    icon:'💵', kw:[] },
];
export const catById = id => CATS.find(c => c.id === id) || CATS.find(c => c.id === 'khac');
export const defaultCat = type => type === 'thu' ? 'thu-khac' : 'khac';

/* Bỏ dấu, chữ thường; giữ nguyên độ dài để vị trí khớp với chuỗi gốc */
const MARKS = /[̀-ͯ]/g;
function fold1(c) {
  if (c === 'đ' || c === 'Đ') return 'd';
  const f = c.normalize('NFD').replace(MARKS, '').toLowerCase();
  return f.length === 1 ? f : (f[0] || ' ');
}
export function foldKeep(s) { let o = ''; for (let i = 0; i < s.length; i++) o += fold1(s[i]); return o; }
export const fold = s => foldKeep(String(s || '').normalize('NFC')).replace(/\s+/g, ' ').trim();

/* Từ báo là khoản thu. Chữ dễ lẫn (bán/bạn, thưởng/thường, lãi/lại, lương/lượng)
   được kiểm tra trên chữ có dấu; chỉ khi người dùng gõ không dấu mới so trên chữ bỏ dấu */
const THU_WORDS = ['nhan luong','tien luong','tien thuong','nhan tien','duoc cho','duoc tra','tra lai','hoan tien','tien ve','tien lai','thu nhap','bonus','nhuan but','hoa hong','thanh ly','pass do','ban do'];
const THU_RAW = /(^|[\s,.;!])(lương|thưởng|lãi|bán)(?=$|[\s,.;!])/i;
const THU_PLAIN = ['luong','thuong','lai','ban'];
const hasWord = (F, w) => new RegExp(`(^|[^a-z0-9])${w.replace(/ /g, '\\s+')}($|[^a-z0-9])`).test(F);
const noMarks = s => !/[^\x00-\x7f]/.test(s);

/* ---------- Ngày ---------- */
const pad = n => String(n).padStart(2, '0');
const isoOf = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const dateOf = iso => new Date(iso + 'T00:00:00Z');
export const addDays = (iso, k) => { const d = dateOf(iso); d.setUTCDate(d.getUTCDate() + k); return isoOf(d); };
/** Hôm nay theo giờ Việt Nam (UTC+7), dạng YYYY-MM-DD */
export const vnToday = (now = Date.now()) => isoOf(new Date(now + 7 * 3600e3));

const WD = { 'hai':1, '2':1, 'ba':2, '3':2, 'tu':3, '4':3, 'nam':4, '5':4, 'sau':5, '6':5, 'bay':6, '7':6 };
const DATE_RULES = [
  { re:/(sang|trua|chieu|toi|dem|hom|buoi sang|buoi trua|buoi chieu|buoi toi) nay/, f:t => t },
  { re:/(sang|trua|chieu|toi|dem|hom) qua/, f:t => addDays(t, -1) },
  { re:/hom kia/, f:t => addDays(t, -2) },
  { re:/(thu (hai|ba|tu|nam|sau|bay|2|3|4|5|6|7)|chu nhat|cn)( tuan truoc)?/, f:(t, m) => {
      const want = m[1] === 'chu nhat' || m[1] === 'cn' ? 0 : WD[m[2]];
      const cur = dateOf(t).getUTCDay();
      let back = (cur - want + 7) % 7;
      if (m[3]) back += 7;
      return addDays(t, -back);
    } },
  { re:/(?:ngay )?(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?/, f:(t, m) => {
      const d = +m[1], mo = +m[2];
      if (d < 1 || d > 31 || mo < 1 || mo > 12) return null;
      let y = m[3] ? +m[3] : +t.slice(0, 4);
      if (y < 100) y += 2000;
      let iso = `${y}-${pad(mo)}-${pad(d)}`;
      if (!m[3] && iso > t) iso = `${y - 1}-${pad(mo)}-${pad(d)}`;
      return isoOf(dateOf(iso)) === iso ? iso : null;
    } },
  { re:/ngay (\d{1,2})(?![\d/-])/, f:(t, m) => {
      const d = +m[1]; if (d < 1 || d > 31) return null;
      let [y, mo] = t.split('-').map(Number);
      if (d > +t.slice(8)) { mo--; if (mo < 1) { mo = 12; y--; } }
      const iso = `${y}-${pad(mo)}-${pad(d)}`;
      return isoOf(dateOf(iso)) === iso ? iso : null;
    } },
];

/* ---------- Số tiền ---------- */
const NUM_RE = /(\d{1,3}(?:[.,]\d{3})+(?![\d])|\d+(?:[.,]\d+)?)(\s?)(?:(trieu|tr|cu|k|nghin|ngan|ng|tram|dong|vnd|d|m)(?![a-z]))?/g;
const BIG = new Set(['trieu', 'tr', 'cu', 'm']);
const MULT = { trieu:1e6, tr:1e6, cu:1e6, m:1e6, k:1e3, nghin:1e3, ngan:1e3, ng:1e3, tram:1e5, dong:1, vnd:1, d:1 };
const isAlnum = c => !!c && /[a-z0-9]/.test(c);

function numVal(s) {
  if (/^\d{1,3}([.,]\d{3})+$/.test(s)) return Number(s.replace(/[.,]/g, ''));
  return Number(s.replace(',', '.'));
}
/** Tìm mọi số tiền trong chuỗi đã bỏ dấu F. Trả về [{start,end,value,unit}] */
function findAmounts(F, blocked) {
  const out = [];
  NUM_RE.lastIndex = 0;
  let m;
  while ((m = NUM_RE.exec(F))) {
    const start = m.index;
    let end = start + m[0].length;
    if (blocked.some(([a, b]) => start < b && end > a)) continue;
    const prev = F[start - 1];
    if (isAlnum(prev) || prev === '.' || prev === ',' || prev === '/' || prev === ':') continue;
    let unit = m[3] || '';
    if (!unit) {
      end = start + m[1].length;
      if (isAlnum(F[end]) || F[end] === '/' || F[end] === ':') continue;   // 4g, 7h30, 5/12
    }
    let value = numVal(m[1]) * (unit ? MULT[unit] : 1);
    if (!isFinite(value)) continue;
    // phần đuôi: 1tr2, 1 triệu 200 nghìn, 30k5
    if (BIG.has(unit)) {
      const t = /^(\s?)(\d{1,3})(?!\d)(?:\s?(nghin|ngan|k|tram)(?![a-z]))?/.exec(F.slice(end));
      if (t && (!t[1] || t[3] || !isAlnum(F[end + t[0].length + 1]))) {
        const k = Number(t[2]);
        value += t[3] === 'tram' ? k * 1e5 : t[3] ? k * 1e3 : Number(t[2].padEnd(3, '0')) * 1e3;
        end += t[0].length;
      }
    } else if (unit === 'k') {
      const t = /^(\d{1,3})(?![\da-z])/.exec(F.slice(end));
      if (t) { value += Number(t[1].padEnd(3, '0')); end += t[0].length; }
    }
    // "2 trăm rưỡi" = 250k, "1 triệu rưỡi" = 1,5tr
    if (unit && MULT[unit] >= 1e3 && end === start + m[0].length) {
      const h = /^\s?ruoi(?![a-z])/.exec(F.slice(end));
      if (h) { value += MULT[unit] / 2; end += h[0].length; }
    }
    NUM_RE.lastIndex = Math.max(NUM_RE.lastIndex, end);
    if (!unit && value > 0 && value < 1000) value *= 1000;   // "cafe 30" = 30k
    value = Math.round(value);
    if (value <= 0) continue;
    out.push({ start, end, value, unit });
  }
  return out;
}

/* ---------- Danh mục ---------- */
const FILLER_LEAD = /^(toi|minh|tao|em|anh|chi|vua|da|moi|di|thi|la)\s+/;
const VERB_LEAD = /^(uong|an|mua|tra tien|tra|do|nap|thanh toan|dong tien|dong|chi|tieu|het|mat|bo ra)\s+/;
/** Khoá để học danh mục từ ghi chú: "Uống cà phê Highlands" -> "ca phe highlands" */
export function learnKey(note) {
  const tidy = x => x.replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  let k = fold(note);
  for (let i = 0; i < 3; i++) k = k.replace(FILLER_LEAD, '');
  const whole = tidy(k);
  for (let i = 0; i < 2; i++) k = k.replace(VERB_LEAD, '');
  k = tidy(k);
  // "Ăn trưa" -> giữ nguyên "an trua", vì chỉ còn "trua" thì quá chung chung
  if (k.length < 3 || /^(sang|trua|chieu|toi|dem|khuya|nay|qua)( (nay|qua))?$/.test(k)) k = whole;
  if (/^(uong|an|mua|tra|do|nap|chi|tieu|het|mat|tien)$/.test(k)) return '';   // một động từ trơn: không học
  return k.length >= 2 ? k.slice(0, 40) : '';
}
function bestKeyword(F, type) {
  let best = null;
  for (const c of CATS) {
    if (c.type !== type) continue;
    for (const kw of c.kw) if (kw.length > (best ? best.len : 0) && hasWord(F, kw)) best = { id:c.id, len:kw.length };
  }
  return best;
}
/** learned: { 'ca phe highlands': 'ca-phe', ... } */
export function guessCategory(text, type, learned = {}) {
  const F = ' ' + fold(text) + ' ';
  let best = null;
  for (const [k, id] of Object.entries(learned || {})) {
    const c = CATS.find(x => x.id === id);
    if (!c || c.type !== type || !k) continue;
    if (k.length > (best ? best.len : 0) && hasWord(F, k)) best = { id, len:k.length };
  }
  if (best) return { id:best.id, sure:true, from:'learned' };
  if (type === 'thu' && /(^|\s)bán(\s|$)/i.test(String(text))) return { id:'ban-do', sure:true, from:'kw' };
  const kw = bestKeyword(F, type);
  return kw ? { id:kw.id, sure:true, from:'kw' } : { id:defaultCat(type), sure:false, from:'none' };
}
function guessType(F, raw) {
  if (THU_RAW.test(raw)) return 'thu';
  if (THU_WORDS.some(w => hasWord(F, w))) return 'thu';
  if (noMarks(raw) && THU_PLAIN.some(w => hasWord(F, w))) return 'thu';
  return 'chi';
}

/* ---------- Ghi chú ---------- */
function cleanNote(s) {
  let t = s.replace(/[+\-–—:=]+/g, ' ').replace(/\s+([,;])/g, '$1').replace(/([,;])(?=[,;])/g, '').replace(/\s+/g, ' ').trim()
    .replace(/^[,.;!?\s]+|[,.;!?\s]+$/g, '');
  for (let i = 0; i < 3; i++) t = t.replace(/^(tôi|mình|tao|em|anh|chị|vừa|đã|mới|thì|là|hết|mất)\s+/i, '');
  t = t.replace(/\s+(hết|mất|tốn|giá|là)$/i, '').trim();
  return t ? t[0].toUpperCase() + t.slice(1) : '';
}

/* ---------- Đọc cả tin nhắn ---------- */
const SPLIT_RE = /(?<!\d),|,(?!\d)|;|\n|\s+(?:và|với|vs|cộng|\+)\s+/i;

/**
 * parseMessage('hôm qua đổ xăng 80k với ăn trưa 45k', { today:'2026-12-11', learned:{} })
 * -> { items:[{type,amount,cat,note,date,sure}], date, needsAI }
 */
export function parseMessage(input, opts = {}) {
  const today = opts.today || vnToday();
  const learned = opts.learned || {};
  const text = String(input || '').normalize('NFC').trim();
  if (!text) return { items:[], date:today, needsAI:false };
  const F = foldKeep(text);

  // 1. Ngày: tìm ở cả câu, đánh dấu vùng đó để không đọc nhầm thành tiền
  let date = today, dateFound = false;
  const blocked = [];
  for (const r of DATE_RULES) {
    const re = new RegExp(r.re.source, 'g');
    let m;
    while ((m = re.exec(F))) {
      const before = F[m.index - 1], after = F[m.index + m[0].length];
      if (isAlnum(before) || isAlnum(after)) continue;
      const d = r.f(today, m);
      if (!d) continue;
      blocked.push([m.index, m.index + m[0].length]);
      if (!dateFound) { date = d; dateFound = true; }
    }
  }

  // 2. Số tiền
  const all = findAmounts(F, blocked);
  const withUnit = all.filter(a => a.unit);
  let amounts = withUnit.length ? withUnit : all.length ? [all.reduce((a, b) => b.value > a.value ? b : a)] : [];

  // 3. Chia thành từng khoản theo dấu phẩy, "và", "với"…; mỗi khoản cần có số tiền
  const cut = (a, b) => {   // phần chữ từ a đến b, bỏ các vùng ngày và số tiền
    let s = '';
    for (let i = a; i < b; i++) {
      const inBlock = blocked.some(([x, y]) => i >= x && i < y) || amounts.some(x => i >= x.start && i < x.end);
      s += inBlock ? ' ' : text[i];
    }
    return s;
  };
  const segs = [];   // [đầu, cuối, chữ nối phía trước]
  { let i = 0, sep = ''; const re = new RegExp(SPLIT_RE.source, 'gi'); let m;
    while ((m = re.exec(text))) { segs.push([i, m.index, sep]); sep = m[0]; i = m.index + m[0].length; if (!m[0].length) re.lastIndex++; }
    segs.push([i, text.length, sep]); }

  const items = [];
  let carry = '';
  for (const [a, b, sep] of segs) {
    const am = amounts.filter(x => x.start >= a && x.end <= b);
    if (!am.length) {
      const s = cut(a, b).trim();
      if (!s) continue;
      if (items.length) items[items.length - 1].noteRaw += sep + s; else carry += (carry ? sep : '') + s;
      continue;
    }
    for (let k = 0; k < am.length; k++) {
      const from = k ? am[k - 1].end : a;
      let noteRaw = cut(from, am[k].start);
      if (!noteRaw.trim()) noteRaw = cut(am[k].end, k + 1 < am.length ? am[k + 1].start : b);
      else if (k + 1 === am.length) noteRaw += ' ' + cut(am[k].end, b);
      if (!items.length && carry) { noteRaw = carry + sep + noteRaw; carry = ''; }
      items.push({ amount:am[k].value, noteRaw, unit:am[k].unit });
    }
  }

  const leadSign = /^\s*[+-]/.test(text) ? text.trim()[0] : '';
  const out = items.map(it => {
    const note = cleanNote(it.noteRaw);
    const nf = foldKeep(note.toLowerCase());
    const type = leadSign === '+' ? 'thu' : leadSign === '-' ? 'chi' : guessType(nf, note);
    const g = guessCategory(note, type, learned);
    return { type, amount:it.amount, cat:g.id, note, date, sure:g.sure && !!it.unit };
  });
  return { items:out, date, dateFound, needsAI:!out.length || out.some(x => !x.sure) };
}

/* ---------- Hiển thị ---------- */
export const num = n => Math.round(n).toLocaleString('vi-VN');
export const vnd = n => num(n) + 'đ';
