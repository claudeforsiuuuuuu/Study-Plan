'use strict';
{
/* =====================================================================
   자기주도 학습 플래너
   1) 캘린더(학원 시간표 + 8교시/야자)  2) 공부 계획  3) 개인 공부  4) 리스트  5) 메모장
   데이터는 이 기기(브라우저)의 localStorage 에 저장됩니다.
   ===================================================================== */

const APP_VER = '1.8.0';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

/* ---------- 날짜·시간 도구 ---------- */
const pad = n => String(n).padStart(2, '0');
const ds = t => `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
const pd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const add = (s, n) => { const t = pd(s); t.setDate(t.getDate() + n); return ds(t); };
const dow = s => pd(s).getDay();
const today = () => ds(new Date());
const nowM = () => { const t = new Date(); return t.getHours() * 60 + t.getMinutes(); };
const tm = s => { const [h, m] = String(s || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
const hm = m => `${Math.floor(m / 60)}:${pad(m % 60)}`;
/* 시간표처럼 12시간제로 짧게: 14:00 → 2, 13:30 → 1:30 */
const t12 = s => { const m = tm(s), h = Math.floor(m / 60) % 24, r = m % 60, x = h > 12 ? h - 12 : h || 12; return r ? `${x}:${pad(r)}` : `${x}`; };
const ttHtml = (s, e) => `<span class="tt"><span>${t12(s)}</span><span>~</span><span>${t12(e)}</span></span>`;
const monday = s => add(s, -((dow(s) + 6) % 7));
const WD = ['일', '월', '화', '수', '목', '금', '토'];
const md = s => { const t = pd(s); return `${t.getMonth() + 1}/${t.getDate()}`; };
const mdw = s => `${md(s)}(${WD[dow(s)]})`;
const kd = s => { const t = pd(s); return `${t.getMonth() + 1}월 ${t.getDate()}일 (${WD[t.getDay()]})`; };
const fm = m => { m = Math.max(0, Math.round(m)); const h = Math.floor(m / 60), r = m % 60; return h ? (r ? `${h}시간 ${r}분` : `${h}시간`) : `${r}분`; };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
const sum = (a, f) => a.reduce((x, y) => x + f(y), 0);
const clone = o => JSON.parse(JSON.stringify(o));
const cyrb = str => {             // 짧은 해시 (바뀐 기록 찾기용)
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
};
const standalone = () => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true;
const inFrame = (() => { try { return self !== top; } catch (e) { return true; } })();
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/* ---------- 시간표: 코드에는 없고, 계정(기기)에 저장된 시간표에서 읽음 ----------
   tt = { first: 캘린더 첫 주, vac: 방학 시작일, slotDays: 방학 전 자습 요일(0=일), slots: [자습 시간], courses: [수업] }
   수업 = { id, day(0=일), subj, name, tch, s, e, place, from(이날부터), bi(격주), note, old(시간이 바뀌기 전: [{ to(이날까지), s, e }]) } */
let FIRST = '', VAC = '', COURSES = [], SLOTS = [], SLOT_DAYS = [];
const G0 = 9, G1 = 23;        // 캘린더에 보이는 시간 (9시 ~ 23시)
const okHM = v => /^\d{1,2}:\d{2}$/.test(String(v || ''));
const okDay = v => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '');
function cleanTT(tt) {
  if (!tt || typeof tt !== 'object' || !Array.isArray(tt.courses)) return null;
  const courses = tt.courses
    .filter(c => c && typeof c.id === 'string' && c.id && c.id.indexOf('@') < 0 && Number.isInteger(+c.day) && +c.day >= 0 && +c.day <= 6
      && c.subj && c.name && okHM(c.s) && okHM(c.e) && tm(c.e) > tm(c.s))
    .map(c => {
      const o = { id: c.id, day: +c.day, subj: String(c.subj), name: String(c.name), tch: String(c.tch || ''), s: c.s, e: c.e, place: String(c.place || '') };
      if (okDay(c.from)) o.from = c.from;
      if (c.bi) o.bi = true;
      if (c.note) o.note = String(c.note);
      // 수업 시간이 바뀐 경우: old = [{ to: 이 날까지, s, e }] → 그날까지는 예전 시간, 다음 날부터는 위의 s~e
      const old = (Array.isArray(c.old) ? c.old : []).filter(x => x && okDay(x.to) && okHM(x.s) && okHM(x.e) && tm(x.e) > tm(x.s))
        .map(x => ({ to: x.to, s: x.s, e: x.e })).sort((a, b) => a.to.localeCompare(b.to));
      if (old.length) o.old = old;
      return o;
    });
  const slots = (Array.isArray(tt.slots) ? tt.slots : []).filter(x => x && x.id && okHM(x.s) && okHM(x.e))
    .map(x => ({ id: String(x.id), name: String(x.name || x.sh || ''), sh: String(x.sh || x.name || ''), s: x.s, e: x.e }));
  const slotDays = (Array.isArray(tt.slotDays) ? tt.slotDays : []).map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6);
  return { v: 1, first: okDay(tt.first), vac: okDay(tt.vac), slotDays, slots, courses };
}
function useTT(tt) {
  const t = cleanTT(tt) || { first: '', vac: '', slotDays: [], slots: [], courses: [] };
  FIRST = t.first ? monday(t.first) : ''; VAC = t.vac; COURSES = t.courses; SLOTS = t.slots; SLOT_DAYS = t.slotDays;
}
const homeWeek = () => monday(FIRST && today() < FIRST ? FIRST : today());
const who = c => c.tch || (c.note ? `(${c.note})` : '');

/* 빨간날 (수업은 절대 자동으로 지우지 않음. 표시만 함) */
const HOL = {
  '2026-12-25': '성탄절', '2027-01-01': '신정',
  '2027-02-06': '설날 연휴', '2027-02-07': '설날', '2027-02-08': '설날 연휴', '2027-02-09': '대체공휴일',
  '2027-03-01': '삼일절', '2027-05-05': '어린이날', '2027-05-13': '부처님오신날', '2027-06-06': '현충일',
  '2027-08-15': '광복절', '2027-08-16': '대체공휴일', '2027-09-14': '추석 연휴', '2027-09-15': '추석',
  '2027-09-16': '추석 연휴', '2027-10-03': '개천절', '2027-10-04': '대체공휴일', '2027-10-09': '한글날',
  '2027-10-11': '대체공휴일', '2027-12-25': '성탄절', '2027-12-27': '대체공휴일',
};

/* 과목 색 (시간표 PDF 색과 비슷하게) */
const COLORS = { 수학: '#e5484d', 물리: '#2f6fed', 화학: '#c2298a', 생명과학: '#d48a00', 지구과학: '#2f9e44' };
const EXTRA = ['#6e56cf', '#0e9aa7', '#a0522d', '#db2777', '#64748b', '#0891b2', '#7c8b12'];
const colorOf = subj => {
  subj = String(subj || '');
  if (COLORS[subj]) return COLORS[subj];
  for (const k in COLORS) if (subj.includes(k.slice(0, 2))) return COLORS[k];
  let h = 0; for (const ch of subj) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return EXTRA[h % EXTRA.length];
};

const course = id => COURSES.find(c => c.id === id);
/* 그날의 수업 시간으로 맞춘 수업 (중간에 시간이 바뀐 수업) */
const onDay = (c, d) => { const o = c && c.old && c.old.find(x => d <= x.to); return o ? { ...c, s: o.s, e: o.e } : c; };


/* ---------- 아이콘 ---------- */
const IC = {
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  prev: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5M14 11v5"/></svg>',
  warn: '<svg viewBox="0 0 24 24"><path d="M12 3.5l9.5 16.5h-19zM12 10v4.5M12 17.4v.1"/></svg>',
  redo: '<svg viewBox="0 0 24 24"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v5h-5"/></svg>',
};
const ATT = { class: ['수업', IC.check], video: ['영상', IC.play], absent: ['결석', IC.x] };

/* =====================================================================
   저장소
   ===================================================================== */
const KEY = 'study-planner-v1';
const DEF_SET = { start: '09:00', end: '23:00', l1: '12:00', l2: '13:00', d1: '18:00', d2: '19:00', travel: 30, bio: '' };   // bio: 격주 수업 기준 날짜 ('' = 매주)
let S;
function load(obj) {
  let x = obj || null;
  if (!x) { try { x = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { x = null; } }
  S = Object.assign({ v: 1, rec: {}, slot: {}, per: [], plan: [], tip: 0 }, x && typeof x === 'object' ? x : {});
  S.set = Object.assign({}, DEF_SET, S.set || {});
  if (!Array.isArray(S.per)) S.per = [];
  if (!Array.isArray(S.plan)) S.plan = [];
  if (!Array.isArray(S.notes)) S.notes = [];           // 메모장: [{ id, t: 제목, b: 내용, c: 만든 때, at: 고친 때 }]
  if (!S.mt || typeof S.mt !== 'object') S.mt = {};    // 기록 조각별 마지막으로 바뀐 시각 (기기 연동용)
  if (!S.eh || typeof S.eh !== 'object') S.eh = {};    // 기록 조각별 해시 (바뀐 것 찾기용)
  useTT(S.tt);
}
let storeOk = true;
function save() {
  stamp();
  try { localStorage.setItem(KEY, JSON.stringify(S)); storeOk = true; }
  catch (e) { storeOk = false; }
}
/* 기록을 조각으로 나눔: 수업 기록, 8교시·야자, 개인 공부, 메모장, 설정, 계획, 체크 */
function entries() {
  const e = {};
  for (const k in S.rec) e['r/' + k] = S.rec[k];
  for (const k in S.slot) e['s/' + k] = S.slot[k];
  for (const p of S.per) e['p/' + p.id] = p;
  for (const n of S.notes) e['n/' + n.id] = n;
  e.set = S.set;
  if (S.tt) e.tt = S.tt;
  e.plan = { g: S.planSig || '', l: S.plan.map(({ ok, okAt, ...x }) => x) };
  for (const x of S.plan) if (x.ok) e['c/' + x.id] = { k: x.k, d: x.d, m: x.m, at: x.okAt || '' };
  return e;
}
/* 바뀐 조각에 시각 표시 → 다른 기기와 합칠 때 더 늦게 바뀐 쪽을 씀 */
function stamp() {
  const cur = entries(), now = Date.now();
  let ch = false;
  for (const k in cur) {
    const h = cyrb(JSON.stringify(cur[k]));
    if (S.eh[k] !== h) { S.eh[k] = h; S.mt[k] = Math.max(now, (S.mt[k] || 0) + 1); ch = true; }
  }
  for (const k in S.eh) if (!(k in cur)) { delete S.eh[k]; S.mt[k] = Math.max(now, (S.mt[k] || 0) + 1); ch = true; }
  for (const k in S.mt) if (!(k in S.eh) && S.mt[k] < now - 90 * 864e5) delete S.mt[k];   // 오래된 '지움' 표시 정리
  if (ch) syncSoon();
}
/* 계획을 세울 때 쓴 기록(숙제·마감·출결·불가능 시간·개인 공부·설정)의 해시 */
function srcSig() {
  const a = [];
  for (const k of Object.keys(S.rec).sort()) { const r = S.rec[k] || {}; a.push(k, r.at || '', r.due || '', JSON.stringify(r.hw || [])); }
  for (const k of Object.keys(S.slot).sort()) if (S.slot[k] === 'no') a.push(k);
  for (const p of [...S.per].sort((x, y) => (x.id < y.id ? -1 : 1))) a.push(p.id, p.start || '', p.due || '', p.created || '', JSON.stringify(p.items || []));
  a.push(JSON.stringify(S.set), JSON.stringify(S.tt || null));
  return cyrb(a.join('\u0001'));
}

/* =====================================================================
   시간표 계산
   ===================================================================== */
function bioOn(d) {               // 격주 수업: 기준 날짜와 짝수 주 차이면 수업
  const ref = S.set.bio; if (!ref) return true;
  const w = Math.round((pd(d) - pd(ref)) / 864e5 / 7);
  return w % 2 === 0;
}
function classesOn(d) {
  const w = dow(d);
  return COURSES.filter(c => c.day === w && d >= (c.from || FIRST) && (!c.bi || bioOn(d))).map(c => onDay(c, d));
}
const isSchool = d => !!VAC && d < VAC && SLOT_DAYS.includes(dow(d)) && !HOL[d];                                  // 방학 전 자습 있는 평일
const isPreOff = d => !!VAC && d < VAC && dow(d) >= 1 && dow(d) <= 5 && !SLOT_DAYS.includes(dow(d)) && !HOL[d];   // 방학 전 자습 없는 평일
const slotsOn = d => (isSchool(d) ? SLOTS : []);
const slotSt = (id, d) => S.slot[id + '@' + d] || '';
const recOf = (cid, d) => S.rec[cid + '@' + d];
const rkey = rk => { const i = rk.lastIndexOf('@'), d = rk.slice(i + 1); return { c: onDay(course(rk.slice(0, i)), d), d }; };

function cut(iv, s, e) {         // 구간 목록에서 [s,e) 빼기
  const out = [];
  for (const [a, b, l] of iv) {
    if (e <= a || s >= b) { out.push([a, b, l]); continue; }
    if (a < s) out.push([a, s, l]);
    if (e < b) out.push([e, b, l]);
  }
  return out;
}
/* 그날 공부할 수 있는 시간 구간
   - 방학 전 월~목: 8교시·야자 중 '불가능'이 아닌 것
   - 방학 전 자습 없는 평일(금요일): 저녁 6시부터 설정한 공부 시간대 끝까지 (생명특강 같은 수업이 있으면 끝난 뒤부터)
   - 그 외(주말·방학·빨간날): 설정한 공부 시간대 - 식사 시간
   - 공통: 실제로 가는 학원 수업 시간(+오가는 시간)은 뺌 */
const FRI_START = 18 * 60;      // 방학 전 금요일 공부 시작: 저녁 6시
function freeIv(d) {
  const st = S.set, tr = Math.max(0, +st.travel || 0);
  let iv, gap = tr;
  if (isSchool(d)) iv = SLOTS.filter(x => slotSt(x.id, d) !== 'no').map(x => [tm(x.s), tm(x.e), x.sh]);
  else if (isPreOff(d)) {
    let b = tm(st.end); if (b <= FRI_START) b = 1440;
    iv = [[FRI_START, b, '']]; gap = 0;
  }
  else {
    const a = tm(st.start); let b = tm(st.end); if (b <= a) b = 1440;
    iv = [[a, b, '']];
    for (const [p, q] of [[st.l1, st.l2], [st.d1, st.d2]]) if (p && q && tm(q) > tm(p)) iv = cut(iv, tm(p), tm(q));
  }
  for (const c of classesOn(d)) {
    const r = recOf(c.id, d);
    if (r && (r.at === 'video' || r.at === 'absent')) continue;
    iv = cut(iv, tm(c.s) - gap, tm(c.e) + gap);
  }
  return iv.filter(([a, b]) => b - a >= 10).sort((x, y) => x[0] - y[0]);
}
function freeMin(d, lo = 0, hi = 1440) {
  let t = 0;
  for (const [a, b] of freeIv(d)) t += Math.max(0, Math.min(b, hi) - Math.max(a, lo));
  return t;
}

/* 숙제 기간: 언제부터 언제까지 할 수 있는지 */
function hwWin(c, d, r) {
  // 마감: 수업 날부터 일주일 (토요일 수업 → 다음 주 금요일까지). 마감일 당일까지 공부할 수 있어요
  const w = { sd: d, sm: tm(c.e), pref: d, pe: '', dd: r && r.due ? r.due : add(d, 6), rule: r && r.due ? 'custom' : 'week' };
  w.pe = w.dd;
  if (d < VAC && [5, 6, 0].includes(dow(d))) {
    // 방학 전 금·토·일 수업 → 다음 주 월요일부터 마감일까지 나눠서 끝내기
    const mon = add(d, (8 - dow(d)) % 7);
    if (mon <= w.dd) { w.pref = mon; w.pre = 1; }
  }
  return w;
}
const hwMin = h => Math.round((h.h === '' || h.h == null ? 1 : +h.h) * 60);
/* 그 수업의 숙제가 공부 계획에서 모두 체크됐는지 */
function classDone(rk) {
  const r = S.rec[rk]; if (!r || !Array.isArray(r.hw)) return false;
  let any = false;
  for (const h of r.hw) {
    const min = hwMin(h); if (!(min > 0)) continue;
    any = true;
    const ss = S.plan.filter(s => s.k === `h|${rk}|${h.id}`);
    if (!ss.length || ss.some(s => !s.ok) || sum(ss, s => s.m) < min - 4) return false;
  }
  return any;
}

/* =====================================================================
   자동 공부 계획
   ===================================================================== */
function tasks() {
  const T = today(), out = [];
  for (const [rk, r] of Object.entries(S.rec)) {
    const { c, d } = rkey(rk);
    if (!c || !r || !Array.isArray(r.hw)) continue;
    const w = hwWin(c, d, r);
    r.hw.forEach((h, i) => {
      const min = hwMin(h);
      if (!(min > 0)) return;
      out.push({ k: `h|${rk}|${h.id}`, kind: 'h', min, days: Math.max(1, Math.round(+h.d || 1)),
        sd: w.sd, sm: w.sm, dd: w.dd, pref: w.pref, pe: w.pe, o: d + c.s + pad(i) });
    });
  }
  for (const p of S.per) {
    const sd = p.start || T, dd = p.due && p.due >= sd ? p.due : add(sd, 13);
    (p.items || []).forEach((it, i) => {
      const min = hwMin(it);
      if (!(min > 0)) return;
      out.push({ k: `p|${p.id}|${it.id}`, kind: 'p', min, days: Math.max(1, Math.round(+it.d || 1)),
        sd, sm: 0, dd, pref: sd, pe: dd, o: (p.created || '') + pad(i) });
    });
  }
  // 마감이 급한 것부터, 같은 마감이면 학원 숙제 먼저
  return out.sort((a, b) => a.dd.localeCompare(b.dd) || (a.kind === b.kind ? a.o.localeCompare(b.o) : a.kind === 'h' ? -1 : 1));
}

/* 체크한 항목과 지난 날짜의 항목은 그대로 두고, 오늘(지금 시각) 이후의 나머지만 다시 배치.
   오늘 계획도 그대로 둠: 그 숙제(시간·며칠·마감)와 오늘 공부할 수 있는 시간(불가능 표시 등)이 그대로면.
   → 저녁에 시간표를 바꾸거나 다른 숙제를 적어도 오늘 할 일이 뒤로 밀리지 않음
   한 숙제는 고른 날들에 똑같이 나누고, 어느 날에 넣을지는 그날 공부할 수 있는 시간에 비례(상대적으로): 시간이 많은 날에 더 많이 */
const taskSig = t => cyrb(`${t.min}|${t.days}|${t.dd}|${t.pref}|${t.pe}`);
function replan() {
  const T = today(), N = nowM();
  const ts = tasks();
  const byK = new Map(ts.map(t => [t.k, t]));
  const capT = freeMin(T);                 // 오늘 하루 전체 공부 시간 (지금 시각과 상관없이)
  const stay = s => s.d === T && (s.ts == null || s.ts === taskSig(byK.get(s.k))) && (s.cap == null || s.cap === capT);
  const keep = S.plan.filter(s => byK.has(s.k) && (s.ok || s.d < T || stay(s)));
  const kept = new Set(keep), reuse = {};          // 같은 날 같은 항목이면 번호(id)를 그대로 씀 → 다른 기기의 체크와 잘 맞음
  for (const s of S.plan) if (!kept.has(s)) (reuse[s.k + '|' + s.d] ||= []).push(s.id);
  const used = {};                         // 날짜별로 이미 배치한 양
  for (const s of keep) if (s.d === T && !s.ok) used[T] = (used[T] || 0) + s.m;   // 그대로 둔 오늘 할 일
  const fresh = [];

  for (const t of ts) {
    const mine = keep.filter(s => s.k === t.k);
    const remain = t.min - sum(mine, s => s.m);
    if (remain < 5) continue;

    let days = [];
    const from = t.sd > T ? t.sd : T;
    for (let d = from; d <= t.dd && days.length < 62; d = add(d, 1)) days.push(d);
    const late = !days.length;            // 마감이 이미 지남 → 오늘로
    if (late) days = [T];
    else {                                // 이미 이 숙제가 있는 날(체크했거나 그대로 둔 오늘)에는 또 넣지 않음
      const has = new Set(mine.map(s => s.d)), fr = days.filter(d => !has.has(d));
      if (fr.length) days = fr;
    }

    // 그날 이 숙제에 쓸 수 있는 시간 (수업 날은 수업이 끝난 뒤, 오늘은 지금부터)
    const W = {};
    for (const d of days) {
      let lo = !late && d === t.sd ? t.sm : 0;
      if (d === T) lo = Math.max(lo, N);
      W[d] = freeMin(d, lo, 1440);
    }
    const ok = days.filter(d => W[d] >= 15);
    const win = ok.filter(d => d >= t.pref && d <= t.pe);   // 방학 전 주말 숙제 → 다음 주 월요일~마감일
    const pool = win.length ? win : ok.length ? ok : days;
    const e = {};
    for (const d of pool) e[d] = W[d] >= 15 ? W[d] : 60;
    // 며칠에 나눌지 (하루 10분은 넘게)
    const n = Math.max(1, Math.min(t.days - mine.length, pool.length, Math.floor(remain / 10)));

    // 어느 날에 넣을지: 공부할 수 있는 시간에 비해 덜 바쁜 날 우선, 비슷하면 빠른 날
    const share = remain / n, pick = [];
    for (let i = 0; i < n; i++) {
      let best = null, bs = Infinity;
      pool.forEach((d, j) => {
        if (pick.includes(d)) return;
        const sc = ((used[d] || 0) + share) / e[d] + j * 0.02;
        if (sc < bs - 1e-9) { bs = sc; best = d; }
      });
      if (!best) break;
      pick.push(best);
    }
    // 고른 날마다 똑같이 나눔 (5분 단위, 남는 몇 분은 앞쪽 날부터): 10시간을 5일 → 하루 2시간씩
    pick.sort();
    const amt = {}, base = Math.floor(remain / pick.length / 5) * 5;
    let left = remain - base * pick.length;
    for (const d of pick) { const x = Math.min(5, left); amt[d] = base + x; left -= x; }
    for (const d of pick) {
      const m = Math.round(amt[d]); if (m < 1) continue;
      used[d] = (used[d] || 0) + m;
      const s = { id: (reuse[t.k + '|' + d] || []).shift() || uid(), k: t.k, d, m, ok: false, ts: taskSig(t), cap: freeMin(d) };
      if (late) s.late = 1;
      fresh.push(s);
    }
  }
  const all = keep.concat(fresh);
  const by = {};
  for (const s of all) (by[s.k] ||= []).push(s);
  for (const k in by) {
    const l = by[k].sort((a, b) => a.d.localeCompare(b.d));
    l.forEach((s, i) => { s.q = i + 1; s.n = l.length; });
  }
  S.plan = all;
  S.planAt = Date.now();
  S.planSig = srcSig();
}

/* 계획 항목 → 화면에 보일 정보 */
function info(s) {
  const [kind, a, b] = s.k.split('|');
  if (kind === 'h') {
    const r = S.rec[a]; const { c, d } = rkey(a); const h = r && r.hw && r.hw.find(x => x.id === b);
    if (!c || !h) return null;
    const w = hwWin(c, d, r);
    return { col: colorOf(c.subj), subj: c.name, who: who(c), topic: r.topic || '', text: h.t,
      meta: `${mdw(d)} 수업 숙제 · 마감 ${mdw(w.dd)}`, ord: w.dd + d + c.s + b, open: () => openClass(c.id, d) };
  }
  const p = S.per.find(x => x.id === a); const it = p && p.items.find(x => x.id === b);
  if (!it) return null;
  const rl = relText(p.rel);
  return { col: colorOf(p.subj), subj: p.subj || '개인', who: '개인 공부', topic: p.topic || '', text: it.t,
    meta: (p.due ? `개인 공부 · 마감 ${mdw(p.due)}` : '개인 공부') + (rl ? ` · 관련 수업 ${rl}` : ''), ord: (p.due || '9999') + 'z' + p.id + b, open: () => openPer(p.id) };
}

/* =====================================================================
   화면 공통: 페이지 쌓기, 뒤로가기(안드로이드 뒤로 버튼 포함), 대화상자, 토스트
   ===================================================================== */
const layer = $('#layer');
const stack = [];
let dlg = null, ignorePop = 0, histOk = true, depth = 0, syncT = 0;
/* 열린 페이지·대화상자 수만큼 브라우저 기록을 맞춰 둠 → 휴대폰 '뒤로' 버튼이 앱 안에서 동작 */
function syncHist() {
  clearTimeout(syncT);
  syncT = setTimeout(() => {
    if (!histOk) return;
    const want = stack.length + (dlg ? 1 : 0);
    try {
      while (depth < want) { history.pushState({ d: depth + 1 }, ''); depth++; }
      if (depth > want) { ignorePop++; history.go(want - depth); depth = want; }
    } catch (e) { histOk = false; }
  }, 0);
}
function openPage(html, opt = {}) {
  const el = document.createElement('section');
  el.className = 'page';
  el.innerHTML = html;
  layer.appendChild(el);
  void el.offsetWidth; el.classList.add('in');
  const o = { el, dirty: opt.dirty, save: opt.save, onClose: opt.onClose };
  stack.push(o);
  document.body.classList.add('locked');
  syncHist();
  el.addEventListener('click', e => { if (e.target.closest('.back')) goBack(); });
  return o;
}
let updPending = false;          // 새 버전이 있는데 쓰던 화면이 열려 있어서 기다리는 중
function closeTop(o) {
  const i = stack.indexOf(o); if (i < 0) return;
  stack.splice(i, 1);
  o.el.classList.remove('in');
  setTimeout(() => o.el.remove(), 260);
  if (!stack.length) document.body.classList.remove('locked');
  syncHist();
  if (o.onClose) o.onClose();
  if (updPending && !stack.length) setTimeout(() => { if (!stack.length && !dlg) location.reload(); }, 400);
}
function finish(o) { o.dirty = null; closeTop(o); }   // 저장 후 닫기
function goBack() {                                     // 화면의 '뒤로' 버튼
  if (histOk && depth > 0) history.back(); else handleBack();
}
async function handleBack() {
  if (dlg) { dlg(null); return; }
  const o = stack[stack.length - 1]; if (!o) return;
  if (o.dirty && o.dirty()) {
    const v = await ask('저장하지 않은 내용이 있어요', '바뀐 내용을 저장할까요?', [
      { t: '저장하고 나가기', v: 'save', cls: 'pri' }, { t: '저장하지 않고 나가기', v: 'drop', cls: 'dan' }, { t: '계속 쓰기', v: null, cls: 'plain' }]);
    if (!v) { syncHist(); return; }
    if (v === 'save' && o.save && o.save() === false) { syncHist(); return; }
  }
  closeTop(o);
}
addEventListener('popstate', () => {
  if (ignorePop) { ignorePop--; return; }
  depth = Math.max(0, depth - 1);
  handleBack();
});

function ask(title, msg, btns) {
  return new Promise(res => {
    const el = document.createElement('div'); el.className = 'dlg';
    el.innerHTML = `<div class="box" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h3>${esc(title)}</h3>${msg ? `<p>${esc(msg)}</p>` : ''}<div class="btns">${btns.map((b, i) => `<button type="button" data-i="${i}" class="${b.cls || ''}">${esc(b.t)}</button>`).join('')}</div></div>`;
    document.body.appendChild(el);
    const fin = v => { el.remove(); dlg = null; syncHist(); res(v); };
    dlg = fin;
    syncHist();
    el.addEventListener('click', e => {
      const b = e.target.closest('button[data-i]');
      if (b) fin(btns[+b.dataset.i].v); else if (e.target === el) fin(null);
    });
    const f = el.querySelector('button'); if (f) f.focus({ preventScroll: true });
  });
}
let tT = 0, tAct = null;
function toast(msg, act) {               // act = { t: '되돌리기', f() } → 토스트에 버튼
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${act ? `<button type="button">${esc(act.t)}</button>` : ''}`;
  tAct = act || null;
  t.classList.toggle('act', !!act);
  t.classList.add('on');
  clearTimeout(tT); tT = setTimeout(() => { t.classList.remove('on'); tAct = null; }, act ? 6000 : 2600);
}
$('#toast').addEventListener('click', e => {
  if (!e.target.closest('button') || !tAct) return;
  const f = tAct.f; tAct = null; clearTimeout(tT); $('#toast').classList.remove('on'); f();
});
function commit(msg, plan = true, act) {
  if (plan) replan();
  save();
  renderAll();
  if (!storeOk) toast('저장 공간을 쓸 수 없어 이 기기에 저장되지 않았어요');
  else if (msg) toast(msg, act);
}

/* =====================================================================
   기기 연동: 같은 이메일로 로그인한 기기끼리 기록을 맞춤 (Firebase 로그인 + Firestore)
   - 기록을 조각(수업 하나, 개인 공부 하나, 체크 하나 …)으로 나눠 조각마다 더 늦게 바뀐 쪽을 씀
   - 그래서 폰과 아이패드에서 따로 기록해도 서로 덮어쓰지 않고 합쳐짐
   ===================================================================== */
const FB = Object.assign({ apiKey: 'AIzaSyDBPIp4wQsCUiaZUkdGO3RJyb-PemG_Kcc', projectId: 'study-plan-9ce88' },   // Firebase 웹 앱 설정값 (공개용 값, 기록은 로그인과 보안 규칙으로 보호)
  (() => { try { return JSON.parse(localStorage.getItem('study-planner-fb') || '{}'); } catch (e) { return {}; } })());
const ACCT = 'study-planner-acct';
const syncReady = () => !!(FB.apiKey && FB.projectId) && !inFrame;
let acct = null;
try { acct = JSON.parse(localStorage.getItem(ACCT) || 'null'); } catch (e) { acct = null; }
const saveAcct = () => { try { if (acct) localStorage.setItem(ACCT, JSON.stringify(acct)); else localStorage.removeItem(ACCT); } catch (e) { /* 무시 */ } };
const syncOn = () => syncReady() && !!(acct && acct.rt);

const AUTH_ERR = {
  EMAIL_EXISTS: '이미 가입된 이메일이에요. ‘로그인’을 눌러 주세요.',
  EMAIL_NOT_FOUND: '이메일이나 비밀번호가 맞지 않아요.', INVALID_PASSWORD: '이메일이나 비밀번호가 맞지 않아요.',
  INVALID_LOGIN_CREDENTIALS: '이메일이나 비밀번호가 맞지 않아요.', WEAK_PASSWORD: '비밀번호는 6자 이상이어야 해요.',
  INVALID_EMAIL: '이메일 주소를 확인해 주세요.', MISSING_EMAIL: '이메일을 적어 주세요.', MISSING_PASSWORD: '비밀번호를 적어 주세요.',
  TOO_MANY_ATTEMPTS_TRY_LATER: '시도가 너무 많아요. 잠시 뒤에 다시 해 주세요.', USER_DISABLED: '사용할 수 없는 계정이에요.',
  OPERATION_NOT_ALLOWED: 'Firebase에서 이메일/비밀번호 로그인이 아직 켜져 있지 않아요.',
  TOKEN_EXPIRED: '다시 로그인해 주세요.', INVALID_REFRESH_TOKEN: '다시 로그인해 주세요.', USER_NOT_FOUND: '다시 로그인해 주세요.',
};
const AUTH_DEAD = ['TOKEN_EXPIRED', 'INVALID_REFRESH_TOKEN', 'USER_NOT_FOUND', 'USER_DISABLED', 'INVALID_ID_TOKEN'];
function errText(e) {
  if (e && e.code && AUTH_ERR[e.code]) return AUTH_ERR[e.code];
  if (e && /API key not valid|API_KEY_INVALID/i.test(e.message || '')) return '앱의 Firebase 설정값이 맞지 않아요.';
  if (e && e.fs === 403) return 'Firestore 보안 규칙 때문에 저장하지 못했어요.';
  if (e && e.fs === 404) return 'Firestore 데이터베이스가 아직 없어요.';
  if (e instanceof TypeError || !navigator.onLine) return '인터넷에 연결되면 자동으로 맞춰요.';
  return '연동 중 문제가 생겼어요. 잠시 뒤에 다시 해 볼게요.';
}
async function post(url, body, form) {
  const r = await fetch(url, {
    method: 'POST', headers: { 'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json' },
    body: form ? new URLSearchParams(body).toString() : JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const m = (j.error && j.error.message) || 'HTTP ' + r.status; const e = new Error(m); e.code = m.split(/[\s:]/)[0]; throw e; }
  return j;
}
const AUTH_URL = 'https://identitytoolkit.googleapis.com/v1/accounts:';
async function signIn(email, pw, isNew) {
  const j = await post(`${AUTH_URL}${isNew ? 'signUp' : 'signInWithPassword'}?key=${encodeURIComponent(FB.apiKey)}`, { email, password: pw, returnSecureToken: true });
  const prev = acct;
  acct = { email: j.email || email, uid: j.localId, id: j.idToken, rt: j.refreshToken, exp: Date.now() + (+j.expiresIn || 3600) * 1000,
    ut: '', linked: !!(prev && prev.uid === j.localId && prev.linked), last: 0, err: '' };
  saveAcct();
}
async function resetPw(email) {
  await post(`${AUTH_URL}sendOobCode?key=${encodeURIComponent(FB.apiKey)}`, { requestType: 'PASSWORD_RESET', email });
}
async function idToken() {
  if (acct.id && Date.now() < acct.exp - 60000) return acct.id;
  const j = await post(`https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(FB.apiKey)}`, { grant_type: 'refresh_token', refresh_token: acct.rt }, true);
  acct.id = j.id_token; acct.rt = j.refresh_token || acct.rt; acct.exp = Date.now() + (+j.expires_in || 3600) * 1000; saveAcct();
  return acct.id;
}
const docUrl = () => `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FB.projectId)}/databases/(default)/documents/planners/${encodeURIComponent(acct.uid)}`;
async function fsReq(method, qs = '', body, path = '') {
  for (let i = 0; i < 2; i++) {
    const h = { Authorization: 'Bearer ' + await idToken() };
    if (body) h['Content-Type'] = 'application/json';
    const r = await fetch(docUrl() + path + qs, { method, headers: h, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
    if (r.status === 401 && i === 0) { acct.exp = 0; continue; }
    return { st: r.status, j: await r.json().catch(() => ({})) };
  }
}
const fsErr = (st, j) => { const e = new Error((j.error && j.error.message) || 'HTTP ' + st); e.fs = st; return e; };
async function pull() {
  const { st, j } = await fsReq('GET');
  if (st === 404 && !/does not exist/i.test((j.error && j.error.message) || '')) return null;   // 아직 계정에 저장한 적 없음 (데이터베이스가 없을 때는 오류)
  if (st !== 200) throw fsErr(st, j);
  let d = {}; try { d = JSON.parse((j.fields && j.fields.d && j.fields.d.stringValue) || '{}'); } catch (e) { d = {}; }
  return { e: d.e || {}, m: d.m || {}, ut: j.updateTime || '' };
}
async function push(ut) {          // 그사이 다른 기기가 저장했으면 '' → 다시 받아서 합침
  const body = { fields: { d: { stringValue: JSON.stringify({ e: entries(), m: S.mt }) }, v: { integerValue: '1' } } };
  const { st, j } = await fsReq('PATCH', ut ? `?currentDocument.updateTime=${encodeURIComponent(ut)}` : '?currentDocument.exists=false', body);
  if (st === 200) return j.updateTime || 'ok';
  if (/FAILED_PRECONDITION|ALREADY_EXISTS|ABORTED/.test((j.error && j.error.status) || '')) return '';
  throw fsErr(st, j);
}
/* 조각 목록 → 화면에서 쓰는 기록 */
function fromEntries(E) {
  S.rec = {}; S.slot = {};
  const per = [], notes = [], cs = {};
  for (const k in E) {
    if (k.startsWith('r/')) S.rec[k.slice(2)] = E[k];
    else if (k.startsWith('s/')) S.slot[k.slice(2)] = E[k];
    else if (k.startsWith('p/')) per.push(E[k]);
    else if (k.startsWith('n/')) notes.push(E[k]);
    else if (k.startsWith('c/')) cs[k.slice(2)] = E[k];
  }
  S.per = per.sort((a, b) => String(a.created || '').localeCompare(String(b.created || '')) || (a.id < b.id ? -1 : 1));
  S.notes = notes;
  S.set = Object.assign({}, DEF_SET, E.set || {});
  if (E.tt) S.tt = E.tt; else delete S.tt;
  useTT(S.tt);
  const pl = E.plan || { g: '', l: [] };
  S.planSig = pl.g || '';
  let plan = (pl.l || []).map(x => (cs[x.id] ? { ...x, ok: true, okAt: cs[x.id].at } : { ...x, ok: false }));
  let odd = false;
  for (const id in cs) {             // 다른 기기에서 체크했는데 이쪽 계획에 없는 항목 → 체크한 그대로 넣고 나머지를 다시 계획
    const c = cs[id], x = plan.find(y => y.id === id);
    if (!x) { plan = plan.filter(y => !(y.k === c.k && y.d === c.d && !y.ok)); plan.push({ id, k: c.k, d: c.d, m: c.m, ok: true, okAt: c.at }); odd = true; }
    else if (x.m !== c.m) { x.m = c.m; odd = true; }
  }
  S.plan = plan;
  return odd;
}
/* 계정 기록과 합치기: 조각마다 더 늦게 바뀐 쪽 */
function applyRemote(R) {
  const L = entries(), E = {}, M = {};
  let got = false;
  const keys = new Set([...Object.keys(L), ...Object.keys(S.mt), ...Object.keys(R.e), ...Object.keys(R.m)]);
  for (const k of keys) {
    const lt = S.mt[k] || 0, rt = R.m[k] || 0;
    const lv = k in L ? JSON.stringify(L[k]) : '', rv = k in R.e ? JSON.stringify(R.e[k]) : '';
    if (rt > lt || (rt === lt && rt && rv > lv)) { if (rv) E[k] = R.e[k]; M[k] = rt; if (rv !== lv) got = true; }
    else { if (lv) E[k] = L[k]; if (lt) M[k] = lt; }
  }
  S.mt = M;
  if (!got) return false;
  const odd = fromEntries(E);
  S.eh = {};
  const cur = entries();
  for (const k in cur) S.eh[k] = cyrb(JSON.stringify(cur[k]));
  if (odd || S.planSig !== srcSig()) replan();   // 두 기기에서 따로 바꾼 게 합쳐졌으면 계획을 다시 맞춤
  return true;
}
/* 이 기기에서 처음 로그인했을 때 */
async function firstLink(R) {
  if (R) {
    const has = Object.keys(S.rec).length || Object.keys(S.slot).length || S.per.length || S.notes.length;
    if (!has) S.mt = {};             // 이 기기는 비어 있음 → 계정 기록을 그대로 받음
    else {
      const v = await ask('이 기기에도 기록이 있어요', `계정(${acct.email})에 저장된 기록과 이 기기의 기록을 어떻게 할까요?`, [
        { t: '둘 다 합치기', v: 'merge', cls: 'pri' }, { t: '계정 기록만 쓰기 (이 기기 기록은 지움)', v: 'remote' }, { t: '취소 (로그아웃)', v: null, cls: 'plain' }]);
      if (!v) { acct = null; saveAcct(); return false; }
      if (v === 'merge') { for (const k of Object.keys({ ...S.mt, ...entries() })) S.mt[k] = 1; }   // 겹치면 계정 기록 우선
      else { S.rec = {}; S.slot = {}; S.per = []; S.plan = []; S.notes = []; S.mt = {}; }
    }
  }
  acct.linked = true; saveAcct();
  return true;
}
let syncing = null, syncAgain = false, pushT = 0;
function syncSoon(ms = 1500) { if (!syncOn()) return; clearTimeout(pushT); pushT = setTimeout(() => sync(), ms); }
function sync() {
  if (!syncOn()) return Promise.resolve(false);
  if (syncing) { syncAgain = true; return syncing; }
  syncing = (async () => {
    let changed = false;
    acct.busy = 1; syncUI();
    try {
      for (let n = 0; n < 5; n++) {
        const R = await pull();
        if (!acct.linked && !(await firstLink(R))) return false;
        if (R && applyRemote(R)) changed = true;
        save();
        const rm = R ? R.m : {};
        // 계정에 없는 조각이 이 기기에 있으면 다시 올림 (그 조각을 모르는 예전 버전 기기가 빼고 저장한 경우)
        if (R && !Object.keys(S.mt).some(k => S.mt[k] > (rm[k] || 0)) && !Object.keys(entries()).some(k => !(k in R.e))) { acct.ut = R.ut; break; }
        clearTimeout(pushT);
        const ut = await push(R ? R.ut : '');
        if (ut) { acct.ut = ut; break; }
      }
      acct.last = Date.now(); acct.err = '';
      fileSoon();
    } catch (e) {
      if (!acct) return false;
      acct.err = errText(e);
      if (AUTH_DEAD.includes(e.code)) { acct.id = ''; acct.rt = ''; }
    } finally {
      if (acct) { delete acct.busy; saveAcct(); }
      syncing = null;
      if (changed) { renderAll(); for (const o of stack) if (o.refresh) o.refresh(); fileGC(); }
      syncUI();
      if (syncAgain) { syncAgain = false; syncSoon(300); }
    }
    return changed;
  })();
  return syncing;
}
function syncUI() {
  const bad = !!(acct && acct.err && syncReady());
  $$('.set-btn').forEach(b => b.classList.toggle('alert', bad));
  for (const o of stack) if (o.syncUI) o.syncUI();
}

/* =====================================================================
   1. 캘린더
   ===================================================================== */
let wk = '';

function weekTitle(w) {
  const a = pd(w), b = pd(add(w, 6));
  const t = a.getMonth() === b.getMonth()
    ? `${a.getMonth() + 1}월 ${a.getDate()}일 – ${b.getDate()}일`
    : `${a.getMonth() + 1}월 ${a.getDate()}일 – ${b.getMonth() + 1}월 ${b.getDate()}일`;
  return `<small>${a.getFullYear()}년</small>${t}`;
}
function layoutDay(d) {
  const ev = [];
  for (const c of classesOn(d)) ev.push({ c, s: tm(c.s), e: tm(c.e) });
  for (const x of slotsOn(d)) ev.push({ x, s: tm(x.s), e: tm(x.e) });
  ev.sort((a, b) => a.s - b.s || b.e - a.e);
  const groups = []; let g = null, end = -1;
  for (const e of ev) {
    if (!g || e.s >= end) { g = []; groups.push(g); end = e.e; } else end = Math.max(end, e.e);
    let col = 0; while (g.some(o => o.col === col && o.e > e.s)) col++;
    e.col = col; g.push(e);
  }
  for (const gr of groups) { const n = Math.max(...gr.map(e => e.col)) + 1; gr.forEach(e => { e.n = n; }); }
  return ev;
}
function evHtml(e, d) {
  const top = (Math.max(e.s, G0 * 60) - G0 * 60) / 60, h = (Math.min(e.e, G1 * 60) - Math.max(e.s, G0 * 60)) / 60;
  const pos = `top:calc(var(--hh) * ${top} + 1px);height:calc(var(--hh) * ${h} - 2px);left:${(e.col / e.n) * 100}%;width:calc(${100 / e.n}% - 2px)`;
  const n2 = e.n > 1 ? ' n2' : '';        // 같은 시간에 겹치는 칸
  if (e.c) {
    const c = e.c, rk = c.id + '@' + d, r = S.rec[rk], at = r && r.at, done = classDone(rk);
    const sub = who(c), tx = /^(.+)T$/.exec(sub);   // 끝의 T는 칸이 좁으면 숨길 수 있게 따로
    return `<button type="button" class="ev ${at || ''}${n2}${done ? ' done' : ''}" style="--c:${colorOf(c.subj)};${pos}" data-c="${c.id}" data-d="${d}" aria-label="${esc(`${c.name} ${who(c)} ${c.s}-${c.e}${at ? ' ' + ATT[at][0] : ''}${done ? ' 숙제 완료' : ''}`)}">${at ? `<span class="bd ${at}">${ATT[at][1]}</span>` : ''}<span class="in"><b>${esc(c.name)}</b><span class="tc">${tx ? `${esc(tx[1])}<i>T</i>` : esc(sub)}</span>${ttHtml(c.s, c.e)}</span></button>`;
  }
  const x = e.x, st = slotSt(x.id, d);
  return `<button type="button" class="ev slot ${st}${n2}" style="${pos}" data-s="${x.id}" data-d="${d}" aria-label="${esc(`${x.name} ${x.s}-${x.e} ${st === 'no' ? '공부 불가능' : '공부 가능'}`)}">${st ? `<span class="bd ${st}">${st === 'no' ? IC.x : IC.check}</span>` : ''}<span class="in"><b>${x.sh}</b>${ttHtml(x.s, x.e)}</span></button>`;
}
/* 칸에 글자가 다 안 들어가면(겹쳐서 좁은 칸, 짧은 수업) 차례로 줄임
   옆으로 넘치면: 시간 글자 크기 / 아래로 넘치면: 줄 간격 → T → 글자 크기 → 선생님 */
const FIT_W = ['fitw1', 'fitw2'], FIT_H = ['fit1', 'fit2', 'fit3', 'fit4'];
function fitEvs() {
  for (const ev of $$('#cal .ev')) {
    for (const k of [...FIT_W, ...FIT_H]) ev.classList.toggle(k, false);
    if (!ev.clientHeight) continue;
    const tt = $('.tt', ev);
    const wide = () => !!tt && [...tt.children].some(x => x.getBoundingClientRect().width > tt.getBoundingClientRect().width + 0.5);
    for (const k of FIT_W) { if (!wide()) break; ev.classList.add(k); }
    for (const k of FIT_H) { if (ev.scrollHeight <= ev.clientHeight + 1) break; ev.classList.add(k); }
  }
}
if (self.ResizeObserver) {       // 화면을 돌리거나 탭을 바꿔서 칸 크기가 바뀌면 다시 맞춤
  let fr = 0, lw = 0;
  new ResizeObserver(es => {
    const w = Math.round(es[0].contentRect.width); if (w === lw) return; lw = w;
    cancelAnimationFrame(fr); fr = requestAnimationFrame(fitEvs);
  }).observe($('#cal'));
}
function renderCal() {
  const T = today();
  if (!wk) wk = homeWeek();
  const days = [...Array(7)].map((_, i) => add(wk, i));
  $('#cal-title').innerHTML = weekTitle(wk);
  const pre = days.filter(d => d < VAC).length;
  $('#cal-sub').innerHTML = !VAC ? '' : pre === 7 ? '<span class="tag">방학 전</span>'
    : pre === 0 ? '<span class="tag vac">겨울방학</span>' : '<span class="tag vac">방학 시작</span>';
  $('#cal-prev').disabled = !!FIRST && wk <= FIRST;
  $('#cal-today').hidden = days.includes(T) || (!!FIRST && T < FIRST);

  let h = '<div class="ch"><div></div>' + days.map(d => {
    const w = dow(d), hol = HOL[d];
    return `<div class="dh ${d === T ? 'td' : ''} ${w === 0 || hol ? 'red' : w === 6 ? 'blue' : ''}"><span>${WD[w]}</span><b>${pd(d).getDate()}</b>${hol ? `<i>${esc(hol)}</i>` : ''}</div>`;
  }).join('') + '</div>';
  let tc = '<div class="tcol">';
  for (let i = G0; i < G1; i++) tc += `<span style="top:calc(var(--hh) * ${i - G0})">${i > 12 ? i - 12 : i}</span>`;
  tc += '</div>';
  const N = nowM();
  const cols = days.map(d => {
    const nowLine = d === T && N >= G0 * 60 && N <= G1 * 60
      ? `<div class="nowline${N - G0 * 60 < 20 ? ' lo' : ''}" style="top:calc(var(--hh) * ${(N - G0 * 60) / 60})"><b>${t12(hm(N))}</b></div>` : '';
    return `<div class="dcol ${d === T ? 'td' : ''}" data-d="${d}">${layoutDay(d).map(e => evHtml(e, d)).join('')}${nowLine}</div>`;
  }).join('');
  $('#cal').innerHTML = h + '<div class="cb">' + tc + cols + '</div>';
  fitEvs();
}
function goWeek(n) {
  const nw = add(wk, n * 7);
  if (FIRST && nw < FIRST) return;
  wk = nw; renderCal();
}
$('#cal-prev').addEventListener('click', () => goWeek(-1));
$('#cal-next').addEventListener('click', () => goWeek(1));
$('#cal-today').addEventListener('click', () => { wk = homeWeek(); renderCal(); });
$('#cal').addEventListener('click', e => {
  const b = e.target.closest('.ev'); if (!b) return;
  if (b.dataset.c) openClass(b.dataset.c, b.dataset.d); else openSlot(b.dataset.s, b.dataset.d);
});
// 옆으로 밀어서 주 바꾸기 (가로 스크롤 아님)
{
  let sx = 0, sy = 0, on = false;
  const cal = $('#cal');
  cal.addEventListener('touchstart', e => { const t = e.touches[0]; sx = t.clientX; sy = t.clientY; on = e.touches.length === 1; }, { passive: true });
  cal.addEventListener('touchend', e => {
    if (!on) return; on = false;
    const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 2) goWeek(dx < 0 ? 1 : -1);
  }, { passive: true });
}

/* ----- 8교시·야자: 공부 가능 / 불가능 ----- */
async function openSlot(id, d) {
  const x = SLOTS.find(s => s.id === id); if (!x) return;
  const key = id + '@' + d, cur = slotSt(id, d);
  const now = cur === 'no' ? '공부 불가능' : cur === 'ok' ? '공부 가능' : '선택 안 함 (공부 가능으로 계산)';
  const btns = [
    { t: '공부 가능', v: 'ok', cls: 'ok' + (cur === 'ok' ? ' cur' : '') },
    { t: '공부 불가능', v: 'no', cls: 'no' + (cur === 'no' ? ' cur' : '') }];
  if (cur) btns.push({ t: '선택 취소', v: 'clear', cls: '' });
  btns.push({ t: '닫기', v: null, cls: 'plain' });
  const v = await ask(`${x.name} · ${kd(d)}`, `${t12(x.s)}~${t12(x.e)} (${x.s}–${x.e})\n지금: ${now}`, btns);
  if (!v || v === cur) return;
  const back = { slot: clone(S.slot), plan: clone(S.plan) };
  const undo = { t: '되돌리기', f: () => { S.slot = back.slot; S.plan = back.plan; save(); renderAll(); toast('되돌렸어요'); } };
  const wasNo = cur === 'no';
  if (v === 'clear') delete S.slot[key]; else S.slot[key] = v;
  const isNo = v === 'no', changed = wasNo !== isNo;
  const msg = v === 'clear' ? `${x.sh} 선택을 취소했어요` : `${x.sh} 공부 ${isNo ? '불가능' : '가능'}`;
  commit(changed ? msg + ' · 계획을 다시 세웠어요' : msg, changed, undo);
}

/* =====================================================================
   2. 수업 기록 페이지
   ===================================================================== */
const newHw = () => ({ id: uid(), t: '', h: '', d: '1' });
const newLk = () => ({ id: uid(), n: '', u: '' });
const toDraftItems = l => (l || []).map(x => ({ id: x.id || uid(), t: x.t || '', h: x.h === '' || x.h == null ? '' : String(x.h), d: String(x.d || 1) }));
const normItems = l => l.filter(x => x.t.trim() || String(x.h).trim()).map(x => ({
  id: x.id, t: x.t.trim(), h: String(x.h).trim() === '' ? '' : Math.max(0, Math.round(+x.h * 100) / 100 || 0), d: Math.max(1, Math.round(+x.d || 1)) }));
const normLinks = l => l.filter(x => x.u.trim()).map(x => ({ id: x.id, n: x.n.trim(), u: fixUrl(x.u) }));
function fixUrl(u) {
  u = String(u || '').trim();
  const m = u.match(/https?:\/\/[^\s<>"']+/i);
  if (m) return m[0];
  if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(u)) return 'https://' + u;
  return u;
}
const okUrl = u => /^https?:\/\/\S+$/i.test(fixUrl(u));
function perDay(x) {
  const h = String(x.h).trim() === '' ? 1 : +x.h, d = Math.max(1, Math.round(+x.d || 1));
  if (!(h > 0)) return '';
  return d > 1 ? `하루 약 ${fm(h * 60 / d)}` : fm(h * 60);
}
function itemRows(list, ph) {
  return list.map((x, i) => `<div class="hw" data-id="${x.id}">
    <div class="hwt"><span class="no">${i + 1}</span><input class="t" id="t-${x.id}" value="${esc(x.t)}" placeholder="${esc(ph)}" enterkeyhint="done" aria-label="내용"></div>
    <div class="hwm">
      <label class="num"><input class="h" id="h-${x.id}" type="number" inputmode="decimal" min="0" step="0.5" value="${esc(x.h)}" placeholder="1" aria-label="예상 시간">시간</label>
      <label class="num"><input class="d" id="d-${x.id}" type="number" inputmode="numeric" min="1" step="1" value="${esc(x.d)}" placeholder="1" aria-label="나눌 날 수">일</label>
      <span class="per">${perDay(x)}</span>
      <button type="button" class="del" data-del="${x.id}" aria-label="삭제">${IC.trash}</button>
    </div></div>`).join('');
}
function linkRows(list) {
  return list.map(x => `<div class="lk" data-id="${x.id}">
    <input class="n" id="n-${x.id}" value="${esc(x.n)}" placeholder="이름 (선택)" aria-label="링크 이름">
    <input class="u" id="u-${x.id}" type="url" inputmode="url" value="${esc(x.u)}" placeholder="링크 붙여넣기" aria-label="영상 링크" autocapitalize="off" autocorrect="off" spellcheck="false">
    <a class="open ${okUrl(x.u) ? '' : 'dis'}" href="${okUrl(x.u) ? esc(fixUrl(x.u)) : '#'}" target="_blank" rel="noopener noreferrer">열기</a>
    <button type="button" class="del" data-del="${x.id}" aria-label="링크 삭제">${IC.trash}</button></div>`).join('');
}
/* 숙제/할 일 목록과 링크 목록 편집 연결 */
function bindItems(box, list, ph, onChange) {
  const draw = () => { box.innerHTML = itemRows(list, ph); };
  draw();
  box.addEventListener('input', e => {
    const row = e.target.closest('.hw'); if (!row) return;
    const x = list.find(i => i.id === row.dataset.id); if (!x) return;
    if (e.target.classList.contains('t')) x.t = e.target.value;
    if (e.target.classList.contains('h')) x.h = e.target.value;
    if (e.target.classList.contains('d')) x.d = e.target.value;
    $('.per', row).textContent = perDay(x);
    onChange && onChange();
  });
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-del]'); if (!b) return;
    const i = list.findIndex(x => x.id === b.dataset.del); if (i < 0) return;
    list.splice(i, 1); if (!list.length) list.push(newHw());
    draw(); onChange && onChange();
  });
  return {
    add() { const x = newHw(); list.push(x); draw(); const el = $('#t-' + x.id); if (el) el.focus(); onChange && onChange(); },
  };
}
function bindLinks(box, list) {
  const draw = () => { box.innerHTML = linkRows(list); };
  draw();
  const sync = (row, x) => {
    const a = $('.open', row), ok = okUrl(x.u);
    a.classList.toggle('dis', !ok); a.href = ok ? fixUrl(x.u) : '#';
  };
  box.addEventListener('input', e => {
    const row = e.target.closest('.lk'); if (!row) return;
    const x = list.find(i => i.id === row.dataset.id); if (!x) return;
    if (e.target.classList.contains('n')) x.n = e.target.value;
    if (e.target.classList.contains('u')) { x.u = e.target.value; sync(row, x); }
  });
  box.addEventListener('focusout', e => {    // 카톡 메시지를 통째로 붙여넣어도 링크만 남김
    if (!e.target.classList.contains('u')) return;
    const row = e.target.closest('.lk'); const x = list.find(i => i.id === row.dataset.id); if (!x) return;
    const f = fixUrl(x.u); if (f !== x.u && okUrl(f)) { x.u = f; e.target.value = f; sync(row, x); }
  });
  box.addEventListener('click', e => {
    const a = e.target.closest('.open.dis'); if (a) { e.preventDefault(); return; }
    const b = e.target.closest('[data-del]'); if (!b) return;
    const i = list.findIndex(x => x.id === b.dataset.del); if (i < 0) return;
    list.splice(i, 1); if (!list.length) list.push(newLk());
    draw();
  });
  return { add() { const x = newLk(); list.push(x); draw(); const el = $('#u-' + x.id); if (el) el.focus(); } };
}

const dueHtml = (c, d, r) => `<p>마감 <b>${kd(hwWin(c, d, r).dd)}</b>까지</p>`;

/* =====================================================================
   수업 자료 파일 (PDF·한글·사진 …)
   - 파일 내용은 이 기기 안(IndexedDB)에 저장하고, 수업 기록에는 이름·크기만 적음
   - 로그인하면 계정(Firestore)에 조각으로 나눠 올림. 다른 기기는 받아 와서 기기 안에 저장
   ===================================================================== */
const FMAX = 25 * 1024 * 1024;           // 파일 하나 최대 크기
const FCH = 700 * 1024;                  // 계정에 올리는 조각 크기 (Firestore 문서 하나는 1MB까지)
const FQ = 'study-planner-fq';           // 계정에서 지울 파일 목록
const draftFiles = new Set();            // 열려 있는 수업 기록 화면의 파일 (정리할 때 지우지 않음)
const fNow = {};                         // 지금 올리거나 받는 중: id → 'up' | 'down'
const fWait = {};                        // 다른 기기에서 아직 다 올리지 않은 파일: id → 다시 볼 시각
const fDown = {};                        // 받는 중인 파일: id → Promise
let fileRedraw = null, fNoRule = false;
const fileUI = () => { if (fileRedraw) fileRedraw(); };

let fdbP = null;
function fdb() {
  if (!fdbP) {
    fdbP = new Promise((res, rej) => {
      if (!self.indexedDB) { rej(new Error('저장소 없음')); return; }
      const q = indexedDB.open('study-planner-files', 1);
      q.onupgradeneeded = () => { q.result.createObjectStore('meta', { keyPath: 'id' }); q.result.createObjectStore('data'); };
      q.onsuccess = () => { q.result.onversionchange = () => { q.result.close(); fdbP = null; }; res(q.result); };
      q.onerror = () => rej(q.error);
    });
    fdbP.catch(() => { fdbP = null; });
  }
  return fdbP;
}
async function ftx(stores, mode, fn, again = true) {
  const db = await fdb();
  let t;
  try { t = db.transaction(stores, mode); }
  catch (e) { fdbP = null; if (again) return ftx(stores, mode, fn, false); throw e; }   // 앱이 오래 쉬다가 저장소 연결이 끊겼을 때
  return new Promise((res, rej) => {
    const out = {};
    fn(t, out);
    t.oncomplete = () => res(out.v);
    t.onerror = t.onabort = () => rej(t.error || new Error('저장 실패'));
  });
}
const fGet = (st, id) => ftx([st], 'readonly', (t, o) => { const r = t.objectStore(st).get(id); r.onsuccess = () => { o.v = r.result; }; });
const fAll = () => ftx(['meta'], 'readonly', (t, o) => { const r = t.objectStore('meta').getAll(); r.onsuccess = () => { o.v = r.result || []; }; }).catch(() => []);
const fPut = (m, buf) => ftx(buf ? ['meta', 'data'] : ['meta'], 'readwrite', t => { t.objectStore('meta').put(m); if (buf) t.objectStore('data').put(buf, m.id); });
const fDel = id => ftx(['meta', 'data'], 'readwrite', t => { t.objectStore('meta').delete(id); t.objectStore('data').delete(id); });

const EXT_T = {
  pdf: 'application/pdf', hwp: 'application/x-hwp', hwpx: 'application/hwp+zip', txt: 'text/plain', zip: 'application/zip',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif',
};
const extOf = n => ((String(n || '').match(/\.([a-z0-9]+)$/i) || [])[1] || '').toLowerCase();
const typeOf = f => f.t || EXT_T[extOf(f.n)] || 'application/octet-stream';
function kindOf(f) {
  const e = extOf(f.n), t = String(f.t || '');
  if (e === 'pdf' || t === 'application/pdf') return 'pdf';
  if (/^(jpe?g|png|gif|webp|heic|heif|bmp|avif)$/.test(e) || t.startsWith('image/')) return 'img';
  if (e === 'hwp' || e === 'hwpx') return 'hwp';
  return 'doc';
}
const badgeOf = f => ({ pdf: 'PDF', img: '사진', hwp: '한글' }[kindOf(f)] || extOf(f.n).toUpperCase().slice(0, 4) || '파일');
const fsize = z => (z < 1024 ? `${z}B` : z < 1048576 ? `${Math.max(1, Math.round(z / 1024))}KB` : `${(z / 1048576).toFixed(z < 10485760 ? 1 : 0)}MB`);
const chunks = z => Math.max(1, Math.ceil(z / FCH));
function fileRefs() {                    // 수업 기록에 들어 있는 파일: id → 정보
  const m = new Map();
  for (const k in S.rec) for (const f of (S.rec[k] && S.rec[k].files) || []) if (f && f.id) m.set(f.id, f);
  return m;
}
const readQ = () => { try { const q = JSON.parse(localStorage.getItem(FQ) || '[]'); return Array.isArray(q) ? q : []; } catch (e) { return []; } };
const writeQ = q => { try { if (q.length) localStorage.setItem(FQ, JSON.stringify(q)); else localStorage.removeItem(FQ); } catch (e) { /* 무시 */ } };
/* 기록에서 뺀 파일: 이 기기에서 지우고, 계정에 올라가 있으면 계정에서도 지움 */
async function dropFiles(list) {
  if (!list.length) return;
  const q = readQ();
  for (const f of list) {
    const m = await fGet('meta', f.id).catch(() => null);
    const u = (m && m.up) || (syncOn() ? acct.uid : '');
    if (u && !q.some(x => x.id === f.id)) q.push({ id: f.id, c: f.c || 1, u });
    await fDel(f.id).catch(() => {});
  }
  writeQ(q);
  fileSoon();
}
/* 어느 기록에도 없는 파일은 이 기기에서 지움 (다른 기기에서 지운 파일, 저장하지 않고 나간 파일) */
async function fileGC() {
  try {
    const refs = fileRefs();
    for (const m of await fAll()) if (!refs.has(m.id) && !draftFiles.has(m.id) && !fDown[m.id]) await fDel(m.id);
  } catch (e) { /* 무시 */ }
}

/* 계정과 주고받기: 조각 하나 = 문서 하나 (planners/{uid}/files/{파일id}.{번호}) */
const fPath = (id, i) => `/files/${encodeURIComponent(id + '.' + i)}`;
const toB64 = ab => (ab.byteLength ? new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => { const x = String(r.result); res(x.slice(x.indexOf(',') + 1)); };
  r.onerror = () => rej(r.error);
  r.readAsDataURL(new Blob([ab]));
}) : Promise.resolve(''));
function fromB64(b) { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
async function upFile(m, u) {
  const buf = await fGet('data', m.id); if (!buf) return;
  const c = chunks(buf.byteLength);
  for (let i = 0; i < c; i++) {
    const { st, j } = await fsReq('PATCH', '', { fields: { b: { bytesValue: await toB64(buf.slice(i * FCH, (i + 1) * FCH)) } } }, fPath(m.id, i));
    if (st !== 200) throw fsErr(st, j);
  }
  const cur = await fGet('meta', m.id);
  if (cur) { cur.up = u; await fPut(cur); }
}
async function downFile(f, onP) {
  const c = Math.max(1, +f.c || 1), parts = [];
  for (let i = 0; i < c; i++) {
    const { st, j } = await fsReq('GET', '', null, fPath(f.id, i));
    if (st === 404) { const e = new Error('아직 올라가지 않음'); e.code = 'NOT_YET'; throw e; }
    if (st !== 200) throw fsErr(st, j);
    parts.push(fromB64((j.fields && j.fields.b && j.fields.b.bytesValue) || ''));
    if (onP) onP((i + 1) / c);
  }
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  if (f.z && out.length !== f.z) { const e = new Error('아직 다 올라가지 않음'); e.code = 'NOT_YET'; throw e; }
  if (fileRefs().has(f.id) || draftFiles.has(f.id)) await fPut({ id: f.id, n: f.n, t: f.t || '', z: out.length, c, up: acct ? acct.uid : '', at: f.at || '' }, out.buffer);
  return out.buffer;
}
function fetchFile(f, onP) {
  if (!fDown[f.id]) fDown[f.id] = downFile(f, onP).finally(() => { delete fDown[f.id]; });
  return fDown[f.id];
}
async function rmFile(x) {
  for (let i = 0; i < Math.max(1, +x.c || 1); i++) {
    const { st, j } = await fsReq('DELETE', '', null, fPath(x.id, i));
    if (st !== 200 && st !== 404) throw fsErr(st, j);
  }
}
let fRun = null, fAgain = false, fT = 0;
function fileSoon(ms = 600) { if (!syncOn()) return; clearTimeout(fT); fT = setTimeout(() => fileSync(), ms); }
function fileSync() {
  if (!syncOn()) return Promise.resolve();
  if (fRun) { fAgain = true; return fRun; }
  fRun = (async () => {
    const me = acct.uid, live = () => syncOn() && acct.uid === me;
    try {
      for (const x of readQ()) {                       // 1. 지운 파일을 계정에서도 지움
        if (!live()) return;
        if (x.u !== me) continue;
        await rmFile(x);
        writeQ(readQ().filter(y => y.id !== x.id));
      }
      const refs = fileRefs();
      for (const m of await fAll()) {                  // 2. 이 기기에만 있는 파일을 올림
        if (!live()) return;
        if (!refs.has(m.id) || m.up === me) continue;
        fNow[m.id] = 'up'; fileUI();
        await upFile(m, me);
        delete fNow[m.id]; fileUI();
      }
      const have = new Set((await fAll()).map(m => m.id));
      for (const [id, f] of fileRefs()) {              // 3. 다른 기기에서 넣은 파일을 미리 받아 둠 (인터넷 없을 때도 열리게)
        if (!live()) return;
        if (have.has(id) || (fWait[id] || 0) > Date.now()) continue;
        fNow[id] = 'down'; fileUI();
        try { await fetchFile(f); } catch (e) { if (e.code !== 'NOT_YET') throw e; fWait[id] = Date.now() + 60000; }
        delete fNow[id]; fileUI();
      }
      fNoRule = false;
    } catch (e) {
      if (e.fs === 403) fNoRule = true;              // 보안 규칙에 파일 자리가 없음
    } finally {
      for (const k in fNow) delete fNow[k];
      fRun = null; fileUI();
      if (fAgain) { fAgain = false; fileSoon(); }
    }
  })();
  return fRun;
}
async function loadFile(f, onP) {
  const buf = await fGet('data', f.id).catch(() => null);
  if (buf) return buf;
  if (!syncOn()) { const e = new Error('이 기기에 없음'); e.code = 'NO_LOCAL'; throw e; }
  return fetchFile(f, onP);
}

/* 파일 보기: PDF는 앱 안에서 보고, 한글 파일 등은 다른 앱(한컴오피스 뷰어 등)으로 보냄 */
const PDFJS = 'vendor/pdfjs/';
let pdfLib = null;
function pdfjs() {
  if (!pdfLib) {
    const base = new URL(PDFJS, document.baseURI).href;
    pdfLib = import(base + 'pdf.min.mjs').then(m => { m.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs'; return m; });
    pdfLib.catch(() => { pdfLib = null; });
  }
  return pdfLib;
}
async function showPdf(box, buf, page) {
  const lib = await pdfjs(), base = new URL(PDFJS, document.baseURI).href;
  const task = lib.getDocument({ data: new Uint8Array(buf.slice(0)), cMapUrl: base + 'cmaps/', cMapPacked: true, standardFontDataUrl: base + 'standard_fonts/', wasmUrl: base + 'wasm/', iccUrl: base + 'iccs/', isEvalSupported: false });
  const doc = await task.promise;
  const n = doc.numPages, v0 = (await doc.getPage(1)).getViewport({ scale: 1 });
  const sc = $('.pbody', page);
  box.innerHTML = `<div class="pdfv" style="--z:1">${Array.from({ length: n }, (_, i) => `<div class="pp" data-p="${i + 1}" style="aspect-ratio:${v0.width} / ${v0.height}"></div>`).join('')}</div>`;
  const bar = document.createElement('div');
  bar.className = 'zbar';
  bar.innerHTML = `<button type="button" data-z="-1" aria-label="작게 보기">−</button><span id="pg-no">1 / ${n}</span><button type="button" data-z="1" aria-label="크게 보기">+</button>`;
  page.appendChild(bar);
  const Z = [1, 1.5, 2, 3], done = new Map(), vis = new Set();
  let z = 1, alive = true;
  async function draw(div) {
    const no = +div.dataset.p, w = div.clientWidth, cur = done.get(no);
    if (!w || (cur && cur.z === z && Math.abs(cur.w - w) < 2)) return;
    const p = await doc.getPage(no); if (!alive) return;
    const v1 = p.getViewport({ scale: 1 });
    div.style.aspectRatio = `${v1.width} / ${v1.height}`;
    let k = w * Math.min(devicePixelRatio || 1, 3) / v1.width;
    const px = 12e6; if (v1.width * v1.height * k * k > px) k = Math.sqrt(px / (v1.width * v1.height));   // 아이폰 그림판 크기 제한
    const v = p.getViewport({ scale: k }), cv = document.createElement('canvas');
    cv.width = Math.floor(v.width); cv.height = Math.floor(v.height);
    if (cur && cur.task) cur.task.cancel();
    const me = { z, w, cv, task: null };
    done.set(no, me);
    me.task = p.render({ canvas: cv, viewport: v });
    try { await me.task.promise; } catch (e) { return; }
    if (alive && done.get(no) === me) div.replaceChildren(cv);
  }
  function drop(div) {
    const no = +div.dataset.p, cur = done.get(no); if (!cur) return;
    if (cur.task) cur.task.cancel();
    cur.cv.width = cur.cv.height = 0; div.replaceChildren(); done.delete(no);
  }
  const near = new IntersectionObserver(es => { for (const e of es) { if (e.isIntersecting) { vis.add(e.target); draw(e.target); } else vis.delete(e.target); } }, { root: sc, rootMargin: '900px 0px' });
  const far = new IntersectionObserver(es => { for (const e of es) if (!e.isIntersecting) drop(e.target); }, { root: sc, rootMargin: '4000px 0px' });
  const pages = $$('.pp', box);
  pages.forEach(d => { near.observe(d); far.observe(d); });
  let raf = 0;
  const onScroll = () => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const top = sc.getBoundingClientRect().top + 60;
      let k = 1; for (const d of pages) { if (d.getBoundingClientRect().bottom > top) { k = +d.dataset.p; break; } }
      const t = $('#pg-no', bar); if (t) t.textContent = `${k} / ${n}`;
    });
  };
  sc.addEventListener('scroll', onScroll, { passive: true });
  const redo = () => { for (const d of vis) draw(d); };
  addEventListener('resize', redo);
  bar.addEventListener('click', e => {
    const b = e.target.closest('[data-z]'); if (!b) return;
    const i = Z.indexOf(z) + +b.dataset.z; if (i < 0 || i >= Z.length) return;
    const fx = (sc.scrollLeft + sc.clientWidth / 2) / sc.scrollWidth, fy = (sc.scrollTop + sc.clientHeight / 2) / sc.scrollHeight;
    z = Z[i]; $('.pdfv', box).style.setProperty('--z', z);
    sc.scrollLeft = fx * sc.scrollWidth - sc.clientWidth / 2; sc.scrollTop = fy * sc.scrollHeight - sc.clientHeight / 2;
    redo();
  });
  return () => {
    alive = false; near.disconnect(); far.disconnect(); removeEventListener('resize', redo);
    for (const [, c] of done) { if (c.task) c.task.cancel(); c.cv.width = c.cv.height = 0; }
    task.destroy();
  };
}
function openFile(f) {
  let url = '', stop = null, file = null;
  const o = openPage(`
    <header class="pbar"><button type="button" class="back">${IC.back}<span>뒤로</span></button><h2>${esc(f.n)}</h2><button type="button" class="act" id="fv-out" disabled>공유</button></header>
    <div class="pbody fv"><div id="fv-box"><p class="fv-msg">파일을 여는 중…</p></div></div>`,
  { onClose: () => { if (stop) stop(); if (url) setTimeout(() => URL.revokeObjectURL(url), 1000); } });
  const el = o.el, box = $('#fv-box', el);
  const msg = t => { box.innerHTML = `<p class="fv-msg">${esc(t)}</p>`; };
  const out = async () => {                    // 다른 앱에서 열기 · 파일에 저장 (공유 창)
    if (!file) return;
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    const a = document.createElement('a'); a.href = url; a.download = f.n; document.body.appendChild(a); a.click(); a.remove();
  };
  $('#fv-out', el).addEventListener('click', out);
  (async () => {
    let buf;
    try { buf = await loadFile(f, p => msg(`계정에서 받아 오는 중… ${Math.round(p * 100)}%`)); }
    catch (e) {
      msg(e.code === 'NO_LOCAL' ? '이 기기에는 이 파일이 없어요. 파일을 넣은 기기와 같은 이메일로 로그인하면 받아 와요.'
        : e.code === 'NOT_YET' ? '다른 기기에서 아직 올리는 중이에요. 잠시 뒤에 다시 열어 주세요.'
          : e.fs === 403 ? '계정에서 파일을 받을 수 없어요. Firebase 보안 규칙에 파일 자리를 추가해야 해요.'
            : '파일을 받아 오지 못했어요. 인터넷 연결을 확인해 주세요.');
      return;
    }
    if (!stack.includes(o)) return;
    file = new File([buf], f.n, { type: typeOf(f) });
    url = URL.createObjectURL(file);
    $('#fv-out', el).disabled = false;
    const k = kindOf(f);
    const other = why => {
      box.innerHTML = `<div class="card fv-info"><span class="fi k-${k}">${esc(badgeOf(f))}</span><b>${esc(f.n)}</b><small>${fsize(buf.byteLength)}</small>
        <p class="note">${why} 아래 버튼을 누르고 ${k === 'hwp' ? '한컴오피스 뷰어 같은 ' : ''}다른 앱을 고르면 열 수 있어요. ‘파일에 저장’도 할 수 있어요.</p>
        <button type="button" class="btn pri" id="fv-out2">다른 앱에서 열기 · 저장</button></div>`;
      $('#fv-out2', box).addEventListener('click', out);
    };
    if (k === 'pdf') {
      try { stop = await showPdf(box, buf, el); if (!stack.includes(o)) stop(); }
      catch (e) { other('이 PDF는 앱 안에서 열지 못했어요.'); }
    } else if (k === 'img') {
      box.innerHTML = `<div class="fv-img"><img alt="${esc(f.n)}" src="${url}"></div>`;
      $('img', box).addEventListener('error', () => other('이 사진은 앱 안에서 열지 못했어요.'));
    } else other('이 파일은 앱 안에서 바로 볼 수 없어요.');
  })();
}

/* 수업 기록 화면의 파일 목록 */
function fileState(f, local) {
  if (fNow[f.id] === 'up') return '계정에 올리는 중…';
  if (fNow[f.id] === 'down' || fDown[f.id]) return '받아 오는 중…';
  if (!local) return '';
  const m = local.get(f.id);
  if (!m) return syncOn() ? '다른 기기에 있어요 · 누르면 받아 와요' : '이 기기에 없어요';
  if (!fileRefs().has(f.id)) return '저장 전';
  if (!syncOn()) return '';
  if (m.up === acct.uid) return '계정에 저장됨 ✓';
  return fNoRule ? '이 기기에만 있어요' : '계정에 올리기 전';
}
function bindFiles(box, list, after) {
  let local = null;
  const draw = () => {
    box.innerHTML = !list.length ? '<p class="fl-empty">아직 넣은 파일이 없어요</p>' : list.map(f => {
      const st = fileState(f, local);
      return `<div class="fl" data-id="${f.id}">
        <button type="button" class="fo" data-open="${f.id}"><span class="fi k-${kindOf(f)}">${esc(badgeOf(f))}</span><span class="fn"><b>${esc(f.n)}</b><small>${fsize(f.z || 0)}${st ? ' · ' + esc(st) : ''}</small></span></button>
        <button type="button" class="del" data-del="${f.id}" aria-label="파일 빼기">${IC.trash}</button></div>`;
    }).join('');
    if (after) after();
  };
  const refresh = () => fAll().then(a => { local = new Map(a.map(m => [m.id, m])); draw(); });
  draw(); refresh();
  box.addEventListener('click', e => {
    const d = e.target.closest('[data-del]');
    if (d) { const i = list.findIndex(x => x.id === d.dataset.del); if (i >= 0) { list.splice(i, 1); draw(); } return; }
    const op = e.target.closest('[data-open]');
    if (op) { const f = list.find(x => x.id === op.dataset.open); if (f) openFile(f); }
  });
  return {
    refresh,
    async add(files) {
      let big = 0, bad = 0;
      for (const file of files) {
        if (file.size > FMAX) { big++; continue; }
        try {
          const buf = await file.arrayBuffer();
          const f = { id: uid(), n: file.name || '파일', t: file.type || '', z: buf.byteLength, c: chunks(buf.byteLength), at: new Date().toISOString() };
          draftFiles.add(f.id);
          await fPut({ ...f, up: '' }, buf);
          list.push(f);
        } catch (e) { bad++; }
      }
      await refresh();
      if (big) toast(`25MB보다 큰 파일 ${big}개는 넣지 못했어요`);
      else if (bad) toast('파일을 넣지 못했어요. 기기 저장 공간을 확인해 주세요');
    },
  };
}

function openClass(cid, d) {
  const c = onDay(course(cid), d); if (!c) return;
  const key = cid + '@' + d;
  const saved = S.rec[key] || {};
  const r = { at: saved.at || '', topic: saved.topic || '', hw: toDraftItems(saved.hw), links: (saved.links || []).map(x => ({ id: x.id || uid(), n: x.n || '', u: x.u || '' })), due: saved.due || '',
    files: (saved.files || []).filter(f => f && f.id).map(f => ({ ...f })), memo: saved.memo || '' };
  const held = new Set(r.files.map(f => f.id));     // 이 화면이 열려 있는 동안 지우지 않을 파일
  for (const id of held) draftFiles.add(id);
  if (!r.hw.length) r.hw.push(newHw());
  if (!r.links.length) r.links.push(newLk());
  const snap = () => JSON.stringify({ at: r.at, topic: r.topic.trim(), hw: normItems(r.hw), links: normLinks(r.links), due: r.due, f: r.files.map(f => f.id), m: r.memo.trim() });
  const orig = snap();
  const col = colorOf(c.subj), hol = HOL[d];
  const ov = classesOn(d).filter(o => o.id !== c.id && tm(o.s) < tm(c.e) && tm(c.s) < tm(o.e));
  const ovText = ov.map(o => {
    const orr = recOf(o.id, d);
    return `${o.name} ${who(o)} (${o.s}–${o.e})${orr && orr.at ? ` · ${ATT[orr.at][0]}로 기록됨` : ''}`;
  }).join(', ');

  const o = openPage(`
    <header class="pbar"><button type="button" class="back">${IC.back}<span>뒤로</span></button><h2>${esc(c.name)} 기록</h2><button type="button" class="act sv">저장</button></header>
    <div class="pbody">
      <div class="hero" style="--c:${col}">
        <div class="k">${esc(c.subj)}${hol ? ` · <span style="color:#d92d2d">${esc(hol)}</span>` : ''}</div>
        <h1>${esc(c.name)} <span>${esc(who(c))}</span></h1>
        <p>${kd(d)} · ${c.s}–${c.e}${c.place ? ' · ' + esc(c.place) : ''}</p>
        ${ov.length ? `<p class="warn">${IC.warn}<span>같은 시간에 ${esc(ovText)} 수업이 겹쳐요. 하나는 ‘수업’, 다른 하나는 ‘영상’으로 기록해 두세요.</span></p>` : ''}
      </div>
      <div class="card">
        <h3>1. 출결</h3>
        <div class="att" id="f-att">${Object.entries(ATT).map(([k, [t, ic]]) => `<button type="button" data-v="${k}" class="${r.at === k ? 'on' : ''}" aria-pressed="${r.at === k}">${ic}${t}</button>`).join('')}</div>
        <p class="note">한 번 더 누르면 선택이 풀려요. ‘영상’·‘결석’이면 그 수업 시간은 공부 시간으로 계산돼요.</p>
      </div>
      <div class="card">
        <h3>2. 수업 주제 <small>프린트 제목</small></h3>
        <input class="fld" id="f-topic" value="${esc(r.topic)}" enterkeyhint="done">
      </div>
      <div class="card">
        <h3>3. 숙제 <small>내용 · 예상 시간 · 며칠에 나눠서</small></h3>
        <div class="rows" id="f-hw"></div>
        <button type="button" class="add" id="f-hw-add">${IC.plus}숙제 추가</button>
        <div class="due" id="f-due-box">
          <div id="f-due-txt">${dueHtml(c, d, r)}</div>
          <div class="ctl"><label>마감일 바꾸기 <input type="date" id="f-due" value="${esc(hwWin(c, d, r).dd)}"></label><button type="button" class="mini" id="f-due-x" ${r.due ? '' : 'hidden'}>자동으로</button></div>
        </div>
        <p class="note">예상 시간을 비워 두면 1시간으로 계산해요. 0.5 = 30분.</p>
      </div>
      <div class="card">
        <h3>4. 영상 링크 <small>카톡·문자로 받은 링크</small></h3>
        <div class="rows" id="f-lk"></div>
        <button type="button" class="add" id="f-lk-add">${IC.plus}링크 추가</button>
        <p class="note">메시지를 통째로 붙여넣어도 링크만 남겨요.</p>
      </div>
      <div class="card">
        <h3>5. 파일 <small>PDF·한글 파일 같은 수업 자료</small></h3>
        <div class="rows" id="f-fl"></div>
        <label class="add" for="f-fl-in">${IC.plus}파일 추가</label>
        <input type="file" id="f-fl-in" class="vh" multiple tabindex="-1">
        <p class="note" id="f-fl-note"></p>
      </div>
      <div class="card">
        <h3>6. 메모</h3>
        <textarea class="fld memo" id="f-memo" aria-label="메모">${esc(r.memo)}</textarea>
      </div>
    </div>
    <footer class="pfoot"><button type="button" class="btn pri sv">저장</button></footer>`,
  { dirty: () => snap() !== orig, save: () => doSave(),
    onClose: () => { fileRedraw = null; for (const id of held) draftFiles.delete(id); fileGC(); renderAll(); } });
  const el = o.el;

  $('#f-att', el).addEventListener('click', e => {
    const b = e.target.closest('button[data-v]'); if (!b) return;
    r.at = r.at === b.dataset.v ? '' : b.dataset.v;
    $$('#f-att button', el).forEach(x => { const on = x.dataset.v === r.at; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
  });
  $('#f-topic', el).addEventListener('input', e => { r.topic = e.target.value; });
  const hw = bindItems($('#f-hw', el), r.hw, '', null);
  $('#f-hw-add', el).addEventListener('click', () => hw.add());
  const lk = bindLinks($('#f-lk', el), r.links);
  $('#f-lk-add', el).addEventListener('click', () => lk.add());
  const fnote = () => {
    const n = $('#f-fl-note', el); if (!n) return;
    const bad = syncOn() && fNoRule;
    n.classList.toggle('bad', bad);
    n.textContent = bad ? '계정에 파일을 올리지 못했어요. Firebase 보안 규칙에 파일 자리를 추가해야 해요. 파일은 이 기기에는 저장돼 있어요.'
      : syncOn() ? '로그인한 다른 기기에서도 열 수 있어요. 파일 하나에 25MB까지 넣을 수 있어요.'
        : '파일은 이 기기 안에 저장돼요. 로그인하면 다른 기기에서도 열 수 있어요. 파일 하나에 25MB까지 넣을 수 있어요.';
  };
  const fl = bindFiles($('#f-fl', el), r.files, fnote);
  fileRedraw = () => fl.refresh();
  $('#f-fl-in', el).addEventListener('change', async e => {
    const files = [...(e.target.files || [])];
    e.target.value = '';
    const before = new Set(r.files.map(f => f.id));
    await fl.add(files);
    for (const f of r.files) if (!before.has(f.id)) held.add(f.id);
  });
  $('#f-memo', el).addEventListener('input', e => { r.memo = e.target.value; });
  const dueRefresh = () => { $('#f-due-txt', el).innerHTML = dueHtml(c, d, r); $('#f-due-x', el).hidden = !r.due; $('#f-due', el).value = hwWin(c, d, r).dd; };
  $('#f-due', el).addEventListener('change', e => { r.due = e.target.value || ''; dueRefresh(); });
  $('#f-due-x', el).addEventListener('click', () => { r.due = ''; dueRefresh(); });

  function doSave() {
    const n = { at: r.at, topic: r.topic.trim(), hw: normItems(r.hw), links: normLinks(r.links), due: r.due };
    const files = r.files.map(f => ({ id: f.id, n: f.n, t: f.t || '', z: f.z || 0, c: f.c || 1, at: f.at || '' })), memo = r.memo.replace(/\s+$/, '');
    if (files.length) n.files = files;
    if (memo) n.memo = memo;
    const gone = ((S.rec[key] && S.rec[key].files) || []).filter(f => !files.some(x => x.id === f.id));
    if (!n.at && !n.topic && !n.hw.length && !n.links.length && !n.due && !files.length && !memo) delete S.rec[key];
    else S.rec[key] = n;
    dropFiles(gone);
    commit(n.hw.length ? '저장했어요 · 공부 계획을 다시 세웠어요' : '저장했어요');
    return true;
  }
  $$('.sv', el).forEach(b => b.addEventListener('click', () => { doSave(); finish(o); }));
}

/* =====================================================================
   3. 공부 계획
   ===================================================================== */
let pv = 'today', pw = null;
// 오늘 이후 처음으로 공부가 잡힌 날
const nextPlanDay = T => S.plan.filter(s => s.d > T && info(s)).map(s => s.d).sort()[0];
// 이번 주 남은 날에 계획이 없고 다음 주에 있으면 다음 주부터 보여줘요 (예: 일요일 밤)
function planWeek(T) {
  const m = monday(T), nm = add(m, 7), e = add(nm, 7);
  const left = S.plan.some(s => s.d >= T && s.d < nm && info(s));
  const nxt = S.plan.some(s => s.d >= nm && s.d < e && info(s));
  return !left && nxt ? nm : m;
}
function itemHtml(s, i, past) {
  const miss = past && !s.ok;
  return `<li class="it ${s.ok ? 'ok' : ''} ${miss ? 'miss' : ''}" data-id="${s.id}">
    <label class="ck"><input type="checkbox" ${s.ok ? 'checked' : ''} aria-label="${esc(i.text || i.subj)} 완료"><span>${IC.check}</span></label>
    <div class="tx" role="button" tabindex="0">
      <div class="l1"><span class="sj" style="--c:${i.col}">${esc(i.subj)}</span><span class="who">${esc(i.who)}</span>${i.topic ? `<span class="tp">${esc(i.topic)}</span>` : ''}</div>
      <div class="l2">${esc(i.text || '(내용 없음)')}</div>
      <div class="l3">${s.late ? '<span class="late">마감 지남 · </span>' : ''}${esc(i.meta)}</div>
    </div>
    <div class="tm"><b>${fm(s.m)}</b><small>${s.q}/${s.n}일차</small></div>
  </li>`;
}
function dayHtml(d, big) {
  const T = today();
  const ss = S.plan.filter(s => s.d === d).map(s => [s, info(s)]).filter(x => x[1]).sort((a, b) => a[1].ord.localeCompare(b[1].ord));
  const plan = sum(ss, x => x[0].m), done = sum(ss.filter(x => x[0].ok), x => x[0].m);
  const pct = plan ? Math.round(done / plan * 100) : 0;     // 분량(시간) 기준
  return `<article class="day ${big ? 'big' : ''} ${d === T ? 'td' : ''} ${d < T ? 'past' : ''}" id="day-${d}">
    <header class="dhd"><div><b>${big ? kd(d) : `${pd(d).getDate()}일 (${WD[dow(d)]})`}</b>${HOL[d] ? `<span class="tag red">${esc(HOL[d])}</span>` : ''}${d === T && !big ? '<span class="tag now">오늘</span>' : ''}</div></header>
    ${plan ? `<div class="pg"><div class="prog" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="완료 ${pct}%"><i style="width:${pct}%"></i></div><b>${pct}%</b></div>` : ''}
    ${ss.length ? `<ul class="items">${ss.map(([s, i]) => itemHtml(s, i, d < T)).join('')}</ul>` : `<p class="empty">${d < T ? '계획 없음' : '계획된 공부가 없어요'}</p>`}
  </article>`;
}
function renderPlan() {
  const T = today();
  const missed = S.plan.filter(s => !s.ok && s.d < T && info(s));
  $('#pl-mc').textContent = missed.length;
  $('#pl-missed').classList.toggle('has', missed.length > 0);
  const badge = $('#nav-badge'); badge.hidden = !missed.length; badge.textContent = missed.length;
  $('#pv-today').classList.toggle('on', pv === 'today'); $('#pv-today').setAttribute('aria-selected', pv === 'today');
  $('#pv-week').classList.toggle('on', pv === 'week'); $('#pv-week').setAttribute('aria-selected', pv === 'week');
  const body = $('#plan-body');
  const hasTasks = tasks().length > 0;
  if (!hasTasks && !S.plan.length) {
    body.innerHTML = `<div class="blank"><h3>아직 계획할 공부가 없어요</h3><p>캘린더에서 수업을 눌러 숙제와 예상 시간을 적거나, 개인 공부를 추가하면 날마다 공부할 수 있는 시간에 맞춰 나눠서 계획을 세워요.</p>
      <div class="btns"><button type="button" class="btn pri" data-go="cal">캘린더로 가기</button><button type="button" class="btn" data-go="per">개인 공부 추가</button></div></div>${pv === 'today' ? dayHtml(T, true) : ''}`;
    return;
  }
  if (pv === 'today') {
    const nx = !S.plan.some(s => s.d === T && info(s)) && nextPlanDay(T);
    body.innerHTML = dayHtml(T, true) + (nx ? `<h3 class="nxh">다음 공부</h3>${dayHtml(nx, true)}` : '');
  }
  else {
    pw ||= planWeek(T);
    const e = add(pw, 6);
    body.innerHTML = `<div class="wnav"><button type="button" class="ib" id="pw-prev" aria-label="이전 주">${IC.prev}</button><b>${md(pw)} – ${md(e)}</b><button type="button" class="ib" id="pw-next" aria-label="다음 주">${IC.next}</button>${pw !== monday(T) ? '<button type="button" class="chip" id="pw-now">이번 주</button>' : ''}</div>`
      + [...Array(7)].map((_, i) => dayHtml(add(pw, i), false)).join('');
  }
}
function checkItem(id, on) {
  const s = S.plan.find(x => x.id === id); if (!s) return;
  s.ok = on; if (on) s.okAt = today(); else delete s.okAt;
  save();
}
$('#plan-body').addEventListener('change', e => {
  const cb = e.target.closest('.ck input'); if (!cb) return;
  checkItem(cb.closest('.it').dataset.id, cb.checked);
  renderPlan(); renderPer(); renderCal();
});
function openFromItem(e) {
  const tx = e.target.closest('.tx'); if (!tx) return false;
  const s = S.plan.find(x => x.id === tx.closest('.it').dataset.id); const i = s && info(s);
  if (i) i.open();
  return true;
}
$('#plan-body').addEventListener('click', e => {
  if (openFromItem(e)) return;
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'pw-prev') { pw = add(pw, -7); renderPlan(); }
  else if (b.id === 'pw-next') { pw = add(pw, 7); renderPlan(); }
  else if (b.id === 'pw-now') { pw = monday(today()); renderPlan(); }
  else if (b.dataset.go === 'cal') setTab('cal');
  else if (b.dataset.go === 'per') { setTab('per'); openPer(); }
});
$('#plan-body').addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('tx')) { e.preventDefault(); openFromItem(e); } });
$('#pv-today').addEventListener('click', () => { pv = 'today'; renderPlan(); scrollTo(0, 0); });
$('#pv-week').addEventListener('click', () => { pv = 'week'; pw = planWeek(today()); renderPlan(); scrollTo(0, 0); });
$('#pl-missed').addEventListener('click', openMissed);

/* ----- 못 한 일 ----- */
function openMissed() {
  const T = today();
  let ids = S.plan.filter(s => !s.ok && s.d < T && info(s)).map(s => s.id);
  const o = openPage(`
    <header class="pbar"><button type="button" class="back">${IC.back}<span>뒤로</span></button><h2>못 한 일</h2><span class="ghost"></span></header>
    <div class="pbody"><p class="lead">지난 계획 중 체크하지 않은 항목이에요. 했는데 체크를 깜빡했다면 체크하고, 아직 못 했다면 ‘다시 계획’을 눌러 앞으로의 계획에 넣으세요.</p><div id="m-list"></div></div>`,
  { onClose: () => renderAll() });
  const box = $('#m-list', o.el);
  const draw = () => {
    const ss = ids.map(id => S.plan.find(s => s.id === id)).filter(s => s && info(s));
    if (!ss.length) { box.innerHTML = '<div class="blank"><h3>못 한 일이 없어요</h3><p>지난 계획을 모두 체크했어요.</p></div>'; return; }
    const open = ss.filter(s => !s.ok);
    const by = {};
    for (const s of ss) (by[s.d] ||= []).push(s);
    box.innerHTML = (open.length ? `<div class="mact"><button type="button" class="btn sm pri" id="m-all">${IC.redo}남은 ${open.length}개 모두 다시 계획</button></div>` : '')
      + Object.keys(by).sort().map(d => `<div class="mgrp"><h4>${kd(d)}</h4><div class="day"><ul class="items">${by[d].map(s => {
        const h = itemHtml(s, info(s), false);
        return s.ok ? h : h.replace('</li>', `<button type="button" class="mini" data-re="${s.id}">다시 계획</button></li>`);
      }).join('')}</ul></div></div>`).join('');
  };
  draw();
  box.addEventListener('change', e => {
    const cb = e.target.closest('.ck input'); if (!cb) return;
    checkItem(cb.closest('.it').dataset.id, cb.checked); draw();
  });
  box.addEventListener('click', e => {
    if (e.target.closest('.tx')) { openFromItem(e); return; }
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.re) {
      S.plan = S.plan.filter(s => s.id !== b.dataset.re); ids = ids.filter(x => x !== b.dataset.re);
      commit('앞으로의 계획에 다시 넣었어요'); draw();
    } else if (b.id === 'm-all') {
      const rm = new Set(ids.filter(id => { const s = S.plan.find(x => x.id === id); return s && !s.ok; }));
      S.plan = S.plan.filter(s => !rm.has(s.id)); ids = ids.filter(x => !rm.has(x));
      commit(`${rm.size}개를 앞으로의 계획에 다시 넣었어요`); draw();
    }
  });
}

/* =====================================================================
   4. 개인 공부
   ===================================================================== */
function renderPer() {
  const box = $('#per-body');
  if (!S.per.length) {
    box.innerHTML = `<div class="blank"><h3>개인 공부가 아직 없어요</h3><p>아래 ‘추가’를 눌러 과목, 공부 주제(교재명), 할 일과 예상 시간을 적어 보세요.</p></div>`;
    return;
  }
  const list = [...S.per].sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || (a.created || '').localeCompare(b.created || ''));
  box.innerHTML = list.map(p => {
    const tot = sum(p.items, hwMin);
    const done = sum(S.plan.filter(s => s.ok && s.k.startsWith(`p|${p.id}|`)), s => s.m);
    const pct = tot ? Math.min(100, Math.round(done / tot * 100)) : 0;
    const per = `${md(p.start || today())} ~ ${p.due ? md(p.due) : '마감 없음'}`;
    const rl = relText(p.rel);
    return `<button type="button" class="pc" data-id="${p.id}">
      <div class="l1"><span class="sj" style="--c:${colorOf(p.subj)}">${esc(p.subj || '과목 없음')}</span></div>
      <h3>${esc(p.topic || '(주제 없음)')}</h3>
      <p>할 일 ${p.items.length}개 · 총 ${fm(tot)} · ${per}</p>
      ${rl ? `<p class="rel">관련 수업 · ${esc(rl)}</p>` : ''}
      <div class="prog"><i style="width:${pct}%"></i></div>
      <p>완료 ${fm(done)} / ${fm(tot)}</p></button>`;
  }).join('');
}
$('#per-body').addEventListener('click', e => { const b = e.target.closest('.pc'); if (b) openPer(b.dataset.id); });
$('#per-add').addEventListener('click', () => openPer());

/* =====================================================================
   5. 리스트: 아직 체크하지 않은 숙제를 수업별로 모아 보기 (날짜 구분 없이, 시간표 순서대로)
   숙제 하나가 한 줄. 여러 날로 나눈 숙제도 한 줄이고, 체크하면 그 숙제의 남은 날이 모두 체크됨
   ===================================================================== */
function renderList() {
  const box = $('#list-body'); if (!box) return;
  const T = today(), open = new Set(S.plan.filter(s => !s.ok && s.k.startsWith('h|')).map(s => s.k)), by = {};
  for (const k of open) {
    const [, rk, id] = k.split('|'), { c, d } = rkey(rk), r = S.rec[rk];
    const n = r && Array.isArray(r.hw) ? r.hw.findIndex(h => h.id === id) : -1;
    if (!c || n < 0) continue;
    ((by[c.id] ||= {})[d] ||= []).push({ k, n, t: r.hw[n].t });
  }
  const cs = Object.keys(by).map(id => onDay(course(id), T))
    .sort((a, b) => (a.day + 6) % 7 - (b.day + 6) % 7 || tm(a.s) - tm(b.s) || tm(a.e) - tm(b.e) || (a.id < b.id ? -1 : 1));
  if (!cs.length) { box.innerHTML = '<div class="blank"><h3>남은 숙제가 없어요</h3></div>'; return; }
  box.innerHTML = cs.map(c => {
    return `<article class="day lg" style="--c:${colorOf(c.subj)}"><h3>${esc(`${WD[c.day]}요일 ${c.name} ${who(c)}`.trim())}</h3>${Object.keys(by[c.id]).sort().map(d => {
      // 부제목 = 수업 주제(수업 날짜). 주제를 안 적었으면 날짜만
      const tp = String(recOf(c.id, d).topic || '').trim();
      return `<h4>${esc(tp ? `${tp}(${md(d)})` : `${md(d)} 수업`)}</h4><ul class="items">${by[c.id][d].sort((a, b) => a.n - b.n).map(x => `<li class="it" data-k="${esc(x.k)}">
      <label class="ck"><input type="checkbox" aria-label="${esc(x.t || c.name)} 완료"><span>${IC.check}</span></label>
      <div class="tx" role="button" tabindex="0"><div class="l2">${esc(x.t || '(내용 없음)')}</div></div></li>`).join('')}</ul>`;
    }).join('')}</article>`;
  }).join('');
}
{
  const box = $('#list-body');
  const openRow = e => {
    const tx = e.target.closest('.tx'); if (!tx) return false;
    const { c, d } = rkey(tx.closest('.it').dataset.k.split('|')[1]);
    if (c) openClass(c.id, d);
    return true;
  };
  if (box) {
    box.addEventListener('change', e => {
      const cb = e.target.closest('.ck input'); if (!cb) return;
      const k = cb.closest('.it').dataset.k, ids = new Set();
      for (const s of S.plan) if (s.k === k && !s.ok) { s.ok = true; s.okAt = today(); ids.add(s.id); }
      save(); renderAll();
      toast('체크했어요', { t: '되돌리기', f: () => {
        for (const s of S.plan) if (ids.has(s.id)) { s.ok = false; delete s.okAt; }
        save(); renderAll();
      } });
    });
    box.addEventListener('click', openRow);
    box.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('tx')) { e.preventDefault(); openRow(e); } });
  }
}

/* =====================================================================
   6. 메모장: 자유롭게 적는 메모. 쓰는 동안 자동으로 저장
   ===================================================================== */
const NOTE_MAX = 20000;
function renderNotes() {
  const box = $('#note-body'); if (!box) return;
  if (!S.notes.length) { box.innerHTML = '<div class="blank"><h3>메모가 없어요</h3><p>오른쪽 위 +를 눌러 메모를 만들어 보세요.</p></div>'; return; }
  const when = at => { const t = new Date(at), d = isNaN(t) ? '' : ds(t); return !d ? '' : d === today() ? `오늘 ${t.getHours() < 12 ? '오전' : '오후'} ${t12(hm(t.getHours() * 60 + t.getMinutes()))}` : mdw(d); };
  box.innerHTML = [...S.notes].sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')) || (a.id < b.id ? -1 : 1)).map(n => {
    const ls = String(n.b || '').split('\n').map(x => x.trim()).filter(Boolean);
    const t = String(n.t || '').trim() || ls.shift() || '';      // 제목이 없으면 첫 줄을 제목으로
    return `<button type="button" class="pc nt" data-id="${esc(n.id)}"><h3>${esc(t.slice(0, 200))}</h3>${ls.length ? `<p class="pv">${esc(ls.join(' ').slice(0, 300))}</p>` : ''}<p>${when(n.at)}</p></button>`;
  }).join('');
}
function openNote(id) {
  const src = id ? S.notes.find(n => n.id === id) : null;
  if (id && !src) return;
  const key = src ? src.id : uid(), made = (src && src.c) || new Date().toISOString();
  let base = { t: (src && src.t) || '', b: (src && src.b) || '' }, timer = 0, gone = false;
  const o = openPage(`
    <header class="pbar"><button type="button" class="back">${IC.back}<span>뒤로</span></button><h2>${src ? '메모' : '새 메모'}</h2><button type="button" class="act dan" id="n-del" aria-label="메모 지우기">${IC.trash}</button></header>
    <div class="pbody nb"><input class="nt-t" id="n-t" maxlength="200" placeholder="제목" aria-label="제목" enterkeyhint="next" value="${esc(base.t)}"><textarea class="nt-b" id="n-b" maxlength="${NOTE_MAX}" placeholder="내용" aria-label="내용"></textarea></div>`,
  { onClose: () => { flush(); document.removeEventListener('visibilitychange', onHide); removeEventListener('pagehide', flush); renderAll(); } });
  const ti = $('#n-t', o.el), bo = $('#n-b', o.el);
  bo.value = base.b;
  // 지금 적힌 글을 저장. 아무것도 없으면 메모를 남기지 않음
  function flush() {
    clearTimeout(timer); timer = 0;
    if (gone || (ti.value === base.t && bo.value === base.b)) return;
    base = { t: ti.value, b: bo.value };
    const i = S.notes.findIndex(n => n.id === key);
    if (!base.t.trim() && !base.b.trim()) { if (i >= 0) S.notes.splice(i, 1); }
    else {
      const n = { id: key, t: base.t, b: base.b, c: made, at: new Date().toISOString() };
      if (i >= 0) S.notes[i] = n; else S.notes.push(n);
    }
    save();
    if (!storeOk) toast('저장 공간이 부족해서 저장하지 못했어요');
  }
  const onHide = () => { if (document.hidden) flush(); };
  document.addEventListener('visibilitychange', onHide); addEventListener('pagehide', flush);
  const typed = () => { clearTimeout(timer); timer = setTimeout(flush, 500); };
  ti.addEventListener('input', typed);
  ti.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); bo.focus(); } });
  bo.addEventListener('input', () => { typed(); if (bo.value.length >= NOTE_MAX) toast('메모 하나에는 2만 자까지 쓸 수 있어요'); });
  $('#n-del', o.el).addEventListener('click', async () => {
    if (ti.value.trim() || bo.value.trim()) {
      const v = await ask('이 메모를 지울까요?', '지운 메모는 되돌릴 수 없어요.', [{ t: '지우기', v: 'y', cls: 'dan' }, { t: '취소', v: null, cls: 'plain' }]);
      if (v !== 'y') return;
    }
    gone = true; clearTimeout(timer);
    if (S.notes.some(n => n.id === key)) { S.notes = S.notes.filter(n => n.id !== key); save(); toast('지웠어요'); }
    finish(o);
  });
  // 다른 기기에서 이 메모를 고쳤으면 화면도 바꿈 (여기서 쓰는 중이면 지금 쓰는 글을 그대로 둠)
  o.refresh = () => {
    if (gone || ti.value !== base.t || bo.value !== base.b) return;
    const n = S.notes.find(x => x.id === key);
    if (n) {
      if (n.t === base.t && n.b === base.b) return;
      base = { t: n.t || '', b: n.b || '' };
      const a = bo.selectionStart; ti.value = base.t; bo.value = base.b; bo.setSelectionRange(a, a);
    } else if (base.t.trim() || base.b.trim()) { gone = true; finish(o); toast('다른 기기에서 지운 메모예요'); }
  };
  if (!src) ti.focus({ preventScroll: true });
}
if ($('#note-add')) {
  $('#note-add').addEventListener('click', () => openNote());
  $('#note-body').addEventListener('click', e => { const b = e.target.closest('.nt'); if (b) openNote(b.dataset.id); });
}

const SUBJECTS = Object.keys(COLORS);    // 학원 과목만
/* 관련 학원 수업: 그 과목의 지난 수업 목록 (최근 것부터) */
function pastClasses(subj, extra) {
  const T = today(), out = [];
  for (let d = FIRST || add(T, -120); d <= T; d = add(d, 1))
    for (const c of classesOn(d)) if (c.subj === subj) out.push(c.id + '@' + d);
  if (extra && !out.includes(extra)) { const { c } = rkey(extra); if (c && c.subj === subj) out.push(extra); }
  return out.sort((a, b) => rkey(b).d.localeCompare(rkey(a).d) || a.localeCompare(b));
}
const classLabel = rk => { const { c, d } = rkey(rk); return c ? `${mdw(d)} ${c.name} ${who(c)}`.trim() : ''; };
const relTopic = rel => (rel && rel.rk && S.rec[rel.rk] && S.rec[rel.rk].topic) || (rel && rel.t) || '';
function relText(rel) {
  if (!rel || !rel.rk) return '';
  const l = classLabel(rel.rk); if (!l) return '';
  const t = relTopic(rel);
  return t ? `${l} · ${t}` : l;
}
function openPer(id) {
  const T = today();
  const src = id ? S.per.find(p => p.id === id) : null;
  if (id && !src) return;
  const p = src
    ? { id: src.id, subj: src.subj || '', topic: src.topic || '', items: toDraftItems(src.items), start: src.start || T, due: src.due || '', links: (src.links || []).map(x => ({ ...x })), created: src.created, rel: src.rel ? { ...src.rel } : null }
    : { id: uid(), subj: '', topic: '', items: [], start: T, due: '', links: [], created: new Date().toISOString(), rel: null };
  if (!p.items.length) p.items.push(newHw());
  if (!p.links.length) p.links.push(newLk());
  const rel = { s: (p.rel && p.rel.s) || '', rk: (p.rel && p.rel.rk) || '', t: (p.rel && p.rel.t) || '' };
  const relOut = () => (rel.s && rel.rk ? { s: rel.s, rk: rel.rk, t: rel.t } : null);
  const snap = () => JSON.stringify({ s: p.subj, t: p.topic.trim(), i: normItems(p.items), a: p.start, b: p.due, l: normLinks(p.links), r: relOut() });
  const orig = snap();
  const o = openPage(`
    <header class="pbar"><button type="button" class="back">${IC.back}<span>뒤로</span></button><h2>${src ? '개인 공부 수정' : '개인 공부 추가'}</h2>${src ? `<button type="button" class="act dan" id="p-del" aria-label="삭제">${IC.trash}</button>` : '<span class="ghost"></span>'}<button type="button" class="act sv">저장</button></header>
    <div class="pbody">
      <div class="card">
        <h3>과목</h3>
        <div class="chips" id="p-chips">${SUBJECTS.map(s => `<button type="button" data-v="${esc(s)}" class="${s === p.subj ? 'on' : ''}" aria-pressed="${s === p.subj}">${esc(s)}</button>`).join('')}</div>
      </div>
      <div class="card">
        <h3>공부 주제 <small>교재명</small></h3>
        <input class="fld" id="p-topic" value="${esc(p.topic)}" enterkeyhint="done">
      </div>
      <div class="card">
        <h3>할 일 <small>내용 · 예상 시간 · 며칠에 나눠서</small></h3>
        <div class="rows" id="p-items"></div>
        <button type="button" class="add" id="p-add">${IC.plus}할 일 추가</button>
        <p class="note">예상 시간을 비워 두면 1시간으로 계산해요. 0.5 = 30분.</p>
      </div>
      <div class="card">
        <h3>기간</h3>
        <div class="dates"><label><span>시작일</span><input type="date" id="p-start" value="${esc(p.start)}"></label><label><span>마감일 (선택)</span><input type="date" id="p-due" value="${esc(p.due)}"></label></div>
        <p class="note">마감일이 없으면 시작일부터 2주 안에 나눠서 계획해요.</p>
      </div>
      <div class="card">
        <h3>관련 학원 수업 <small>선택</small></h3>
        <div class="chips" id="p-rs"></div>
        <div id="p-rel"></div>
      </div>
      <div class="card">
        <h3>링크 <small>인강·자료 (선택)</small></h3>
        <div class="rows" id="p-lk"></div>
        <button type="button" class="add" id="p-lk-add">${IC.plus}링크 추가</button>
      </div>
      <p class="err" id="p-err" hidden></p>
    </div>
    <footer class="pfoot"><button type="button" class="btn pri sv">저장</button></footer>`,
  { dirty: () => snap() !== orig, save: () => doSave(), onClose: () => renderAll() });
  const el = o.el;
  const chipSync = () => $$('#p-chips button', el).forEach(b => { const on = b.dataset.v === p.subj; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  $('#p-chips', el).addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    p.subj = b.dataset.v; chipSync(); $('#p-err', el).hidden = true;
    if (!rel.s) { rel.s = p.subj; rel.rk = ''; rel.t = ''; drawRel(); }   // 관련 수업 과목도 같이 맞춰 둠
  });
  $('#p-topic', el).addEventListener('input', e => { p.topic = e.target.value; });
  const it = bindItems($('#p-items', el), p.items, '', null);
  $('#p-add', el).addEventListener('click', () => it.add());
  const lk = bindLinks($('#p-lk', el), p.links);
  $('#p-lk-add', el).addEventListener('click', () => lk.add());
  $('#p-start', el).addEventListener('change', e => { p.start = e.target.value || T; });
  $('#p-due', el).addEventListener('change', e => { p.due = e.target.value || ''; });

  // 관련 학원 수업: 과목 → 수업 날짜 → 수업 주제
  function drawRel() {
    $('#p-rs', el).innerHTML = ['', ...SUBJECTS].map(s => `<button type="button" data-v="${esc(s)}" class="${s === rel.s ? 'on' : ''}" aria-pressed="${s === rel.s}">${s ? esc(s) : '없음'}</button>`).join('');
    const box = $('#p-rel', el);
    if (!rel.s) { box.innerHTML = ''; return; }
    const list = pastClasses(rel.s, rel.rk);
    if (!list.length) { box.innerHTML = `<p class="note">아직 지난 ${esc(rel.s)} 수업이 없어요.</p>`; return; }
    let h = `<label class="lbl" for="p-rk">수업 날짜</label><select class="fld" id="p-rk"><option value="">수업을 고르세요</option>${list.map(rk => `<option value="${esc(rk)}" ${rk === rel.rk ? 'selected' : ''}>${esc(classLabel(rk))}</option>`).join('')}</select>`;
    if (rel.rk) {
      const tp = (S.rec[rel.rk] && S.rec[rel.rk].topic) || '';
      const tops = [...new Set([tp, rel.t].filter(Boolean))];
      h += `<label class="lbl" for="p-rt">수업 주제</label>`;
      h += tops.length
        ? `<select class="fld" id="p-rt"><option value="">주제 없이 수업만</option>${tops.map(t => `<option value="${esc(t)}" ${t === rel.t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`
        : '<p class="note">이 수업에 적힌 수업 주제가 없어요. 캘린더에서 그 수업을 눌러 수업 주제를 적으면 여기서 고를 수 있어요.</p>';
    }
    box.innerHTML = h;
  }
  drawRel();
  $('#p-rs', el).addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.v === rel.s) return;
    rel.s = b.dataset.v; rel.rk = ''; rel.t = ''; drawRel();
  });
  $('#p-rel', el).addEventListener('change', e => {
    if (e.target.id === 'p-rk') {
      rel.rk = e.target.value; rel.t = '';
      const tp = rel.rk && S.rec[rel.rk] && S.rec[rel.rk].topic;
      if (tp) rel.t = tp;               // 주제가 하나면 바로 골라 둠
      drawRel();
    } else if (e.target.id === 'p-rt') rel.t = e.target.value;
  });

  function doSave() {
    const err = $('#p-err', el);
    const items = normItems(p.items);
    let msg = '';
    if (!p.subj) msg = '과목을 골라 주세요.';
    else if (!items.length) msg = '할 일을 하나 이상 적어 주세요. (내용이나 예상 시간)';
    else if (p.due && p.due < p.start) msg = '마감일이 시작일보다 빨라요.';
    if (msg) { err.textContent = msg; err.hidden = false; err.scrollIntoView({ block: 'center' }); return false; }
    const n = { id: p.id, subj: p.subj, topic: p.topic.trim(), items, start: p.start || T, due: p.due, links: normLinks(p.links), created: p.created };
    const r = relOut(); if (r) n.rel = r;
    const i = S.per.findIndex(x => x.id === p.id);
    if (i >= 0) S.per[i] = n; else S.per.push(n);
    commit('저장했어요 · 공부 계획에 넣었어요');
    return true;
  }
  $$('.sv', el).forEach(b => b.addEventListener('click', () => { if (doSave()) finish(o); }));
  const del = $('#p-del', el);
  if (del) del.addEventListener('click', async () => {
    const v = await ask('이 개인 공부를 지울까요?', '계획표에 있던 항목(체크한 것 포함)도 함께 지워져요.', [{ t: '지우기', v: 'y', cls: 'dan' }, { t: '취소', v: null, cls: 'plain' }]);
    if (v !== 'y') return;
    S.per = S.per.filter(x => x.id !== p.id);
    S.plan = S.plan.filter(s => !s.k.startsWith(`p|${p.id}|`));
    commit('지웠어요');
    finish(o);
  });
}

/* =====================================================================
   설정 (공부 시간대, 격주, 설치, 백업)
   ===================================================================== */
let bip = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); bip = e; renderTip(); });
addEventListener('appinstalled', () => { bip = null; S.tip = 1; save(); renderTip(); });
function renderTip() {
  const t = $('#install-tip');
  if (standalone() || inFrame || S.tip) { t.hidden = true; return; }
  t.hidden = false;
  t.innerHTML = `<p>홈 화면에 추가하면 진짜 앱처럼 바로 열려요.</p>${bip ? '<button type="button" id="tip-go">앱 설치</button>' : '<button type="button" id="tip-how">방법 보기</button>'}<button type="button" class="x" id="tip-x" aria-label="닫기">닫기</button>`;
}
$('#install-tip').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'tip-x') { S.tip = 1; save(); renderTip(); }
  else if (b.id === 'tip-how') openSettings('install');
  else if (b.id === 'tip-go' && bip) { bip.prompt(); try { await bip.userChoice; } catch (er) { /* 무시 */ } bip = null; renderTip(); }
});

function openSettings(focus) {
  let touched = false;
  const bi = COURSES.find(c => c.bi);                    // 격주 수업
  const off = bi ? (bi.day + 6) % 7 : 0;                 // 월요일부터 며칠째
  const dayOf = v => add(monday(v), off);
  const bioList = () => {
    if (!bi) return '';
    if (!S.set.bio) return `지금은 매주 ${WD[bi.day]}요일에 표시돼요.`;
    const out = []; let f = add(homeWeek(), off);
    while (out.length < 5) { if (bioOn(f)) out.push(mdw(f)); f = add(f, 7); }
    return `이렇게 표시돼요: ${out.join(', ')} …`;
  };
  const o = openPage(`
    <header class="pbar"><button type="button" class="back">${IC.back}<span>뒤로</span></button><h2>설정</h2><span class="ghost"></span></header>
    <div class="pbody set">
      <div class="card" id="s-sync"></div>
      <div class="card" id="s-tt"></div>
      <div class="card">
        <h3>공부 시간 계산</h3>
        <p class="note">주말·방학·빨간날에 공부할 수 있는 시간대예요. 방학 전 월~목은 8교시·야자 시간만 계산하고, 방학 전 금요일은 저녁 6시부터(생명특강이 있으면 끝난 뒤부터) 계산해요.</p>
        <div class="setrow"><span>공부 시간대</span><input type="time" id="s-start" value="${esc(S.set.start)}"><span class="tilde">~</span><input type="time" id="s-end" value="${esc(S.set.end)}"></div>
        <div class="setrow"><span>점심 (제외)</span><input type="time" id="s-l1" value="${esc(S.set.l1)}"><span class="tilde">~</span><input type="time" id="s-l2" value="${esc(S.set.l2)}"></div>
        <div class="setrow"><span>저녁 (제외)</span><input type="time" id="s-d1" value="${esc(S.set.d1)}"><span class="tilde">~</span><input type="time" id="s-d2" value="${esc(S.set.d2)}"></div>
        <div class="setrow"><span>학원 오가는 시간</span><input type="number" id="s-tr" inputmode="numeric" min="0" max="120" step="5" value="${esc(S.set.travel)}"><span>분 (수업 앞뒤로 각각)</span></div>
      </div>
      ${bi ? `<div class="card">
        <h3>${esc(bi.name)} (격주)</h3>
        <p class="note">${WD[bi.day]}요일 ${bi.s}–${bi.e}, 2주마다 있어요. 수업이 있었던(있을) 날짜 하나를 고르면 그 주를 기준으로 2주마다 표시해요.</p>
        <label class="radio"><input type="radio" name="bio" value="on" ${S.set.bio ? 'checked' : ''}>격주로 표시</label>
        <div class="setrow"><span>기준 날짜</span><input type="date" id="s-bio" value="${esc(S.set.bio)}"></div>
        <label class="radio"><input type="radio" name="bio" value="" ${!S.set.bio ? 'checked' : ''}>매주 ${WD[bi.day]}요일에 표시</label>
        <p class="note" id="s-bio-list">${bioList()}</p>
      </div>` : ''}
      <div class="card" id="s-install">
        <h3>홈 화면에 앱으로 설치</h3>
        ${standalone() ? '<p class="note">지금 앱으로 실행 중이에요.</p>' : inFrame ? '<p class="note">지금은 미리보기 화면이에요. 앱 주소를 휴대폰 브라우저(안드로이드는 Chrome, 아이폰은 Safari)로 열어서 설치하세요.</p>' : ''}
        ${bip ? '<div class="btnrow"><button type="button" class="btn pri" id="s-inst">지금 설치하기</button></div>' : ''}
        <p class="note" style="margin-top:10px"><b>아이폰 (Safari)</b></p>
        <ol class="steps"><li>아래쪽 공유 버튼(네모에 위쪽 화살표)을 눌러요.</li><li>‘홈 화면에 추가’를 누르고 ‘추가’를 눌러요.</li></ol>
        <p class="note" style="margin-top:10px"><b>안드로이드 (Chrome)</b></p>
        <ol class="steps"><li>오른쪽 위 ⋮ 메뉴를 눌러요.</li><li>‘앱 설치’ 또는 ‘홈 화면에 추가’를 눌러요.</li></ol>
      </div>
      <div class="card">
        <h3>데이터 백업</h3>
        <p class="note">로그인하지 않았다면 기록은 이 기기 안에만 저장돼요. 기기를 바꾸거나 브라우저 데이터를 지우기 전에 백업해 두세요. 수업 기록에 넣은 파일(PDF 등)은 백업에 들어가지 않아요.</p>
        <div class="btnrow"><button type="button" class="btn sm" id="s-dl">파일로 저장</button><button type="button" class="btn sm" id="s-cp">백업 글 복사</button><button type="button" class="btn sm" id="s-up">파일 불러오기</button><input type="file" id="s-file" accept=".json,application/json,text/plain" hidden></div>
        <label class="lbl" for="s-paste">백업 글 붙여넣어 복원</label>
        <textarea class="fld" id="s-paste" placeholder="복사해 둔 백업 글을 여기에 붙여넣고 ‘복원’을 누르세요"></textarea>
        <div class="btnrow"><button type="button" class="btn sm" id="s-restore">복원</button></div>
      </div>
      <div class="card">
        <h3>초기화</h3>
        <div class="btnrow"><button type="button" class="btn sm dan" id="s-reset">모든 기록 지우기</button></div>
      </div>
      <p class="ver">자기주도 학습 플래너 v${APP_VER}</p>
    </div>`,
  { onClose: () => { if (touched) commit('설정을 바꿔서 계획을 다시 세웠어요'); else renderAll(); } });
  const el = o.el;
  const bind = (id, k, num) => $(id, el).addEventListener('change', e => {
    S.set[k] = num ? Math.max(0, Math.min(180, +e.target.value || 0)) : (e.target.value || DEF_SET[k]);
    if (num) e.target.value = S.set[k];
    touched = true; save();
  });
  bind('#s-start', 'start'); bind('#s-end', 'end'); bind('#s-l1', 'l1'); bind('#s-l2', 'l2'); bind('#s-d1', 'd1'); bind('#s-d2', 'd2'); bind('#s-tr', 'travel', true);
  const bioSync = () => { if (!bi) return; $('#s-bio-list', el).textContent = bioList(); $('#s-bio', el).value = S.set.bio || $('#s-bio', el).value; };
  if (bi) {
    $$('input[name=bio]', el).forEach(r => r.addEventListener('change', () => {
      S.set.bio = r.value ? dayOf($('#s-bio', el).value || homeWeek()) : ''; touched = true; save(); bioSync();
    }));
    $('#s-bio', el).addEventListener('change', e => {
      if (!e.target.value) return;
      S.set.bio = dayOf(e.target.value); touched = true; save();
      $('input[name=bio][value=on]', el).checked = true; bioSync();
    });
  }
  const inst = $('#s-inst', el);
  if (inst) inst.addEventListener('click', async () => { bip.prompt(); try { await bip.userChoice; } catch (er) { /* 무시 */ } bip = null; inst.remove(); renderTip(); });

  const dump = () => { const { mt, eh, ...data } = S; return JSON.stringify({ app: 'study-planner', ver: APP_VER, at: new Date().toISOString(), data }); };
  $('#s-dl', el).addEventListener('click', async () => {
    const name = `학습플래너-백업-${today()}.json`;
    const blob = new Blob([dump()], { type: 'application/json' });
    try {
      const f = new File([blob], name, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [f] }) && isIOS) { await navigator.share({ files: [f], title: name }); return; }
    } catch (er) { /* 공유 실패 시 다운로드 */ }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    toast('백업 파일을 저장했어요');
  });
  $('#s-cp', el).addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(dump()); toast('백업 글을 복사했어요. 메모장이나 카톡 나에게 보내기에 붙여넣어 두세요'); }
    catch (er) { $('#s-paste', el).value = dump(); $('#s-paste', el).select(); toast('복사가 막혀 있어요. 아래 칸의 글을 길게 눌러 복사하세요'); }
  });
  $('#s-up', el).addEventListener('click', () => $('#s-file', el).click());
  $('#s-file', el).addEventListener('change', async e => { const f = e.target.files[0]; if (f) restore(await f.text()); e.target.value = ''; });
  $('#s-restore', el).addEventListener('click', () => restore($('#s-paste', el).value));
  async function restore(txt) {
    let d;
    try { d = JSON.parse(String(txt || '').trim()); d = d && d.data ? d.data : d; } catch (er) { d = null; }
    if (!d || typeof d !== 'object' || !d.rec || !Array.isArray(d.plan)) { toast('백업 내용을 읽을 수 없어요'); return; }
    const v = await ask('백업으로 되돌릴까요?', '지금 이 기기에 있는 기록은 백업 내용으로 바뀌어요.', [{ t: '복원하기', v: 'y', cls: 'pri' }, { t: '취소', v: null, cls: 'plain' }]);
    if (v !== 'y') return;
    const meta = { mt: S.mt, eh: S.eh }, tt = S.tt, notes = S.notes;   // 연동 정보는 그대로 → 복원한 기록이 가장 최근 기록이 됨
    const had = fileRefs();
    load(clone(d)); S.mt = meta.mt; S.eh = meta.eh;
    const keep = fileRefs(); dropFiles([...had.values()].filter(f => !keep.has(f.id)));
    if (!S.tt && tt) { S.tt = tt; useTT(tt); }       // 시간표가 없는 백업이면 지금 시간표를 그대로 둠
    if (!Array.isArray(d.notes)) S.notes = notes;    // 메모장이 생기기 전 백업이면 지금 메모를 그대로 둠
    o.onClose = () => renderAll();
    finish(o);
    commit('백업을 복원했어요');
  }
  $('#s-reset', el).addEventListener('click', async () => {
    const v = await ask('모든 기록을 지울까요?', `출결·숙제·링크·파일·메모·개인 공부·메모장·계획이 모두 지워지고 되돌릴 수 없어요.${syncOn() ? ' 연동된 다른 기기의 기록도 함께 지워져요.' : ''} 먼저 백업해 두는 걸 추천해요.`, [{ t: '모두 지우기', v: 'y', cls: 'dan' }, { t: '취소', v: null, cls: 'plain' }]);
    if (v !== 'y') return;
    const meta = { mt: S.mt, eh: S.eh }, tt = S.tt;   // 시간표는 기록이 아니라서 남겨 둠
    dropFiles([...fileRefs().values()]);
    try { localStorage.removeItem(KEY); } catch (er) { /* 무시 */ }
    load(); S.mt = meta.mt; S.eh = meta.eh;
    if (tt) { S.tt = tt; useTT(tt); }
    o.onClose = () => renderAll();
    finish(o);
    commit('모든 기록을 지웠어요', false);
  });
  // 다른 기기 기록을 받아 오면 화면 값도 바꿈
  o.refresh = () => {
    for (const [id, k] of [['#s-start', 'start'], ['#s-end', 'end'], ['#s-l1', 'l1'], ['#s-l2', 'l2'], ['#s-d1', 'd1'], ['#s-d2', 'd2'], ['#s-tr', 'travel']]) $(id, el).value = S.set[k];
    if (bi) { $(`input[name=bio][value="${S.set.bio ? 'on' : ''}"]`, el).checked = true; bioSync(); }
    drawTT();
  };

  /* ----- 시간표 카드 ----- */
  const tc = $('#s-tt', el);
  let ttOpen = false;
  const ttState = () => {
    if (!COURSES.length) return '시간표가 없어요. 다른 기기에서 로그인해 두었다면 이 기기도 같은 이메일로 로그인하면 들어와요. 아니면 ‘시간표 바꾸기’에 시간표 글을 붙여넣으세요.';
    const n = `수업 ${COURSES.length}개`;
    if (inFrame || !syncReady() || !(acct && acct.email)) return `${n} · 이 기기에만 저장됨 (로그인하면 계정에도 저장돼요)`;
    if (!syncOn()) return `${n} · 이 기기에만 저장됨 (다시 로그인하면 계정에도 저장돼요)`;
    if (acct.busy) return `${n} · 계정과 맞추는 중…`;
    if (acct.err) return `${n} · 계정에 아직 저장하지 못했어요 (${acct.err})`;
    if (acct.last && acct.last >= Math.min(S.mt.tt || 0, Date.now())) return `${n} · 계정에 저장됨 ✓ (로그인한 다른 기기에도 들어가요)`;
    return `${n} · 계정과 맞추는 중…`;
  };
  function drawTT() {
    tc.innerHTML = `<h3>시간표</h3>
      <p class="note ${/저장됨 ✓/.test(ttState()) ? 'okc' : ''}" id="tt-st">${esc(ttState())}</p>
      <p class="note">시간표는 앱 코드가 아니라 이 기기와 로그인한 계정에만 저장돼요.</p>
      <div class="btnrow"><button type="button" class="btn sm" id="tt-copy" ${COURSES.length ? '' : 'disabled'}>시간표 글 복사</button><button type="button" class="btn sm" id="tt-open">시간표 바꾸기</button></div>
      <div id="tt-edit" ${ttOpen ? '' : 'hidden'}>
        <label class="lbl" for="tt-paste">시간표 글 붙여넣기</label>
        <textarea class="fld" id="tt-paste" spellcheck="false" autocapitalize="off"></textarea>
        <div class="btnrow"><button type="button" class="btn sm pri" id="tt-apply">이 시간표로 바꾸기</button></div>
      </div>`;
  }
  drawTT();
  const ttText = () => JSON.stringify({ app: 'study-planner-timetable', tt: S.tt }, null, 1);
  tc.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.id === 'tt-copy') {
      try { await navigator.clipboard.writeText(ttText()); toast('시간표 글을 복사했어요'); }
      catch (er) { ttOpen = true; drawTT(); const t = $('#tt-paste', tc); t.value = ttText(); t.select(); toast('복사가 막혀 있어요. 아래 칸의 글을 길게 눌러 복사하세요'); }
    } else if (b.id === 'tt-open') { ttOpen = !ttOpen; drawTT(); if (ttOpen) $('#tt-paste', tc).focus(); }
    else if (b.id === 'tt-apply') {
      let d = null;
      try { d = JSON.parse($('#tt-paste', tc).value.trim()); } catch (er) { d = null; }
      const t = cleanTT(d && d.tt ? d.tt : d);
      if (!t || !t.courses.length) { toast('시간표 글을 읽을 수 없어요'); return; }
      const v = await ask('시간표를 바꿀까요?', `수업 ${t.courses.length}개짜리 시간표로 바꿔요. 지금까지 적은 수업 기록은 그대로 남아요.`, [{ t: '바꾸기', v: 'y', cls: 'pri' }, { t: '취소', v: null, cls: 'plain' }]);
      if (v !== 'y') return;
      S.tt = t; useTT(t); wk = homeWeek(); ttOpen = false;
      commit('시간표를 바꿨어요 · 계획을 다시 세웠어요');
      drawTT();
    }
  });

  /* ----- 기기 연동 카드 ----- */
  const sc = $('#s-sync', el);
  const form = { email: (acct && acct.email) || '', err: '', info: '', busy: false };
  const when = t => { const d = new Date(t), h = d.getHours(); return `${ds(d) === today() ? '오늘' : mdw(ds(d))} ${h < 12 ? '오전' : '오후'} ${t12(hm(h * 60 + d.getMinutes()))}`; };
  function drawSync() {
    let h = '<h3>기기 연동 <small>폰·아이패드</small></h3>';
    if (inFrame) h += '<p class="note">미리보기 화면에서는 연동을 쓸 수 없어요. 홈 화면에 설치한 앱(앱 주소)에서 로그인하세요.</p>';
    else if (!syncReady()) h += '<p class="note">아직 연동 서버(Firebase)가 연결되지 않았어요. 연결되면 여기서 로그인할 수 있어요.</p>';
    else if (syncOn()) {
      const st = acct.busy ? '맞추는 중…' : acct.err ? acct.err : acct.last ? `마지막으로 맞춘 때: ${when(acct.last)}` : '';
      h += `<p class="acct"><b>${esc(acct.email)}</b> 로 로그인됨</p>
        <p class="note ${acct.err && !acct.busy ? 'bad' : ''}" id="a-st">${esc(st)}</p>
        <p class="note">같은 이메일로 로그인한 기기끼리 기록이 자동으로 맞춰져요. 인터넷이 없을 때 적은 것도 연결되면 합쳐져요.</p>
        <div class="btnrow"><button type="button" class="btn sm" id="a-now">지금 맞추기</button><button type="button" class="btn sm dan" id="a-out">로그아웃</button></div>`;
    } else {
      h += `<p class="note">${acct && acct.email ? '다시 로그인해 주세요. ' : ''}같은 이메일로 로그인한 기기끼리 기록이 자동으로 맞춰져요. 처음이면 ‘회원가입’, 다른 기기에서 이미 가입했다면 ‘로그인’을 누르세요.</p>
        <label class="lbl" for="a-email">이메일</label>
        <input class="fld" id="a-email" type="email" inputmode="email" autocomplete="username" autocapitalize="off" autocorrect="off" spellcheck="false" value="${esc(form.email)}">
        <label class="lbl" for="a-pw">비밀번호 (6자 이상)</label>
        <input class="fld" id="a-pw" type="password" autocomplete="current-password">
        <div class="btnrow"><button type="button" class="btn pri" id="a-in" ${form.busy ? 'disabled' : ''}>로그인</button><button type="button" class="btn" id="a-up" ${form.busy ? 'disabled' : ''}>회원가입</button></div>
        <div class="btnrow"><button type="button" class="mini" id="a-forgot">비밀번호를 잊었어요</button></div>
        ${form.err ? `<p class="err">${esc(form.err)}</p>` : ''}${form.info ? `<p class="note">${esc(form.info)}</p>` : ''}`;
    }
    sc.innerHTML = h;
  }
  drawSync();
  // 로그인 칸에 글자를 쓰는 중이면 다시 그리지 않음
  o.syncUI = () => {
    if (syncOn() || !sc.contains(document.activeElement)) drawSync();
    const st = $('#tt-st', tc); if (st) { st.textContent = ttState(); st.classList.toggle('okc', /저장됨 ✓/.test(st.textContent)); }
  };
  sc.addEventListener('input', e => { if (e.target.id === 'a-email') form.email = e.target.value.trim(); });
  sc.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.id === 'a-in' || b.id === 'a-up') {
      const pw = $('#a-pw', sc).value;
      form.email = $('#a-email', sc).value.trim(); form.err = ''; form.info = '';
      if (!form.email) { form.err = '이메일을 적어 주세요.'; drawSync(); return; }
      if (!pw) { form.err = '비밀번호를 적어 주세요.'; drawSync(); return; }
      if (b.id === 'a-up' && pw.length < 6) { form.err = '비밀번호는 6자 이상이어야 해요.'; drawSync(); return; }
      form.busy = true; drawSync();
      try { await signIn(form.email, pw, b.id === 'a-up'); }
      catch (er) { form.busy = false; form.err = errText(er); drawSync(); return; }
      form.busy = false;
      await sync();
      drawSync();
      if (syncOn() && !acct.err) toast(b.id === 'a-up' ? '가입했어요 · 다른 기기에서는 같은 이메일로 로그인하세요' : '로그인했어요 · 기록을 맞췄어요');
    } else if (b.id === 'a-forgot') {
      const inp = $('#a-email', sc); if (inp) form.email = inp.value.trim();
      form.err = ''; form.info = '';
      if (!form.email) { form.err = '비밀번호를 바꿀 이메일을 먼저 적어 주세요.'; drawSync(); return; }
      try { await resetPw(form.email); form.info = '비밀번호를 바꾸는 메일을 보냈어요. 메일함(스팸함도)을 확인하세요.'; }
      catch (er) { form.err = errText(er); }
      drawSync();
    } else if (b.id === 'a-now') {
      await sync(); drawSync();
      if (acct && !acct.err) toast('기록을 맞췄어요');
    } else if (b.id === 'a-out') {
      const v = await ask('로그아웃할까요?', '이 기기의 기록은 그대로 남아요. 다시 로그인하면 다시 맞춰져요.', [{ t: '로그아웃', v: 'y', cls: 'dan' }, { t: '취소', v: null, cls: 'plain' }]);
      if (v !== 'y') return;
      await (syncing || Promise.resolve());
      form.email = acct ? acct.email : ''; acct = null; saveAcct(); syncUI(); drawSync(); toast('로그아웃했어요');
    }
  });

  if (focus === 'install') setTimeout(() => $('#s-install', el).scrollIntoView({ block: 'start' }), 280);
}
document.addEventListener('click', e => { if (e.target.closest('.set-btn')) openSettings(); });

/* =====================================================================
   탭 전환·전체 그리기
   ===================================================================== */
let tab = 'cal';
function setTab(t) {
  tab = t;
  $$('#nav button').forEach(b => { const on = b.dataset.tab === t; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  $$('.view').forEach(v => v.classList.toggle('on', v.id === 'v-' + t));
  if (t === 'plan') { pv = pv || 'today'; }
  renderAll();
  scrollTo(0, 0);
}
$('#nav').addEventListener('click', e => { const b = e.target.closest('button[data-tab]'); if (b) setTab(b.dataset.tab); });

function renderAll() { renderCal(); renderPlan(); renderPer(); renderList(); renderNotes(); renderTip(); }

// 상단 바 높이 → 캘린더 요일 줄이 그 아래에 붙도록
{
  const top = $('#v-cal .top');
  const setTop = () => document.documentElement.style.setProperty('--top', top.offsetHeight + 'px');
  if ('ResizeObserver' in window) { const topObs = new ResizeObserver(setTop); topObs.observe(top); }
  addEventListener('resize', setTop);
  setTop();
}

// 1분마다: 지금 시각 줄 옮기기, 날짜가 바뀌면 화면 새로 그리기
let lastDay = today();
setInterval(() => {
  const T = today();
  if (T !== lastDay) { lastDay = T; renderAll(); return; }
  if (tab === 'cal' && !stack.length) renderCal();
}, 60000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (!stack.length) { lastDay = today(); renderAll(); }
  sync();
  checkUpdate();
});

/* 새 버전 확인: 앱을 열거나 다시 볼 때 서버에 있는 앱 파일의 버전을 보고, 바뀌었으면 새로 고침
   (휴대폰이 예전 파일을 잠깐 기억해 두는 것 때문에 업데이트가 늦게 보이는 것을 막음) */
let updAt = 0;
async function checkUpdate() {
  if (inFrame || !/^https?:$/.test(location.protocol) || Date.now() - updAt < 30000) return;
  updAt = Date.now();
  try {
    const r = await fetch('main.js', { cache: 'no-cache' });
    if (!r.ok) return;
    const m = (await r.text()).match(/const APP_VER = '([^']+)'/);
    if (!m || m[1] === APP_VER) return;
    let tried = ''; try { tried = sessionStorage.getItem('study-planner-upd') || ''; } catch (e) { /* 무시 */ }
    if (tried === m[1]) return;          // 이미 한 번 새로 고쳤는데도 안 바뀌면 다시 하지 않음
    try { sessionStorage.setItem('study-planner-upd', m[1]); } catch (e) { /* 무시 */ }
    if (!stack.length && !dlg) location.reload();
    else updPending = true;              // 쓰던 화면을 닫으면 새로 고침
  } catch (e) { /* 인터넷 없음 */ }
}
addEventListener('online', () => sync());
setInterval(() => { if (!document.hidden) sync(); }, 20000);   // 다른 기기에서 적은 것 받아 오기

/* 예전 버전(시간표가 앱 파일 안에 있던 때)에서 처음 넘어온 기기:
   이 기기에 저장돼 있던 예전 앱 파일(app.js)에서 시간표를 꺼내 기기·계정에 저장함. 한 번 옮긴 뒤에는 그 파일을 지움 */
const OLD_CACHE = 'study-planner-v1', OLD_JS = 'app.js';
function parseOldTT(src) {
  const day = n => (String(src).match(new RegExp(`const ${n} = '(\\d{4}-\\d\\d-\\d\\d)'`)) || [])[1] || '';
  const cm = src.match(/^const C = .*$/m), co = src.match(/^const COURSES = \[[\s\S]*?\n\];/m), sl = src.match(/^const SLOTS = \[[\s\S]*?\n\];/m);
  if (!day('FIRST') || !cm || !co) return null;
  const f = new Function('FIRST', 'VAC', 'FULL', `${cm[0]}\n${co[0]}\n${sl ? sl[0] : 'const SLOTS = [];'}\nreturn { COURSES, SLOTS };`);
  const o = f(day('FIRST'), day('VAC'), day('FULL'));
  const t = cleanTT({ v: 1, first: day('FIRST'), vac: day('VAC'), slotDays: [1, 2, 3, 4], slots: o.SLOTS, courses: o.COURSES });
  return t && t.courses.length ? t : null;
}
async function oldTT() {
  try {
    if (!self.caches) return null;
    const c = await caches.open(OLD_CACHE), r = await c.match(OLD_JS);
    return r ? parseOldTT(await r.text()) : null;
  } catch (e) { return null; }
}
async function dropOldJs() { try { if (self.caches) await (await caches.open(OLD_CACHE)).delete(OLD_JS); } catch (e) { /* 무시 */ } }

/* 시작 */
load();
(async () => {
  if (!S.tt) {
    const t = await oldTT();
    if (t && !S.tt) {
      S.tt = t; useTT(S.tt);
      S.eh.tt = cyrb(JSON.stringify(S.tt)); S.mt.tt = 1;   // 아주 옛날 시각으로 표시 → 계정에 시간표가 이미 있으면 계정 것을 씀
    }
  }
  if (S.appVer !== APP_VER) {            // 앱이 업데이트되어 계산 방식이 바뀌었으면 남은 계획만 다시 세움
    if (S.plan.length || tasks().length) replan();
    S.appVer = APP_VER;
  }
  save();
  wk = homeWeek();
  renderAll();
  syncUI();
  await sync();
  if (S.tt) dropOldJs();
  fileGC();
  checkUpdate();
})();
try { const h = history.state; if (h && h.d > 0) { ignorePop++; history.go(-h.d); } else history.replaceState({ d: 0 }, ''); } catch (e) { histOk = false; }
try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* 무시 */ }
if ('serviceWorker' in navigator && location.protocol === 'https:' && !inFrame) {
  addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
}
}
