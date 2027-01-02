/* RAIL-STUDY-001 철도면허 공부 — 화면·진도·퀴즈. 진도는 이 폰에 저장하고, 앱 설정 백업(rs_study_사번)으로 계정을 따라간다. */
(function () {
var PW = window.parent !== window ? window.parent : null, emp = 'guest';
try { var u = PW && PW.getCurrentUser && PW.getCurrentUser(); if (u && u.employeeId) emp = String(u.employeeId); } catch (e) {}
var KEY = 'rs_study_' + emp, app = document.getElementById('app');
try { if (PW ? PW.document.documentElement.classList.contains('ui-dark') : matchMedia('(prefers-color-scheme:dark)').matches) document.documentElement.classList.add('dark'); } catch (e) {}
var still = false; try { still = matchMedia('(prefers-reduced-motion:reduce)').matches; } catch (e) {}
var P = { v: 1, pace: 30, done: {}, wrong: [], at: null };
function load() { try { var s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && s.v) { P = s; P.done = P.done || {}; P.wrong = Array.isArray(P.wrong) ? P.wrong : []; } } catch (e) {} }
function save(sync) { P.t = Date.now(); try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) {} if (sync) try { if (PW && PW.bkSetSync) PW.setTimeout(function () { PW.bkSetSync(false); }, 1200); } catch (e) {} }
load();
var SC = { '선로': '#b0561f', '신호': '#c22f34', '전차선': '#1f5fd0', '차량': '#137a50', '통신': '#6b47c8', '디젤기관': '#b0561f', '전기회로': '#1f5fd0', '제동': '#c22f34', '종합': '#6b47c8' };
var SD = { '선로': '#e88a4f', '신호': '#f2777b', '전차선': '#6ea3ff', '차량': '#4bc48d', '통신': '#a98cf5', '디젤기관': '#e88a4f', '전기회로': '#6ea3ff', '제동': '#f2777b', '종합': '#a98cf5' };
function col(s) { return (document.documentElement.classList.contains('dark') ? SD : SC)[s]; }
function h(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
var I = { back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>', close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>', map: '<svg viewBox="0 0 24 24"><path d="M7 3v18M17 3v18M7 7h10M7 12h10M7 17h10"/></svg>', book: '<svg viewBox="0 0 24 24"><path d="M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3zM5 17a3 3 0 013-3h11"/></svg>', note: '<svg viewBox="0 0 24 24"><path d="M5 4h14v16H5zM9 9l6 6M15 9l-6 6"/></svg>', src: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.1"/></svg>', say: '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9zM16.5 9a4 4 0 010 6M19 6.5a8 8 0 010 11"/></svg>' };
var TRAIN = '<svg viewBox="0 0 44 40" aria-hidden="true"><rect x="7" y="2" width="30" height="29" rx="8" fill="#1f5fd0" stroke="#fff" stroke-width="2"/><rect x="12" y="7" width="20" height="10" rx="3" fill="#d9f0ff"/><circle cx="14" cy="24" r="2.6" fill="#ffe27a"/><circle cx="30" cy="24" r="2.6" fill="#ffe27a"/><path d="M13 32l-4 6M31 32l4 6M10 36h24" stroke="#8a97a6" stroke-width="3" stroke-linecap="round"/></svg>';
/* 등장인물 (직접 그린 그림) */
var FACE = {
 k: '<svg viewBox="0 0 72 80" aria-hidden="true"><path d="M14 80c0-16 9-24 22-24s22 8 22 24z" fill="#f2b233"/><path d="M29 56h14v8a7 7 0 01-14 0z" fill="#d6453f"/><circle cx="36" cy="38" r="20" fill="#ffd9b8"/><path d="M15 32c0-15 9-22 21-22s21 7 21 22z" fill="#2f6fde"/><rect x="13" y="29" width="46" height="6" rx="3" fill="#1f4fa8"/><rect x="31" y="16" width="10" height="8" rx="2" fill="#ffe27a"/><circle cx="28" cy="42" r="2.8" fill="#22313f"/><circle cx="44" cy="42" r="2.8" fill="#22313f"/><circle cx="23" cy="48" r="3.4" fill="#ffb09a"/><circle cx="49" cy="48" r="3.4" fill="#ffb09a"/><path d="M31 48q5 6 10 0" fill="none" stroke="#22313f" stroke-width="2.4" stroke-linecap="round"/></svg>',
 s: '<svg viewBox="0 0 72 80" aria-hidden="true"><path d="M10 80c0-16 10-24 26-24s26 8 26 24z" fill="#24446f"/><path d="M36 58l-7 7 7 13 7-13z" fill="#fff"/><path d="M36 62l-3 4 3 12 3-12z" fill="#d6453f"/><circle cx="36" cy="38" r="20" fill="#f7cba4"/><path d="M14 30c2-14 10-20 22-20s20 6 22 20z" fill="#24446f"/><path d="M15 29h42l-3 6H18z" fill="#14294a"/><circle cx="36" cy="20" r="4" fill="#ffe27a"/><circle cx="28" cy="41" r="2.6" fill="#22313f"/><circle cx="44" cy="41" r="2.6" fill="#22313f"/><path d="M26 49q10-5 20 0q-4 4-10 2q-6 2-10-2z" fill="#6d7680"/></svg>'
};
/* ── 그림 재생 ── */
var raf = 0, cur = null;
function stopAnim() { cancelAnimationFrame(raf); raf = 0; cur = null; }
function play(cv, spec) {
 stopAnim(); var i = spec.indexOf(':'), k = i < 0 ? spec : spec.slice(0, i), p = i < 0 ? '' : spec.slice(i + 1), c = cv.getContext('2d'), me = cur = { k: k, p: p, t: still ? 3 : 0, run: !still, v: CTRL[k] && !p ? CTRL[k][5] : undefined };   /* 막대가 있는 그림은 막대 값 그대로 */
 var w = Math.max(200, cv.clientWidth), d = Math.min(3, window.devicePixelRatio || 1); cv.width = Math.round(w * d); cv.height = Math.round(w * 210 / 360 * d); var last = 0;
 me.draw = function () { X = c; c.setTransform(cv.width / 360, 0, 0, cv.height / 210, 0, 0); c.globalAlpha = 1; c.setLineDash([]); c.fillStyle = SKY; c.fillRect(0, 0, 360, 210); c.save(); try { A[k](me.t, p, me.v); } catch (e) { if (!me.err) { me.err = 1; if (window.console) console.error('scene ' + k, e); } } c.restore(); };
 function fr(ts) { if (cur !== me) return; raf = requestAnimationFrame(fr); if (document.hidden || !me.run) { last = ts; return; } if (last) me.t += Math.min(.05, (ts - last) / 1000); last = ts; me.draw(); }
 me.draw(); raf = requestAnimationFrame(fr);
}
window.__st = { at: function (t) { if (cur) { cur.run = false; cur.t = t; cur.draw(); return cur.err || 0; } } };
/* ── 화면 틀 ── */
var view = 'map', day = null, step = 0, steps = [], pick = -1, order = [], back = 'map', qlist = null, got = [], cutN = 1;
function goApp() { stopAnim(); hush(); try { PW.closeRailStudy(); } catch (e) { view = 'map'; render(); } }
function top(t, ic, fn, lab) { return '<header class="top"><button class="ic" data-a="' + fn + '" aria-label="' + lab + '">' + I[ic] + '</button><h1>' + t + '</h1></header>'; }
function tabs() { return '<nav class="tabs">' + [['map', '노선도', 'map'], ['gloss', '용어 사전', 'book'], ['wrong', '오답 노트', 'note'], ['src', '출처', 'src']].map(function (q) { return '<button data-a="tab" data-v="' + q[0] + '" class="' + (view === q[0] ? 'on' : '') + '"' + (view === q[0] ? ' aria-current="page"' : '') + '>' + I[q[2]] + q[1] + (q[0] === 'wrong' && P.wrong.length ? ' ' + P.wrong.length : '') + '</button>'; }).join('') + '</nav>'; }
function nextDay() { for (var i = 0; i < DAYS.length; i++) if (!P.done[DAYS[i].n]) return DAYS[i]; return null; }
function nDone() { return DAYS.filter(function (d) { return P.done[d.n]; }).length; }
function render() {
 stopAnim(); var f = { map: vMap, gloss: vGloss, wrong: vWrong, src: vSrc, study: vStudy, one: vOne, quiz: vQuizRun }[view]; f();
}
function vMap() {
 var n = nextDay(), c = nDone(), resume = P.at && n && P.at.d === n.n && P.at.s > 0, todayN = DAYS.filter(function (d) { var x = P.done[d.n]; return x && x.day === kst(); }).length, goal = P.pace === 15 ? 2 : 1;
 var last = lastDay(), rest = P.pace === 60 && !todayN && last && dayDiff(last, kst()) < 2;
 var o = top('철도면허 공부', 'close', 'exit', '닫기') + '<main class="main">';
 o += '<section class="today">' + (n ? '<small>' + (todayN >= goal ? '오늘 공부를 마쳤어요. 더 달려도 좋아요' : rest ? '이틀에 한 역: 오늘은 쉬어도 돼요' : '다음에 공부할 역') + ' · ' + n.n + '번 역</small><h2>' + h(n.title) + '</h2><p>' + h(n.goal) + '</p><button class="btn" data-a="open" data-n="' + n.n + '">' + (resume ? '이어서 공부하기' : '공부 시작') + '</button>' : '<small>30개 역을 모두 지났어요</small><h2>종점에 도착했어요!</h2><p>모의시험으로 한 번 더 확인해 보세요.</p><button class="btn" data-a="open" data-n="30">모의시험 다시 보기</button>') + '<div class="bar"><i style="width:' + c / DAYS.length * 100 + '%"></i></div><div class="cnt"><span>' + c + ' / ' + DAYS.length + '역</span><span>' + (c < DAYS.length ? '남은 기간 약 ' + Math.ceil((DAYS.length - c) * P.pace / 30) + '일' : '완주!') + '</span></div></section>';
 o += '<div class="pace"><b>코스</b><div class="seg" role="group" aria-label="공부 코스">' + [[15, '15일 · 하루 2역'], [30, '30일 · 하루 1역'], [60, '60일 · 이틀 1역']].map(function (q) { return '<button data-a="pace" data-v="' + q[0] + '" class="' + (P.pace === q[0] ? 'on' : '') + '" aria-pressed="' + (P.pace === q[0]) + '">' + q[1].replace(' · ', '<br>') + '</button>'; }).join('') + '</div></div><div class="route">';
 var ps = ''; DAYS.forEach(function (d, i) { var x = P.done[d.n], now = n && d.n === n.n, c2 = col(d.sub); if (d.sub !== ps) { var k = DAYS.filter(function (e) { return e.sub === d.sub; }); o += '<div class="sec" style="--c:' + c2 + '">' + d.sub + '<span>' + (k.length > 1 ? k[0].n + '~' + k[k.length - 1].n + '일' : k[0].n + '일') + '</span></div>'; } var nx = DAYS[i + 1]; o += '<button class="st' + (x ? ' done' : '') + (now ? ' now' : '') + (d.sub !== ps ? ' first' : '') + (!nx || nx.sub !== d.sub ? ' last' : '') + '" style="--c:' + c2 + '" data-a="open" data-n="' + d.n + '"><span class="nd">' + (now ? TRAIN : x ? '✓' : d.n) + '</span><span class="tx"><span><b>' + h(d.title) + '</b><small>' + h(d.goal) + '</small></span>' + (x ? '<em>' + x.ok + '/' + x.n + '</em>' : '') + '</span></button>'; ps = d.sub; });
 o += '</div></main>' + tabs(); app.innerHTML = o;
 var nw = app.querySelector('.st.now'), m = app.querySelector('.main'); if (P._scr !== undefined) m.scrollTop = P._scr; else if (nw && n.n > 4) m.scrollTop = 0;
}
function kst(t) { return new Date((t || Date.now()) + 9 * 3600000).toISOString().slice(0, 10); }
function dayDiff(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 86400000); }
function lastDay() { var m = ''; for (var k in P.done) if (P.done[k].day > m) m = P.done[k].day; return m; }
function srcTxt(s) { return s.replace(/^a|, a/g, function (m) { return m.length > 1 ? ', 철도시스템 일반 ' : '철도시스템 일반 '; }).replace(/^b|, b/g, function (m) { return m.length > 1 ? ', 디젤차량 구조 및 기능 ' : '디젤차량 구조 및 기능 '; }).replace(/(철도시스템 일반 [\d–]+), 철도시스템 일반 /g, '$1, ').replace(/(디젤차량 구조 및 기능 [\d–, ]+), 디젤차량 구조 및 기능 /g, '$1, ').replace(/(디젤차량 구조 및 기능 [\d–, ]+), 디젤차량 구조 및 기능 /g, '$1, ') + '쪽'; }
function stage(spec) { var k = spec.split(':')[0], c = CTRL[k]; return '<div class="stage"><canvas role="img" aria-label="움직이는 설명 그림"></canvas></div>' + (c ? '<div class="sl"><label><span>직접 움직여 보세요: ' + c[0] + '</span><output id="slv">' + c[5] + c[4] + '</output></label><input type="range" min="' + c[1] + '" max="' + c[2] + '" step="' + c[3] + '" value="' + c[5] + '" data-k="' + k + '" aria-label="' + c[0] + '"></div>' : ''); }
function pz(r) { return r ? '<svg viewBox="0 0 14 14"><path d="M2 1h3.6v12H2zM8.4 1H12v12H8.4z"/></svg>' : '<svg viewBox="0 0 14 14"><path d="M3 1l9 6-9 6z"/></svg>'; }
function cardHTML(c) { return stage(c[1]) + '<h2 class="term"><span>' + h(c[0]) + '</span><button class="ic pz" data-a="pause" aria-label="그림 멈추기 또는 다시 움직이기"><span>' + pz(!still) + '</span></button>' + (canSay ? '<button class="ic say" data-a="say" aria-label="설명 읽어 주기">' + I.say + '</button>' : '') + '</h2><p class="easy">' + h(c[2]) + '</p><p class="like"><b>비유하면</b>' + h(c[3]) + '</p><div class="exam"><b>시험에 나와요</b><ul>' + c[4].map(function (s) { return '<li>' + h(s) + '</li>'; }).join('') + '</ul></div><p class="src">참고: 2027 ' + srcTxt(c[5]) + ' (옹심이 제작 요약정리)</p>'; }
function startAnim(c) { var cv = app.querySelector('canvas'); if (cv) play(cv, c[1]); }
var canSay = false; try { canSay = !!(window.speechSynthesis && window.SpeechSynthesisUtterance); } catch (e) {}
function hush() { try { speechSynthesis.cancel(); } catch (e) {} }
function say(s) { try { hush(); var q = new SpeechSynthesisUtterance(s.replace(/‰/g, ' 퍼밀 ').replace(/℉/g, '도 ')); q.lang = 'ko-KR'; q.rate = .95; speechSynthesis.speak(q); } catch (e) {} }
function shuf(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
function qid(d, i) { return d + '-' + i; }
function qget(id) { var s = id.split('-'), d = DAYS[s[0] - 1]; return d && d.quiz[s[1]] ? { id: id, d: d, q: d.quiz[s[1]] } : null; }
function mock() { var pool = {}, out = []; DAYS.forEach(function (d) { d.quiz.forEach(function (q, i) { (pool[d.sub] = pool[d.sub] || []).push(qid(d.n, i)); }); }); var quota = { '선로': 5, '신호': 3, '전차선': 2, '차량': 2, '통신': 1, '디젤기관': 4, '전기회로': 4, '제동': 4 }; for (var s in quota) out = out.concat(shuf(pool[s]).slice(0, quota[s])); return out; }
function openDay(n, fresh) {
 day = DAYS[n - 1]; back = 'map'; view = 'study'; cutN = 1; pick = -1; order = []; qlist = null; got = [];
 var qs = day.quiz.length ? day.quiz.map(function (q, i) { return qid(day.n, i); }) : mock(), ok = !fresh && P.at && P.at.d === n && !P.done[n];
 if (ok) { got = P.at.g || []; if (P.at.q) qs = P.at.q; }
 steps = [{ t: 'comic' }].concat(day.cards.map(function (c) { return { t: 'card', c: c }; }), qs.filter(qget).map(function (id) { return { t: 'quiz', id: id }; }), [{ t: 'end' }]);
 step = ok ? Math.min(P.at.s, steps.length - 1) : 0; var fq = 1 + day.cards.length; if (step >= fq) { step = Math.min(fq + got.length, steps.length - 1); if (steps[step].t === 'end') finish(); } render();
}
function remember() { if (view === 'study' && !P.done[day.n]) { P.at = { d: day.n, s: step, g: got, q: day.quiz.length ? undefined : steps.filter(function (x) { return x.t === 'quiz'; }).map(function (x) { return x.id; }) }; save(false); } }
function bars() { return '<div class="steps" aria-hidden="true">' + steps.map(function (x, i) { return '<i class="' + (i < step ? 'on' : i === step ? 'cur' : '') + '"></i>'; }).join('') + '</div>'; }
function vStudy() {
 var s = steps[step], o = top((day.n) + '번 역 · ' + h(day.title), 'back', 'leave', '노선도로') + bars() + '<main class="main">', nx = '다음', dis = false;
 if (s.t === 'comic') { o += day.comic.slice(0, cutN).map(function (c) { return '<div class="cut ' + c[0] + '"><div class="who">' + FACE[c[0]] + '<small>' + (c[0] === 'k' ? '칙칙이' : '폭폭 선배') + '</small></div><div class="bb">' + h(c[1]) + '</div></div>'; }).join(''); nx = cutN < day.comic.length ? '다음 말 보기' : '배우러 가기'; }
 else if (s.t === 'card') { o += cardHTML(s.c); if (steps[step + 1].t === 'quiz') nx = '문제 풀기'; }
 else if (s.t === 'quiz') { o += quizHTML(s.id, steps.slice(0, step + 1).filter(function (x) { return x.t === 'quiz'; }).length, steps.filter(function (x) { return x.t === 'quiz'; }).length); dis = pick < 0; if (steps[step + 1].t === 'end') nx = '결과 보기'; }
 else { o += endHTML(); nx = '노선도로'; }
 o += '</main><footer class="foot"' + (s.t === 'end' ? ' style="grid-template-columns:1fr"' : '') + '>' + (s.t === 'end' ? '' : '<button class="btn g" data-a="prev"' + (step === 0 || s.t === 'quiz' && steps[step - 1].t === 'quiz' ? ' disabled' : '') + '>이전</button>') + '<button class="btn" data-a="next"' + (dis ? ' disabled' : '') + '>' + nx + '</button></footer>';
 app.innerHTML = o; if (s.t === 'card') startAnim(s.c); if (s.t === 'end' && !still) play(app.querySelector('canvas'), 'run'); else if (s.t === 'end') play(app.querySelector('canvas'), 'run');
 var m = app.querySelector('.main'); if (s.t === 'comic' && cutN > 1) m.scrollTop = m.scrollHeight;
}
function quizHTML(id, i, n) {
 var g = qget(id), q = g.q, o; if (!order.length) order = shuf([q[1]].concat(q[2].split('|')));
 o = '<small class="src">문제 ' + i + ' / ' + n + ' · ' + g.d.sub + '</small><h2 class="q">' + h(q[0]) + '</h2>' + order.map(function (s, k) { var c = pick < 0 ? '' : s === q[1] ? ' ok' : k === pick ? ' no' : ''; return '<button class="op' + c + '" data-a="ans" data-k="' + k + '"' + (pick < 0 ? '' : ' disabled') + '><i>' + (c === ' ok' ? 'O' : c === ' no' ? 'X' : k + 1) + '</i><span>' + h(s) + '</span></button>'; }).join('');
 if (pick >= 0) { var r = order[pick] === q[1]; o += '<div class="ex ' + (r ? 'ok' : 'no') + '" role="status"><b>' + (r ? '맞았어요!' : '아쉬워요. 정답은 “' + h(q[1]) + '”') + '</b>' + h(q[3]) + '</div>'; }
 return o;
}
function answer(k, id) { if (pick >= 0) return; pick = k; var g = qget(id), ok = order[k] === g.q[1], w = P.wrong.indexOf(id); got.push([id, ok ? 1 : 0]); if (!ok && w < 0) P.wrong.push(id); if (ok && w >= 0 && view === 'quiz') P.wrong.splice(w, 1); save(false); remember(); var m = app.querySelector('.main').scrollTop; render(); var mm = app.querySelector('.main'); mm.scrollTop = m; var ex = app.querySelector('.ex'); if (ex && ex.getBoundingClientRect().bottom > mm.getBoundingClientRect().bottom) ex.scrollIntoView({ block: 'end' }); }
function subj(g) { var s = {}; g.forEach(function (x) { var k = qget(x[0]).d.sub; s[k] = s[k] || [0, 0]; s[k][0] += x[1]; s[k][1]++; }); return s; }
function endHTML() {
 var ok = got.filter(function (x) { return x[1]; }).length, n = got.length, r = n ? ok / n : 1, o = '<div class="stage"><canvas aria-hidden="true"></canvas></div><div class="res"><h2>' + (day.quiz.length ? day.n + '번 역 도착!' : '모의시험 완료!') + '</h2><p>' + n + '문제 가운데 <b>' + ok + '문제</b>를 맞혔어요</p><p>' + (r === 1 ? '모두 맞혔어요. 정말 대단해요!' : r >= .6 ? '잘했어요! 틀린 문제는 오답 노트에 담아 두었어요.' : '괜찮아요. 오답 노트에서 다시 만나면 꼭 기억날 거예요.') + '</p></div>';
 if (!day.quiz.length) { var s = subj(got); o += '<div class="box"><h3>과목별로 보기</h3>'; for (var k in s) o += '<div class="subj"><span>' + k + '</span><div class="bar"><i style="width:' + s[k][0] / s[k][1] * 100 + '%"></i></div><span>' + s[k][0] + '/' + s[k][1] + '</span></div>'; o += '</div>'; }
 o += '<button class="btn g" data-a="again">처음부터 다시 하기</button>'; return o;
}
function finish() { var ok = got.filter(function (x) { return x[1]; }).length, old = P.done[day.n]; P.done[day.n] = { day: old ? old.day : kst(), ok: old && old.n === got.length ? Math.max(old.ok, ok) : ok, n: got.length }; P.at = null; save(true); }
function vOne() { var c = P._one; app.innerHTML = top(h(c[0]), 'back', 'leave', '용어 사전으로') + '<main class="main">' + cardHTML(c) + '</main>'; startAnim(c); }
var gq = '', gs = 0;
function glist() { var k = gq.trim().toLowerCase(), o = ''; DAYS.forEach(function (d) { d.cards.forEach(function (c, i) { if (k && (c[0] + c[2] + c[3] + c[4].join(' ')).toLowerCase().indexOf(k) < 0) return; o += '<button class="gl" data-a="one" data-n="' + d.n + '" data-i="' + i + '"><small>' + d.n + '번 역 · ' + d.sub + '</small><b>' + h(c[0]) + '</b><p>' + h(c[2].split(/(?<=[.!?]) /)[0]) + '</p></button>'; }); }); return o || '<div class="empty"><b>찾는 말이 없어요</b>다른 낱말로 찾아보세요.</div>'; }
function vGloss() { app.innerHTML = top('용어 사전', 'close', 'exit', '닫기') + '<main class="main"><input class="find" type="search" placeholder="용어 찾기 (예: 캔트, 인젝터)" aria-label="용어 찾기" value="' + h(gq) + '"><div id="gl">' + glist() + '</div></main>' + tabs(); app.querySelector('.main').scrollTop = gs; }
function vWrong() {
 var w = P.wrong.map(qget).filter(Boolean), o = top('오답 노트', 'close', 'exit', '닫기') + '<main class="main">';
 if (!w.length) o += '<div class="empty"><b>틀린 문제가 없어요</b>문제를 풀다가 틀리면 여기에 모여요.</div>';
 else { o += '<button class="btn" data-a="wq" style="margin-bottom:12px">틀린 문제 다시 풀기 (' + w.length + ')</button><p class="src" style="margin:0 2px 10px">다시 풀어서 맞히면 노트에서 사라져요.</p>' + w.map(function (g) { return '<div class="box"><p class="src" style="margin:0">' + g.d.n + '번 역 · ' + g.d.sub + '</p><h3>' + h(g.q[0]) + '</h3><p><b>정답</b> ' + h(g.q[1]) + '</p><p style="color:var(--sub)">' + h(g.q[3]) + '</p></div>'; }).join(''); }
 app.innerHTML = o + '</main>' + tabs();
}
function vQuizRun() {
 var s = steps[step], o = top('틀린 문제 다시 풀기', 'back', 'leave', '오답 노트로') + bars() + '<main class="main">';
 if (s.t === 'end') { var ok = got.filter(function (x) { return x[1]; }).length; o += '<div class="res"><h2>다 풀었어요!</h2><p>' + got.length + '문제 가운데 <b>' + ok + '문제</b>를 다시 맞혔어요</p><p>' + (P.wrong.length ? '아직 ' + P.wrong.length + '문제가 남아 있어요.' : '오답 노트를 깨끗이 비웠어요!') + '</p></div></main><footer class="foot" style="grid-template-columns:1fr"><button class="btn" data-a="leave">오답 노트로</button></footer>'; }
 else o += quizHTML(s.id, step + 1, steps.length - 1) + '</main><footer class="foot" style="grid-template-columns:1fr"><button class="btn" data-a="next"' + (pick < 0 ? ' disabled' : '') + '>' + (steps[step + 1].t === 'end' ? '결과 보기' : '다음 문제') + '</button></footer>';
 app.innerHTML = o;
}
function vSrc() {
 app.innerHTML = top('출처와 안내', 'close', 'exit', '닫기') + '<main class="main"><div class="box"><h3>참고한 자료</h3><p><b>2027 철도시스템 일반 요약정리 (제1종 디젤, 장비)</b></p><p><b>2027 디젤차량 구조 및 기능 요약정리 (디젤)</b></p><p>제작: 옹심이 · NAVER 카페 ‘철도종사자 자격시험 준비’</p><p style="color:var(--sub)">학습 카드마다 아래쪽에 근거가 된 쪽수(PDF 기준)를 적어 두었어요.</p></div><div class="box"><h3>새로 만든 것</h3><p>설명, 비유, 움직이는 그림, 만화, 문제는 위 자료를 공부한 뒤 철도비서가 새로 만든 것이에요. 원문과 원래 그림은 싣지 않았어요.</p></div><div class="box"><h3>꼭 알아 두세요</h3><p>이해를 돕는 그림이라 크기와 모양은 실제와 달라요.</p><p>규정과 수치는 바뀔 수 있어요. 실제 시험과 업무에서는 최신 법령, 규정, 회사 자료를 먼저 확인하세요.</p></div></main>' + tabs();
}
/* ── 조작 ── */
function leave() { hush(); if (view === 'study') { remember(); save(true); view = 'map'; } else if (view === 'one') view = 'gloss'; else if (view === 'quiz') { save(true); view = 'wrong'; } render(); }
function next() {
 hush(); var s = steps[step]; if (view === 'quiz') { step++; pick = -1; order = []; return render(); }
 if (s.t === 'comic' && cutN < day.comic.length) { cutN++; return render(); } if (s.t === 'quiz' && pick < 0) return; if (s.t === 'end') { view = 'map'; delete P._scr; return render(); }
 step++; pick = -1; order = []; if (steps[step].t === 'quiz') got = got.slice(0, step - 1 - day.cards.length); if (steps[step].t === 'end') finish(); else remember(); render();
}
window.studyBack = function () { if (view === 'study' || view === 'one' || view === 'quiz') { leave(); return true; } if (view !== 'map') { view = 'map'; render(); return true; } return false; };
app.addEventListener('click', function (e) {
 var b = e.target.closest('[data-a]'); if (!b || b.disabled) return; var a = b.dataset.a; var m = app.querySelector('.main'); if (view === 'map' && m) Object.defineProperty(P, '_scr', { value: m.scrollTop, configurable: true, writable: true, enumerable: false }); if (view === 'gloss' && m) gs = m.scrollTop;
 if (a === 'exit') goApp(); else if (a === 'tab') { view = b.dataset.v; render(); } else if (a === 'open') openDay(+b.dataset.n, !!P.done[b.dataset.n]); else if (a === 'pace') { P.pace = +b.dataset.v; save(true); render(); }
 else if (a === 'leave') leave(); else if (a === 'next') next(); else if (a === 'prev') { if (steps[step].t === 'comic') return; hush(); step--; pick = -1; order = []; cutN = 99; render(); }
 else if (a === 'ans') answer(+b.dataset.k, steps[step].id); else if (a === 'again') openDay(day.n, true);
 else if (a === 'pause') { if (cur) { cur.run = !cur.run; b.firstChild.innerHTML = pz(cur.run); } }
 else if (a === 'say') { var c = view === 'one' ? P._one : steps[step].c; say(c[0] + '. ' + c[2] + ' 비유하면, ' + c[3]); }
 else if (a === 'one') { Object.defineProperty(P, '_one', { value: DAYS[b.dataset.n - 1].cards[b.dataset.i], configurable: true, writable: true, enumerable: false }); view = 'one'; render(); }
 else if (a === 'wq') { steps = shuf(P.wrong.filter(qget)).slice(0, 20).map(function (id) { return { t: 'quiz', id: id }; }).concat([{ t: 'end' }]); step = 0; pick = -1; order = []; got = []; view = 'quiz'; render(); }
});
app.addEventListener('input', function (e) { var t = e.target; if (t.type === 'range' && cur) { cur.v = +t.value; var c = CTRL[t.dataset.k]; document.getElementById('slv').textContent = t.value + c[4]; cur.draw(); } else if (t.type === 'search') { gq = t.value; document.getElementById('gl').innerHTML = glist(); } });
window.addEventListener('resize', function () { var c = app.querySelector('canvas'); if (c && cur) { var k = cur, n = k.p ? k.k + ':' + k.p : k.k, t = k.t, v = k.v, r = k.run; play(c, n); cur.t = t; cur.v = v; cur.run = r; cur.draw(); } });
document.addEventListener('visibilitychange', function () { if (document.hidden) hush(); });
/* 다른 기기의 진도가 내려오면: 마친 역은 합치고, 공부 중인 화면은 건드리지 않음 */
window.addEventListener('storage', function (e) {
 if (e.key !== KEY || !e.newValue) return; try { var s = JSON.parse(e.newValue); if (!s || !s.v) return; var mine = P.done || {}, sd = s.done || {}, k; for (k in sd) if (!mine[k] || sd[k].ok > mine[k].ok) mine[k] = sd[k]; P.done = mine; P.wrong = (s.wrong || []).concat(P.wrong.filter(function (x) { return (s.wrong || []).indexOf(x) < 0; })); if (view === 'map' || view === 'wrong') { P.pace = s.pace || P.pace; P.at = s.at && !mine[s.at.d] ? s.at : P.at; render(); } } catch (x) {}
});
render();
})();
