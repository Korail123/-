/* RMB-CASINO-001 · 화면 제어(대기실·게임·거치대·보드·AI 진행·온라인 동기화)
   - 규칙 판정은 RmbEngine(싱글) 또는 서버(온라인)가 한다. 이 파일은 미리 검사해 안내만 한다.
   - 사용자 이름 등 외부 문자열은 textContent 로만 넣는다(innerHTML 에 넣지 않음). */
(function () {
  'use strict';
  var E = window.RmbEngine, AI = window.RmbAI, SC = window.RmbScene, CH = SC.CHARS;
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  /* ---------- 저장(실패해도 게임은 계속) ---------- */
  var LS = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { } }
  };
  function autoLow() { try { return (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 3; } catch (e) { return false; } }
  var reduced = false; try { reduced = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { }
  var CFG = {
    ch: clampInt(LS.get('rmb_char_v1'), 0, 7, 0),
    size: clampInt(LS.get('rmb_size_v1'), 2, 4, 4),
    sort: LS.get('rmb_sort_v1') === 'group' ? 'group' : 'run',
    gfx: LS.get('rmb_gfx_v1') || (autoLow() ? 'low' : 'high'),
    sound: LS.get('rmb_sound_v1') === '1',
    bt: clampInt(LS.get('rmb_zoom_v1'), 26, 56, 36),
    ori: LS.get('rmb_ori_v1') === 'port' ? 'port' : 'land'   /* 기본 가로(사용자 요청 2026-12-14) */
  };
  function clampInt(v, a, b, d) { var n = parseInt(v, 10); return isNaN(n) ? d : Math.max(a, Math.min(b, n)); }

  /* ---------- 소리(Web Audio 합성, 파일 없음, 기본 꺼짐) ---------- */
  var actx = null;
  function beep(f, d, type, vol, when) {
    if (!CFG.sound) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      var t = actx.currentTime + (when || 0), o = actx.createOscillator(), g = actx.createGain();
      o.type = type || 'sine'; o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.12, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + d + 0.02);
    } catch (e) { }
  }
  var SND = {
    tap: function () { beep(880, 0.06, 'triangle', 0.06); },
    place: function () { beep(520, 0.08, 'square', 0.05); beep(780, 0.1, 'triangle', 0.05, 0.05); },
    draw: function () { beep(300, 0.12, 'sine', 0.08); beep(420, 0.1, 'sine', 0.06, 0.08); },
    turn: function () { beep(660, 0.12, 'sine', 0.1); beep(990, 0.18, 'sine', 0.09, 0.12); },
    bad: function () { beep(180, 0.2, 'sawtooth', 0.05); },
    win: function () { [523, 659, 784, 1047].forEach(function (f, i) { beep(f, 0.25, 'triangle', 0.1, i * 0.12); }); }
  };

  /* ---------- 상태 ---------- */
  var portraits = [];
  var scene = null, sceneKey = '';
  var mode = null;           // 'single' | 'online'
  var S = null;              // 싱글 엔진 상태
  var single = null;         // { seats:[{seat,nick,ch,ai}] }
  var net = null, lastV = null;
  var M = null;              // 화면용 모델
  var W = null;              // 내 차례 작업본 { key, table, hand, startTable, startHand, touched }
  var rackOrder = [], rackGroups = null, sortMode = null;
  var sel = new Set();
  var flash = new Set(), flashTimer = 0;
  var aiTimer = 0, busy = false, resultShownFor = '', lastEventKey = '';
  var deadline = 0;

  var MSG = {
    INVALID_SET: '올바르지 않은 조합이 있어요 (빨간 테두리)',
    INITIAL_MELD_SHORT: '첫 등록은 내 타일만으로 30점 이상이어야 해요',
    TABLE_LOCKED: '첫 등록 전에는 테이블 조합을 건드릴 수 없어요',
    NOTHING_PLAYED: '손패에서 1장 이상 내야 해요',
    JOKER_SWAP: '조커는 그 자리의 진짜 타일을 내 손패에서 내야 가져올 수 있어요',
    JOKER_REUSE: '가져온 조커는 내 타일이 들어간 조합에 바로 써야 해요',
    TABLE_TILE_REMOVED: '테이블 타일은 손패로 가져올 수 없어요',
    NOT_YOUR_TILE: '배치가 올바르지 않아요', DUPLICATE_TILE: '배치가 올바르지 않아요', BAD_SET: '배치가 올바르지 않아요', BAD_TILE: '배치가 올바르지 않아요', BAD_TABLE: '배치가 올바르지 않아요'
  };

  /* ---------- 공통 UI ---------- */
  var toastT = 0;
  function toast(t, ms) { var e = $('toast'); e.textContent = t; e.hidden = false; e.style.opacity = '1'; clearTimeout(toastT); toastT = setTimeout(function () { e.style.opacity = '0'; setTimeout(function () { e.hidden = true; }, 260); }, ms || 2200); }
  function setMsg(t) { $('msg').textContent = t || ''; }
  function ask(title, msg, yes) {
    $('askT').textContent = title; $('askM').textContent = msg || ''; $('ask').hidden = false;
    $('askYes').onclick = function () { $('ask').hidden = true; yes(); };
    $('askNo').onclick = function () { $('ask').hidden = true; };
  }
  function nickOf(seat) { var p = M && M.players.find(function (x) { return x.seat === seat; }); return p ? p.nick : ''; }

  /* ---------- 타일 요소 ---------- */
  var SHAPES = ['●', '■', '▲', '◆'];
  function tileEl(id) {
    var t = el('div', 'tile');
    t.dataset.id = id;
    if (E.isJoker(id)) { t.classList.add('jk'); t.appendChild(el('b', null, '☺')); t.appendChild(el('i', null, 'JOKER')); t.setAttribute('aria-label', '조커'); }
    else { t.classList.add('c' + E.colorOf(id)); t.appendChild(el('b', null, String(E.numOf(id)))); t.appendChild(el('i', null, SHAPES[E.colorOf(id)])); t.setAttribute('aria-label', E.tileLabel(id)); }
    t.setAttribute('role', 'button');
    return t;
  }

  /* ---------- 모델 만들기 ---------- */
  function modelSingle() {
    var v = E.viewFor(S, 0);
    return {
      mode: 'single', mySeat: 0, status: S.status === 'over' ? 'over' : 'play',
      players: single.seats.map(function (p, i) { return { seat: i, nick: p.nick, ch: p.ch, ai: p.ai, count: v.players[i].count, melded: v.players[i].melded, active: true, online: true }; }),
      table: v.table, poolCount: v.poolCount, turnSeat: v.turn, turnNo: v.turnNo, mine: { tiles: v.hand, melded: v.melded },
      results: v.results ? {
        reason: v.results.reason, winners: v.results.winners,
        players: v.results.players.map(function (r, i) { return { seat: i, nick: single.seats[i].nick, ch: single.seats[i].ch, handValue: r.handValue, win: r.win, score: r.score, rank: r.rank }; })
      } : null,
      last: v.last ? { type: v.last.type, seat: v.last.player, tiles: v.last.tiles, count: v.last.count } : null,
      turnLeftMs: null
    };
  }
  function modelOnline(v) {
    var g = v.game, room = v.room;
    var players = (g ? g.hands : v.players).map(function (h) {
      var rp = v.players.find(function (p) { return p.seat === h.seat; });
      return { seat: h.seat, nick: h.nick, ch: h.ch, ai: false, count: g ? h.count : 0, melded: g ? h.melded : false, active: g ? h.active : true, online: rp ? rp.online : false };
    });
    return {
      mode: 'online', mySeat: room.mySeat, status: room.status, room: room, roomPlayers: v.players,
      players: players, table: g ? g.table : [], poolCount: g ? g.poolCount : 0, turnSeat: g ? g.turnSeat : -1, turnNo: g ? g.turnNo : 0,
      mine: g && g.mine ? { tiles: g.mine.tiles, melded: g.mine.melded, active: g.mine.active } : { tiles: [], melded: false },
      results: g ? g.results : null, last: g ? g.last : null, turnLeftMs: g ? g.turnLeftMs : null
    };
  }

  /* ---------- 내 차례 작업본 ---------- */
  function myTurn() { return M && M.status === 'play' && M.turnSeat === M.mySeat && (M.mode === 'single' || (M.mine && M.mine.active !== false)); }
  function syncWork() {
    if (!myTurn()) { if (W) sel.clear(); W = null; return; }
    var key = M.mode + ':' + (M.room ? M.room.gameNo : 's') + ':' + M.turnNo;
    if (W && W.key === key) return;
    W = { key: key, table: E.cloneTable(M.table), hand: M.mine.tiles.slice(), startTable: E.cloneTable(M.table), startHand: M.mine.tiles.slice(), touched: false, melded: M.mine.melded };
    sel.clear();
    SND.turn();
  }
  function startIds() { var s = {}; if (W) W.startTable.forEach(function (x) { x.t.forEach(function (id) { s[id] = 1; }); }); return s; }
  function curHand() { return W ? W.hand : (M ? M.mine.tiles : []); }
  function curTable() { return W ? W.table : (M ? M.table : []); }
  function isNewTile(id) { return W && W.startHand.indexOf(id) >= 0 && W.hand.indexOf(id) < 0; }
  function boardMovable(id) { return !!W && (W.melded || isNewTile(id)); }
  function changed() { return W && (JSON.stringify(W.table) !== JSON.stringify(W.startTable)); }
  function markTouched() {
    if (!W) return;
    var c = changed();
    if (M.mode === 'online' && net && c !== W.touched) { net.touch(M.turnNo, c).catch(function () { }); }
    W.touched = c;
  }

  /* ---------- 거치대 순서 ---------- */
  function syncRack() {
    var hand = curHand(), have = {}; hand.forEach(function (t) { have[t] = 1; });
    var kept = rackOrder.filter(function (t) { return have[t]; }), inK = {}; kept.forEach(function (t) { inK[t] = 1; });
    var added = hand.filter(function (t) { return !inK[t]; });
    rackOrder = kept.concat(added);
    if (sortMode && added.length) applySort(sortMode, true);
    if (rackGroups) rackGroups = rackGroups.map(function (g) { return g.filter(function (t) { return have[t]; }); }).filter(function (g) { return g.length; });
  }
  function applySort(m, silent) {
    var r = E.sortHand(curHand(), m); rackOrder = r.order; rackGroups = r.groups; sortMode = m;
    CFG.sort = m; LS.set('rmb_sort_v1', m);
    if (!silent) { SND.tap(); render(); }
  }

  /* ---------- 그리기 ---------- */
  function render() {
    if (!M) return;
    syncWork(); syncRack();
    renderTop(); renderBoard(); renderRack(); renderTools(); renderLabels(true); syncScene();
  }
  function renderTop() {
    $('poolChip').textContent = '🀫 ' + M.poolCount;
    var sub;
    if (M.status === 'over') sub = '게임 종료';
    else if (myTurn()) sub = '내 차례' + (W && !W.melded ? ' · 첫 등록 30점' : '');
    else sub = (nickOf(M.turnSeat) || '') + ' 차례';
    $('sub').textContent = (M.mode === 'online' ? '온라인 · ' : 'AI 대전 · ') + sub;
    var b = $('banner'); b.hidden = M.status !== 'play'; b.textContent = myTurn() ? '내 차례예요' : (nickOf(M.turnSeat) + ' 차례'); b.classList.toggle('mine', myTurn());
    $('timer').hidden = !(M.mode === 'online' && M.status === 'play');
  }
  function renderBoard() {
    var board = $('board'), table = curTable(), sIds = startIds(), unmeldedLock = W && !W.melded;
    board.textContent = '';
    document.documentElement.style.setProperty('--bt', CFG.bt + 'px');
    table.forEach(function (s, i) {
      var a = E.analyzeSet(s), d = el('div', 'set');
      d.dataset.set = i;
      var isNew = W && s.t.some(function (id) { return isNewTile(id); });
      var locked = unmeldedLock && s.t.every(function (id) { return sIds[id]; });
      d.classList.add(a.ok ? 'ok' : 'bad'); if (isNew) d.classList.add('new'); if (locked) d.classList.add('locked');
      s.t.forEach(function (id) {
        var t = tileEl(id);
        if (isNewTile(id)) t.classList.add('mineNew');
        if (!boardMovable(id)) t.classList.add('fixed');
        if (sel.has(id)) t.classList.add('sel');
        if (flash.has(id)) t.classList.add('flash');
        t.dataset.from = 'board';
        d.appendChild(t);
      });
      if (W && sel.size && !locked) { var add = el('button', 'add', '＋'); add.dataset.add = i; add.setAttribute('aria-label', '이 조합에 붙이기'); d.appendChild(add); }
      board.appendChild(d);
    });
    if (W) { var ns = el('button', null, sel.size ? '＋ 새 조합 (' + sel.size + ')' : '여기로 끌어 새 조합'); ns.id = 'newSet'; board.appendChild(ns); }
    $('boardEmpty').hidden = table.length > 0 || !!W;
    /* 첫 등록 점수 */
    var meld = $('meld');
    if (W && !W.melded) {
      var v = 0; table.forEach(function (s) { if (s.t.every(function (id) { return !sIds[id]; })) { var a = E.analyzeSet(s); if (a.ok) v += a.value; } });
      meld.hidden = false; meld.textContent = '등록 점수 ' + v + ' / 30'; meld.classList.toggle('ok', v >= 30);
    } else meld.hidden = true;
  }
  function renderRack() {
    var rack = $('rack'); rack.textContent = '';
    var order = rackOrder, n = order.length, half = Math.ceil(n / 2);
    var gStart = {}; if (rackGroups) rackGroups.forEach(function (g, i) { if (i > 0 && g.length) gStart[g[0]] = 1; });
    [order.slice(0, half), order.slice(half)].forEach(function (rowIds) {
      var row = el('div', 'row');
      rowIds.forEach(function (id) {
        if (gStart[id] && row.childNodes.length) row.appendChild(el('span', 'gap'));
        var t = tileEl(id); t.dataset.from = 'rack';
        if (sel.has(id)) t.classList.add('sel');
        if (flash.has(id)) t.classList.add('flash');
        row.appendChild(t);
      });
      rack.appendChild(row);
    });
  }
  function renderTools() {
    var mine = myTurn();
    $('sortRun').classList.toggle('on', sortMode === 'run'); $('sortGroup').classList.toggle('on', sortMode === 'group');
    $('btnUndo').disabled = !mine || !changed();
    /* 버튼 하나(RMB-UX-02): 테이블을 고쳤고 맞으면 "턴 종료"(확정), 안 고쳤으면 "뽑기/패스", 틀렸으면 "되돌리고 뽑기" */
    var ok = false, why = '', ch = mine && changed();
    if (ch) {
      var r = E.validateTurn({ table: W.startTable, hand: W.startHand, melded: W.melded }, W.table);
      ok = r.ok; if (!r.ok) why = MSG[r.code] || '';
      if (!r.ok && r.code === 'INITIAL_MELD_SHORT') why += ' (지금 ' + r.detail + '점)';
    }
    var b = $('btnDraw'), drawWord = M.poolCount > 0 ? '뽑기' : '패스';
    b.disabled = !mine || busy;
    b.textContent = !ch ? drawWord : ok ? '턴 종료' : '되돌리고 ' + drawWord;
    b.classList.toggle('go', ch && ok);
    if (!mine) setMsg('');
    else setMsg(ch ? (ok ? '좋아요! "턴 종료"를 누르면 확정돼요' : why) : '손패 타일을 테이블로 끌어 놓으세요. 낼 게 없으면 ' + drawWord);
  }

  /* 캐릭터 위 이름표 */
  var labs = {};
  function renderLabels(rebuild) {
    var box = $('labels');
    if (rebuild) {
      var want = {}; M.players.forEach(function (p) { want[p.seat] = 1; });
      Object.keys(labs).forEach(function (k) { if (!want[k]) { labs[k].remove(); delete labs[k]; } });
      M.players.forEach(function (p) {
        var L = labs[p.seat];
        if (!L) { L = el('div', 'lab'); L.appendChild(el('span', 'st')); L.appendChild(el('span', 'nm')); L.appendChild(el('span', 'ct')); box.appendChild(L); labs[p.seat] = L; }
        L.children[1].textContent = p.nick + (p.ai ? ' · AI' : '');
        L.children[2].textContent = p.active === false ? '나감' : p.count + '장';
        L.classList.toggle('turn', M.status === 'play' && M.turnSeat === p.seat);
        L.classList.toggle('off', p.active === false || (M.mode === 'online' && !p.online));
        L.classList.toggle('me', p.seat === M.mySeat);
        if (!(M.status === 'play' && M.turnSeat === p.seat)) L.children[0].textContent = '';
      });
    }
    if (!scene) return;
    M.players.forEach(function (p) {
      var L = labs[p.seat], q = scene.screenPos(p.seat); if (!L || !q) return;
      var w = box.clientWidth, hgt = box.clientHeight, half = (L.offsetWidth || 90) / 2 + 4, x = Math.max(half, Math.min(w - half, q.x)), y = Math.max(4, Math.min(hgt - (L.offsetHeight || 40) - 4, q.y));
      L.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px) translate(-50%,0)';
    });
  }
  function setStatusText(seat, t) { var L = labs[seat]; if (L) L.children[0].textContent = t || ''; }

  /* ---------- 3D ---------- */
  function ensureScene() {
    var key = CFG.gfx + (reduced ? 'r' : '');
    if (scene && sceneKey === key) return;
    if (scene) { scene.dispose(); var old = $('cv'), cv = old.cloneNode(false); old.parentNode.replaceChild(cv, old); }
    try { scene = SC.create($('cv'), { low: CFG.gfx === 'low', still: reduced, onFrame: function () { renderLabels(false); } }); sceneKey = key; scene.start(); }
    catch (e) { scene = null; toast('3D 화면을 켤 수 없어 간단 화면으로 진행해요'); }
    lastLayout = '';
  }
  var lastLayout = '';
  function syncScene() {
    if (!scene) return;
    var lk = M.players.map(function (p) { return p.seat + ':' + p.ch; }).join(',') + '|' + M.mySeat;
    if (lk !== lastLayout) { scene.layout(M.players.map(function (p) { return { seat: p.seat, ch: p.ch }; }), M.mySeat); lastLayout = lk; }
    scene.setTurn(M.status === 'play' ? M.turnSeat : -1);
    scene.setPool(M.poolCount);
    scene.setTable(curTable().map(function (s) { return s.t.map(function (id) { return E.colorOf(id); }); }));
    var counts = {}; M.players.forEach(function (p) { counts[p.seat] = p.active === false ? 0 : (p.seat === M.mySeat ? curHand().length : p.count); });
    scene.setCounts(counts);
  }

  /* ---------- 이벤트(남이 낸 수 연출) ---------- */
  function onEvents(prev) {
    if (!M || !M.last) return;
    var k = M.turnNo + ':' + JSON.stringify(M.last) + ':' + M.status;
    if (k === lastEventKey) return; lastEventKey = k;
    var L = M.last;
    if (L.type === 'play') {
      if (L.seat !== M.mySeat || M.mode === 'online') { (L.tiles || []).forEach(function (t) { flash.add(t); }); clearTimeout(flashTimer); flashTimer = setTimeout(function () { flash.clear(); render(); }, 2500); }
      if (scene) scene.setState(L.seat, 'place');
      if (L.seat !== M.mySeat) SND.place();
    } else if (L.type === 'draw' || L.type === 'timeout') {
      if (scene) scene.setState(L.seat, 'draw');
      if (L.seat !== M.mySeat) SND.draw();
      if (L.type === 'timeout' && L.seat === M.mySeat) toast('시간이 지나 ' + L.count + '장을 받았어요');
    } else if (L.type === 'pass') { setStatusText(L.seat, '패스'); }
    else if (L.type === 'left') { toast((nickOf(L.seat) || '참가자') + ' 님이 나갔어요'); }
  }

  /* ---------- 결과 ---------- */
  function showResult() {
    var R = M.results; if (!R) return;
    var key = M.mode + ':' + (M.room ? M.room.gameNo : '') + ':' + M.turnNo;
    if (resultShownFor === key) return; resultShownFor = key;
    var iWon = R.winners.indexOf(M.mySeat) >= 0;
    $('resTitle').textContent = iWon ? '🏆 승리!' : '게임 종료';
    $('resReason').textContent = R.reason === 'OUT' ? '손패를 모두 낸 사람이 이겼어요.' : R.reason === 'BLOCKED' ? '타일이 떨어지고 모두 낼 수 없어, 벌점이 가장 낮은 사람이 이겼어요.' : '다른 참가자가 모두 나가 남은 사람이 이겼어요.';
    var ul = $('resList'); ul.textContent = '';
    R.players.slice().sort(function (a, b) { return a.rank - b.rank; }).forEach(function (p) {
      var li = el('li', p.win ? 'win' : '');
      var im = el('img'); im.alt = ''; if (portraits[p.ch]) im.src = portraits[p.ch]; li.appendChild(im);
      li.appendChild(el('span', 'n', p.rank + '위 · ' + p.nick + (p.seat === M.mySeat ? ' (나)' : '') + (p.left ? ' · 나감' : '')));
      li.appendChild(el('span', 's', (p.score > 0 ? '+' : '') + p.score));
      ul.appendChild(li);
    });
    $('btnAgain').hidden = M.mode === 'online' && !(M.room && M.room.isHost);
    $('result').hidden = false;
    if (scene) M.players.forEach(function (p) { scene.setState(p.seat, R.winners.indexOf(p.seat) >= 0 ? 'win' : 'lose'); });
    if (iWon) { SND.win(); confetti(); } else SND.bad();
  }
  function confetti() {
    if (reduced) return;
    var cols = ['#e2b553', '#d6263b', '#1f6fe0', '#7be0a5', '#ffffff'];
    for (var i = 0; i < 60; i++) {
      var c = el('div', 'confetti'); c.style.left = (Math.random() * 100) + 'vw'; c.style.background = cols[i % cols.length];
      c.style.animationDuration = (1.8 + Math.random() * 1.6) + 's'; c.style.animationDelay = (Math.random() * 0.6) + 's';
      document.body.appendChild(c); setTimeout(function (n) { n.remove(); }.bind(null, c), 4200);
    }
  }

  /* ---------- 내 행동 ---------- */
  function moveSel(target) {
    if (!W || !sel.size) return;
    var ids = [], sIds = startIds();
    rackOrder.forEach(function (t) { if (sel.has(t)) ids.push(t); });
    W.table.forEach(function (s) { s.t.forEach(function (t) { if (sel.has(t)) ids.push(t); }); });
    ids = ids.filter(function (t) { return W.hand.indexOf(t) >= 0 || boardMovable(t); });
    if (target.type === 'rack') ids = ids.filter(function (t) { return !sIds[t] && W.hand.indexOf(t) < 0; });
    if (!ids.length) { sel.clear(); render(); return; }
    /* 빼기 */
    var keep = W.table;
    W.hand = W.hand.filter(function (t) { return ids.indexOf(t) < 0; });
    var targetSet = target.type === 'set' ? W.table[target.idx] : null;
    W.table.forEach(function (s) { s.t = s.t.filter(function (t) { return ids.indexOf(t) < 0; }); });
    /* 넣기 */
    if (target.type === 'set' && targetSet) {
      var pos = target.pos == null ? targetSet.t.length : Math.min(target.pos, targetSet.t.length);
      var before = targetSet.t.slice(); targetSet.t.splice.apply(targetSet.t, [pos, 0].concat(ids));
      if (!E.analyzeSet(targetSet).ok) { var ar = E.arrangeSet(targetSet.t, E.analyzeSet({ t: before }).k || targetSet.k); if (ar) { targetSet.t = ar.t; } }
      targetSet.k = null;
    } else if (target.type === 'new') {
      var ar2 = E.arrangeSet(ids); W.table.push(ar2 ? { t: ar2.t, k: null } : { t: ids, k: null });
    } else if (target.type === 'rack') {
      W.hand = W.hand.concat(ids);
      var at = target.pos == null ? rackOrder.length : target.pos;
      rackOrder = rackOrder.filter(function (t) { return ids.indexOf(t) < 0; }); rackOrder.splice.apply(rackOrder, [Math.min(at, rackOrder.length), 0].concat(ids));
      sortMode = null; rackGroups = null;
    }
    W.table = W.table.filter(function (s) { return s.t.length; });
    void keep;
    sel.clear(); markTouched(); SND.place(); render();
  }
  function undo() { if (!W) return; W.table = E.cloneTable(W.startTable); W.hand = W.startHand.slice(); sel.clear(); markTouched(); SND.tap(); render(); }

  async function doPlay() {
    if (!W || busy) return;
    var r = E.validateTurn({ table: W.startTable, hand: W.startHand, melded: W.melded }, W.table);
    if (!r.ok) { SND.bad(); toast(MSG[r.code] || '배치가 올바르지 않아요'); return; }
    var table = W.table.map(function (s) { return { t: s.t.slice(), k: s.k || undefined }; });
    if (M.mode === 'single') {
      var res = E.commit(S, 0, table);
      if (!res.ok) { SND.bad(); toast(MSG[res.code] || '배치가 올바르지 않아요'); return; }
      if (scene) scene.setState(0, 'place'); SND.place();
      W = null; refreshSingle();
    } else {
      busy = true; renderTools();
      try {
        var rr = await net.play(M.turnNo, table);
        if (!rr || !rr.success) { SND.bad(); toast(rr && rr.errorCode === 'INVALID' ? (MSG[rr.code] || rr.message) : (rr && rr.message) || '다시 시도해 주세요'); if (rr && (rr.errorCode === 'STALE' || rr.errorCode === 'NOT_YOUR_TURN')) net.refresh(); }
        else { SND.place(); if (scene) scene.setState(M.mySeat, 'place'); }
      } catch (e) { toast('연결이 불안정해요. 다시 눌러 주세요'); }
      busy = false; render();
    }
  }
  async function doDraw() {
    if (!W || busy) return;
    if (M.mode === 'single') {
      E.draw(S, 0); if (scene) scene.setState(0, 'draw'); SND.draw(); W = null; refreshSingle();
    } else {
      busy = true; renderTools();
      try { var r = await net.draw(M.turnNo); if (!r || !r.success) { toast((r && r.message) || '다시 시도해 주세요'); net.refresh(); } else { SND.draw(); if (scene) scene.setState(M.mySeat, 'draw'); } }
      catch (e) { toast('연결이 불안정해요. 다시 눌러 주세요'); }
      busy = false; render();
    }
  }

  /* ---------- 싱글 진행 ---------- */
  function startSingle() {
    clearTimeout(aiTimer);
    var n = CFG.size, user = window.RMB_USER ? window.RMB_USER() : { name: '' };
    var others = []; for (var i = 0; i < CH.length; i++) if (i !== CFG.ch) others.push(i);
    others = E.shuffle(others);
    single = { seats: [{ nick: (user.name || '나').slice(0, 10), ch: CFG.ch, ai: false }] };
    for (i = 1; i < n; i++) single.seats.push({ nick: CH[others[i - 1]].name, ch: others[i - 1], ai: true });
    S = E.newGame({ players: single.seats.map(function (_, k) { return 's' + k; }) });
    mode = 'single'; W = null; rackOrder = []; rackGroups = null; sortMode = CFG.sort; resultShownFor = ''; lastEventKey = '';
    enterGame(); refreshSingle();
  }
  function refreshSingle() {
    M = modelSingle(); onEvents(); render();
    if (S.status === 'over') { setTimeout(showResult, 600); return; }
    if (S.turn !== 0) scheduleAI();
  }
  function scheduleAI() {
    clearTimeout(aiTimer);
    var seat = S.turn;
    if (scene) scene.setState(seat, 'think'); setStatusText(seat, '생각 중…');
    var think = reduced ? 350 : 700 + E.cryptoRandInt(900);
    aiTimer = setTimeout(function () {
      if (!S || S.status !== 'playing' || S.turn !== seat || mode !== 'single') return;
      var d = AI.decide(E.viewFor(S, seat));   // AI는 자기 뷰만 받는다
      setStatusText(seat, '');
      if (d.type === 'play') {
        var r = E.commit(S, seat, d.table);   // 엔진이 다시 검사
        if (!r.ok) E.draw(S, seat);
      } else E.draw(S, seat);
      if (scene) scene.setState(seat, 'idle');
      refreshSingle();
    }, think);
  }

  /* ---------- 온라인 ---------- */
  function onlineReady() { return !!(window.RMB_NET && window.RMB_AUTH && window.RMB_AUTH()); }
  function ensureNet() {
    if (net || !window.RMB_NET) return net;
    net = RmbNet.create({
      url: RMB_NET.url, anonKey: RMB_NET.anonKey, auth: function () { return window.RMB_AUTH ? RMB_AUTH() : null; },
      onState: onOnline,
      onAuth: function () { toast('철도비서 로그인이 필요해요'); toLobbyMain(); },
      onError: function (m) { var b = $('netBar'); b.hidden = !m; b.textContent = m || ''; },
      onLeft: function () { toast('방에서 나왔어요'); toLobbyMain(); }
    });
    return net;
  }
  function onOnline(v) {
    lastV = v; mode = 'online';
    M = modelOnline(v);
    if (M.turnLeftMs != null) deadline = performance.now() + M.turnLeftMs;
    if (M.status === 'play') { if (!$('lobby').hidden) enterGame(); onEvents(); render(); $('result').hidden = true; }
    else if (M.status === 'over' && M.results) { if (!$('lobby').hidden && !resultShownFor) enterGame(); render(); showResult(); renderRoom(); }
    else { showRoom(); renderRoom(); }
  }
  async function enterOnline(op, extra) {
    if (!onlineReady()) { toast('철도비서에 로그인하면 온라인 대전을 할 수 있어요'); return; }
    ensureNet(); busy = true;
    try {
      var r = await net.enter(op, Object.assign({ size: CFG.size, ch: CFG.ch }, extra || {}));
      if (!r || !r.success) toast((r && r.message) || '잠시 후 다시 시도해 주세요');
      else if (r.resumed) toast('진행 중인 방으로 돌아왔어요');
    } catch (e) { toast('서버에 연결할 수 없어요'); }
    busy = false;
  }
  function renderRoom() {
    if (!lastV || !lastV.room) return;
    var v = lastV; $('roomCode').textContent = v.room.code;
    var ul = $('seats'); ul.textContent = '';
    for (var s = 0; s < v.room.size; s++) {
      var p = v.players.find(function (x) { return x.seat === s; });
      var li = el('li', p ? '' : 'empty');
      if (p) {
        var im = el('img'); im.alt = ''; if (portraits[p.ch]) im.src = portraits[p.ch]; li.appendChild(im);
        var d = el('div'); d.appendChild(el('span', null, p.nick + (p.me ? ' (나)' : '')));
        d.appendChild(el('small', null, (v.room.hostSeat === s ? '방장 · ' : '') + (p.online ? '접속 중' : '연결 끊김'))); li.appendChild(d);
      } else li.textContent = '빈 자리';
      ul.appendChild(li);
    }
    var cnt = v.players.length;
    $('btnStart').hidden = !v.room.isHost;
    $('btnStart').disabled = cnt < 2;
    $('btnStart').textContent = v.room.status === 'over' ? '한 판 더' : '게임 시작 (' + cnt + '명)';
    $('roomNote').textContent = v.room.isHost ? (cnt < 2 ? '1명 이상 더 들어오면 시작할 수 있어요. 방 코드를 알려 주세요.' : '모두 모였으면 시작하세요. 빈 자리는 비운 채로 시작해요.') : '방장이 시작하면 게임이 열려요.';
  }

  /* ---------- 화면 전환 ---------- */
  function enterGame() { $('lobby').hidden = true; $('result').hidden = true; ensureScene(); if (scene) { scene.setCamera('game'); scene.resize(); } }
  function showRoom() { $('lobby').hidden = false; $('lobbyMain').hidden = true; $('roomCard').hidden = false; }
  function toLobbyMain() {
    clearTimeout(aiTimer); mode = null; S = null; M = null; W = null; lastV = null;
    $('result').hidden = true; $('lobby').hidden = false; $('lobbyMain').hidden = false; $('roomCard').hidden = true;
    if (scene) scene.stop();
    renderLobby();
  }
  function renderLobby() {
    var box = $('chars'); box.textContent = '';
    CH.forEach(function (c, i) {
      var b = el('button', 'chr' + (i === CFG.ch ? ' on' : '')); b.dataset.ch = i; b.setAttribute('aria-pressed', i === CFG.ch);
      var im = el('img'); im.alt = ''; if (portraits[i]) im.src = portraits[i]; b.appendChild(im); b.appendChild(el('span', null, c.name)); box.appendChild(b);
    });
    if (portraits[CFG.ch]) $('hero').src = portraits[CFG.ch];
    Array.prototype.forEach.call($('sizeSeg').children, function (b) { b.classList.toggle('on', Number(b.dataset.n) === CFG.size); });
    var ok = onlineReady();
    ['btnQuick', 'btnCreate', 'btnJoin'].forEach(function (id) { $(id).disabled = !ok; $(id).style.opacity = ok ? 1 : 0.45; });
    $('codeIn').disabled = !ok;
    $('onlineNote').textContent = ok ? '빠른 참가는 같은 인원 방에 자동으로 들어가거나 새 방을 만들어요. 한 차례 1분.'
      : (window.RMB_NET ? '철도비서에 로그인하면 온라인 대전을 할 수 있어요. 혼자 하기는 바로 할 수 있어요.' : '온라인 대전은 철도비서 앱 안에서 열었을 때 쓸 수 있어요.');
  }

  /* ---------- 가로 버전: 세로로 고정된 화면에서는 게임 전체를 90° 돌려 그린다 ---------- */
  var turned = false;
  function applyOrientation() {
    var rot = $('rot'), vw = window.innerWidth, vh = window.innerHeight, land = CFG.ori === 'land';
    turned = land && vh > vw;
    rot.classList.toggle('land', land || vw > vh * 1.2);
    rot.classList.toggle('turned', turned);
    if (turned) { rot.style.width = vh + 'px'; rot.style.height = vw + 'px'; rot.style.setProperty('--rw', vw + 'px'); }
    else { rot.style.width = ''; rot.style.height = ''; }
    if (scene) { scene.resize(); }
    if (M) renderLabels(false);
  }
  /* 화면 좌표 → 돌린 화면 안의 좌표 */
  function toLocal(x, y) { return turned ? { x: y, y: window.innerWidth - x } : { x: x, y: y }; }
  window.addEventListener('resize', applyOrientation);
  window.addEventListener('orientationchange', function () { setTimeout(applyOrientation, 200); });

  /* ---------- 끌기·누르기 ---------- */
  var drag = null;
  function tileTarget(e) { var t = e.target.closest && e.target.closest('.tile'); return t && t.dataset.id != null ? t : null; }
  function canPick(id, from) { if (from === 'rack') return true; return boardMovable(id); }
  var pan = null, pointers = 0;
  function startPan(e) {
    var sc = e.target.closest && (e.target.closest('#board') || e.target.closest('#rack'));
    if (!sc || pointers > 1) return;
    var L = toLocal(e.clientX, e.clientY);
    pan = { el: sc, x: L.x, y: L.y, sl: sc.scrollLeft, st: sc.scrollTop, pid: e.pointerId };
  }
  function onDown(e) {
    pointers++;
    if (e.button > 0) return;
    var t = tileTarget(e);
    if (!t) { startPan(e); return; }
    var id = Number(t.dataset.id), from = t.dataset.from;
    if (!canPick(id, from)) { startPan(e); return; }
    var L = toLocal(e.clientX, e.clientY);
    drag = { id: id, from: from, x: e.clientX, y: e.clientY, lx: L.x, ly: L.y, el: t, on: false, pid: e.pointerId, t0: Date.now() };
  }
  function onMove(e) {
    if (pan && e.pointerId === pan.pid) {
      if (pointers > 1) { pan = null; return; }
      var P = toLocal(e.clientX, e.clientY);
      if (pan.pend && P.y - pan.y < -24) {   /* 위로 끌어 올림 → 타일 끌기로 전환 */
        pan.el.scrollLeft = pan.sl; drag = pan.pend; drag.t0 = 0; pan = null; onMove(e); return;
      }
      pan.el.scrollLeft = pan.sl - (P.x - pan.x); pan.el.scrollTop = pan.st - (P.y - pan.y); e.preventDefault(); return;
    }
    if (!drag || e.pointerId !== drag.pid) return;
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.on) {
      if (Math.hypot(dx, dy) < 9) return;
      if (drag.from === 'board' && !W) { drag = null; return; }
      /* 거치대에서 옆으로 밀면 스크롤, 위로 끌거나 길게 누른 뒤 움직이면 끌기 */
      var LL = toLocal(e.clientX, e.clientY), ldx = LL.x - drag.lx, ldy = LL.y - drag.ly;
      var rk = $('rack');
      if (drag.from === 'rack' && rk.scrollWidth > rk.clientWidth + 4 && Math.abs(ldx) > Math.abs(ldy) * 1.2 && Date.now() - drag.t0 < 350) {
        /* 거치대가 넘칠 때만 옆으로 밀기 = 스크롤. 스크롤하다 위(테이블 쪽)로 올리면 다시 끌기로 바뀜 */
        pan = { el: rk, x: drag.lx, y: drag.ly, sl: rk.scrollLeft, st: rk.scrollTop, pid: drag.pid, pend: drag }; drag = null; onMove(e); return;
      }
      drag.on = true;
      drag.ids = sel.has(drag.id) ? Array.from(sel) : [drag.id];
      if (drag.from === 'rack' && !W) drag.ids = [drag.id];   // 내 차례가 아니면 거치대 안 순서만 바꿈
      drag.ghost = drag.el.cloneNode(true); drag.ghost.classList.add('ghost'); drag.ghost.classList.remove('sel'); $('rot').appendChild(drag.ghost);
      if (drag.ids.length > 1) { var b = el('span', null, '×' + drag.ids.length); b.style.cssText = 'position:absolute;right:-8px;top:-8px;background:#e2b553;color:#1b1203;border-radius:999px;font-size:11px;padding:1px 5px'; drag.ghost.appendChild(b); }
      drag.el.classList.add('dragging');
      try { drag.el.setPointerCapture(e.pointerId); } catch (x) { }
    }
    e.preventDefault();
    var G = toLocal(e.clientX, e.clientY);
    drag.ghost.style.left = (G.x - drag.el.offsetWidth / 2) + 'px'; drag.ghost.style.top = (G.y - drag.el.offsetHeight / 2) + 'px';
    var tg = dropTarget(e.clientX, e.clientY);
    document.querySelectorAll('.drop').forEach(function (n) { if (!tg || n !== tg.node) n.classList.remove('drop'); });
    if (tg) tg.node.classList.add('drop');
  }
  function dropTarget(x, y) {
    if (drag && drag.ghost) drag.ghost.style.display = 'none';
    var n = document.elementFromPoint(x, y);
    if (drag && drag.ghost) drag.ghost.style.display = '';
    if (!n) return null;
    var rack = n.closest('#rack'); if (rack) return { type: 'rack', node: $('rack') };
    if (!W) return null;
    var ns = n.closest('#newSet'); if (ns) return { type: 'new', node: ns };
    var st = n.closest('.set'); if (st && !st.classList.contains('locked')) return { type: 'set', node: st, idx: Number(st.dataset.set) };
    if (st) return null;
    if (n.closest('#boardWrap')) return { type: 'new', node: $('newSet') || $('board') };   /* 테이블 빈 곳 = 새 조합 */
    return null;
  }
  function insertPos(container, x, y, selector) {
    var items = Array.prototype.filter.call(container.querySelectorAll(selector), function (n) { return !n.classList.contains('dragging'); });
    var best = null, bd = 1e9, P = toLocal(x, y);
    items.forEach(function (n, i) { var r = n.getBoundingClientRect(), C = toLocal(r.left + r.width / 2, r.top + r.height / 2), d = Math.abs(C.y - P.y) * 3 + Math.abs(C.x - P.x); if (d < bd) { bd = d; best = { n: n, i: i, after: P.x > C.x }; } });
    return best;
  }
  function onUp(e) {
    pointers = Math.max(0, pointers - 1);
    if (pan && e.pointerId === pan.pid) { pan = null; return; }
    if (!drag || e.pointerId !== drag.pid) return;
    var d = drag; drag = null;
    if (!d.on) {   // 누르기 = 고르기
      if (d.from === 'rack' && !W) return;
      if (sel.has(d.id)) sel.delete(d.id); else sel.add(d.id);
      SND.tap(); render(); return;
    }
    d.ghost.remove(); d.el.classList.remove('dragging');
    document.querySelectorAll('.drop').forEach(function (n) { n.classList.remove('drop'); });
    var tg = dropTarget(e.clientX, e.clientY); if (!tg) { render(); return; }
    if (tg.type === 'rack') {
      var ip = insertPos($('rack'), e.clientX, e.clientY, '.tile');
      var pos = rackOrder.length;
      if (ip) { var at = rackOrder.indexOf(Number(ip.n.dataset.id)); if (at >= 0) pos = at + (ip.after ? 1 : 0); }
      if (d.from === 'rack' && d.ids.every(function (t) { return rackOrder.indexOf(t) >= 0; })) {
        /* 거치대 안 순서 바꾸기(수동 정렬) */
        var before = rackOrder.slice(0, pos).filter(function (t) { return d.ids.indexOf(t) < 0; }).length;
        rackOrder = rackOrder.filter(function (t) { return d.ids.indexOf(t) < 0; }); rackOrder.splice.apply(rackOrder, [before, 0].concat(d.ids));
        sortMode = null; rackGroups = null; sel.clear(); SND.tap(); render(); return;
      }
      sel = new Set(d.ids); moveSel({ type: 'rack', pos: pos }); return;
    }
    sel = new Set(d.ids);
    if (tg.type === 'set') {
      var ip2 = insertPos(tg.node, e.clientX, e.clientY, '.tile'), p2 = null;
      if (ip2) p2 = ip2.i + (ip2.after ? 1 : 0);
      moveSel({ type: 'set', idx: tg.idx, pos: p2 });
    } else moveSel({ type: 'new' });
  }
  document.addEventListener('pointerdown', onDown);
  document.addEventListener('pointermove', onMove, { passive: false });
  document.addEventListener('pointerup', onUp);
  document.addEventListener('pointercancel', function () { pointers = Math.max(0, pointers - 1); pan = null; if (drag) { if (drag.ghost) drag.ghost.remove(); if (drag.el) drag.el.classList.remove('dragging'); drag = null; render(); } });

  $('board').addEventListener('click', function (e) {
    var a = e.target.closest('[data-add]'); if (a) { moveSel({ type: 'set', idx: Number(a.dataset.add) }); return; }
    if (e.target.closest('#newSet')) { if (sel.size) moveSel({ type: 'new' }); else toast('먼저 거치대에서 타일을 고르세요'); }
  });
  $('rack').addEventListener('click', function (e) {
    if (e.target.closest('.tile')) return;
    if (W && sel.size && Array.from(sel).some(function (t) { return isNewTile(t); })) moveSel({ type: 'rack' });
  });

  /* 보드 확대·축소(버튼·두 손가락) */
  function setZoom(v) { CFG.bt = Math.max(26, Math.min(56, Math.round(v))); LS.set('rmb_zoom_v1', String(CFG.bt)); document.documentElement.style.setProperty('--bt', CFG.bt + 'px'); }
  $('zIn').onclick = function () { setZoom(CFG.bt + 4); };
  $('zOut').onclick = function () { setZoom(CFG.bt - 4); };
  var pinch = null;
  $('board').addEventListener('touchstart', function (e) { if (e.touches.length === 2) { pinch = { d: Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY), bt: CFG.bt }; } }, { passive: true });
  $('board').addEventListener('touchmove', function (e) { if (pinch && e.touches.length === 2) { e.preventDefault(); var d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); setZoom(pinch.bt * d / pinch.d); } }, { passive: false });
  $('board').addEventListener('touchend', function () { pinch = null; });

  /* ---------- 버튼 ---------- */
  $('sortRun').onclick = function () { applySort('run'); };
  $('sortGroup').onclick = function () { applySort('group'); };
  $('btnUndo').onclick = undo;
  $('btnDraw').onclick = function () {
    if (!W) return;
    if (changed()) {
      var r = E.validateTurn({ table: W.startTable, hand: W.startHand, melded: W.melded }, W.table);
      if (r.ok) { doPlay(); return; }
      ask('되돌리고 ' + (M.poolCount ? '뽑을까요?' : '패스할까요?'), (MSG[r.code] || '배치가 올바르지 않아요') + '. 테이블에 놓은 타일은 손패로 돌아가요.', function () { undo(); doDraw(); });
    } else doDraw();
  };
  $('chars').addEventListener('click', function (e) {
    var b = e.target.closest('.chr'); if (!b) return;
    CFG.ch = Number(b.dataset.ch); LS.set('rmb_char_v1', String(CFG.ch)); SND.tap(); renderLobby();
  });
  $('seats').addEventListener('click', function () { });
  $('sizeSeg').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; CFG.size = Number(b.dataset.n); LS.set('rmb_size_v1', String(CFG.size)); renderLobby(); });
  $('btnSingle').onclick = function () { startSingle(); };
  $('btnQuick').onclick = function () { enterOnline('quick'); };
  $('btnCreate').onclick = function () { enterOnline('create'); };
  $('btnJoin').onclick = function () {
    var c = String($('codeIn').value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (c.length !== 4) { toast('방 코드 4자리를 넣어 주세요'); return; }
    enterOnline('join', { code: c });
  };
  $('btnStart').onclick = async function () { if (!net) return; var r = await net.start(); if (!r || !r.success) toast((r && r.message) || '시작할 수 없어요'); };
  $('btnLeave').onclick = async function () { if (net) await net.leave(); toLobbyMain(); };
  $('btnAgain').onclick = async function () {
    $('result').hidden = true;
    if (mode === 'single') startSingle();
    else if (net) { var r = await net.start(); if (!r || !r.success) { toast((r && r.message) || '방장이 다시 시작하면 시작돼요'); showRoom(); renderRoom(); } }
  };
  $('btnToLobby').onclick = function () {
    $('result').hidden = true;
    if (mode === 'online' && lastV) { showRoom(); renderRoom(); } else toLobbyMain();
  };
  function openMenu() {
    $('optSound').textContent = CFG.sound ? '켬' : '끔'; $('optGfx').textContent = CFG.gfx === 'low' ? '저사양' : '고화질'; $('optOri').textContent = CFG.ori === 'land' ? '가로' : '세로';
    $('optQuitRow').hidden = !(M && M.status === 'play'); $('menu').hidden = false;
  }
  $('btnMenu').onclick = openMenu; $('lobbyMenu').onclick = openMenu;
  $('menuClose').onclick = function () { $('menu').hidden = true; };
  $('optSound').onclick = function () { CFG.sound = !CFG.sound; LS.set('rmb_sound_v1', CFG.sound ? '1' : '0'); SND.tap(); openMenu(); };
  $('optGfx').onclick = function () { CFG.gfx = CFG.gfx === 'low' ? 'high' : 'low'; LS.set('rmb_gfx_v1', CFG.gfx); if (M && $('lobby').hidden) { ensureScene(); render(); } openMenu(); };
  $('optOri').onclick = function () { CFG.ori = CFG.ori === 'land' ? 'port' : 'land'; LS.set('rmb_ori_v1', CFG.ori); applyOrientation(); openMenu(); };
  $('optRules').onclick = function () { $('menu').hidden = true; $('rules').hidden = false; };
  $('rulesClose').onclick = function () { $('rules').hidden = true; };
  $('optQuit').onclick = function () {
    $('menu').hidden = true;
    ask('이번 판에서 나갈까요?', mode === 'online' ? '온라인 게임에서 나가면 기권 처리되고, 내 타일은 풀로 돌아가요.' : '진행 중인 AI 대전이 끝나요.', async function () {
      if (mode === 'online' && net) await net.leave();
      toLobbyMain();
    });
  };
  /* 철도비서로 돌아가기: 대기 중인 방은 나가고, 진행 중인 온라인 판은 자리를 유지(다시 들어오면 이어서) */
  async function backToApp() {
    try { if (mode === 'online' && net && M && M.status !== 'play') await net.leave(); else if (net) net.stop(); } catch (e) { }
    if (window.RMB_CLOSE) window.RMB_CLOSE();
  }
  if (window.RMB_CLOSE) { $('toApp').hidden = false; $('lobbyBack').hidden = false; }
  $('toApp').onclick = backToApp; $('lobbyBack').onclick = backToApp;

  /* 타이머 */
  setInterval(function () {
    if (!M || M.mode !== 'online' || M.status !== 'play') return;
    var left = Math.max(0, deadline - performance.now()), sec = Math.ceil(left / 1000);
    $('tNum').textContent = sec; $('tArc').style.strokeDashoffset = String(113.1 * (1 - Math.min(1, left / 60000)));
    $('tArc').style.stroke = sec <= 10 ? '#ff5b6e' : '#e2b553';
    if (myTurn() && sec === 10 && !$('timer').dataset.warned) { $('timer').dataset.warned = '1'; beep(440, 0.1, 'square', 0.05); }
    if (sec > 10) delete $('timer').dataset.warned;
  }, 250);

  /* ---------- 시작 ---------- */
  function boot() {
    applyOrientation();
    try { portraits = SC.portraits(140); } catch (e) { portraits = []; }
    toLobbyMain();
    /* 재접속 복구: 진행 중인 온라인 방이 있으면 이어서 */
    if (onlineReady()) { ensureNet(); net.resume().then(function (r) { if (r && r.success && r.room) toast('진행 중인 방으로 돌아왔어요'); }).catch(function () { }); }
  }
  boot();
  /* 시험용 창(같은 페이지 안에서만): 화면 상태 읽기 */
  window.__rmb = { get M() { return M; }, get W() { return W; }, render: render };
})();
