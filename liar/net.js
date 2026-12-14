/* LIAR : THE LAST WORD — 서버 연결(L5 준비). 화면은 이 모듈로만 서버와 이야기한다.
   - 모든 요청은 public.app_liar 하나로 보낸다(철도비서 로그인 토큰을 함께 보냄).
   - state 는 버전 번호를 같이 보내서, 바뀐 게 없으면 41바이트짜리 짧은 응답만 받는다.
   - 서버가 판정한다. 이 모듈은 받은 상태를 화면에 넘겨줄 뿐이다. */
(function (root) {
  function create(opts) {
    // opts: { url, anonKey, auth: () => ({employeeId, token}), onState(view), onAuth(), onError(msg) }
    let room = null, ver = null, chatAfter = 0, timer = null, busy = false, stopped = true, fails = 0;
    async function call(op, params) {
      const reqRoom = room;
      const a = opts.auth() || {};
      const body = { p: Object.assign({ op, employeeId: a.employeeId, token: a.token }, params || {}) };
      const res = await fetch(opts.url + '/rest/v1/rpc/app_liar', {
        method: 'POST',
        headers: Object.assign({ 'Content-Type': 'application/json' },
          opts.anonKey ? { apikey: opts.anonKey, Authorization: 'Bearer ' + opts.anonKey } : {}),
        body: JSON.stringify(body)
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const j = await res.json();
      if (j && j.errorCode === 'AUTH') { stop(); opts.onAuth && opts.onAuth(); }
      // 늦게 도착한 응답이 지금 방과 다른 방 것이면 무시(Fable F3-10)
      if (j && j.errorCode === 'NOT_IN_ROOM' && reqRoom && reqRoom === room) { stop(); room = null; opts.onLeft && opts.onLeft(); }
      return j;
    }
    function take(v) {
      if (!v || !v.success || v.same) return;
      ver = v.v;
      if (v.room) room = v.room.id;
      if (v.chat && v.chat.length) chatAfter = Math.max(chatAfter, v.chat[v.chat.length - 1].id);
      opts.onState && opts.onState(v);
    }
    async function poll() {
      if (stopped || !room || busy) return;
      busy = true;
      try {
        const v = await call('state', { room, v: ver, chatAfter });
        fails = 0; take(v);
      } catch (e) {
        fails++; if (fails === 3) opts.onError && opts.onError('연결이 불안정해요. 다시 시도하는 중…');
      } finally { busy = false; }
      if (!stopped) timer = setTimeout(poll, document.hidden ? 5000 : Math.min(1200 * Math.max(1, fails), 8000));
    }
    function start() { stopped = false; clearTimeout(timer); poll(); }
    function stop() { stopped = true; clearTimeout(timer); }
    async function act(op, params) {             // 행동 후 바로 새 상태를 받는다
      const r = await call(op, Object.assign({ room }, params || {}));
      if (r && r.room) { ver = null; take(r); } else if (r && r.success) { ver = null; clearTimeout(timer); poll(); }
      return r;
    }
    return {
      async createRoom(nick, settings) { const r = await call('create', { nick, settings }); chatAfter = 0; take(r); if (r.success) start(); return r; },
      async quick(nick) { const r = await call('quick', { nick }); chatAfter = 0; take(r); if (r.success) start(); return r; },   /* G3: 서버 quick 연산이 올라간 뒤에만 화면에서 켠다 */
      async joinRoom(code, nick) { const r = await call('join', { code, nick }); chatAfter = 0; take(r); if (r.success) start(); return r; },
      async leave() {                                 // BUSY(잠시 후 다시)면 세 번까지 다시 시도(Fable N-02)
        stop(); let r = null;
        for (let i = 0; i < 3; i++) { r = await call('leave'); if (!r || r.errorCode !== 'BUSY') break; await new Promise(z => setTimeout(z, 400 * (i + 1))); }
        room = null; ver = null; return r;
      },
      settings: s => act('settings', { settings: s }),
      startRound: () => act('start'),
      hint: text => act('hint', { text }),
      chat: text => act('chat', { text }),
      skip: () => act('skip'),
      vote: seat => act('vote', { seat }),
      guess: text => act('guess', { text }),
      avatarGet: () => call('avatar_get'),
      avatarSet: look => call('avatar_set', { look }),
      stats: () => call('stats'),
      start, stop,
      get room() { return room; }
    };
  }
  root.LiarNet = { create };
})(this);
