'use strict';
/* ===== Dữ liệu và trạng thái ===== */
const $ = s => document.querySelector(s), app = $('#app'), tabs = $('#tabs');
const SAVE = 'jlpt.v1', KEY = 'jlpt.key';
const TYPE = { kanji: 'Đọc chữ Hán', context: 'Điền từ', paraphrase: 'Từ gần nghĩa', usage: 'Cách dùng từ', grammar: 'Ngữ pháp', order: 'Sắp xếp câu ★', reading: 'Đọc hiểu', word: 'Nghĩa của từ', cloze: 'Điền từ đã học', gmean: 'Nghĩa mẫu câu', listen: 'Nghe hiểu' };
const LISTEN = { kadai: '課題理解', point: 'ポイント理解', gaiyo: '概要理解', sokuji: '即時応答' };
const STEPS = [1, 3, 7, 14, 30, 60];           // số ngày chờ giữa các lần ôn
const STAGES = 8, SLOTS = 13;                  // 8 chặng; chặng 1 có 12 buổi học và 1 buổi kiểm tra lớn
const NAMES = ['Khởi động', 'Mở rộng ngữ pháp', 'Hoàn tất ngữ pháp', 'So sánh mẫu dễ nhầm', 'Từ nhiều nghĩa, từ ghép', 'Đọc: tìm chủ trương', 'Đọc dài và so sánh', 'Tổng ôn trước luyện đề'];
const PASS = { n1: 100, n2: 90 }, WRITE_MIN = { n1: 35, n2: 35 };

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => iso(new Date());
const plus = (s, n) => { const d = new Date(s + 'T12:00'); d.setDate(d.getDate() + n); return iso(d); };
const diff = (a, b) => Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / 864e5);
const vn = s => s.split('-').reverse().slice(0, 2).map(Number).join('/');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ja = s => esc(s).replace(/&lt;(\/?)u&gt;/g, '<$1u>');
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const hasJa = s => /[\u3040-\u30ff\u4e00-\u9fff]/.test(s);
const J = s => `<span lang="ja">${ja(s)}</span>`;
const usd = n => '$' + (n < 1 ? n.toFixed(3) : n.toFixed(2));

const freshLv = () => ({ done: {}, srs: {}, wrong: {}, stats: {}, tests: [], exams: [] });
const fresh = () => ({ v: 1, level: '', minutes: 30, start: '', theoryEnd: '2027-05-23', examDate: '2027-07-04', days: {}, lv: { n1: freshLv(), n2: freshLv() }, ai: { model: 'claude-opus-5-6', cost: 0 }, exam: null });
let S = load();
function load() { try { const r = JSON.parse(localStorage.getItem(SAVE)); if (r && r.v === 1) return { ...fresh(), ...r }; } catch { /* dữ liệu hỏng thì bắt đầu mới */ } return fresh(); }
function save() { try { localStorage.setItem(SAVE, JSON.stringify(S)); } catch { toast('Máy hết chỗ lưu, tiến độ chưa được ghi lại'); } }
const L = () => S.lv[S.level], D = () => window.JLPT[S.level];
const getKey = () => localStorage.getItem(KEY) || '';
const active = () => { S.days[today()] = (S.days[today()] || 0) + 1; };
function streak() { let n = 0, d = today(); if (!S.days[d]) d = plus(d, -1); while (S.days[d]) { n++; d = plus(d, -1); } return n; }

const word = id => VOC[S.level].get(id), gram = id => GRA[S.level].get(id);
const VOC = {}, GRA = {}, QS = {};
for (const lv of ['n1', 'n2']) {
  VOC[lv] = new Map(); GRA[lv] = new Map(); QS[lv] = new Map();
  for (const d of window.JLPT[lv].days) {
    d.v.forEach(v => VOC[lv].set(v.id, v)); d.g.forEach(g => GRA[lv].set(g.id, g));
    d.q.forEach(q => QS[lv].set(q.id, q)); d.r.forEach(r => r.qs.forEach(q => QS[lv].set(q.id, { ...q, text: r })));
  }
}

/* ===== Lộ trình: mỗi buổi gồm vài phần ===== */
function slots() {
  const ds = D().days, out = [];
  ds.forEach((d, i) => {
    const id = `d${d.d}`, t = [{ id: id + 'v', k: 'vocab', d, t: 'Từ mới', s: d.vt, m: 9 }, { id: id + 'g', k: 'gram', d, t: 'Ngữ pháp', s: d.gt, m: 9 }, { id: id + 'q', k: 'quiz', d, t: 'Bài tập', s: '6 câu theo dạng đề thi', m: 7 }];
    if (d.r.length) t.push({ id: id + 'r', k: 'read', d, t: 'Đọc hiểu', s: d.r[0].title, m: 9 });
    if (ds[i + 1]?.c !== d.c) {   // buổi cuối của một cụm lý thuyết
      const days = ds.filter(x => x.c === d.c).map(x => x.d), n = days.length * 6;
      t.push({ id: `k${days[0]}`, k: 'test', t: 'Kiểm tra nhỏ', s: `${n} câu, cụm “${d.c}”`, days, n, m: Math.round(n * .6) });
    }
    out.push({ n: d.d, c: d.c, t });
  });
  out.push({ n: SLOTS, c: 'Tổng kết chặng', t: [{ id: 'big', k: 'test', big: 1, t: 'Kiểm tra lớn', s: '40 câu, cả chặng 1', days: ds.map(d => d.d), n: 40, m: 30 }] });
  return out;
}
const isDone = t => !!L().done[t.id];
const slotDone = s => s.t.every(isDone);
const due = () => Object.entries(L().srs).filter(([id, c]) => c.due <= today() && (word(id) || gram(id))).map(([id]) => id);
const learned = () => slots().filter(slotDone).length;
const phase = () => today() > S.theoryEnd ? 'exam' : 'theory';

/* ===== Khung màn hình ===== */
let tab = 'home', go = {}, leave = null, toastT;
const ICON = { home: '<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z"/>', path: '<path d="M6 20V5m0 0h11l-2.5 3.5L17 12H6"/>', exam: '<circle cx="12" cy="13" r="7"/><path d="M12 9.5V13l2.5 2M9.5 3h5"/>', ai: '<path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-7l-4 4v-4H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/>', me: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c.6-3.6 3.4-5.5 7-5.5s6.4 1.9 7 5.5"/>' };
const TABS = { home: 'Hôm nay', path: 'Lộ trình', exam: 'Thi thử', ai: 'Hỏi AI', me: 'Cài đặt' };
function show(html, acts = {}, full = true) {
  go = acts; app.innerHTML = html; app.classList.toggle('full', full); tabs.hidden = full;
  document.documentElement.dataset.lv = S.level || 'n1'; window.scrollTo(0, 0);
  if (!full) tabs.innerHTML = Object.entries(TABS).map(([k, v]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}" ${k === tab ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>${v}</button>`).join('');
}
function toast(s) { const t = $('#toast'); t.textContent = s; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600); }
document.addEventListener('click', e => {
  const b = e.target.closest('[data-a],[data-tab]'); if (!b || b.disabled) return;
  if (b.dataset.tab) { open(b.dataset.tab); return; }
  const f = go[b.dataset.a]; if (f) f(b.dataset.v, b);
});
function open(t) { if (leave) { leave(); leave = null; } tab = t; ({ home, path, exam: examTab, ai: aiTab, me })[t](); }
const back = () => open(tab);
const bar = p => `<div class="bar"><i style="width:${Math.max(0, Math.min(100, p))}%"></i></div>`;
const top_ = (p, label = 'Đóng') => `<div class="top"><button class="x" data-a="x" aria-label="${label}">✕</button>${bar(p)}</div>`;
function sure(text, yes, act, no) {
  show(`<div class="card" style="margin-top:20vh"><h1>${text}</h1><div class="stack" style="margin-top:18px"><button class="btn" data-a="n">Ở lại</button><button class="btn bad" data-a="y">${yes}</button></div></div>`, { y: act, n: no });
}

/* ===== Lần đầu mở ===== */
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function install() {
  show(`<h1>Đưa app ra màn hình chính</h1><p class="dim">Làm một lần, sau đó mở như app bình thường.</p>
  <div class="card"><ol class="steps"><li>Mở trang này bằng <b>Safari</b>.</li><li>Bấm nút <b>Chia sẻ</b> (ô vuông có mũi tên lên).</li><li>Chọn <b>Thêm vào MH chính</b>, rồi bấm <b>Thêm</b>.</li><li>Mở <b>Học JLPT</b> từ màn hình chính và học ở đó.</li></ol>
  <p class="sm dim">iPhone lưu tiến độ của Safari và của app riêng nhau, nên bạn cài xong rồi hãy bắt đầu học và nhập key.</p></div>
  <button class="btn alt" data-a="go">Xem thử ngay trong trình duyệt</button>`, { go: () => S.level ? open('home') : welcome() });
}
function welcome() {
  let mins = 30;
  const draw = () => show(`<h1>Bạn học cấp nào trên máy này?</h1><p class="dim">Mỗi máy một người, tiến độ lưu riêng.</p>
  <h2>Mỗi ngày học khoảng</h2><div class="seg">${[10, 30, 60].map(m => `<button data-a="m" data-v="${m}" class="${m === mins ? 'on' : ''}">${m} phút</button>`).join('')}</div>
  <div class="stack" style="margin-top:22px"><button class="btn" data-a="lv" data-v="n1">Học N1</button><button class="btn alt" data-a="lv" data-v="n2">Học N2</button></div>
  <p class="sm dim" style="margin-top:16px">Đổi lại lúc nào cũng được trong Cài đặt.</p>`, { m: v => { mins = +v; draw(); }, lv: v => { S.level = v; S.minutes = mins; S.start = S.start || today(); save(); open('home'); } });
  draw();
}

/* ===== Hôm nay ===== */
function home() {
  if (phase() === 'exam') return homeExam();
  const sl = slots(), cur = sl.find(s => !slotDone(s)), n = due().length, tasks = [];
  if (n) tasks.push({ id: 'srs', k: 'srs', t: 'Ôn thẻ đến hạn', s: `${n} thẻ`, m: Math.max(2, Math.ceil(Math.min(n, 60) / 6)) });
  if (cur) tasks.push(...cur.t);
  let sum = 0; const now = [], later = [];
  for (const t of tasks) { const d = t.id !== 'srs' && isDone(t); if (d || !now.some(x => !isDone(x)) || sum + t.m <= S.minutes + 5) { now.push(t); if (!d) sum += t.m; } else later.push(t); }
  const next = tasks.find(t => t.id === 'srs' || !isDone(t));
  const left = STAGES * SLOTS - learned(), days = Math.max(1, diff(today(), S.theoryEnd) + 1), week = Math.ceil(left / days * 7);
  const li = t => { const d = t.id !== 'srs' && isDone(t); return `<button data-a="t" data-v="${t.id}" class="${d ? 'done' : t === next ? 'now' : ''}"><span class="tick">${d ? '✓' : ''}</span><span class="grow"><span class="t">${t.t}</span><br><span class="sm dim">${esc(t.s)}</span></span><span class="sm dim num">${t.m} phút</span></button>`; };
  const W = Object.values(L().wrong).length;
  show(`<div class="row"><h1 class="grow">${cur ? (cur.n === SLOTS ? 'Kiểm tra lớn' : `Buổi ${cur.n}`) : 'Hết bài chặng 1'}</h1><button class="tag ac" style="border:0;min-height:36px" data-a="min">${S.minutes} phút ▾</button></div>
  ${next ? `<section class="hero"><h2>${next.t}</h2><p>${esc(next.s)}</p><button class="btn" data-a="t" data-v="${next.id}">${Object.keys(L().done).length ? 'Học tiếp' : 'Bắt đầu học'}</button></section>` : `<section class="hero"><h2>Xong phần đã soạn</h2><p>Chặng 2 đang được soạn. Trong lúc chờ, luyện thêm câu mới hoặc làm đề thi thử nhé.</p><button class="btn" data-a="ex">Làm đề thi thử</button></section>`}
  <div class="card count num"><div><b>${streak()}</b><span>ngày liên tiếp</span></div><div><b>${Math.max(0, diff(today(), S.examDate))}</b><span>ngày tới kỳ thi</span></div><div><b>${week}</b><span>buổi mỗi tuần để kịp</span></div></div>
  ${now.length ? `<h2>Hôm nay</h2><div class="list">${now.map(li).join('')}</div>` : ''}
  ${later.length ? `<h2>Nếu còn sức</h2><div class="list">${later.map(li).join('')}</div>` : ''}
  <h2>Luyện thêm</h2><div class="list">${W ? `<button data-a="wrong"><span class="grow">Làm lại câu sai</span><span class="tag gold num">${W} câu</span></button>` : ''}<button data-a="more"><span class="grow">Nhờ Claude ra câu mới<br><span class="sm dim">Chọn dạng bài bạn muốn luyện</span></span></button></div>`,
  { t: v => runTask(tasks.find(t => t.id === v)), min: pickMin, wrong: redo, more: pickMore, ex: () => open('exam') }, false);
}
function pickMin() { const o = [10, 30, 60]; S.minutes = o[(o.indexOf(S.minutes) + 1) % 3]; save(); home(); toast(`Hôm nay học ${S.minutes} phút`); }
function homeExam() {
  const w = Math.min(6, Math.floor(diff(S.theoryEnd, today()) / 7) + 1), n = due().length, plan = w <= 2 ? ['Hai đề rút gọn trong tuần', 'Mỗi đề chữa kỹ câu sai trong ngày'] : w <= 5 ? ['Một đề đầy đủ vào cuối tuần, bấm giờ như thật', 'Các ngày còn lại vá phần yếu nhất'] : ['Làm 公式問題集 làm mốc cuối', 'Ôn nhẹ câu sai, giữ giấc ngủ'];
  const W = Object.values(L().wrong).length;
  show(`<h1>Giai đoạn thi thử, tuần ${w}</h1><section class="hero"><h2>${plan[0]}</h2><p>${plan[1]}</p><button class="btn" data-a="ex">Vào thi thử</button></section>
  <div class="card count num"><div><b>${Math.max(0, diff(today(), S.examDate))}</b><span>ngày tới kỳ thi</span></div><div><b>${L().exams.length}</b><span>đề đã làm</span></div></div>
  <div class="list">${n ? `<button data-a="srs"><span class="grow">Ôn thẻ đến hạn</span><span class="tag num">${n}</span></button>` : ''}${W ? `<button data-a="wrong"><span class="grow">Làm lại câu sai</span><span class="tag gold num">${W}</span></button>` : ''}<button data-a="more"><span class="grow">Nhờ Claude ra câu cho phần yếu</span></button><button data-a="path"><span class="grow">Xem lại bài lý thuyết</span></button></div>`,
  { ex: () => open('exam'), srs: () => runTask({ k: 'srs' }), wrong: redo, more: pickMore, path: () => open('path') }, false);
}

/* ===== Lộ trình ===== */
function path() {
  const sl = slots(), cur = sl.find(s => !slotDone(s)), n = learned();
  const stEnd = i => plus(S.start, Math.round(diff(S.start, S.theoryEnd) * i / STAGES));
  show(`<h1>Lộ trình ${S.level.toUpperCase()}</h1><p class="dim">Lý thuyết tới ${vn(S.theoryEnd)}, rồi thi thử tới ngày thi ${vn(S.examDate)}.</p>
  <div class="card"><div class="row" style="margin-bottom:8px"><h3 class="grow">Chặng 1: ${NAMES[0]}</h3><span class="sm dim num">${n}/${SLOTS} buổi</span></div>${bar(n / SLOTS * 100)}</div>
  ${[...new Set(sl.map(s => s.c))].map(c => { const g = sl.filter(s => s.c === c); return `<h2>${esc(c)}</h2><div class="list">${g.map(s => { const d = slotDone(s), day = D().days.find(x => x.d === s.n); return `<button data-a="s" data-v="${s.n}" class="${d ? 'done' : s === cur ? 'now' : ''}"><span class="tick">${d ? '✓' : ''}</span><span class="grow"><span class="t">${day ? `Buổi ${s.n}` : 'Kiểm tra lớn'}</span><br><span class="sm dim">${esc(day ? day.gt : s.t[0].s)}</span></span>${s.t.some(t => t.k === 'test') ? `<span class="tag ${day ? 'ac' : 'gold'}">${day ? 'có KT nhỏ' : 'cuối chặng'}</span>` : ''}</button>`; }).join('')}</div>`; }).join('')}
  <h2>Các chặng sau</h2><div class="list">${NAMES.slice(1).map((x, i) => `<div><span class="grow">Chặng ${i + 2}: ${x}<br><span class="sm dim num">tới khoảng ${vn(stEnd(i + 2))}, có kiểm tra lớn</span></span><span class="tag">đang soạn</span></div>`).join('')}
  <div><span class="grow"><b>Giai đoạn thi thử</b><br><span class="sm dim num">${vn(plus(S.theoryEnd, 1))} tới ${vn(S.examDate)}</span></span><span class="tag gold">6 tuần</span></div></div>`,
  { s: v => slotView(+v) }, false);
}
function slotView(n) {
  const s = slots()[n - 1];
  show(`<div class="top"><button class="x" data-a="x" aria-label="Quay lại">✕</button><h1>${n === SLOTS ? 'Kiểm tra lớn' : `Buổi ${n}`}</h1></div><div class="list">${s.t.map(t => `<button data-a="t" data-v="${t.id}" class="${isDone(t) ? 'done' : ''}"><span class="tick">${isDone(t) ? '✓' : ''}</span><span class="grow"><span class="t">${t.t}</span><br><span class="sm dim">${esc(t.s)}</span></span><span class="sm dim">${isDone(t) ? 'Học lại' : t.m + ' phút'}</span></button>`).join('')}</div>`,
  { x: back, t: v => runTask(s.t.find(t => t.id === v)) });
}

/* ===== Chạy từng phần ===== */
function runTask(t) {
  if (t.k === 'srs') return cards(shuffle(due()).slice(0, 60), 'review', back);
  const fin = () => { if (!L().done[t.id]) L().done[t.id] = today(); active(); save(); finish(t); };
  if (t.k === 'vocab') cards(t.d.v.map(v => v.id), 'new', () => { t.d.v.forEach(v => addCard(v.id)); save(); quiz(shuffle(t.d.v.map((v, i) => i % 2 ? qWord(v, t.d.v) : qCloze(v, t.d.v))), { title: 'Kiểm tra nhanh từ mới', end: fin }); });
  if (t.k === 'gram') grammar(t.d.g, () => { t.d.g.forEach(g => addCard(g.id)); fin(); });
  if (t.k === 'quiz') quiz(t.d.q, { title: 'Bài tập', end: fin });
  if (t.k === 'read') reading(t.d.r[0], fin);
  if (t.k === 'test') test(t, fin);
}
function finish(t) {
  const sl = slots(), s = sl.find(x => x.t.some(y => y.id === t.id)), nx = s.t.find(x => !isDone(x)), full = !nx;
  show(`<div class="card" style="margin-top:16vh;text-align:center"><p class="big" aria-hidden="true">${full ? '🎉' : '👍'}</p><h1>${full ? (t.big ? 'Xong chặng 1' : `Xong buổi ${s.n}`) : `Xong phần ${t.t.toLowerCase()}`}</h1><p class="dim">${full ? 'Nghỉ được rồi. Thẻ hôm nay sẽ quay lại đúng lúc sắp quên.' : `Tiếp theo: ${nx.t.toLowerCase()}, khoảng ${nx.m} phút.`}</p></div>
  <div class="stack">${nx ? '<button class="btn" data-a="n">Học tiếp</button>' : ''}<button class="btn ${nx ? 'plain' : ''}" data-a="h">Về trang chính</button></div>`, { n: () => runTask(nx), h: () => open('home') });
}
function addCard(id) { if (!L().srs[id]) L().srs[id] = { b: 0, due: plus(today(), 1) }; }
function grade(id, ok) { const c = L().srs[id] || { b: 0 }; c.b = ok ? Math.min(c.b + 1, STEPS.length - 1) : 0; c.due = plus(today(), STEPS[c.b]); L().srs[id] = c; }

/* ----- Thẻ ----- */
const mark = s => ja(s).replace(/\{(.+?)\}/g, '<b>$1</b>');
function cards(ids, mode, end) {
  let q = [...ids], i = 0, open_ = false; const total = ids.length;
  const back_ = id => { const v = word(id); if (v) return `${v.y && v.y !== v.w ? `<div class="y" lang="ja">${esc(v.y)}</div>` : ''}${v.hv ? `<div class="hv">${esc(v.hv)}</div>` : ''}<div class="m">${esc(v.m)}</div><div class="ex"><p lang="ja">${mark(v.ex)}</p><p class="sm dim">${esc(v.vi)}</p></div>`; const g = gram(id); return `<div class="m">${esc(g.m)}</div><div class="sm dim">${J(g.form)}</div><div class="ex"><p lang="ja">${ja(g.ex[0][0])}</p><p class="sm dim">${esc(g.ex[0][1])}</p></div>`; };
  const draw = () => {
    if (i >= q.length) { active(); save(); return end(); }
    const id = q[i], v = word(id);
    show(`${top_(Math.min(i, total) / total * 100)}<div class="card word" ${open_ ? '' : 'data-a="flip"'}><div class="w" lang="ja" ${v ? '' : 'style="font-size:1.8rem"'}>${ja(v ? v.w : gram(id).p)}</div>${open_ ? back_(id) : '<div class="dim sm">Nhớ cách đọc và nghĩa rồi hãy mở</div>'}</div>
    ${!open_ ? '<button class="btn" data-a="flip">Mở đáp án</button>' : mode === 'new' ? '<button class="btn" data-a="ok">Từ tiếp theo</button>' : '<div class="two"><button class="btn bad" data-a="no">Quên</button><button class="btn" data-a="ok">Nhớ</button></div>'}`,
    { x: () => { save(); back(); }, flip: () => { open_ = true; draw(); }, ok: () => { if (mode === 'review' && i < total) grade(id, true); i++; open_ = false; draw(); }, no: () => { grade(id, false); q.push(id); i++; open_ = false; draw(); } });
  };
  draw();
}
function grammar(gs, end) {
  let i = 0;
  const draw = () => { const g = gs[i]; show(`${top_(i / gs.length * 100)}<article class="card g"><p class="p" lang="ja">${ja(g.p)}</p><p><b>${esc(g.m)}</b></p><p class="sm"><span class="dim">Cách nối: </span>${J(g.form)}</p>${g.ex.map(([a, b]) => `<div class="ex"><p lang="ja">${ja(a)}</p><p class="sm dim">${esc(b)}</p></div>`).join('')}<p class="note sm">${esc(g.note)}</p></article>
  <div class="stack"><button class="btn" data-a="n">${i < gs.length - 1 ? 'Mẫu tiếp theo' : 'Xong'}</button><button class="btn plain" data-a="ai">Hỏi thêm về mẫu này</button></div>`, { x: back, n: () => ++i < gs.length ? draw() : end(), ai: () => askPanel(`Giảng kỹ hơn mẫu ngữ pháp ${S.level.toUpperCase()} 「${g.p}」 (${g.m}): sắc thái, mẫu dễ nhầm và cách phân biệt, 2 ví dụ mới có dịch, bẫy hay gặp trong đề.`, draw) }); };
  draw();
}

/* ----- Câu tự sinh ----- */
const pick = (list, not, n) => shuffle([...new Set(list)].filter(x => !not.includes(x))).slice(0, n);
const allV = () => [...VOC[S.level].values()];
function qWord(v) { return { id: 'w:' + v.id, t: 'word', q: `「${v.w}」${v.y ? `（${v.y}）` : ''} nghĩa là gì?`, o: [v.m, ...pick(allV().map(x => x.m), [v.m], 3)], e: `${v.ex.replace(/[{}]/g, '')} ${v.vi}` }; }
function qCloze(v, near) { const w = v.ex.match(/\{(.+?)\}/)[1], f = x => x.ex.match(/\{(.+?)\}/)[1]; return { id: 'c:' + v.id, t: 'cloze', q: v.ex.replace(/\{.+?\}/, '（　）'), hint: v.vi, o: [w, ...pick(near.map(f), [w], 3)], e: `${v.w}${v.y ? `（${v.y}）` : ''}: ${v.m}` }; }
function qGram(g) { return { id: 'g:' + g.id, t: 'gmean', q: `「${g.p}」 có nghĩa nào?`, o: [g.m, ...pick([...GRA[S.level].values()].map(x => x.m), [g.m], 3)], e: `${g.ex[1][0]} ${g.ex[1][1]}` }; }
function byId(id) {
  const [k, r] = id.includes(':') ? id.split(':') : ['', id], near = v => D().days.find(d => d.v.includes(v)).v;
  if (k === 'w') return word(r) && qWord(word(r)); if (k === 'c') return word(r) && qCloze(word(r), near(word(r))); if (k === 'g') return gram(r) && qGram(gram(r));
  return QS[S.level].get(id) || L().wrong[id]?.q;
}

/* ----- Làm câu hỏi: hiện đáp án ngay ----- */
function record(q, ok) {
  const s = L().stats[q.t] = L().stats[q.t] || [0, 0]; s[1]++; if (ok) s[0]++;
  const w = L().wrong;
  if (!ok) w[q.id] = { n: 0, ...(String(q.id).startsWith('ai') && { q: { ...q, text: undefined } }) };
  else if (w[q.id] && ++w[q.id].n >= 2) delete w[q.id];
}
const optHtml = (o, i, cls = '', dis = '') => `<button class="opt ${cls}" data-a="o" data-v="${i}" ${dis}><i>${i + 1}</i><span ${hasJa(o) ? 'lang="ja"' : ''}>${ja(o)}</span></button>`;
const readHtml = r => `<article class="card read ${/^〈|^件名/.test(r.text[0]) ? 'info' : ''}" lang="ja">${r.text.map(p => `<p>${ja(p)}</p>`).join('')}</article>`;
const qHtml = q => `<p class="sm dim">${TYPE[q.t] || ''}</p><div class="q" ${hasJa(q.q) ? 'lang="ja"' : ''}>${ja(q.q)}</div>${q.hint ? `<p class="sm dim" style="margin-top:-10px">${esc(q.hint)}</p>` : ''}`;
function quiz(list, { title, end, silent }) {
  let i = 0, good = 0; const log = [];
  if (!list.length) return end(0, 0, log);
  const draw = () => {
    if (i >= list.length) { active(); save(); return end(good, list.length, log); }
    const q = list[i], order = shuffle(q.o.map((_, k) => k));
    let sel = -1;
    const paint = () => {
      const done = sel >= 0, ok = order[sel] === 0;
      show(`${top_(i / list.length * 100)}<p class="sm dim num" style="margin:-8px 0 12px">${title} · ${i + 1}/${list.length}</p>${q.text ? readHtml(q.text) : ''}${qHtml(q)}
      ${order.map((k, n) => optHtml(q.o[k], n, done && !silent ? (k === 0 ? 'ok' : n === sel ? 'no' : '') : n === sel ? 'sel' : '', done ? 'disabled' : '')).join('')}
      ${done && !silent ? `<div class="fb ${ok ? '' : 'no'}" id="fb"><p><b>${ok ? 'Đúng rồi' : 'Chưa đúng'}</b></p><p ${hasJa(q.e) ? 'lang="ja"' : ''}>${ja(q.e)}</p></div><div class="stack"><button class="btn" data-a="n">Tiếp</button><button class="btn plain" data-a="ai">Hỏi Claude về câu này</button></div>` : ''}`, {
        x: () => sure('Dừng ở đây? Phần này sẽ làm lại từ đầu.', 'Dừng', () => { save(); back(); }, paint),
        o: v => { if (sel >= 0) return; sel = +v; const right = order[sel] === 0; record(q, right); if (right) good++; log.push({ q, right, pick: q.o[order[sel]] }); save(); if (silent) { i++; draw(); } else { paint(); $('#fb').scrollIntoView({ block: 'nearest' }); } },
        n: () => { i++; draw(); }, ai: () => askPanel(whyPrompt(q, q.o[order[sel]]), paint),
      });
    };
    paint();
  };
  draw();
}
const whyPrompt = (q, p) => `Câu hỏi luyện thi ${S.level.toUpperCase()} dạng "${TYPE[q.t]}":\n${q.text ? q.text.text.join('\n') + '\n\n' : ''}${q.q}\nCác lựa chọn: ${q.o.join(' / ')}\nĐáp án đúng: ${q.o[0]}\nMình chọn: ${p}\n\nGiải thích vì sao đáp án này đúng, từng lựa chọn còn lại sai ở đâu, và mẹo để lần sau nhận ra.`;
function reading(r, end) {
  let showVi = false;
  const intro = () => show(`<div class="top"><button class="x" data-a="x" aria-label="Đóng">✕</button><h1 lang="ja">${esc(r.title)}</h1></div>${readHtml(r)}${showVi ? `<div class="note" style="margin:0 0 12px"><b>Ý chính</b><br>${esc(r.vi)}</div>` : ''}<div class="stack"><button class="btn" data-a="n">Trả lời câu hỏi</button>${showVi ? '' : '<button class="btn plain" data-a="vi">Khó quá, xem ý chính tiếng Việt</button>'}</div>`,
    { x: back, vi: () => { showVi = true; intro(); }, n: () => quiz(r.qs.map(q => ({ ...q, text: r })), { title: 'Đọc hiểu', end: () => { showVi ? end() : recap(); } }) });
  const recap = () => show(`<h1 lang="ja">${esc(r.title)}</h1><div class="note" style="margin:12px 0"><b>Ý chính</b><br>${esc(r.vi)}</div>${readHtml(r)}<button class="btn" data-a="n">Xong</button>`, { n: end });
  intro();
}

/* ----- Kiểm tra nhỏ, kiểm tra lớn ----- */
function test(t, fin) {
  const ds = D().days.filter(d => t.days.includes(d.d)), n = t.n;
  const own = shuffle(ds.flatMap(d => d.q)).slice(0, Math.round(n * .4)), gr = shuffle(ds.flatMap(d => d.g)).slice(0, Math.round(n * .2)).map(qGram);
  const vs = shuffle(ds.flatMap(d => d.v.map(v => [v, d.v]))).slice(0, n - own.length - gr.length).map(([v, near], i) => i % 3 ? qCloze(v, near) : qWord(v));
  const go_ = () => quiz(shuffle([...own, ...gr, ...vs]), { title: t.t, silent: true, end: (good, total, log) => {
    const p = Math.round(good / total * 100), ok = p >= 70; L().tests.push({ id: t.id, d: today(), p }); save();
    const by = {}; log.forEach(x => { const b = by[x.q.t] = by[x.q.t] || [0, 0]; b[1]++; if (x.right) b[0]++; });
    show(`<h1>${t.t}</h1><div class="card"><p class="big num">${p}%</p><p>${ok ? 'Đạt mốc 70%. Cứ đi tiếp nhé.' : 'Chưa tới mốc 70%. Bạn có thể làm lại câu sai trước, hoặc vẫn đi tiếp nếu muốn.'}</p><table class="num">${Object.entries(by).map(([k, [a, b]]) => `<tr><td>${TYPE[k]}</td><td>${a}/${b}</td></tr>`).join('')}</table></div>
    <h2>Câu sai</h2>${reviewList(log.filter(x => !x.right))}<div class="stack"><button class="btn" data-a="n">Đi tiếp</button>${ok ? '' : '<button class="btn alt" data-a="r">Làm bài kiểm tra khác</button>'}</div>`, { n: fin, r: () => test(t, fin) });
  } });
  show(`<div class="top"><button class="x" data-a="x" aria-label="Đóng">✕</button></div><h1>${t.t}</h1><p class="dim">${t.s}. Đáp án chỉ hiện sau khi làm xong.</p>${t.big ? '<p>Bài này gom cả chặng. Từ 70% là vững để sang chặng sau.</p>' : ''}<button class="btn" data-a="n">Bắt đầu</button>`, { x: back, n: go_ });
}
const reviewList = xs => xs.length ? xs.map(x => `<div class="card"><p class="sm dim">${TYPE[x.q.t]}</p><p ${hasJa(x.q.q) ? 'lang="ja"' : ''}>${ja(x.q.q)}</p><p class="sm">Đáp án: <b>${J(x.q.o[x.q.a || 0])}</b>${x.pick ? `<br><span class="dim">Bạn chọn: ${J(x.pick)}</span>` : '<br><span class="dim">Bạn bỏ trống</span>'}</p><p class="sm" style="margin:0" ${hasJa(x.q.e) ? 'lang="ja"' : ''}>${ja(x.q.e)}</p></div>`).join('') : '<p class="dim">Không có câu nào sai.</p>';
function redo() { const l = shuffle(Object.keys(L().wrong)).map(byId).filter(Boolean).slice(0, 20); quiz(l, { title: 'Câu từng sai', end: (g, n) => { toast(`Đúng ${g}/${n}. Đúng hai lần thì câu rời danh sách.`); back(); } }); }

/* ===== Thi thử ===== */
function examTab() {
  const ex = L().exams, last = ex.at(-1);
  const rows = Object.entries(L().stats).filter(([, s]) => s[1] >= 5).map(([k, [a, b]]) => [k, a / b]).sort((a, b) => a[1] - b[1]).slice(0, 3);
  show(`<h1>Thi thử ${S.level.toUpperCase()}</h1>
  ${S.exam ? `<section class="hero"><h2>Bài thi đang dở</h2><p>Đồng hồ vẫn chạy theo giờ thật.</p><button class="btn" data-a="res">Quay lại bài thi</button></section>` : ''}
  <div class="card"><div class="row"><h3 class="grow">Đề rút gọn số 1</h3><span class="tag ac num">${Math.round(WRITE_MIN[S.level] + ((D().exams[0].marks || []).at(-1)?.e || 600) / 60)} phút</span></div><p class="dim sm" style="margin-top:6px">24 câu chữ và đọc trong ${WRITE_MIN[S.level]} phút, sau đó 10 câu nghe. Phần nghe phát một lượt, không dừng, giống phòng thi.</p><button class="btn ${S.exam ? 'alt' : ''}" data-a="st">Bắt đầu đề mới</button></div>
  <div class="list"><div><span class="grow">Đề đầy đủ<br><span class="sm dim">Dành cho giai đoạn từ ${vn(plus(S.theoryEnd, 1))}</span></span><span class="tag">đang soạn</span></div>
  <button data-a="off"><span class="grow">Nhập điểm 公式問題集<br><span class="sm dim">Đề chính thức tải ở jlpt.jp, làm mốc chuẩn nhất</span></span></button></div>
  ${last ? `<h2>Kết quả</h2><div class="list">${ex.map((x, i) => `<button data-a="see" data-v="${i}"><span class="grow">${esc(x.name)}<br><span class="sm dim num">${vn(x.d)} · chữ ${x.s[0]}, đọc ${x.s[1]}, nghe ${x.s[2]}</span></span><b class="num">${x.s[0] + x.s[1] + x.s[2]}</b></button>`).reverse().join('')}</div>` : ''}
  ${rows.length ? `<h2>Phần đang yếu nhất</h2><div class="list">${rows.map(([k, p]) => `<button data-a="weak" data-v="${k}"><span class="grow">${TYPE[k]}</span><span class="dim num">${Math.round(p * 100)}% đúng</span></button>`).join('')}</div>` : ''}`,
  { st: startExam, res: () => S.exam.part === 'w' ? written() : listenIntro(), off: official, see: v => ex[v].a ? examReview(ex[v]) : toast('Điểm này do bạn tự nhập'), weak: v => more(v) }, false);
}
function official() {
  show(`<div class="top"><button class="x" data-a="x" aria-label="Đóng">✕</button><h1>Điểm 公式問題集</h1></div><p class="dim">Nhập số câu đúng và tổng số câu mỗi phần, app quy ước chừng ra thang 60.</p>
  ${['Từ vựng, ngữ pháp', 'Đọc hiểu', 'Nghe'].map((t, i) => `<div class="two"><label class="f"><span>${t}: đúng</span><input inputmode="numeric" id="a${i}"></label><label class="f"><span>Tổng câu</span><input inputmode="numeric" id="b${i}"></label></div>`).join('')}<button class="btn" data-a="ok">Lưu kết quả</button>`,
  { x: back, ok: () => { const s = [0, 1, 2].map(i => { const a = +$('#a' + i).value, b = +$('#b' + i).value; return b > 0 && a >= 0 && a <= b ? Math.round(a / b * 60) : NaN; }); if (s.some(isNaN)) return toast('Số câu đúng cần nhỏ hơn hoặc bằng tổng số câu'); L().exams.push({ name: '公式問題集', d: today(), s }); save(); back(); } });
}
function examQs() { const E = D().exams[0]; return [...E.q, ...E.r.flatMap(r => r.qs.map(q => ({ ...q, text: r })))]; }
function startExam() {
  const go_ = () => { const E = D().exams[0]; S.exam = { part: 'w', end: Date.now() + WRITE_MIN[S.level] * 6e4, lv: S.level, ans: {}, ord: Object.fromEntries([...examQs(), ...E.l].map(q => [q.id, q.lines && (q.t === 'gaiyo' || q.t === 'sokuji') ? q.o.map((_, i) => i) : shuffle(q.o.map((_, i) => i))])), i: 0 }; save(); written(); };
  S.exam ? sure('Bỏ bài thi đang dở để làm đề mới?', 'Làm đề mới', go_, back) : go_();
}
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function written() {
  const X = S.exam, qs = examQs(); let tm;
  const stop = () => { clearInterval(tm); leave = null; }; leave = stop;
  const next = () => { stop(); X.part = 'l'; save(); listenIntro(); };
  const draw = () => {
    const q = qs[X.i], ord = X.ord[q.id], n = Object.keys(X.ans).filter(k => qs.some(x => x.id === k)).length;
    show(`<div class="top"><button class="x" data-a="x" aria-label="Thoát">✕</button>${bar((X.i + 1) / qs.length * 100)}<b class="num" id="ck"></b></div><p class="sm dim num" style="margin-top:-8px">Câu ${X.i + 1}/${qs.length} · đã trả lời ${n}</p>${q.text ? readHtml(q.text) : ''}${qHtml(q)}${ord.map((k, j) => optHtml(q.o[k], j, X.ans[q.id] === k ? 'sel' : '')).join('')}
    <div class="two"><button class="btn alt" data-a="p" ${X.i ? '' : 'disabled'}>Câu trước</button><button class="btn" data-a="n">${X.i < qs.length - 1 ? 'Câu sau' : 'Nộp phần này'}</button></div>`, {
      x: () => { stop(); back(); toast('Bài thi đã lưu, đồng hồ vẫn chạy'); }, o: v => { X.ans[q.id] = ord[+v]; save(); const y = scrollY; draw(); scrollTo(0, y); }, p: () => { X.i--; save(); draw(); },
      n: () => { if (X.i < qs.length - 1) { X.i++; save(); draw(); } else { const miss = qs.length - n; miss ? sure(`Còn ${miss} câu chưa trả lời. Nộp luôn?`, 'Nộp', next, draw) : next(); } } });
    tick();
  };
  const tick = () => { const s = (X.end - Date.now()) / 1000; if (s <= 0) { toast('Hết giờ phần chữ và đọc'); return next(); } const c = $('#ck'); if (c) c.textContent = clock(s); };
  tm = setInterval(tick, 1000); if (X.end <= Date.now()) return tick(); draw();
}
let audioUrl = {};
async function getAudio(lv) { if (!audioUrl[lv]) { const r = await fetch(`audio/thi-${lv}.mp3`); if (!r.ok) throw 0; audioUrl[lv] = URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: 'audio/mpeg' })); } return audioUrl[lv]; }
function listenIntro() {
  show(`<div class="top"><button class="x" data-a="x" aria-label="Thoát">✕</button></div><h1>Phần nghe</h1><p>10 câu, phát một lượt từ đầu tới cuối và không dừng lại được. Bạn đeo tai nghe và mở loa đủ to nhé.</p><p class="dim">Dạng 3 và 4 chỉ có số trên màn hình, câu trả lời nằm trong lời đọc.</p><button class="btn" data-a="n" disabled>Đang tải bài nghe…</button>`, { x: back, n: listening });
  const b = app.querySelector('.btn');
  getAudio(S.level).then(() => { b.disabled = false; b.textContent = 'Bắt đầu nghe'; }).catch(() => { b.textContent = 'Chưa tải được. Kiểm tra mạng rồi mở lại'; });
}
function listening() {
  const X = S.exam, E = D().exams[0], M = E.marks, a = new Audio(audioUrl[S.level]); let cur = -2, closed = false;
  const stop = () => { closed = true; a.pause(); leave = null; }; leave = stop;
  const draw = () => {
    const q = E.l[cur], sec = q ? E.l.slice(0, cur + 1).filter(x => x.t === q.t).length : 0;
    show(`<div class="top"><button class="x" data-a="x" aria-label="Thoát">✕</button>${bar((cur + 1) / E.l.length * 100)}<b class="num" id="ck"></b></div>${q ? `<p class="sm dim"><span lang="ja">${LISTEN[q.t]}</span> · ${sec}番</p>${q.t === 'kadai' || q.t === 'point' ? X.ord[q.id].map((k, n) => optHtml(q.o[k], n, X.ans[q.id] === k ? 'sel' : '')).join('') : `<p class="dim">Nghe rồi chọn số.</p>${q.o.map((_, n) => optHtml('', n, X.ans[q.id] === n ? 'sel' : '')).join('')}`}` : '<p class="q">Bài nghe đang bắt đầu. Lắng nghe hướng dẫn nhé.</p>'}<div id="rs"></div>`, {
      x: () => sure('Thoát thì phần nghe phải làm lại từ đầu.', 'Thoát', () => { stop(); back(); }, draw),
      o: v => { X.ans[q.id] = X.ord[q.id][+v]; save(); draw(); }, r: () => a.play() });
    if (a.paused && a.currentTime > 0 && !a.ended) resume();
  };
  const resume = () => { const r = $('#rs'); if (r) r.innerHTML = '<button class="btn alt" data-a="r">Âm thanh bị ngắt, bấm để nghe tiếp</button>'; };
  a.ontimeupdate = () => { if (closed) return; const n = M.reduce((x, m, i) => a.currentTime >= m.s ? i : x, -1); if (n !== cur) { cur = n; draw(); } const c = $('#ck'); if (c && a.duration) c.textContent = clock(a.duration - a.currentTime); };
  a.onpause = () => { if (!closed && !a.ended) resume(); }; a.onplaying = () => { const r = $('#rs'); if (r) r.innerHTML = ''; };
  a.onended = () => { stop(); grade_(); }; a.onerror = () => { if (!closed) { stop(); listenIntro(); toast('Không phát được âm thanh, thử lại nhé'); } };
  cur = -1; draw(); a.play().catch(resume);
}
function grade_() {
  const X = S.exam, E = D().exams[0], ok = q => X.ans[q.id] === (q.a || 0), rd = E.r.flatMap(r => r.qs), pc = l => Math.round(l.filter(ok).length / l.length * 60);
  [...examQs(), ...E.l].forEach(q => { const t = q.lines ? 'listen' : q.t, s = L().stats[t] = L().stats[t] || [0, 0]; s[1]++; if (ok(q)) s[0]++; });
  const r = { name: 'Đề rút gọn số 1', d: today(), s: [pc(E.q), pc(rd), pc(E.l)], a: X.ans }; L().exams.push(r); S.exam = null; active(); save(); examReview(r);
}
function examReview(r) {
  const E = D().exams[0], tot = r.s[0] + r.s[1] + r.s[2], low = r.s.some(x => x < 19), pass = tot >= PASS[S.level] && !low, w = q => r.a[q.id] !== (q.a || 0); let a = null, end = 0;
  leave = () => a && a.pause();
  show(`<div class="top"><button class="x" data-a="x" aria-label="Đóng">✕</button><h1>${esc(r.name)}</h1></div><div class="card"><p class="big num">${tot}<span class="dim" style="font-size:1rem">/180</span></p><p>${pass ? 'Trên mốc đỗ' : low ? 'Có phần dưới 19 điểm, mức điểm liệt' : `Còn thiếu ${PASS[S.level] - tot} điểm so với mốc đỗ ${PASS[S.level]}`}</p><div class="score">${['Từ vựng, ngữ pháp', 'Đọc hiểu', 'Nghe'].map((t, i) => `<div><div class="row sm"><span class="grow">${t}</span><b class="num">${r.s[i]}/60</b></div>${bar(r.s[i] / 60 * 100)}</div>`).join('')}</div><p class="sm dim" style="margin:12px 0 0">Điểm ước chừng theo tỷ lệ câu đúng. JLPT thật chấm theo độ khó từng câu và đề này ngắn, nên chỉ để tham khảo.</p></div>
  <h2>Câu chữ và đọc bị sai</h2>${reviewList(examQs().filter(w).map(q => ({ q, pick: q.o[r.a[q.id]] })))}
  <h2>Bài nghe</h2>${E.l.map((q, i) => `<details class="card"><summary class="row"><span class="grow"><span lang="ja">${LISTEN[q.t]}</span> câu ${E.l.slice(0, i + 1).filter(x => x.t === q.t).length}</span><span class="tag ${w(q) ? 'gold' : 'ac'}">${w(q) ? 'Sai' : 'Đúng'}</span></summary><button class="btn alt" style="margin:12px 0" data-a="pl" data-v="${i}">Nghe lại câu này</button><div lang="ja">${q.s ? `<p>${esc(q.s)}</p>` : ''}${q.lines.map(([k, t]) => `<p><span class="dim">${k[0] === 'F' ? '女' : '男'}：</span>${esc(t)}</p>`).join('')}${q.q ? `<p><b>${esc(q.q)}</b></p>` : ''}</div><p>Đáp án: <b>${J(q.o[q.a])}</b>${r.a[q.id] == null ? '<br><span class="dim">Bạn bỏ trống</span>' : w(q) ? `<br><span class="dim">Bạn chọn: ${J(q.o[r.a[q.id]])}</span>` : ''}</p><p class="sm" style="margin:0">${ja(q.e)}</p></details>`).join('')}<button class="btn" data-a="x">Xong</button>`,
  { x: back, pl: async v => { try { const u = await getAudio(S.level); if (!a) { a = new Audio(u); a.ontimeupdate = () => { if (a.currentTime >= end) a.pause(); }; } end = E.marks[v].w; a.currentTime = E.marks[v].s; a.play(); } catch { toast('Chưa tải được bài nghe'); } } });
}

/* ===== Claude ===== */
const SYS = () => `Bạn là gia sư luyện thi JLPT ${S.level.toUpperCase()} cho người Việt sống ở Nhật (đã đỗ ${S.level === 'n1' ? 'N2' : 'N3'}). Trả lời bằng tiếng Việt, thân thiện, xưng "mình", gọi "bạn". Đi thẳng vào ý chính, gọn, dễ đọc trên điện thoại, không dùng bảng. Ví dụ tiếng Nhật kèm cách đọc cho chữ khó trong ngoặc và bản dịch. Tận dụng âm Hán Việt khi có ích. Nếu không chắc thì nói rõ là không chắc.`;
const needKey = after => { if (getKey()) return true; show(`<div class="top"><button class="x" data-a="x" aria-label="Đóng">✕</button><h1>Cần key Claude</h1></div><p>Phần này gọi Claude nên cần API key. Bài học và đề thi thử vẫn dùng được khi không có key.</p><button class="btn" data-a="k">Nhập key</button>`, { x: after, k: () => keyView(after) }); return false; };
const spend = c => { S.ai.cost += c; save(); };
function md(s) {
  const inl = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(.+?)`/g, '$1'); let out = '', li = '';
  for (const l of s.split('\n')) { const m = l.match(/^\s*(?:[-*•]|(\d+)[.)])\s+(.*)/); const k = m ? (m[1] ? 'ol' : 'ul') : ''; if (li && k !== li) { out += `</${li}>`; li = ''; } if (m) { if (!li) { out += `<${k}${m[1] ? ` start="${m[1]}"` : ''}>`; li = k; } out += `<li>${inl(m[2])}</li>`; } else if (/^#+\s/.test(l)) out += `<p><b>${inl(l.replace(/^#+\s/, ''))}</b></p>`; else if (l.trim() && !/^-{3,}$/.test(l.trim())) out += `<p>${inl(l)}</p>`; }
  return out + (li ? `</${li}>` : '');
}
async function talk(messages, box) {
  const c = new AbortController(); leave = () => c.abort();
  try { const r = await window.AI.run({ key: getKey(), model: S.ai.model, system: SYS(), messages, signal: c.signal, onText: t => { if (box.isConnected) box.innerHTML = md(t); } }); spend(r.cost); if (box.isConnected) box.innerHTML = md(r.text); return r.text; }
  catch (e) { const m = window.AI ? window.AI.explain(e) : 'App chưa tải xong phần AI. Mở lại app nhé.'; if (box.isConnected && m) box.innerHTML = `<p class="err">${esc(m)}</p>`; return null; }
}
async function askPanel(prompt, after) {
  if (!needKey(after)) return;
  const done = () => { if (leave) { leave(); leave = null; } after(); };
  show(`<div class="top"><button class="x" data-a="x" aria-label="Đóng">✕</button><h1>Claude giải thích</h1></div><div class="msg ai" id="ans" lang="vi"><p class="dim">Đang nghĩ…</p></div><button class="btn" data-a="x">Quay lại bài</button>`, { x: done });
  await talk([{ role: 'user', content: prompt }], $('#ans'));
}
let chat = [], photo = null, busy = false;
function aiTab() {
  const draw = () => { show(`<h1>Hỏi Claude</h1>${chat.length ? '' : `<p class="dim">Hỏi về từ, ngữ pháp, hoặc chụp một câu trong sách để được giải thích.</p><div class="list">${['Phân biệt giúp mình ものの, とはいえ và にもかかわらず', 'Kiểm tra miệng mình 5 câu ngữ pháp, hỏi từng câu một', 'Mẹo làm dạng sắp xếp câu có dấu ★'].map(x => `<button data-a="s" data-v="${x}">${x}</button>`).join('')}</div>`}
    <div id="log">${chat.map(m => `<div class="msg ${m.role === 'user' ? 'me' : 'ai'}">${m.role === 'user' ? (m.img ? `<img src="${m.img}" alt="Ảnh câu hỏi">` : '') + `<p>${esc(m.show)}</p>` : md(m.content)}</div>`).join('')}</div>${photo ? `<div class="card row"><img src="${photo}" alt="Ảnh sẽ gửi" style="height:64px;border-radius:8px"><span class="grow sm dim">Ảnh sẽ gửi kèm</span><button class="x" data-a="np" aria-label="Bỏ ảnh">✕</button></div>` : ''}
    <div class="say"><label aria-label="Chọn ảnh"><input type="file" accept="image/*" hidden id="ph">📷</label><textarea id="tx" rows="1" placeholder="Nhập câu hỏi" aria-label="Câu hỏi"></textarea><button class="btn" data-a="send" ${busy ? 'disabled' : ''}>Gửi</button></div>${chat.length ? '<button class="btn plain" data-a="new">Cuộc trò chuyện mới</button>' : ''}`,
    { s: send, send: () => send($('#tx').value), np: () => { photo = null; draw(); }, new: () => { if (leave) leave(); chat = []; photo = null; busy = false; draw(); } }, false);
    $('#ph').onchange = async e => { const f = e.target.files[0], t = $('#tx').value; if (!f) return; try { photo = await shrink(f); } catch { toast('Không mở được ảnh này'); } draw(); $('#tx').value = t; }; };
  const send = async t => {
    t = (t || '').trim(); if (busy || (!t && !photo)) return; if (!needKey(() => open('ai'))) return;
    const text = t || 'Giải thích giúp mình câu trong ảnh: đáp án, lý do, và vì sao các lựa chọn khác sai. Rồi ra thêm 1 câu cùng dạng.';
    chat.push({ role: 'user', show: text, img: photo, content: photo ? [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: photo.split(',')[1] } }, { type: 'text', text }] : text });
    photo = null; busy = true; draw(); const mine = chat;
    const b = document.createElement('div'); b.className = 'msg ai'; b.innerHTML = '<p class="dim">Đang nghĩ…</p>'; $('#log').append(b); b.scrollIntoView({ block: 'end' });
    const r = await talk(mine.map(m => ({ role: m.role, content: m.content })), b); if (mine !== chat) return; busy = false;
    if (r) mine.push({ role: 'assistant', content: r }); else mine.pop();
    const s = app.querySelector('[data-a=send]'); if (s) s.disabled = false;
  };
  draw(); if (chat.length) scrollTo(0, 1e6);
}
function shrink(f) { return new Promise((ok, no) => { const i = new Image(); i.onload = () => { const k = Math.min(1, 1500 / Math.max(i.width, i.height)), c = document.createElement('canvas'); c.width = i.width * k; c.height = i.height * k; c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); URL.revokeObjectURL(i.src); ok(c.toDataURL('image/jpeg', .85)); }; i.onerror = no; i.src = URL.createObjectURL(f); }); }
function pickMore() { show(`<div class="top"><button class="x" data-a="x" aria-label="Đóng">✕</button><h1>Luyện dạng nào?</h1></div><div class="list">${['kanji', 'context', 'paraphrase', 'usage', 'grammar', 'order'].map(k => { const s = L().stats[k]; return `<button data-a="k" data-v="${k}"><span class="grow">${TYPE[k]}</span>${s ? `<span class="dim num">${Math.round(s[0] / s[1] * 100)}% đúng</span>` : ''}</button>`; }).join('')}</div>`, { x: back, k: more }); }
const FORM = { kanji: 'câu ngắn có một từ Kanji đặt trong <u></u>, hỏi cách đọc; 4 lựa chọn là hiragana', context: 'câu có một chỗ trống （　）, chọn từ hợp ngữ cảnh', paraphrase: 'câu có một từ đặt trong <u></u>, chọn cách nói gần nghĩa nhất', usage: 'q là 「từ」の使い方として最もよいものを選びなさい。; 4 lựa chọn là 4 câu hoàn chỉnh dùng từ đó', grammar: 'câu có một chỗ trống （　）, chọn mẫu ngữ pháp đúng', order: 'câu chứa đúng chuỗi ＿＿ ＿＿ ★ ＿＿; 4 lựa chọn là 4 mảnh câu, correct là mảnh nằm ở ★, chỉ có một cách xếp đúng, explain nêu câu đầy đủ' };
async function more(t) {
  if (t === 'reading' || t === 'listen') return toast('Dạng này luyện qua bài đọc trong lộ trình và đề thi thử nhé');
  if (!FORM[t]) return redo();
  if (!needKey(back)) return;
  const c = new AbortController(); leave = () => c.abort();
  show(`<div class="card" style="margin-top:20vh;text-align:center"><h1>Claude đang ra câu mới</h1><p class="dim">Thường mất vài chục giây.</p><button class="btn plain" data-a="x">Thôi</button></div>`, { x: back });
  const known = slots().filter(slotDone).map(s => D().days.find(d => d.d === s.n)).filter(Boolean), src = t === 'grammar' || t === 'order' ? known.flatMap(d => d.g.map(g => g.p)) : known.flatMap(d => d.v.map(v => v.w));
  try {
    const r = await window.AI.questions({ key: getKey(), model: S.ai.model, signal: c.signal, system: `Bạn soạn câu hỏi luyện thi JLPT ${S.level.toUpperCase()}, tự viết mới, không chép đề có thật. Mỗi câu chỉ có đúng một đáp án đúng; ba phương án sai phải sai rõ ràng nhưng dễ gây nhầm. Tự làm lại từng câu trước khi trả lời, bỏ câu nào còn mơ hồ. explain viết bằng tiếng Việt, một hoặc hai câu.`, messages: [{ role: 'user', content: `Soạn 6 câu dạng "${TYPE[t]}": ${FORM[t]}.${src.length ? ` Khoảng một nửa số câu dùng các mục mình đã học: ${shuffle(src).slice(0, 14).join('、')}.` : ''}` }] });
    spend(r.cost); leave = null; const id = Date.now().toString(36);
    quiz(r.list.map((q, i) => ({ ...q, id: `ai${id}${i}`, t })), { title: 'Câu mới từ Claude', end: (g, n) => { toast(`Đúng ${g}/${n}`); back(); } });
  } catch (e) { const m = window.AI ? window.AI.explain(e) : 'App chưa tải xong phần AI.'; if (m) show(`<div class="card" style="margin-top:20vh"><p class="err">${esc(m)}</p><button class="btn" data-a="x">Quay lại</button></div>`, { x: back }); }
}

/* ===== Cài đặt ===== */
function me() {
  show(`<h1>Cài đặt</h1><h2>Học tập</h2><div class="card"><div class="f"><span>Cấp đang học</span><div class="seg">${['n1', 'n2'].map(l => `<button data-a="lv" data-v="${l}" class="${S.level === l ? 'on' : ''}">${l.toUpperCase()}</button>`).join('')}</div></div>
  <div class="f"><span>Thời gian mỗi ngày</span><div class="seg">${[10, 30, 60].map(m => `<button data-a="mi" data-v="${m}" class="${S.minutes === m ? 'on' : ''}">${m} phút</button>`).join('')}</div></div>
  <label class="f"><span>Học lý thuyết tới ngày</span><input type="date" id="te" value="${S.theoryEnd}"></label><label class="f" style="margin:0"><span>Ngày thi (kiểm tra lại ở jlpt.jp)</span><input type="date" id="ed" value="${S.examDate}"></label></div>
  <h2>Claude</h2><div class="list"><button data-a="key"><span class="grow">API key</span><span class="dim">${getKey() ? 'đã lưu trên máy này' : 'chưa có'}</span></button><label><span class="grow">Model</span><select id="md" style="border:0;background:none;text-align:right;max-width:60%"><option value="claude-opus-5-6">Opus: giảng kỹ nhất</option><option value="claude-sonnet-5-6">Sonnet: rẻ bằng nửa</option><option value="claude-haiku-5-5">Haiku: rẻ nhất</option></select></label><div><span class="grow">Đã dùng (ước tính)</span><span class="dim num">${usd(S.ai.cost)}</span></div></div>
  <h2>Sao lưu</h2><p class="sm dim">Tiến độ chỉ nằm trên máy này. Xóa app là mất, nên thỉnh thoảng xuất một bản. File không chứa key.</p><div class="two"><button class="btn alt" data-a="ex">Xuất bản sao lưu</button><button class="btn alt" data-a="im">Nhập bản cũ</button></div><input type="file" accept=".json,application/json" id="fi" hidden>
  <h2>Khác</h2><div class="list"><button data-a="ins">Cách cài ra màn hình chính</button><button data-a="rs" class="err">Học lại ${S.level.toUpperCase()} từ đầu</button></div>
  <p class="sm dim">Nội dung tự soạn, có thể còn sót lỗi. Giọng đọc: VOICEVOX: No.7, 九州そら, 四国めたん, 玄野武宏, 青山龍星.</p>`,
  { lv: v => { if (S.exam && S.exam.lv !== v) S.exam = null; S.level = v; save(); me(); }, mi: v => { S.minutes = +v; save(); me(); }, key: () => keyView(back), ex: backup, im: () => $('#fi').click(), ins: install,
    rs: () => sure(`Xóa toàn bộ tiến độ ${S.level.toUpperCase()} trên máy này?`, 'Xóa và học lại', () => { S.lv[S.level] = freshLv(); S.exam = null; S.start = today(); save(); open('home'); }, back) }, false);
  $('#md').value = S.ai.model; $('#md').onchange = e => { S.ai.model = e.target.value; save(); };
  const dates = () => { const a = $('#te').value, b = $('#ed').value; if (!a || !b) return; if (a >= b) return toast('Ngày học xong lý thuyết cần trước ngày thi'); S.theoryEnd = a; S.examDate = b; save(); }; $('#te').onchange = $('#ed').onchange = dates;
  $('#fi').onchange = async e => { try { const r = JSON.parse(await e.target.files[0].text()); if (r.v !== 1 || !r.lv?.n1 || !r.lv?.n2 || !['n1', 'n2'].includes(r.level)) throw 0; sure('Bản sao lưu sẽ thay toàn bộ tiến độ hiện tại.', 'Thay bằng bản cũ', () => { S = { ...fresh(), ...r }; save(); open('home'); toast('Đã khôi phục tiến độ'); }, back); } catch { toast('File này không phải bản sao lưu của app'); } };
}
function keyView(after) {
  show(`<div class="top"><button class="x" data-a="x" aria-label="Đóng">✕</button><h1>API key của Claude</h1></div><ol class="steps"><li>Vào <b>platform.claude.com</b>, tạo tài khoản và nạp một ít tiền.</li><li>Đặt <b>hạn mức chi tiêu</b> hằng tháng cho yên tâm.</li><li>Tạo API key, chép lại rồi dán vào đây.</li></ol><label class="f"><span>API key</span><input id="k" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="sk-ant-…"></label><p class="sm dim">Key chỉ lưu trong app trên máy này và chỉ gửi tới Claude. Ai cầm máy đã mở khóa đều dùng được app, nên đừng cho mượn máy lung tung nhé.</p><div class="stack"><button class="btn" data-a="ok">Lưu key</button>${getKey() ? '<button class="btn bad" data-a="del">Xóa key khỏi máy</button>' : ''}</div>`,
  { x: after, ok: () => { const k = $('#k').value.trim(); if (!/^sk-ant-\S{10,}$/.test(k)) return toast('Key của Claude bắt đầu bằng sk-ant-'); localStorage.setItem(KEY, k); toast('Đã lưu key'); after(); }, del: () => { localStorage.removeItem(KEY); toast('Đã xóa key'); after(); } });
}
async function backup() {
  const f = new File([JSON.stringify(S)], `hoc-jlpt-${S.level}-${today()}.json`, { type: 'application/json' });
  if (isIOS && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); } catch { /* người dùng đóng bảng chia sẻ */ } return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/* ===== Khởi động ===== */
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
navigator.storage?.persist?.().catch?.(() => {});
let day0 = today(); document.addEventListener('visibilitychange', () => { if (!document.hidden && today() !== day0) { day0 = today(); if (!tabs.hidden) back(); } });
if (isIOS && !standalone() && !S.level) install(); else if (!S.level) welcome(); else open('home');
