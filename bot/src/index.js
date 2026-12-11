/* Bot Telegram cho Sổ thu chi.
   Chạy trên Cloudflare Workers, ghi thẳng vào Neon (bảng so_thu_chi, dùng chung với app).
   Đọc tin nhắn bằng sotc/parse.js; câu nào đọc không chắc thì hỏi Gemini (nếu có key). */
import { neon } from '@neondatabase/serverless';
import { CATS, catById, defaultCat, parseMessage, learnKey, guessCategory, vnToday, addDays, vnd } from '../../sotc/parse.js';

/* ---------- Database (cùng cấu trúc với app index.html) ---------- */
const Q_CREATE = [
  `create table if not exists so_thu_chi (
     id text primary key, ngay date not null, loai text not null default 'chi',
     so_tien bigint not null, danh_muc text not null default 'khac', ghi_chu text not null default '',
     nguon text not null default 'app', created_at timestamptz not null default now(), updated_at timestamptz not null default now())`,
  'create index if not exists so_thu_chi_ngay on so_thu_chi (ngay)',
  'create table if not exists so_thu_chi_hoc (tu_khoa text primary key, danh_muc text not null, updated_at timestamptz not null default now())',
  'create table if not exists so_thu_chi_nhac (ngay date primary key, created_at timestamptz not null default now())',
];
const COLS = `id, to_char(ngay, 'YYYY-MM-DD') as ngay, loai, so_tien, danh_muc, ghi_chu, nguon`;
let ready = false;
async function db(env) {
  const sql = env.__sql || neon(env.DATABASE_URL);   // __sql: chỉ dùng khi chạy thử
  if (!ready) { for (const q of Q_CREATE) await sql.query(q); ready = true; }
  return sql;
}
const rowItem = r => ({ id:r.id, date:r.ngay, type:r.loai, amount:Number(r.so_tien), cat:r.danh_muc, note:r.ghi_chu, source:r.nguon });
async function learnedMap(sql) {
  const rows = await sql.query('select tu_khoa, danh_muc from so_thu_chi_hoc');
  return Object.fromEntries(rows.map(r => [r.tu_khoa, r.danh_muc]));
}
async function monthTotals(sql, month) {
  const [y, m] = month.split('-').map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  const rows = await sql.query(`select loai, danh_muc, sum(so_tien)::bigint as tong, count(*)::int as n from so_thu_chi
    where ngay >= $1::date and ngay < $2::date group by loai, danh_muc`, [month + '-01', next + '-01']);
  let thu = 0, chi = 0, n = 0; const cats = [];
  for (const r of rows) {
    const v = Number(r.tong); n += r.n;
    if (r.loai === 'thu') thu += v; else { chi += v; cats.push([r.danh_muc, v]); }
  }
  cats.sort((a, b) => b[1] - a[1]);
  return { thu, chi, n, cats };
}

/* ---------- Telegram ---------- */
const H = s => String(s ?? '').replace(/[&<>]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;' }[c]));
async function tg(env, method, body) {
  const base = env.TG_API || 'https://api.telegram.org';
  const r = await fetch(`${base}/bot${env.TELEGRAM_TOKEN}/${method}`, {
    method:'POST', headers:{ 'content-type':'application/json' }, body:JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!j.ok && !/message is not modified/.test(j.description || '')) console.warn('Telegram', method, j.description);
  return j;
}
const send = (env, chat_id, text, reply_markup) => tg(env, 'sendMessage', { chat_id, text, parse_mode:'HTML', reply_markup, link_preview_options:{ is_disabled:true } });
const allowed = env => String(env.ALLOWED_CHAT_IDS || '').split(/[\s,]+/).filter(Boolean);

/* ---------- Gemini (tuỳ chọn) ---------- */
async function askGemini(env, text, today, learned) {
  if (!env.GEMINI_API_KEY) return null;
  const model = env.GEMINI_MODEL || 'gemini-flash-lite-latest';
  const wd = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'][new Date(today + 'T00:00:00Z').getUTCDay()];
  const hints = Object.entries(learned).slice(0, 60).map(([k, c]) => `"${k}" → ${c}`).join(', ');
  const prompt = `Bạn đọc tin nhắn ghi sổ thu chi cá nhân bằng tiếng Việt và tách thành các khoản.
Hôm nay là ${wd}, ${today}. Tiền là VND: "30k" = 30000, "1tr2" = 1200000, "2 củ" = 2000000, "50" khi nói về tiền ăn uống thường là 50000.
Mỗi khoản có: loai ("chi" hoặc "thu"), so_tien (số nguyên VND), danh_muc (một mã trong danh sách), ghi_chu (ngắn, tiếng Việt, viết hoa chữ đầu, không có số tiền), ngay (YYYY-MM-DD; "hôm qua", "thứ 2"… tính từ hôm nay; không nói thì là hôm nay).
Danh mục chi: ${CATS.filter(c => c.type === 'chi').map(c => `${c.id} (${c.name})`).join(', ')}.
Danh mục thu: ${CATS.filter(c => c.type === 'thu').map(c => `${c.id} (${c.name})`).join(', ')}.
${hints ? `Người dùng đã tự phân loại trước đây: ${hints}.\n` : ''}Nếu tin nhắn không có khoản tiền nào, trả items rỗng.
Tin nhắn: """${text.slice(0, 500)}"""`;
  const schema = {
    type:'OBJECT', required:['items'],
    properties:{ items:{ type:'ARRAY', items:{ type:'OBJECT', required:['loai', 'so_tien', 'danh_muc', 'ghi_chu', 'ngay'],
      properties:{ loai:{ type:'STRING', enum:['chi', 'thu'] }, so_tien:{ type:'INTEGER' }, danh_muc:{ type:'STRING', enum:CATS.map(c => c.id) },
        ghi_chu:{ type:'STRING' }, ngay:{ type:'STRING' } } } } },
  };
  const base = env.GEMINI_API || 'https://generativelanguage.googleapis.com';
  try {
    const r = await fetch(`${base}/v1beta/models/${model}:generateContent`, {
      method:'POST', headers:{ 'content-type':'application/json', 'x-goog-api-key':env.GEMINI_API_KEY },
      body:JSON.stringify({ contents:[{ role:'user', parts:[{ text:prompt }] }],
        generationConfig:{ temperature:0, responseMimeType:'application/json', responseSchema:schema } }),
    });
    if (!r.ok) { console.warn('Gemini', r.status, (await r.text()).slice(0, 300)); return null; }
    const j = await r.json();
    const out = JSON.parse(j.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '{}');
    const minDate = addDays(today, -400);
    return (out.items || []).filter(x => Number(x.so_tien) > 0).map(x => {
      const type = x.loai === 'thu' ? 'thu' : 'chi';
      const c = CATS.find(k => k.id === x.danh_muc && k.type === type);
      const date = /^\d{4}-\d{2}-\d{2}$/.test(x.ngay) && x.ngay <= today && x.ngay >= minDate ? x.ngay : today;
      return { type, amount:Math.round(Number(x.so_tien)), cat:c ? c.id : defaultCat(type), note:String(x.ghi_chu || '').slice(0, 120), date };
    });
  } catch (e) { console.warn('Gemini lỗi', e); return null; }
}

/* ---------- Hiển thị ---------- */
const signed = x => (x.type === 'thu' ? '+' : '−') + vnd(x.amount);
const dayText = (iso, today) => iso === today ? 'hôm nay' : iso === addDays(today, -1) ? 'hôm qua' : `${+iso.slice(8)}/${+iso.slice(5, 7)}`;
const monthName = m => `tháng ${+m.slice(5)}/${m.slice(0, 4)}`;
const short = (s, n = 18) => s.length > n ? s.slice(0, n - 1) + '…' : s;

async function batchView(sql, batch, today) {
  const rows = (await sql.query(`select ${COLS} from so_thu_chi where id like $1 order by id`, [batch + '-%'])).map(rowItem);
  if (!rows.length) return { text:'🗑 Đã xoá.', markup:{ inline_keyboard:[] } };
  const lines = rows.map(x => { const c = catById(x.cat); return `${c.icon} <b>${signed(x)}</b> · ${H(c.name)} · ${H(x.note || c.name)} · ${dayText(x.date, today)}`; });
  const month = rows[0].date.slice(0, 7);
  const t = await monthTotals(sql, month);
  const text = `✅ Đã ghi${rows.length > 1 ? ' ' + rows.length + ' khoản' : ''}\n${lines.join('\n')}\n\n<i>${monthName(month)[0].toUpperCase() + monthName(month).slice(1)}: chi ${vnd(t.chi)} · thu ${vnd(t.thu)}</i>`;
  const kb = rows.map(x => [
    { text:`🏷 Đổi mục${rows.length > 1 ? ': ' + short(x.note || catById(x.cat).name) : ''}`, callback_data:`c:${x.id}` },
    { text:'🗑 Xoá', callback_data:`d:${x.id}` },
  ]);
  return { text, markup:{ inline_keyboard:kb } };
}
function catKeyboard(item) {
  const list = CATS.filter(c => c.type === item.type);
  const kb = [];
  for (let i = 0; i < list.length; i += 3) kb.push(list.slice(i, i + 3).map(c => ({ text:`${c.id === item.cat ? '✓ ' : ''}${c.icon} ${c.name}`, callback_data:`s:${item.id}:${c.id}` })));
  const other = item.type === 'thu' ? 'chi' : 'thu';
  kb.push([{ text:`↔ Chuyển thành khoản ${other}`, callback_data:`s:${item.id}:${defaultCat(other)}` }, { text:'« Quay lại', callback_data:`k:${item.id}` }]);
  return { inline_keyboard:kb };
}
const batchOf = id => id.replace(/-\d+$/, '');

async function report(sql, month, today) {
  const t = await monthTotals(sql, month);
  if (!t.n) return `📒 ${monthName(month)[0].toUpperCase() + monthName(month).slice(1)} chưa có khoản nào.`;
  const left = t.thu - t.chi;
  const lines = t.cats.slice(0, 8).map(([id, v]) => { const c = catById(id); return `${c.icon} ${H(c.name)}: <b>${vnd(v)}</b> (${Math.round(v / t.chi * 100)}%)`; });
  return `📊 <b>Sổ thu chi ${monthName(month)}</b>
Thu: <b>${vnd(t.thu)}</b>
Chi: <b>${vnd(t.chi)}</b>
Còn lại: <b>${left < 0 ? '−' : ''}${vnd(Math.abs(left))}</b>
${lines.length ? '\n' + lines.join('\n') : ''}\n\n<i>${t.n} khoản${month === today.slice(0, 7) ? `, tính đến ${dayText(today, today)}` : ''}</i>`;
}
async function todayList(sql, today) {
  const rows = (await sql.query(`select ${COLS} from so_thu_chi where ngay = $1::date order by created_at`, [today])).map(rowItem);
  if (!rows.length) return '📒 Hôm nay chưa ghi khoản nào.';
  const chi = rows.filter(x => x.type !== 'thu').reduce((a, x) => a + x.amount, 0);
  return `📅 <b>Hôm nay</b>\n${rows.map(x => `${catById(x.cat).icon} ${signed(x)} · ${H(x.note || catById(x.cat).name)}`).join('\n')}\n\nTổng chi: <b>${vnd(chi)}</b>`;
}
const HELP = (chatId, env) => `👋 Nhắn cho mình như ghi chú, mình tự ghi vào sổ thu chi:
• <i>cà phê 30k</i>
• <i>hôm qua đổ xăng 80k với ăn trưa 45k</i>
• <i>nhận lương 15tr</i>

Lệnh:
/baocao — tổng kết tháng này (<i>/baocao 11</i> cho tháng 11)
/homnay — các khoản hôm nay
/xoa — xoá khoản vừa ghi

Mình nhắc lúc ${remindHours(env).map(h => h + 'h').join(', ')} nếu từ mốc trước tới giờ bạn chưa ghi gì.

Ghi nhầm số tiền? Nhắn <i>nhầm, 67k</i> (hoặc <i>sửa lại 67k</i>) là mình sửa khoản vừa ghi.
Ghi sai danh mục thì bấm <b>Đổi mục</b>, lần sau mình nhớ.
<i>Chat ID của bạn: <code>${chatId}</code></i>`;

/* ---------- Xử lý tin nhắn ---------- */
async function onMessage(env, msg) {
  const chatId = String(msg.chat.id);
  const text = (msg.text || '').trim();
  const ids = allowed(env);
  if (!ids.length) return send(env, chatId, `Bot chưa được khoá cho riêng bạn.\nChat ID của bạn là <code>${chatId}</code>. Đặt biến <b>ALLOWED_CHAT_IDS</b> = ${chatId} rồi deploy lại.`);
  if (!ids.includes(chatId)) return send(env, chatId, 'Bot này là sổ thu chi riêng, bạn không dùng được.');
  if (!text) return send(env, chatId, 'Mình chỉ đọc được tin nhắn chữ, vd: <i>cà phê 30k</i>');

  const sql = await db(env);
  const today = vnToday();
  const cmd = text.match(/^\/(\w+)(?:@\w+)?\s*(.*)$/s);
  if (cmd) {
    const [, c, arg] = cmd;
    if (c === 'start' || c === 'help' || c === 'huongdan') return send(env, chatId, HELP(chatId, env));
    if (c === 'homnay') return send(env, chatId, await todayList(sql, today));
    if (c === 'baocao') {
      let month = today.slice(0, 7);
      const m = arg.match(/^(\d{1,2})(?:[/-](\d{4}))?$/);
      if (m && +m[1] >= 1 && +m[1] <= 12) {
        let y = m[2] ? +m[2] : +today.slice(0, 4);
        if (!m[2] && `${y}-${String(m[1]).padStart(2, '0')}` > month) y--;
        month = `${y}-${String(m[1]).padStart(2, '0')}`;
      }
      return send(env, chatId, await report(sql, month, today));
    }
    if (c === 'xoa') {
      const r = await sql.query(`delete from so_thu_chi where id = (select id from so_thu_chi where nguon = 'telegram' order by created_at desc, id desc limit 1) returning ${COLS}`);
      if (!r.length) return send(env, chatId, 'Không có khoản nào để xoá.');
      const x = rowItem(r[0]);
      return send(env, chatId, `🗑 Đã xoá: ${signed(x)} · ${H(x.note || catById(x.cat).name)}`);
    }
    return send(env, chatId, 'Không có lệnh này. Gõ /help để xem hướng dẫn.');
  }

  const learned = await learnedMap(sql);

  // "nhầm, 67k" / "sửa lại 67k" / "không phải, 45k": sửa khoản vừa ghi thay vì ghi thêm
  const corr = text.match(CORRECTION);
  if (corr) return onCorrection(env, sql, chatId, text.slice(corr[0].length), today, learned);

  const r = parseMessage(text, { today, learned });
  let items = r.items, viaAI = false;
  if (r.needsAI) {
    const ai = await askGemini(env, text, today, learned);
    if (ai && ai.length) {
      // từ khoá người dùng đã dạy vẫn được ưu tiên hơn Gemini
      items = ai.map(x => { const g = guessCategory(x.note, x.type, learned); return g.from === 'learned' ? { ...x, cat:g.id } : x; });
      viaAI = true;
    }
  }
  if (!items.length) return send(env, chatId, 'Mình chưa thấy số tiền trong tin này 🤔\nThử: <i>cà phê 30k</i>, <i>tiền điện 1tr2</i>');

  const batch = 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  for (let i = 0; i < items.length; i++) {
    const x = items[i];
    await sql.query(`insert into so_thu_chi (id, ngay, loai, so_tien, danh_muc, ghi_chu, nguon) values ($1, $2::date, $3, $4, $5, $6, 'telegram')`,
      [`${batch}-${i}`, x.date, x.type, x.amount, x.cat, x.note || '']);
  }
  const v = await batchView(sql, batch, today);
  return send(env, chatId, v.text + (viaAI ? '\n<i>✨ đọc bằng Gemini</i>' : ''), v.markup);
}

/* ---------- Sửa khoản vừa ghi ---------- */
const CORRECTION = /^\s*(?:(?:à|a|ơ|ủa|ui|ấy|ay)[\s,.!]+)?(?:nhầm|nham|sai rồi|sai roi|sai|sửa lại|sua lai|sửa thành|sua thanh|sửa:|sua:|không phải|khong phai|ko phải|ko phai|k phải|k phai|ý là|y la|ý mình là)(?![\p{L}\d])[\s,.:!\-–]*/iu;
async function onCorrection(env, sql, chatId, rest, today, learned) {
  const lastRows = await sql.query(`select ${COLS}, created_at from so_thu_chi where nguon = 'telegram' order by created_at desc, id desc limit 1`);
  if (!lastRows.length) return send(env, chatId, 'Chưa có khoản nào để sửa.');
  const old = rowItem(lastRows[0]);
  const r = parseMessage(rest, { today, learned });
  const it = r.items[0];
  const note = it ? it.note : rest.trim().replace(/^[,.:\s]+|[,.:\s]+$/g, '');
  if (!it && !note) return send(env, chatId, 'Bạn muốn sửa thành gì? Ví dụ: <i>nhầm, 67k</i> hoặc <i>nhầm, ăn trưa 45k</i>');
  const nw = { ...old };
  if (it) nw.amount = it.amount;
  if (note) {
    nw.note = note;
    const type = it ? it.type : old.type;
    const g = guessCategory(note, type, learned);
    if (g.sure) { nw.cat = g.id; nw.type = type; }
  }
  if (it && r.dateFound) nw.date = it.date;
  await sql.query('update so_thu_chi set so_tien = $1, ghi_chu = $2, danh_muc = $3, loai = $4, ngay = $5::date, updated_at = now() where id = $6',
    [nw.amount, nw.note || '', nw.cat, nw.type, nw.date, old.id]);
  const line = x => `${signed(x)} · ${H(x.note || catById(x.cat).name)}${x.date !== today ? ' · ' + dayText(x.date, today) : ''}`;
  const v = await batchView(sql, batchOf(old.id), today);
  return send(env, chatId, `✏️ <b>Đã sửa khoản vừa ghi</b>
<s>${line(old)}</s>
→ ${line(nw)}

` + v.text.replace(/^✅ Đã ghi[^\n]*\n/, ''), v.markup);
}

async function onCallback(env, q) {
  const chatId = String(q.message?.chat?.id || '');
  if (!allowed(env).includes(chatId)) return tg(env, 'answerCallbackQuery', { callback_query_id:q.id, text:'Không được phép' });
  const sql = await db(env);
  const today = vnToday();
  const [act, id, cat] = String(q.data || '').split(':');
  if (act === 'q') {   // "Hôm nay không chi thêm": tắt nhắc cho hết ngày
    await sql.query('insert into so_thu_chi_nhac (ngay) values ($1::date) on conflict do nothing', [id]);
    await tg(env, 'editMessageText', { chat_id:chatId, message_id:q.message.message_id, text:'👍 Ok, hôm nay mình không nhắc nữa.' });
    return tg(env, 'answerCallbackQuery', { callback_query_id:q.id, text:'Đã tắt nhắc hôm nay' });
  }
  const edit = (text, reply_markup) => tg(env, 'editMessageText', { chat_id:chatId, message_id:q.message.message_id, text, parse_mode:'HTML', reply_markup });
  const rows = (await sql.query(`select ${COLS} from so_thu_chi where id = $1`, [id])).map(rowItem);
  const item = rows[0];
  let note = '';
  if (!item && act !== 'k') note = 'Khoản này không còn trong sổ';
  else if (act === 'c') {
    await tg(env, 'editMessageReplyMarkup', { chat_id:chatId, message_id:q.message.message_id, reply_markup:catKeyboard(item) });
    return tg(env, 'answerCallbackQuery', { callback_query_id:q.id, text:'Chọn danh mục' });
  } else if (act === 's') {
    const c = CATS.find(k => k.id === cat);
    if (c) {
      await sql.query('update so_thu_chi set danh_muc = $1, loai = $2, updated_at = now() where id = $3', [c.id, c.type, id]);
      const k = learnKey(item.note);
      if (k) await sql.query('insert into so_thu_chi_hoc (tu_khoa, danh_muc) values ($1, $2) on conflict (tu_khoa) do update set danh_muc = excluded.danh_muc, updated_at = now()', [k, c.id]);
      note = `Đã đổi sang ${c.name}` + (k ? ', lần sau mình nhớ' : '');
    }
  } else if (act === 'd') {
    await sql.query('delete from so_thu_chi where id = $1', [id]);
    note = 'Đã xoá';
  }
  const v = await batchView(sql, batchOf(id), today);
  await edit(v.text, v.markup);
  return tg(env, 'answerCallbackQuery', { callback_query_id:q.id, text:note });
}

/* ---------- Nhắc ghi sổ: 12h, 18h, 22h (đổi bằng biến REMIND_HOURS) ----------
   Cron chạy mỗi giờ; chỉ giờ nằm trong REMIND_HOURS mới làm việc.
   Mỗi mốc xét từ mốc trước tới giờ (mốc đầu: từ 0h). Có ghi gì (app hay bot) thì không nhắc. */
const remindHours = env => [...new Set(String(env.REMIND_HOURS || '12,18,22').split(/[\s,]+/).map(Number).filter(h => Number.isInteger(h) && h >= 0 && h < 24))].sort((a, b) => a - b);
async function remind(env, now = Date.now()) {
  if (env.REMIND === '0' || !allowed(env).length) return;
  const hours = remindHours(env);
  const h = new Date(now + 7 * 3600e3).getUTCHours();
  if (!hours.includes(h)) return;
  const sql = await db(env);
  const today = vnToday(now);
  const off = await sql.query('select 1 from so_thu_chi_nhac where ngay = $1::date', [today]);
  if (off.length) return;   // hôm nay đã bấm "Hôm nay không chi thêm"
  const fromH = hours[hours.indexOf(h) - 1] ?? 0;
  const from = new Date(Date.parse(today + 'T00:00:00Z') + (fromH - 7) * 3600e3).toISOString();
  const r = await sql.query('select count(*)::int as n from so_thu_chi where created_at >= $1::timestamptz', [from]);
  if (r[0].n) return;
  const t = (await sql.query(`select count(*)::int as n, coalesce(sum(so_tien) filter (where loai <> 'thu'), 0)::bigint as chi from so_thu_chi where ngay = $1::date`, [today]))[0];
  const eg = h < 15 ? 'cơm trưa 40k' : h < 20 ? 'ăn tối 60k' : 'cà phê 30k';
  const text = (fromH === 0 ? `🍱 ${h}h rồi, từ sáng tới giờ chưa ghi khoản nào.` : `🔔 Từ ${fromH}h tới giờ chưa ghi khoản nào.`)
    + (t.n ? ` Hôm nay đã ghi ${t.n} khoản, chi ${vnd(Number(t.chi))}.` : '')
    + `\nCó chi gì không? Nhắn như: <i>${eg}</i>`;
  const markup = { inline_keyboard:[[{ text:'👍 Hôm nay không chi thêm', callback_data:`q:${today}` }]] };
  for (const id of allowed(env)) await send(env, id, text, markup);
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (req.method === 'POST' && url.pathname === '/tg') {
      if (!env.WEBHOOK_SECRET || req.headers.get('x-telegram-bot-api-secret-token') !== env.WEBHOOK_SECRET) return new Response('forbidden', { status:403 });
      const u = await req.json().catch(() => null);
      try {
        if (u?.message) await onMessage(env, u.message);
        else if (u?.callback_query) await onCallback(env, u.callback_query);
      } catch (e) {
        console.error(e);
        const chat = u?.message?.chat?.id || u?.callback_query?.message?.chat?.id;
        if (chat && allowed(env).includes(String(chat))) await send(env, chat, '⚠️ Lỗi khi ghi sổ: ' + H(String(e.message || e).slice(0, 200)));
      }
      return new Response('ok');   // luôn trả 200 để Telegram không gửi lại
    }
    if (url.pathname === '/setup') {
      if (!env.WEBHOOK_SECRET || url.searchParams.get('key') !== env.WEBHOOK_SECRET) return new Response('Sai key', { status:403 });
      const hook = await tg(env, 'setWebhook', { url:`${url.origin}/tg`, secret_token:env.WEBHOOK_SECRET, allowed_updates:['message', 'callback_query'], drop_pending_updates:true });
      await tg(env, 'setMyCommands', { commands:[
        { command:'baocao', description:'Tổng kết tháng' }, { command:'homnay', description:'Các khoản hôm nay' },
        { command:'xoa', description:'Xoá khoản vừa ghi' }, { command:'help', description:'Hướng dẫn' }] });
      if (env.DATABASE_URL || env.__sql) await db(env);
      return new Response(hook.ok ? '✅ Đã nối bot với Telegram và tạo bảng trên Neon. Mở Telegram nhắn /start cho bot.' : '❌ ' + (hook.description || 'Lỗi'), { headers:{ 'content-type':'text/plain; charset=utf-8' } });
    }
    return new Response('Bot sổ thu chi đang chạy.', { headers:{ 'content-type':'text/plain; charset=utf-8' } });
  },
  async scheduled(event, env, ctx) { ctx.waitUntil(remind(env, event.scheduledTime || Date.now())); },
};
