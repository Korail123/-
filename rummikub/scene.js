/* RMB-CASINO-001 · 3D 카지노 원탁 + 직접 만든 캐릭터 (three.js r128, 외부 모델·이미지 없음)
   - 게임 규칙과 무관한 연출만 담당한다. 손패 숫자·색은 이 파일에 들어오지 않는다(상대는 장수만).
   - 캐릭터 8종은 기본 도형(구·원뿔·원기둥)으로 만든 자체 제작 에셋이다. */
(function (root) {
  'use strict';
  var THREE = root.THREE;

  var CHARS = [
    { key: 'cat',     name: '냥이',   fur: '#f4b46a', belly: '#fff1dc', vest: '#7a1f2b', ear: 'cat',    inner: '#ff9fb0' },
    { key: 'rabbit',  name: '토순',   fur: '#f3eef2', belly: '#ffffff', vest: '#1f3a7a', ear: 'rabbit', inner: '#ffb3c4' },
    { key: 'bear',    name: '곰이',   fur: '#9a6a43', belly: '#e9cfae', vest: '#0f5a47', ear: 'bear',   inner: '#e9cfae' },
    { key: 'fox',     name: '여우비', fur: '#ef7d35', belly: '#fff6ec', vest: '#2b2b5c', ear: 'fox',    inner: '#3a2418' },
    { key: 'penguin', name: '펭',     fur: '#2f3446', belly: '#ffffff', vest: '#a51d2d', ear: 'none',   inner: '#ffb547', beak: true },
    { key: 'frog',    name: '개굴',   fur: '#7cc95b', belly: '#e9f8c7', vest: '#5b2a86', ear: 'frog',   inner: '#ffffff' },
    { key: 'chick',   name: '삐약',   fur: '#ffd84a', belly: '#fff3b0', vest: '#1d6f8a', ear: 'tuft',   inner: '#ffb547', beak: true },
    { key: 'panda',   name: '판다',   fur: '#fbfbfb', belly: '#ffffff', vest: '#8a6a1d', ear: 'panda',  inner: '#222222' }
  ];

  function mat(c, o) { return new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.55, metalness: 0.0 }, o || {})); }

  /* ---------- 캐릭터 ---------- */
  function makeChar(idx, q) {
    var d = CHARS[idx % CHARS.length], seg = q.low ? 14 : 24, g = new THREE.Group(), parts = {};
    var fur = mat(d.fur), belly = mat(d.belly), vest = mat(d.vest, { roughness: 0.4 }), black = mat('#141418', { roughness: 0.3 }),
        white = mat('#ffffff', { emissive: '#ffffff', emissiveIntensity: 0.6 }), pink = mat('#ff8fa6', { transparent: true, opacity: 0.75 }),
        gold = mat('#e2b553', { metalness: 0.8, roughness: 0.25 }), inner = mat(d.inner);
    function sph(r, m, x, y, z, sx, sy, sz, parent) {
      var o = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.round(seg * 0.75)), m);
      o.position.set(x, y, z); o.scale.set(sx || 1, sy || 1, sz || 1); o.castShadow = !q.low; (parent || g).add(o); return o;
    }
    function cone(r, h, m, x, y, z, rz, parent) {
      var o = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), m); o.position.set(x, y, z); o.rotation.z = rz || 0; o.castShadow = !q.low; (parent || g).add(o); return o;
    }
    /* 몸통(조끼) + 배 */
    var body = new THREE.Group(); g.add(body); parts.body = body;
    sph(0.5, vest, 0, 0.5, 0, 1, 1.05, 0.92, body);
    sph(0.36, belly, 0, 0.5, 0.2, 1, 1.1, 0.6, body);
    /* 나비넥타이(카지노 딜러) */
    cone(0.09, 0.2, gold, -0.1, 0.9, 0.36, Math.PI / 2, body); cone(0.09, 0.2, gold, 0.1, 0.9, 0.36, -Math.PI / 2, body); sph(0.05, gold, 0, 0.9, 0.38, 1, 1, 1, body);
    /* 팔(손) */
    function arm(side) {
      var piv = new THREE.Group(); piv.position.set(0.42 * side, 0.68, 0.05); body.add(piv);
      var a = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.36, seg), fur); a.position.set(0, -0.16, 0.06); a.rotation.x = 0.5; piv.add(a);
      sph(0.12, fur, 0, -0.32, 0.18, 1, 1, 1, piv);
      return piv;
    }
    parts.armL = arm(-1); parts.armR = arm(1);
    /* 머리 */
    var head = new THREE.Group(); head.position.set(0, 1.18, 0); body.add(head); parts.head = head;
    sph(0.6, fur, 0, 0, 0, 1.08, 0.95, 1, head);
    sph(0.3, belly, 0, -0.14, 0.38, 1.25, 0.8, 0.7, head);   // 주둥이 쪽 밝은 털
    var eyes = new THREE.Group(); head.add(eyes); parts.eyes = eyes;
    if (d.ear !== 'frog') {
      [-1, 1].forEach(function (s) {
        if (d.key === 'panda') sph(0.14, black, 0.2 * s, 0.06, 0.48, 1, 1.25, 0.6, head).rotation.z = 0.5 * s;
        sph(0.085, black, 0.2 * s, 0.06, 0.55, 1, 1.15, 0.8, eyes);
        sph(0.03, white, 0.2 * s + 0.03, 0.1, 0.62, 1, 1, 1, eyes);
      });
    }
    [-1, 1].forEach(function (s) { sph(0.09, pink, 0.34 * s, -0.12, 0.46, 1, 0.6, 0.4, head); });
    if (d.beak) { var bk = cone(0.1, 0.2, mat(d.inner), 0, -0.08, 0.62, 0, head); bk.rotation.x = Math.PI / 2; }
    else {
      var smile = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.016, 6, 14, Math.PI), black);
      smile.position.set(0, -0.12, 0.6); smile.rotation.z = Math.PI; head.add(smile);
      sph(0.045, mat('#3a2020'), 0, -0.02, 0.62, 1.3, 0.9, 0.8, head);   // 코
    }
    /* 귀 */
    if (d.ear === 'cat' || d.ear === 'fox') {
      [-1, 1].forEach(function (s) {
        cone(0.2, 0.34, fur, 0.33 * s, 0.5, 0, -0.35 * s, head);
        cone(0.11, 0.2, inner, 0.33 * s, 0.48, 0.06, -0.35 * s, head);
      });
    } else if (d.ear === 'rabbit') {
      [-1, 1].forEach(function (s) {
        var e = new THREE.Group(); e.position.set(0.2 * s, 0.45, 0); e.rotation.z = -0.15 * s; head.add(e); parts['ear' + s] = e;
        sph(0.13, fur, 0, 0.38, 0, 1, 3.2, 0.7, e); sph(0.07, inner, 0, 0.38, 0.05, 1, 3.4, 0.5, e);
      });
    } else if (d.ear === 'bear' || d.ear === 'panda') {
      [-1, 1].forEach(function (s) { sph(0.18, d.ear === 'panda' ? black : fur, 0.42 * s, 0.42, 0, 1, 1, 0.7, head); if (d.ear === 'bear') sph(0.09, inner, 0.42 * s, 0.42, 0.08, 1, 1, 0.5, head); });
    } else if (d.ear === 'frog') {
      [-1, 1].forEach(function (s) {
        sph(0.2, fur, 0.26 * s, 0.42, 0.18, 1, 1, 1, eyes); sph(0.13, white, 0.26 * s, 0.45, 0.31, 1, 1, 0.8, eyes); sph(0.07, black, 0.26 * s, 0.45, 0.4, 1, 1.2, 0.7, eyes);
      });
    } else if (d.ear === 'tuft') {
      [-0.12, 0, 0.12].forEach(function (x, i) { cone(0.06, 0.24, fur, x, 0.62, 0, -x * 2.5, head); });
    }
    if (d.key === 'fox') sph(0.1, mat('#fff6ec'), 0, -0.2, 0.55, 1.6, 0.7, 0.6, head);
    /* 의자 */
    var chair = new THREE.Group(); g.add(chair);
    var velvet = mat('#5a0f1c', { roughness: 0.8 }), wood = mat('#3b2414', { roughness: 0.6 });
    var seat = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.16, seg), velvet); seat.position.y = -0.02; chair.add(seat);
    var back = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.0, 0.14), velvet); back.position.set(0, 0.55, -0.6); chair.add(back);
    var rim = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.035, 6, seg), gold); rim.rotation.x = Math.PI / 2; rim.position.y = 0.06; chair.add(rim);
    var leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.12, 0.6, 8), wood); leg.position.y = -0.4; chair.add(leg);
    /* 차례 표시 고리(바닥) */
    var ring = new THREE.Mesh(new THREE.RingGeometry(0.78, 0.92, 40), new THREE.MeshBasicMaterial({ color: '#ffd36b', transparent: true, opacity: 0, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = -0.68; g.add(ring); parts.ring = ring;
    g.userData = { parts: parts, def: d, state: 'idle', t0: 0, blink: 2 + Math.random() * 3, phase: Math.random() * 6 };
    return g;
  }

  /* ---------- 장면 ---------- */
  function create(canvas, opts) {
    opts = opts || {};
    var q = { low: !!opts.low, still: !!opts.still };
    var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: !q.low, alpha: false, powerPreference: q.low ? 'low-power' : 'default' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.low ? 1 : 2));
    renderer.shadowMap.enabled = !q.low; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    var scene = new THREE.Scene();
    scene.background = new THREE.Color('#070b1a'); scene.fog = new THREE.Fog('#070b1a', 9, 20);
    var camera = new THREE.PerspectiveCamera(40, 1, 0.1, 60);

    /* 조명 */
    scene.add(new THREE.HemisphereLight('#4a5fa8', '#120a06', 0.55));
    var spot = new THREE.SpotLight('#ffe2b0', 1.6, 18, Math.PI / 5.2, 0.45, 1.2);
    spot.position.set(0, 7.5, 0.6); spot.target.position.set(0, 0, 0); spot.castShadow = !q.low;
    spot.shadow.mapSize.set(1024, 1024); spot.shadow.bias = -0.0008; scene.add(spot, spot.target);
    var fill = new THREE.PointLight('#ffb36b', 0.6, 12); fill.position.set(0, 2.6, 4.5); scene.add(fill);
    var rimL = new THREE.PointLight('#5f7dff', 0.5, 14); rimL.position.set(-5, 3, -4); scene.add(rimL);

    /* 바닥 카펫(직접 그린 무늬) */
    function carpetTex() {
      var c = document.createElement('canvas'); c.width = c.height = 256; var x = c.getContext('2d');
      x.fillStyle = '#1a0f2a'; x.fillRect(0, 0, 256, 256);
      x.strokeStyle = 'rgba(214,170,90,.22)'; x.lineWidth = 2;
      for (var i = 0; i < 256; i += 64) for (var j = 0; j < 256; j += 64) { x.beginPath(); x.moveTo(i + 32, j); x.lineTo(i + 64, j + 32); x.lineTo(i + 32, j + 64); x.lineTo(i, j + 32); x.closePath(); x.stroke(); }
      var t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(10, 10); t.encoding = THREE.sRGBEncoding; return t;
    }
    var floor = new THREE.Mesh(new THREE.CircleGeometry(16, 48), new THREE.MeshStandardMaterial({ map: carpetTex(), roughness: 0.95 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -1.08; floor.receiveShadow = !q.low; scene.add(floor);

    /* 원탁 */
    var table = new THREE.Group(); scene.add(table);
    var seg = q.low ? 40 : 72;
    var felt = new THREE.Mesh(new THREE.CylinderGeometry(2.25, 2.25, 0.16, seg), mat('#0f4a3c', { roughness: 0.92 }));
    felt.receiveShadow = !q.low; table.add(felt);
    var wood = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.16, 14, seg), mat('#4a2412', { roughness: 0.45 }));
    wood.rotation.x = Math.PI / 2; wood.position.y = 0.06; wood.castShadow = !q.low; table.add(wood);
    var trim = new THREE.Mesh(new THREE.TorusGeometry(2.08, 0.025, 8, seg), mat('#e2b553', { metalness: 0.85, roughness: 0.25 }));
    trim.rotation.x = Math.PI / 2; trim.position.y = 0.09; table.add(trim);
    var ped = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.9, 1.0, 24), mat('#2a160b')); ped.position.y = -0.58; table.add(ped);
    /* 가운데 문양 */
    var em = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.6, 48), new THREE.MeshBasicMaterial({ color: '#e2b553', transparent: true, opacity: 0.55 }));
    em.rotation.x = -Math.PI / 2; em.position.y = 0.085; table.add(em);
    /* 칩 더미(장식) */
    var chipCols = ['#b3182d', '#1f3a7a', '#e2b553', '#f2f2f2'];
    for (var ci = 0; ci < 4; ci++) {
      var ang = ci * Math.PI / 2 + Math.PI / 4, n = 3 + ci;
      for (var k = 0; k < n; k++) {
        var chip = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.035, 18), mat(chipCols[ci], { roughness: 0.4 }));
        chip.position.set(Math.cos(ang) * 1.55, 0.1 + k * 0.037, Math.sin(ang) * 1.55); chip.castShadow = !q.low; table.add(chip);
      }
    }
    /* 타일 풀(가운데 상자) — 남은 장수에 따라 높이 */
    var poolBox = new THREE.Group(); poolBox.position.set(0, 0.08, 0); table.add(poolBox);
    var poolTiles = new THREE.InstancedMesh(new THREE.BoxGeometry(0.13, 0.04, 0.18), mat('#f5ecd6', { roughness: 0.35 }), 106);
    poolTiles.castShadow = !q.low; poolBox.add(poolTiles);
    /* 테이블에 내려놓은 조합(작은 타일, 색 점만 — 숫자는 아래 보드에 크게) */
    var tableTiles = new THREE.InstancedMesh(new THREE.BoxGeometry(0.11, 0.03, 0.15), mat('#fbf3df', { roughness: 0.35 }), 106);
    tableTiles.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(106 * 3), 3);
    tableTiles.castShadow = !q.low; table.add(tableTiles);
    /* 각자 앞 거치대(뒷면만, 장수 표시) */
    var backs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.15, 0.03), mat('#d8c7a0', { roughness: 0.5 }), 4 * 40);
    backs.castShadow = !q.low; table.add(backs);

    /* 반짝이(배경) */
    var bokeh;
    if (!q.low) {
      var pg = new THREE.BufferGeometry(), pts = [];
      for (var b = 0; b < 70; b++) { var a = Math.random() * Math.PI * 2, r = 9 + Math.random() * 6; pts.push(Math.cos(a) * r, 0.5 + Math.random() * 5, Math.sin(a) * r); }
      pg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      bokeh = new THREE.Points(pg, new THREE.PointsMaterial({ color: '#ffcf7a', size: 0.14, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
      scene.add(bokeh);
    }
    /* 위 샹들리에(간단한 고리 + 전구) */
    var lamp = new THREE.Group(); lamp.position.set(0, 4.6, 0); scene.add(lamp);
    var lr = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.04, 8, 40), mat('#e2b553', { metalness: 0.9, roughness: 0.2 })); lr.rotation.x = Math.PI / 2; lamp.add(lr);
    for (var li = 0; li < 8; li++) { var bulb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffe8b0' })); bulb.position.set(Math.cos(li * Math.PI / 4) * 0.9, -0.08, Math.sin(li * Math.PI / 4) * 0.9); lamp.add(bulb); }

    /* 좌석 */
    var seats = [];   // { seat, char, group, angle }
    var R = 3.0;
    function layout(list, mySeat) {
      seats.forEach(function (s) { scene.remove(s.group); });
      seats = [];
      var n = list.length, myIdx = Math.max(0, list.findIndex(function (p) { return p.seat === mySeat; }));
      list.forEach(function (p, i) {
        /* 나는 앞(카메라 쪽), 상대는 맞은편 반원에 고르게 → 모두 얼굴이 보이게 */
        var rel = (i - myIdx + n) % n, spread = n === 3 ? 1.15 : 1.0;
        var ang = rel === 0 ? Math.PI / 2 : -Math.PI / 2 + (rel - 1 - (n - 2) / 2) * spread;
        var c = makeChar(p.ch || 0, q); var x = Math.cos(ang) * R, z = Math.sin(ang) * R;
        c.position.set(x, -0.38, z); c.lookAt(0, -0.38, 0);
        scene.add(c); seats.push({ seat: p.seat, group: c, angle: ang, me: p.seat === mySeat });
      });
    }
    function find(seat) { for (var i = 0; i < seats.length; i++) if (seats[i].seat === seat) return seats[i]; return null; }
    function setState(seat, st) { var s = find(seat); if (s && s.group.userData.state !== st) { s.group.userData.state = st; s.group.userData.t0 = clock; } }
    function setTurn(seat) { seats.forEach(function (s) { s.group.userData.turn = s.seat === seat; }); }

    var dummy = new THREE.Object3D(), col = new THREE.Color();
    var TCOL = ['#d6263b', '#1f6fe0', '#e08a00', '#1b1b1f'];
    function setPool(n) {
      for (var i = 0; i < 106; i++) {
        if (i < n) { var layer = Math.floor(i / 12), k = i % 12; dummy.position.set(((k % 4) - 1.5) * 0.14, 0.03 + layer * 0.042, (Math.floor(k / 4) - 1) * 0.19); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); }
        else { dummy.scale.set(0, 0, 0); }
        dummy.updateMatrix(); poolTiles.setMatrixAt(i, dummy.matrix);
      }
      poolTiles.instanceMatrix.needsUpdate = true;
    }
    /* sets: [[{color:0..3|-1}…]…] — 숫자는 넘기지 않음 */
    function setTable(sets) {
      var i = 0, rows = [], row = [], w = 0, maxW = 2.6;
      sets.forEach(function (s) { var sw = s.length * 0.12 + 0.1; if (w + sw > maxW && row.length) { rows.push(row); row = []; w = 0; } row.push(s); w += sw; });
      if (row.length) rows.push(row);
      var startZ = -((rows.length - 1) * 0.24) / 2 - 0.05;
      rows.forEach(function (r, ri) {
        var tw = r.reduce(function (a, s) { return a + s.length * 0.12 + 0.1; }, -0.1), x = -tw / 2;
        r.forEach(function (s) {
          s.forEach(function (c) {
            if (i >= 106) return;
            var z = startZ + ri * 0.24; if (Math.abs(z) < 0.32 && Math.abs(x) < 0.4) z += z < 0 ? -0.4 : 0.4;   // 가운데 풀 피하기
            dummy.position.set(x + 0.055, 0.1, z); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
            tableTiles.setMatrixAt(i, dummy.matrix);
            col.set(c < 0 ? '#ffd36b' : TCOL[c]).lerp(new THREE.Color('#fbf3df'), 0.55); tableTiles.setColorAt(i, col); i++; x += 0.12;
          });
          x += 0.1;
        });
      });
      for (; i < 106; i++) { dummy.scale.set(0, 0, 0); dummy.updateMatrix(); tableTiles.setMatrixAt(i, dummy.matrix); }
      tableTiles.instanceMatrix.needsUpdate = true; if (tableTiles.instanceColor) tableTiles.instanceColor.needsUpdate = true;
    }
    /* 각자 앞 거치대에 장수만큼 뒷면 */
    function setCounts(map) {
      var i = 0;
      seats.forEach(function (s, si) {
        var n = Math.min(40, map[s.seat] || 0), ang = s.angle, cx = Math.cos(ang) * 1.85, cz = Math.sin(ang) * 1.85;
        var tx = -Math.sin(ang), tz = Math.cos(ang);
        for (var k = 0; k < n; k++) {
          var row = Math.floor(k / 20), kk = k % 20, off = (kk - (Math.min(n - row * 20, 20) - 1) / 2) * 0.105;
          dummy.position.set(cx + tx * off + Math.cos(ang) * row * 0.06, 0.16 + row * 0.02, cz + tz * off + Math.sin(ang) * row * 0.06);
          dummy.rotation.set(0, -ang + Math.PI / 2, 0); dummy.rotateX(-0.25); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); backs.setMatrixAt(i++, dummy.matrix);
        }
      });
      for (; i < 160; i++) { dummy.scale.set(0, 0, 0); dummy.updateMatrix(); backs.setMatrixAt(i, dummy.matrix); }
      backs.instanceMatrix.needsUpdate = true;
    }

    /* 카메라: 내 자리 뒤 위에서 원탁 전체 */
    var camMode = 'game';
    function resize() {
      var w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
      renderer.setSize(w, h, false); camera.aspect = w / h;
      var wide = w / h > 1.25;
      if (camMode === 'lobby') { camera.fov = 34; camera.position.set(0, 1.8, 6.6); camera.lookAt(0, 0.3, 2.2); }
      else if (wide) { camera.fov = 36; camera.position.set(0, 5.4, 6.6); camera.lookAt(0, -0.1, 0); }
      else { camera.fov = 50; camera.position.set(0, 6.3, 8.4); camera.lookAt(0, 0.35, -0.9); }
      camera.updateProjectionMatrix(); dirty = true;
    }
    function setCamera(m) { camMode = m; resize(); }

    /* 애니메이션 */
    var clock = 0, last = 0, raf = 0, dirty = true, running = false, fpsCap = q.low ? 30 : 60, acc = 0;
    function animChar(c, dt) {
      var u = c.userData, p = u.parts, t = clock + u.phase, st = u.state, e = clock - u.t0;
      var still = q.still;
      var bob = still ? 0 : Math.sin(t * 2.2) * 0.025, tilt = 0, armL = 0, armR = 0, lean = 0, jump = 0, headY = 0, headX = 0;
      if (st === 'think') { tilt = still ? 0.2 : 0.22 + Math.sin(t * 1.5) * 0.06; armR = -1.9; headX = -0.08; }
      else if (st === 'place') { var k = Math.min(1, e / 0.35), back = e > 0.7 ? Math.max(0, 1 - (e - 0.7) / 0.4) : 1; lean = 0.35 * k * back; armR = -1.3 * k * back; armL = -1.3 * k * back; if (e > 1.2) u.state = 'idle'; }
      else if (st === 'draw') { var k2 = Math.min(1, e / 0.3), b2 = e > 0.6 ? Math.max(0, 1 - (e - 0.6) / 0.4) : 1; armR = -1.5 * k2 * b2; lean = 0.18 * k2 * b2; if (e > 1.1) u.state = 'idle'; }
      else if (st === 'win') { jump = still ? 0 : Math.abs(Math.sin(t * 5)) * 0.35; armL = armR = -2.7; headY = still ? 0 : Math.sin(t * 3) * 0.3; }
      else if (st === 'lose') { headX = 0.35; lean = 0.12; armL = armR = 0.25; bob *= 0.3; }
      else if (st === 'cheer') { armR = -2.6 + (still ? 0 : Math.sin(t * 8) * 0.3); jump = still ? 0 : Math.abs(Math.sin(t * 4)) * 0.12; if (e > 1.6) u.state = 'idle'; }
      if (u.turn && st === 'idle' && !still) { bob += Math.sin(t * 4) * 0.015; }
      p.body.position.y = bob + jump; p.body.rotation.x = lean;
      p.head.rotation.z = tilt; p.head.rotation.y = headY; p.head.rotation.x = headX;
      p.armL.rotation.x = armL; p.armR.rotation.x = armR;
      /* 눈 깜빡임 */
      u.blink -= dt; var sy = 1;
      if (u.blink < 0) { sy = Math.max(0.1, 1 - Math.abs(u.blink) * 12); if (u.blink < -0.16) u.blink = 2 + Math.random() * 3.5; }
      p.eyes.scale.y = st === 'lose' ? 0.5 : sy;
      if (p['ear-1'] && !still) { p['ear-1'].rotation.z = 0.15 + Math.sin(t * 2) * 0.06; p['ear1'].rotation.z = -0.15 - Math.sin(t * 2 + 1) * 0.06; }
      var ringOp = u.turn ? 0.55 + (still ? 0 : Math.sin(clock * 4) * 0.25) : 0;
      p.ring.material.opacity += (ringOp - p.ring.material.opacity) * Math.min(1, dt * 8);
    }
    function frame(ts) {
      raf = requestAnimationFrame(frame);
      var now = ts / 1000, dt = Math.min(0.1, last ? now - last : 0.016);
      acc += dt; if (acc < 1 / fpsCap - 0.002) return;
      dt = acc; acc = 0; last = now; clock += dt;
      seats.forEach(function (s) { animChar(s.group, dt); });
      if (bokeh && !q.still) bokeh.material.opacity = 0.4 + Math.sin(clock * 0.8) * 0.15;
      if (!q.still) lamp.rotation.y += dt * 0.05;
      renderer.render(scene, camera);
      if (opts.onFrame) opts.onFrame();
    }
    function start() { if (running) return; running = true; last = 0; raf = requestAnimationFrame(frame); }
    function stop() { running = false; cancelAnimationFrame(raf); }
    document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); else start(); });

    /* 화면 좌표(이름표 위치) */
    var v3 = new THREE.Vector3();
    function screenPos(seat) {
      var s = find(seat); if (!s) return null;
      s.group.updateMatrixWorld(); v3.set(0, 0.5, 0.95); s.group.localToWorld(v3); v3.project(camera);   // 캐릭터 앞 테이블 가장자리(얼굴을 가리지 않게)
      return { x: (v3.x + 1) / 2 * canvas.clientWidth, y: (1 - v3.y) / 2 * canvas.clientHeight, visible: v3.z < 1 };
    }
    window.addEventListener('resize', resize);
    resize(); setPool(0); setTable([]); setCounts({});
    return {
      layout: layout, setState: setState, setTurn: setTurn, setPool: setPool, setTable: setTable, setCounts: setCounts,
      setCamera: setCamera, resize: resize, start: start, stop: stop, screenPos: screenPos,
      setStill: function (v) { q.still = !!v; },
      dispose: function () { stop(); renderer.dispose(); }
    };
  }

  /* 캐릭터 미리보기 그림(대기실·결과 화면). 렌더러 하나로 8장을 그리고 바로 정리 */
  function portraits(size) {
    var cv = document.createElement('canvas'); cv.width = cv.height = size || 160;
    var out = [];
    try {
      var rr = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, preserveDrawingBuffer: true }); rr.outputEncoding = THREE.sRGBEncoding;
      var cam = new THREE.PerspectiveCamera(30, 1, 0.1, 20); cam.position.set(0, 1.5, 3.7); cam.lookAt(0, 1.32, 0);
      for (var i = 0; i < CHARS.length; i++) {
        var sc = new THREE.Scene(); sc.add(new THREE.HemisphereLight('#ffffff', '#443322', 1.05));
        var dl = new THREE.DirectionalLight('#fff3dd', 0.75); dl.position.set(2, 3, 4); sc.add(dl);
        var c = makeChar(i, { low: false }); c.children[1].visible = false; c.rotation.y = -0.25; sc.add(c);
        rr.clear(); rr.render(sc, cam); out.push(cv.toDataURL('image/png'));
        sc.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
      }
      rr.dispose(); try { rr.forceContextLoss(); } catch (e) { }
    } catch (e) { }
    return out;
  }
  root.RmbScene = { create: create, CHARS: CHARS, portraits: portraits };
})(this);
