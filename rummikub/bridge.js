/* 철도비서 앱 안(같은 출처 iframe)에서 열렸을 때만: 앱의 서버 주소·로그인 정보를 넘겨받는다(라이어게임과 같은 방식).
   직접 열거나 다른 출처면 아무것도 넘겨받지 않는다(혼자 하기만 가능). 토큰은 저장하지 않고 요청할 때마다 앱에서 읽는다. */
(function () {
  try {
    var P = window.parent;
    if (!P || P === window || P.location.origin !== location.origin) return;
    window.RMB_CLOSE = function () { try { if (typeof P.closeRummikubGame === 'function') P.closeRummikubGame(); } catch (e) { } };
    window.RMB_USER = function () { try { var u = P.getCurrentUser() || {}; return { name: String(u.name || ''), loggedIn: !!(u.employeeId && u.employeeId !== 'guest' && u.token) }; } catch (e) { return { name: '', loggedIn: false }; } };
    if (typeof P.getCurrentUser !== 'function' || typeof P.SUPABASE_URL !== 'string' || typeof P.SUPABASE_KEY !== 'string') return;
    if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(P.SUPABASE_URL)) return;
    window.RMB_NET = { url: P.SUPABASE_URL, anonKey: P.SUPABASE_KEY };
    window.RMB_AUTH = function () { try { var u = P.getCurrentUser() || {}; return u.employeeId && u.employeeId !== 'guest' && u.token ? { employeeId: String(u.employeeId), token: String(u.token) } : null; } catch (e) { return null; } };
  } catch (e) { }
})();
