/* 철도비서 Service Worker
   - 앱 화면(index.html) 저장 · 빠른 실행 · 뒤에서 최신본 확인
   - 백그라운드 푸시 알림
*/
var SHELL_CACHE = 'rs-shell-v10';   /* 2026-12-10 SEC-P0-ATT-001: 첨부 주소 XSS 수정본 — 이름을 바꿔 폰에 저장된 옛 화면을 지움 */
var SHELL_KEY = 'app-shell';
var NOTI_ICON = 'icon-192.png?v=7';

self.addEventListener('install', function () { self.skipWaiting(); });

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) {
      return k.indexOf('rs-shell-') === 0 && k !== SHELL_CACHE;
    }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

/* 열려 있는 철도비서 화면 모두에 메시지 보내기 */
function allWindows() { return self.clients.matchAll({ type: 'window', includeUncontrolled: true }); }
function broadcast(msg) {
  return allWindows().then(function (list) {
    list.forEach(function (c) { c.postMessage(msg); });
  }).catch(function () {});
}
function scopeUrl(name) { return new URL(name, self.registration.scope).href; }

/* ------------------------------------------------------------
   앱 화면(index.html) 빠른 업데이트
   - 폰에 저장된 화면을 바로 띄우고(빠른 실행), 뒤에서 최신본 확인
   - 주소 뒤에 ?rsv=시각 을 붙여 GitHub CDN(최대 10분) 캐시를 건너뜀
   - 먼저 가벼운 HEAD 요청으로 파일 표식(ETag)만 비교 → 바뀌었을 때만 본문(약 5MB) 다운로드
   - 앱이 다시 화면에 나올 때마다 'rs-check'를 보내 확인 요청 (15초 안에 다시 오면 건너뜀)
   ------------------------------------------------------------ */
var shellCheckAt = 0, shellBusy = null;   /* AUTH-KEEP-001-R3: 겹친 확인 묶기 */
function bustUrl() { return scopeUrl('index.html') + '?rsv=' + Date.now(); }
function header(res, k) { return (res && res.headers && res.headers.get(k)) || ''; }
function fileTag(res) { return header(res, 'ETag') || header(res, 'Last-Modified'); }

/* 저장할 때 GitHub에 올린 시각(Last-Modified)도 함께 → 앱의 '앱 버전' 표시에 쓰임 */
function htmlHeaders(modified, tag) {
  var h = { 'Content-Type': 'text/html; charset=utf-8' };
  if (tag !== undefined) h['X-RS-Tag'] = tag || '';
  if (modified) h['Last-Modified'] = modified;
  return h;
}
function openShell() {
  return caches.open(SHELL_CACHE).then(function (cache) {
    return cache.match(SHELL_KEY).then(function (cached) { return { cache: cache, cached: cached }; });
  });
}
/* 최신본 받아서 저장 → { txt, mod } (이상한 응답이면 null) */
function downloadShell(cache) {
  return fetch(bustUrl(), { cache: 'no-store' }).then(function (res) {
    if (!res || !res.ok) return null;
    var tag = fileTag(res), mod = header(res, 'Last-Modified');
    return res.text().then(function (txt) {
      if (txt.length < 1000 || txt.indexOf('railwaySecretaryUser') < 0 || txt.lastIndexOf('</html>') < txt.length - 200) return null;   /* AUTH-KEEP-001-R3: 손상 · 다른 페이지 저장 금지 */
      return cache.put(SHELL_KEY, new Response(txt, { headers: htmlHeaders(mod, tag) }))
        .then(function () { return { txt: txt, mod: mod }; });
    });
  });
}

function refreshShell(force) {
  if (shellBusy) return shellBusy;
  if (!force && Date.now() - shellCheckAt < 15000) return Promise.resolve(false);
  shellCheckAt = Date.now();
  shellBusy = refreshShellRun().then(function (v) { shellBusy = null; return v; }, function () { shellBusy = null; return false; });
  return shellBusy;
}
function refreshShellRun() {
  return openShell().then(function (o) {
    var oldTag = o.cached ? (o.cached.headers.get('X-RS-Tag') || '') : '';
    var head = oldTag
      ? fetch(bustUrl(), { method: 'HEAD', cache: 'no-store' })
          .then(function (r) { return r && r.ok ? fileTag(r) : ''; })
          .catch(function () { return ''; })
      : Promise.resolve('');
    return head.then(function (tag) {
      if (oldTag && tag === oldTag) return false;                    /* 그대로 → 끝 */
      var oldTxt = o.cached ? o.cached.clone().text() : Promise.resolve(null);
      return downloadShell(o.cache).then(function (got) {
        if (!got) return false;
        return oldTxt.then(function (old) {
          if (old === null || old === got.txt) return false;
          return broadcast({ type: 'rs-updated' }).then(function () { return true; });
        });
      });
    });
  }).catch(function () { return false; });
}

self.addEventListener('message', function (e) {
  var d = e.data || {};
  if (d.type === 'rs-check') e.waitUntil(Promise.all([refreshShell(!!d.force), ackFlush()]));   /* ACK-RETRY-001: 앱을 열거나 돌아올 때 못 보낸 확인도 다시 보냄 */
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET' || req.mode !== 'navigate') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  var path = url.pathname.replace(self.registration.scope.replace(self.location.origin, ''), '');
  if (path !== '' && path !== 'index.html') return;

  var look = openShell();
  e.respondWith(look.then(function (o) {
    if (o.cached) return o.cached;
    /* 처음 설치: 최신본을 받아 저장하고 그대로 보여줌 */
    return downloadShell(o.cache).then(function (got) {
      return got ? new Response(got.txt, { headers: htmlHeaders(got.mod) }) : fetch(req);
    });
  }).catch(function () { return fetch(req); }));
  /* 저장본을 띄웠으면 뒤에서 최신본 확인 */
  e.waitUntil(look.then(function (o) { return o.cached ? refreshShell(true) : null; }).catch(function () {}));
});

/* ------------------------------------------------------------
   푸시 알림
   ------------------------------------------------------------ */
/* 방해금지 모드 (한국 시간 · 23:00~07:00처럼 밤을 넘겨도) */
function dndOn(c) {
  if (!c || !c.on) return false;
  var k = new Date(Date.now() + (new Date().getTimezoneOffset() + 540) * 60000), m = k.getHours() * 60 + k.getMinutes();
  function mm(t) { var p = String(t || '').split(':'); return (+p[0]) * 60 + (+p[1] || 0); }
  var a = mm(c.from), b = mm(c.to);
  if (a === b) return true;
  return a < b ? (m >= a && m < b) : (m >= a || m < b);
}
/* 알림 종류별 팝업 · 소리 · 진동 (앱 화면 index.html의 nkEff와 같은 규칙, 각자 따로)
   - 출근 · 도중출무(alarm 등): 출근/출무 알림 설정 (p.popup · p.sound · p.vib)
   - 운휴(nx) · 통과/도착(pass): 그 알림의 '알림 방식' (아직 정한 적 없으면 켬) — 출근 설정을 빌려 쓰지 않음
   - 팝업을 끄면 소리 · 진동 없이 알림창에만 조용히 / 볼륨 0이면 소리 없음 */
function notiFor(p, kind) {
  p = p || {};
  function on(v) { return v !== false; }
  var k;
  if (kind === 'nx' || kind === 'pass') {
    var kp = (p.kinds && p.kinds[kind]) || {};
    k = { popup: on(kp.popup), sound: on(kp.sound), vib: on(kp.vib) };
  } else {
    k = { popup: on(p.popup), sound: on(p.sound), vib: on(p.vib) };
  }
  if (!k.popup) k.sound = k.vib = false;   /* 팝업을 끄면 알림창에만 조용히 (예전과 같음) */
  if (typeof p.vol === 'number' && p.vol <= 0) k.sound = false;
  return k;
}
function readPrefs() {
  return caches.open('rs-prefs').then(function (c) { return c.match(scopeUrl('prefs.json')); })
    .then(function (r) { return r ? r.json() : {}; })
    .catch(function () { return {}; });
}
function writePushDiag(stage, d, extra) {
  var row = {
    at: Date.now(),
    stage: String(stage || ''),
    title: String((d && d.title) || '철도비서 알림').slice(0, 100),
    kind: String((d && d.kind) || (d && d.pass ? 'pass' : '')).slice(0, 20),
    tag: String((d && d.tag) || '').slice(0, 120)
  };
  if (extra && extra.error) row.error = String(extra.error).slice(0, 180);
  if (extra && extra.status) row.status = Number(extra.status);
  return caches.open('rs-prefs').then(function (c) {
    return c.put(scopeUrl('pushdiag.json'), new Response(JSON.stringify(row), { headers: { 'Content-Type': 'application/json' } }));
  }).catch(function () {});
}

self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  var title = d.title || '철도비서 알림';

  /* 수신 시각과 처리 단계를 따로 기록: 푸시 도착 / 알림 표시 / 서버 ACK */
  var mark = caches.open('rs-prefs').then(function (c) {
    return Promise.all([
      c.put(scopeUrl('lastpush.json'), new Response(JSON.stringify({ at: Date.now(), title: title }),
        { headers: { 'Content-Type': 'application/json' } })),
      c.put(scopeUrl('pushdiag.json'), new Response(JSON.stringify({ at: Date.now(), stage: 'received', title: title, kind: d.kind || (d.pass ? 'pass' : ''), tag: d.tag || '' }),
        { headers: { 'Content-Type': 'application/json' } }))
    ]);
  }).catch(function () {});

  var toApp = d.pass ? broadcast({ type: 'rs-pass', pass: d.pass }) : Promise.resolve();

  var show = readPrefs().then(function (p) {
    var kind = d.kind || (d.pass ? 'pass' : (/^nx-/.test(d.tag || '') ? 'nx' : /^pass-/.test(d.tag || '') ? 'pass' : 'alarm'));
    var ef = notiFor(p, kind), popup = ef.popup, sound = ef.sound, vib = ef.vib;
    if (dndOn(p.dnd)) {
      /* iOS Web Push는 보이지 않는 푸시를 지원하지 않음. 조용한 알림을 표시하고 닫지 않는다. */
      return self.registration.showNotification(title, {
        body: d.body || '',
        tag: d.tag || 'rs-dnd',
        renotify: false,
        silent: true,
        requireInteraction: false,
        icon: NOTI_ICON,
        badge: NOTI_ICON,
        data: { url: self.registration.scope, pass: d.pass || null }
      });
    }
    var opt = {
      body: d.body || '새로운 열차 운행 알림입니다.',
      tag: d.tag || 'alarm',
      renotify: popup,
      silent: !sound && !vib,
      requireInteraction: popup,
      icon: NOTI_ICON,
      badge: NOTI_ICON,
      data: { url: self.registration.scope, pass: d.pass || null }
    };
    /* PYEON-PUSH-001: 편승 — 두 번째부터는 같은 자리(tag)를 소리 · 진동 없이 바꿔 쓰고, 누르면 편승 시트 */
    if (kind === 'py') {
      opt.data.py = true;
      if (d.quiet) { opt.silent = true; opt.renotify = false; opt.requireInteraction = false; }
    }
    /* 조용한 알림(silent)에 vibrate를 빈 배열로라도 넣으면 TypeError로 알림이 아예 안 뜸 */
    if (!opt.silent) opt.vibrate = vib ? [500, 250, 500, 250, 500, 250, 500] : [];
    return self.registration.showNotification(title, opt);
  }).catch(function () {
    /* 옵션 때문에 실패해도 최소 형태로 한 번 더 표시 (이것도 실패하면 아래에서 display_failed 기록) */
    return self.registration.showNotification(title, {
      body: d.body || '', tag: d.tag || 'alarm', icon: NOTI_ICON,
      data: { url: self.registration.scope, pass: d.pass || null }
    });
  }).then(function () {
    return writePushDiag('displayed', d).then(function () {
      /* ACK는 showNotification 성공 뒤에만 보낸다. HTTP 200이어도 success:false면 실패로 기록한다. */
      return pushAck(d.ack).then(function (ack) {
        var q = (ack && !ack.ok && d.ack && ACK_ID_RE.test(String(d.ack.id || '')) && !/기록 대상 없음/.test(String(ack.error || ''))) ? ackQueueAdd(d.ack.id) : null;   /* ACK-RETRY-001 */
        return Promise.resolve(q).then(function () { return writePushDiag(ack && ack.ok ? 'acked' : 'ack_failed', d, ack || {}); });
      });
    });
  }).catch(function (err) {
    return writePushDiag('display_failed', d, { error: err && err.message || err || '알림 표시 실패' });
  });

  e.waitUntil(Promise.all([toApp, mark, show, ackFlush()]));   /* ACK-RETRY-001: 새 푸시가 와서 깨어난 김에 예전 확인도 */
});

/* ACK-RETRY-001 (2027-01-01): 알림은 떴는데 서버 확인(ACK)만 못 보낸 경우(폰 절전 · 인터넷 끊김) 기억했다가 다시 보냄
   - 다시 보낼 때: 앱을 열거나 돌아올 때(rs-check) · 다음 푸시가 올 때
   - 서버가 늦게라도 확인을 받으면 오류 기록이 '일시적 끊김 — 같은 알림이 늦게 확인됨'으로 바뀜 (errlog_scan PUSH-RECOVER-001)
   - 알림 id만 저장(내용 없음) · 최대 20개 · 3일 지나면 버림 · 서버에 기록이 없다고 하면 버림 */
var ACKQ_KEY = 'pushackq.json';
function ackQueueRead() {
  return caches.open('rs-prefs').then(function (c) { return c.match(scopeUrl(ACKQ_KEY)); })
    .then(function (r) { return r ? r.json() : []; })
    .then(function (a) { var lim = Date.now() - 3 * 86400000; return (Array.isArray(a) ? a : []).filter(function (x) { return x && ACK_ID_RE.test(String(x.id || '')) && +x.at > lim; }); })
    .catch(function () { return []; });
}
function ackQueueWrite(a) {
  return caches.open('rs-prefs').then(function (c) { return c.put(scopeUrl(ACKQ_KEY), new Response(JSON.stringify(a.slice(-20)), { headers: { 'Content-Type': 'application/json' } })); }).catch(function () {});
}
var ackQ = Promise.resolve();   /* 읽고 쓰는 일을 한 줄로 세워 서로 덮어쓰지 않게 */
function ackQueueAdd(id) {
  return (ackQ = ackQ.then(function () {
    return ackQueueRead().then(function (a) { if (!a.some(function (x) { return x.id === id; })) a.push({ id: String(id), at: Date.now() }); return ackQueueWrite(a); });
  }).catch(function () {}));
}
function ackFlush() {
  return (ackQ = ackQ.then(function () {
    return ackQueueRead().then(function (a) {
      if (!a.length) return;
      return Promise.all(a.map(function (x) {
        return pushAck({ id: x.id }).then(function (r) { return (r && r.ok) || /기록 대상 없음/.test(String((r && r.error) || '')) ? null : x; });
      })).then(function (left) {
        left = left.filter(Boolean);
        return ackQueueRead().then(function (now) {   /* 보내는 사이 새로 쌓인 것은 남김 */
          var sent = a.filter(function (x) { return left.indexOf(x) < 0; }).map(function (x) { return x.id; });
          return ackQueueWrite(now.filter(function (x) { return sent.indexOf(x.id) < 0; }));
        });
      });
    });
  }).catch(function () {}));
}

/* SEC-P2-PUSH-001 (2026-12-10): 푸시 내용의 주소(a.u) · 키(a.k)는 쓰지 않는다. id만 받는다. */
var ACK_HOST = 'qurksmjiifepecapyfky.supabase.co';                                  /* GPT 3차: 정확한 프로젝트 호스트 */
var ACK_PATH = '/rest/v1/rpc/push_ack';
var ACK_URL = 'https://' + ACK_HOST + ACK_PATH;                         /* 고정 */
var ACK_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InF1cmtzbWppaWZlcGVjYXB5Zmt5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE0NDQxMDksImV4cCI6MjEwNzAyMDEwOX0.gI5o25kFdCRqblsvxiVhsjknoC2W99ntRwMmnBuVUCs';                                      /* index.html의 공개 anon 키와 같음 */
var ACK_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function ackUrlOk(s) {   /* 고정 주소 자체를 한 번 더 검사 (배포 실수 방지) */
  s = String(s || '');
  try {
    var u = new URL(s);
    if (u.protocol !== 'https:' || u.host !== ACK_HOST || u.hostname !== ACK_HOST || u.port || u.username || u.password) return false;
    if (u.pathname !== ACK_PATH || u.search || u.hash) return false;
    /* 빈 ? · 빈 # · 대소문자 · 점 경로 같은 정규화 차이: 원본 문자열과 다시 조립한 주소가 글자까지 같아야 통과 */
    return s === 'https://' + u.host + u.pathname && s === ACK_URL;
  } catch (e) { return false; }
}
function pushAck(a) {
  if (!a || !ACK_ID_RE.test(String(a.id || ''))) return Promise.resolve({ ok: false, error: 'ACK 정보 없음' });
  if (!ackUrlOk(ACK_URL)) return Promise.resolve({ ok: false, error: 'ACK 주소 설정 오류' });
  var diag = (a.u && a.u !== ACK_URL) ? ' · 푸시가 다른 주소를 보냄(무시함)' : '';
  var h = { 'Content-Type': 'application/json', apikey: ACK_KEY, Authorization: 'Bearer ' + ACK_KEY };
  function once() {
    var ctl = null, tm = null;   /* 10초 타임아웃 — 응답 본문(json)까지 포함 (Fable 3차) */
    try { ctl = new AbortController(); tm = setTimeout(function () { ctl.abort(); }, 10000); } catch (e) {}
    function done() { if (tm) { clearTimeout(tm); tm = null; } }
    return fetch(ACK_URL, { method: 'POST', headers: h, body: JSON.stringify({ p: { id: a.id } }), cache: 'no-store', credentials: 'omit', redirect: 'error', signal: ctl ? ctl.signal : undefined }).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (j) {
        done();
        if (!r.ok || !j || j.success !== true) throw new Error('ACK HTTP ' + r.status + (j && j.success === false ? ' · 기록 대상 없음' : ''));
        return { ok: true, status: r.status, note: diag };
      });
    }, function (err) { done(); throw err; });
  }
  return once().catch(function () { return new Promise(function (r) { setTimeout(r, 1500); }).then(once); })
    .catch(function (err) { return { ok: false, error: String(err && err.message || err) + diag }; });
}
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var data = e.notification.data || {};
  var scope = self.registration.scope;
  var url = data.pass ? scope + '?passpop=' + encodeURIComponent(JSON.stringify(data.pass)) : (data.py ? scope + '?py=1' : (data.url || scope));

  e.waitUntil(allWindows().then(function (list) {
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (c.frameType === 'nested' || c.url.indexOf(scope + 'liar/') === 0) continue;   /* LIAR-SW-01: 앱 안 게임 화면(iframe)은 건너뛰고 본 앱 창을 잡음 */
      if (c.url.indexOf(scope) === 0 && 'focus' in c) {
        if (data.pass) c.postMessage({ type: 'rs-pass', pass: data.pass, tap: true });
        if (data.py) c.postMessage({ type: 'rs-py' });   /* PYEON-PUSH-001: 열려 있는 앱에서 편승 시트 */
        return c.focus();
      }
    }
    return self.clients.openWindow(url);
  }));
});
/* ------------------------------------------------------------
   MAP-CACHE-001: 노선도 지도 저장 — OpenFreeMap(지도 조각 · 지도 모양 · 글꼴 · 아이콘)과 지도 프로그램(MapLibre)을 폰에 저장
   - 한 번 본 곳은 다음부터 인터넷을 안 거치고 바로 뜸(지하 · 인터넷 약할 때도)
   - 지도 조각은 주소에 버전이 들어 있어 저장본을 그대로 씀 · 지도 모양 파일만 저장본을 먼저 보여 주고 뒤에서 새로 받음
   - 최대 1500개(약 수십 MB)를 넘으면 오래된 것부터 지움 · 앱 화면 저장(rs-shell-)과는 따로라 서로 영향 없음
   ------------------------------------------------------------ */
var MAP_CACHE = 'rs-map-v1', MAP_MAX = 1500, mapTrimT = 0;
function mapKind(u) {
  if (u.hostname === 'tiles.openfreemap.org') return /^\/styles\/|^\/planet\/?$/.test(u.pathname) ? 'style' : 'tile';   /* 지도 모양 · 조각 목록(planet)은 새로 받아 둠 */
  if (u.hostname === 'cdn.jsdelivr.net' && u.pathname.indexOf('/npm/maplibre-gl@4.7.1/') === 0) return 'lib';
  return '';
}
function mapTrimSoon(c) {
  if (mapTrimT) return;
  mapTrimT = setTimeout(function () { mapTrimT = 0; c.keys().then(function (ks) { var n = ks.length - MAP_MAX; for (var i = 0; i < n; i++) c.delete(ks[i]); }).catch(function () {}); }, 5000);
}
self.addEventListener('fetch', function (e) {
  var req = e.request; if (req.method !== 'GET') return;
  var u; try { u = new URL(req.url); } catch (x) { return; }
  var k = mapKind(u); if (!k) return;
  e.respondWith(caches.open(MAP_CACHE).then(function (c) {
    return c.match(req, { ignoreVary: true }).then(function (hit) {
      function net() { return fetch(req).then(function (r) { if (r && (r.ok || (k === 'lib' && r.type === 'opaque'))) { c.put(req, r.clone()).catch(function () {}); mapTrimSoon(c); } return r; }); }
      if (hit) { if (k === 'style') e.waitUntil(net().catch(function () {})); return hit; }   /* 저장본이 있으면 조각 · 프로그램은 인터넷을 안 씀 */
      return net();
    });
  }).catch(function () { return fetch(req); }));
});
