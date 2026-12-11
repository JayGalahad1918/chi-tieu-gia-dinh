// Chạy: node sotc/parse.test.mjs
import { parseMessage, learnKey, guessCategory } from './parse.js';

const T = '2026-12-11'; // thứ sáu
let fail = 0;
function check(msg, want, learned) {
  const r = parseMessage(msg, { today:T, learned });
  const got = r.items.map(i => ({ type:i.type, amount:i.amount, cat:i.cat, date:i.date, note:i.note }));
  const ok = want.length === got.length && want.every((w, k) => Object.entries(w).every(([key, v]) => got[k][key] === v));
  if (!ok) { fail++; console.log('✗', JSON.stringify(msg), '\n   muốn', JSON.stringify(want), '\n   được', JSON.stringify(got)); }
  else console.log('✓', msg, '→', got.map(g => `${g.type} ${g.amount} ${g.cat} ${g.date} "${g.note}"`).join(' | '));
}

check('sáng nay uống cà phê 30k', [{ type:'chi', amount:30000, cat:'ca-phe', date:T, note:'Uống cà phê' }]);
check('hôm nay tôi uống cà phê sáng 30k', [{ amount:30000, cat:'ca-phe', date:T }]);
check('cafe 45k', [{ amount:45000, cat:'ca-phe' }]);
check('hôm qua đổ xăng 80k với ăn trưa 45k', [{ amount:80000, cat:'di-lai', date:'2026-12-10' }, { amount:45000, cat:'an-uong', date:'2026-12-10' }]);
check('ăn trưa 45k với đồng nghiệp', [{ amount:45000, cat:'an-uong', note:'Ăn trưa với đồng nghiệp' }]);
check('tiền điện 1tr2', [{ amount:1200000, cat:'hoa-don' }]);
check('nhận lương 15tr', [{ type:'thu', amount:15000000, cat:'luong' }]);
check('luong thang 12 15 trieu', [{ type:'thu', amount:15000000, cat:'luong' }]);
check('+ 500k bạn trả nợ', [{ type:'thu', amount:500000 }]);
check('đi ăn với bạn 200k', [{ type:'chi', amount:200000, cat:'an-uong' }]);
check('bán điện thoại cũ 3tr5', [{ type:'thu', amount:3500000, cat:'ban-do' }]);
check('mua quà sinh nhật cho đứa em 250k', [{ amount:250000, cat:'qua-tang' }]);
check('Highlands 59.000', [{ amount:59000, cat:'ca-phe' }]);
check('grab 32,5k', [{ amount:32500, cat:'di-lai' }]);
check('1 triệu 200 nghìn tiền nhà', [{ amount:1200000, cat:'nha-o' }]);
check('cafe 30k, bánh mì 20k', [{ amount:30000, cat:'ca-phe' }, { amount:20000, cat:'an-uong' }]);
check('cafe 30k bánh mì 20k', [{ amount:30000, cat:'ca-phe' }, { amount:20000, cat:'an-uong' }]);
check('ngày 5/12 nạp 4g 70k', [{ amount:70000, cat:'hoa-don', date:'2026-12-05' }]);
check('thứ 2 mua thuốc 120k', [{ amount:120000, cat:'suc-khoe', date:'2026-12-07' }]);
check('chủ nhật xem phim 2 vé 180k', [{ amount:180000, cat:'giai-tri', date:'2026-12-06' }]);
check('7h30 ăn phở 50k', [{ amount:50000, cat:'an-uong' }]);
check('phở 50', [{ amount:50000, cat:'an-uong' }]);
check('mua thú bông 150k', [{ type:'chi', amount:150000 }]);
check('cơm bình thường 35k', [{ type:'chi', amount:35000, cat:'an-uong' }]);
check('xin chào', []);
check('mua quà sn đứa em hết 2 trăm rưỡi', [{ amount:250000, cat:'qua-tang', note:'Mua quà sn đứa em' }]);
check('1 triệu rưỡi tiền học', [{ amount:1500000, cat:'hoc-tap' }]);
check('Uống Highlands 65k', [{ amount:65000, cat:'ca-phe' }]);
check('đi siêu thị 2 củ', [{ amount:2000000, cat:'cho' }]);
check('bánh tráng trộn 25k', [{ amount:25000, cat:'khac' }]);
check('bánh tráng trộn 25k', [{ amount:25000, cat:'an-uong' }], { [learnKey('Bánh tráng trộn')]:'an-uong' });
check('tiền nước 150k và internet 220k', [{ amount:150000, cat:'hoa-don' }, { amount:220000, cat:'hoa-don' }]);

console.log(learnKey('Uống cà phê Highlands'), '|', learnKey('Tôi vừa mua bánh tráng trộn'));
console.log(guessCategory('trà đá vỉa hè', 'chi'));
console.log(fail ? `\n${fail} ca sai` : '\nTất cả đúng');
process.exit(fail ? 1 : 0);
