/* RMB-CASINO-001 · 온라인 연결. 화면은 이 모듈로만 서버와 이야기한다.
   - 모든 요청은 public.app_rmb 하나로 보낸다(철도비서 로그인 토큰을 요청마다 앱에서 읽어 함께 보냄, 저장하지 않음).
   - 서버가 분배·뽑기·턴·판정·승패를 정한다. 이 모듈은 받은 상태를 화면에 넘길 뿐이다.
   - state 는 버전 번호를 같이 보내 바뀐 게 없으면 짧은 응답만 받는다. */
(function (root) {
  'use strict';
  function create(opts) {
    // opts: { url, anonKey, auth: () => ({employeeId, token}) | null, onState(v), onAuth(), onError(msg|null), onLeft() }
    var ver = null, timer = null, busy = false, stopped = true, fails = 0, inRoom = false;
    async function call(op, params) {
      var a = opts.auth();
      if (!a) { opts.onAuth && opts.onAuth(); return { success: false, errorCode: 'AUTH' }; }
      var body = { p: Object.assign({ op: op, employeeId: a.employeeId, token: a.token }, params || {}) };
      var res = await fetch(opts.url + '/rest/v1/rpc/app_rmb', {
        method: 'POST', cache: 'no-store',
        headers: { 'Content-Type': 'application/json', apikey: opts.anonKey, Authorization: 'Bearer ' + opts.anonKey },
        body: JSON.stringify(body)
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      var j = await res.json();
      if (j && j.errorCode === 'AUTH') { stop(); opts.onAuth && opts.onAuth(); }
      if (j && j.errorCode === 'NOT_IN_ROOM' && inRoom) { stop(); inRoom = false; ver = null; opts.onLeft && opts.onLeft(); }
      return j;
    }
    function take(v) {
      if (!v || !v.success || v.same) return;
      ver = v.v; if (v.room) inRoom = true;
      opts.onState && opts.onState(v);
    }
    async function poll() {
      if (stopped || busy) return;
      busy = true;
      try { var v = await call('state', { v: ver }); if (fails >= 3) opts.onError && opts.onError(null); fails = 0; take(v); }
      catch (e) { fails++; if (fails === 3) opts.onError && opts.onError('연결이 불안정해요. 다시 연결하는 중…'); }
      finally { busy = false; }
      if (!stopped) timer = setTimeout(poll, document.hidden ? 5000 : Math.min(1200 * Math.max(1, fails), 8000));
    }
    function start() { stopped = false; clearTimeout(timer); poll(); }
    function stop() { stopped = true; clearTimeout(timer); }
    function refresh() { ver = null; clearTimeout(timer); if (!stopped) { busy = false; poll(); } }
    async function act(op, params) {
      var r = await call(op, params);
      if (r && r.room) { ver = null; take(r); } else if (r && r.success) refresh();
      return r;
    }
    document.addEventListener('visibilitychange', function () { if (!document.hidden && !stopped) refresh(); });
    return {
      async enter(op, params) { var r = await call(op, params); if (r && r.success && r.room) { ver = null; take(r); start(); } return r; },
      async resume() { var r = await call('state', {}); if (r && r.success && r.room) { take(r); start(); } return r; },
      async leave() {
        stop(); var r = null;
        for (var i = 0; i < 3; i++) { try { r = await call('leave'); } catch (e) { r = null; } if (!r || r.errorCode !== 'BUSY') break; await new Promise(function (z) { setTimeout(z, 400 * (i + 1)); }); }
        inRoom = false; ver = null; return r;
      },
      start: function () { return act('start'); },
      setChar: function (ch) { return act('char', { ch: ch }); },
      play: function (turnNo, table) { return act('play', { turnNo: turnNo, table: table }); },
      draw: function (turnNo) { return act('draw', { turnNo: turnNo }); },
      touch: function (turnNo, dirty) { return call('touch', { turnNo: turnNo, dirty: dirty !== false }); },
      stats: function () { return call('stats'); },
      refresh: refresh, stop: stop
    };
  }
  root.RmbNet = { create: create };
})(this);
