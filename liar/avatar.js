/* LIAR : THE LAST WORD — 캐릭터 외형 시스템(C1~C4).
   외형 값(look) 하나로 대기실·테이블·결과·캐릭터 만들기 화면이 모두 같은 모습을 그린다.
   자산: Quaternius Universal Base Characters / Animation Library (CC0). 옷·소품은 코드로 만든다. */
(function () {
  const V = THREE.Vector3, Q = THREE.Quaternion;
  const HAIRS = ['simpleparted', 'long', 'buns', 'buzzed', 'buzzedfemale', 'none'];
  const TOPS = ['jacket', 'shirt', 'turtle', 'vest', 'short'];
  const BOTTOMS = ['long', 'shorts'];
  const SHOES = ['dress', 'boots', 'sneakers'];
  const HATS = ['none', 'cap', 'fedora', 'cowboy'];
  const SKIN = [[1.32, 1.22, 1.12], [1.18, 1.08, .98], [1.04, 1, .96], [.9, .82, .76], [.72, .62, .56], [.52, .44, .4]];
  const FACE = [[.94, 1, .97], [1, 1, 1], [1.06, .98, 1.03]];
  const EYE = [0x5a3a22, 0x2b2b2b, 0x3f6e8c, 0x4b7a46];
  const LIM = { skin: 5, face: 2, eye: 3, glasses: 2 };
  const hex = s => /^#[0-9a-f]{6}$/i.test(s) ? s : null;

  /* 외형 값 정리: 서버로 보낼 때도 같은 규칙으로 검사한다(허용 목록 밖은 기본값). */
  function clean(L) {
    L = L || {};
    const d = defaults(L.body === 'f' ? 'f' : 'm');
    const pick = (v, list, def) => list.includes(v) ? v : def;
    const int = (v, max, def) => Number.isInteger(v) && v >= 0 && v <= max ? v : def;
    return {
      v: 1, body: d.body,
      skin: int(L.skin, LIM.skin, d.skin), face: int(L.face, LIM.face, d.face), eye: int(L.eye, LIM.eye, d.eye),
      hair: pick(L.hair, HAIRS, d.hair), beard: d.body === 'm' && L.beard === true, hairColor: hex(L.hairColor) || d.hairColor,
      top: pick(L.top, TOPS, d.top), topColor: hex(L.topColor) || d.topColor, innerColor: hex(L.innerColor) || d.innerColor,
      bottom: pick(L.bottom, BOTTOMS, d.bottom), bottomColor: hex(L.bottomColor) || d.bottomColor,
      shoes: pick(L.shoes, SHOES, d.shoes), shoeColor: hex(L.shoeColor) || d.shoeColor,
      hat: pick(L.hat, HATS, 'none'), hatColor: hex(L.hatColor) || '#3a2a1c',
      glasses: int(L.glasses, LIM.glasses, 0), tie: L.tie === true, tieColor: hex(L.tieColor) || '#7a1622',
      bandana: L.bandana === true, bandanaColor: hex(L.bandanaColor) || '#8a1c1c'
    };
  }
  function defaults(body) {
    return body === 'f'
      ? { body: 'f', skin: 1, face: 0, eye: 0, hair: 'long', hairColor: '#3a2418', top: 'jacket', topColor: '#5a1a26', innerColor: '#f1e6d8', bottom: 'long', bottomColor: '#1a1416', shoes: 'dress', shoeColor: '#140f0f' }
      : { body: 'm', skin: 2, face: 1, eye: 0, hair: 'simpleparted', hairColor: '#2b1d14', top: 'jacket', topColor: '#1f2a44', innerColor: '#eeeeee', bottom: 'long', bottomColor: '#17171c', shoes: 'dress', shoeColor: '#0f0c0c' };
  }
  const PRESETS = {
    '서부': { top: 'vest', topColor: '#5b3a22', innerColor: '#d9cdb4', bottom: 'long', bottomColor: '#2f4a6b', shoes: 'boots', shoeColor: '#4a2c18', hat: 'cowboy', hatColor: '#6b4a2b', bandana: true, bandanaColor: '#8a1c1c', tie: false, glasses: 0 },
    '정장': { top: 'jacket', topColor: '#1c1c22', innerColor: '#f2f2f2', bottom: 'long', bottomColor: '#1a1a1f', shoes: 'dress', shoeColor: '#0e0b0b', hat: 'none', tie: true, tieColor: '#7a1622', bandana: false },
    '탐정': { top: 'turtle', topColor: '#2a2420', bottom: 'long', bottomColor: '#3b3229', shoes: 'dress', shoeColor: '#2a1a10', hat: 'fedora', hatColor: '#4a3c2c', bandana: false, tie: false },
    '캐주얼': { top: 'short', topColor: '#3d6b8c', innerColor: '#eeeeee', bottom: 'shorts', bottomColor: '#c8b48a', shoes: 'sneakers', shoeColor: '#e8e8e8', hat: 'cap', hatColor: '#24324a', tie: false, bandana: false, glasses: 0 }
  };
  const PAL = ['#141010', '#2b1d14', '#3a2418', '#6b4423', '#8a5a2b', '#b08a52', '#d9c08a', '#8a8580', '#e6e2dc', '#7a1c1c', '#1f2a44', '#24382c', '#5a1a26', '#2e2e33', '#4a3322', '#3d6b8c', '#c8b48a', '#f1e6d8'];
  function randomLook(seed, fixedBody) {
    const r = (() => { let s = seed || Math.floor(Math.random() * 1e9); return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
    const p = a => a[Math.floor(r() * a.length)];
    const body = fixedBody || (r() < .5 ? 'm' : 'f');
    const L = Object.assign(defaults(body), r() < .45 ? PRESETS[p(Object.keys(PRESETS))] : {});
    L.skin = Math.floor(r() * 6); L.face = Math.floor(r() * 3); L.eye = Math.floor(r() * 4);
    L.hair = body === 'f' ? p(['long', 'buns', 'buzzedfemale', 'simpleparted']) : p(['simpleparted', 'buzzed', 'simpleparted', 'buzzed', 'long']);
    L.beard = body === 'm' && r() < .3; L.hairColor = p(PAL.slice(0, 9));
    if (!PRESETS[L.top]) { L.topColor = p(PAL.slice(9)); }
    L.glasses = r() < .25 ? 1 + Math.floor(r() * 2) : 0;
    return clean(L);
  }

  /* ---------- 몸 정점 분류(몸 종류마다 한 번) ---------- */
  const BASE = new WeakMap();
  const norm = a => { const k = a.array; return a.normalized ? (k instanceof Int16Array ? 32767 : k instanceof Uint16Array ? 65535 : k instanceof Int8Array ? 127 : k instanceof Uint8Array ? 255 : 1) : 1; };
  function base(mesh) {
    const g = mesh.geometry; if (BASE.has(g)) return BASE.get(g);
    const P = g.attributes.position, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight, n = P.count;
    const names = mesh.skeleton.bones.map(b => b.name);
    const cls = new Uint8Array(n); // 0 head 1 neck 2 torso 3 uarm 4 larm 5 hand 6 hip 7 thigh 8 calf 9 foot
    const map = nm => nm === 'Head' ? 0 : nm === 'neck_01' ? 1 : /spine|clavicle/.test(nm) ? 2 : /upperarm/.test(nm) ? 3 : /lowerarm/.test(nm) ? 4
      : /hand|index|middle|pinky|ring|thumb/.test(nm) ? 5 : /pelvis|root/.test(nm) ? 6 : /thigh/.test(nm) ? 7 : /calf/.test(nm) ? 8 : /foot|ball/.test(nm) ? 9 : 2;
    const acc = {}, add = (k, x, y, z) => { const a = acc[k] || (acc[k] = [0, 0, 0, 0]); a[0] += x; a[1] += y; a[2] += z; a[3]++; };
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      let bw = -1, bj = 0;
      for (const c of ['X', 'Y', 'Z', 'W']) { const w = SW['get' + c](i); if (w > bw) { bw = w; bj = SI['get' + c](i); } }
      const nm = names[bj] || ''; cls[i] = map(nm);
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i); pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      add(cls[i] === 9 && /ball/.test(nm) ? 'ball' : cls[i], x, y, z);
      if (nm === 'spine_03') add('sp3', x, y, z);
    }
    const av = k => { const a = acc[k]; return a ? new V(a[0] / a[3], a[1] / a[3], a[2] / a[3]) : new V(); };
    const up = av(0).sub(av(9)); const H = up.length(); up.normalize();
    const fw = av('ball').sub(av(9)); fw.addScaledVector(up, -fw.dot(up)).normalize();
    const lat = new V().crossVectors(up, fw).normalize();
    const neck = av(1), sp3 = av('sp3');
    const h = new Float32Array(n), l = new Float32Array(n), f = new Float32Array(n), t = new Float32Array(n);
    const rng = { 3: [1e9, -1e9], 8: [1e9, -1e9] }, tmp = new V();
    for (let i = 0; i < n; i++) {
      tmp.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      const rel = tmp.clone().sub(neck);
      h[i] = rel.dot(up) / H; l[i] = Math.abs(rel.dot(lat)) / H; f[i] = tmp.clone().sub(sp3).dot(fw);
      if (cls[i] === 3) { rng[3][0] = Math.min(rng[3][0], l[i]); rng[3][1] = Math.max(rng[3][1], l[i]); }
      if (cls[i] === 8) { const u = tmp.dot(up) / H; t[i] = u; rng[8][0] = Math.min(rng[8][0], u); rng[8][1] = Math.max(rng[8][1], u); }
    }
    for (let i = 0; i < n; i++) {
      if (cls[i] === 3) t[i] = (l[i] - rng[3][0]) / Math.max(1e-6, rng[3][1] - rng[3][0]);
      if (cls[i] === 8) t[i] = (rng[8][1] - t[i]) / Math.max(1e-6, rng[8][1] - rng[8][0]);
    }
    /* 정적 속성: 부위 원-핫(K1: 몸통·위팔·아래팔·목, K2: 엉덩이/허벅지·종아리·발·손) + 위치값(G: h,l,f,t) */
    const K1 = new Uint8Array(n * 4), K2 = new Uint8Array(n * 4), G = new Float32Array(n * 4);
    const slot = { 2: [K1, 0], 3: [K1, 1], 4: [K1, 2], 1: [K1, 3], 6: [K2, 0], 7: [K2, 0], 8: [K2, 1], 9: [K2, 2], 5: [K2, 3] };
    for (let i = 0; i < n; i++) {
      const sl = slot[cls[i]]; if (sl) sl[0][i * 4 + sl[1]] = 255;
      G[i * 4] = h[i]; G[i * 4 + 1] = l[i]; G[i * 4 + 2] = f[i] > 0 ? 1 : -1; G[i * 4 + 3] = t[i];
    }
    g.setAttribute('aK1', new THREE.BufferAttribute(K1, 4, true));
    g.setAttribute('aK2', new THREE.BufferAttribute(K2, 4, true));
    g.setAttribute('aG', new THREE.BufferAttribute(G, 4));
    let tMin = 1e9, pMax = -1e9;
    for (let i = 0; i < n; i++) { if (cls[i] === 2) tMin = Math.min(tMin, h[i]); if (cls[i] === 6) pMax = Math.max(pMax, h[i]); }
    const B = { n, cls, h, l, f, t, waist: (tMin + pMax) / 2 };
    BASE.set(g, B); return B;
  }
  function bodyMat(src) {
    const m = src.clone();
    const U = { uO: { value: new THREE.Color() }, uS: { value: new THREE.Color() }, uP: { value: new THREE.Color() }, uH: { value: new THREE.Color() },
      uSkin: { value: new V(1, 1, 1) }, uInfl: { value: .008 }, uTop: { value: 0 }, uBot: { value: 0 }, uShoe: { value: 0 }, uWaist: { value: -.3 } };
    m.userData.U = U;
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = 'attribute vec4 aK1, aK2, aG;\nvarying vec4 vK1, vK2, vG;\nuniform float uInfl, uTop;\n' + sh.vertexShader
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vK1 = aK1; vK2 = aK2; vG = aG;
          float armCloth = uTop > 3.5 ? aK1.y * (1. - step(.55, aG.w)) : (aK1.y + aK1.z);
          transformed += objectNormal * uInfl * (aK1.x + armCloth + aK2.x);`);
      sh.fragmentShader = 'uniform vec3 uO, uS, uP, uH, uSkin;\nuniform float uTop, uBot, uShoe, uWaist;\nvarying vec4 vK1, vK2, vG;\nbool is(float u, float v) { return abs(u - v) < .5; }\n' + sh.fragmentShader
        .replace('#include <map_fragment>', `#include <map_fragment>
          vec4 a = vK1, b = vK2;
          float head = 1. - (a.x + a.y + a.z + a.w + b.x + b.y + b.z + b.w);
          float mx = max(max(max(a.x, a.y), max(a.z, a.w)), max(max(b.x, b.y), max(b.z, b.w)));
          float hh = vG.x, ll = vG.y, ff = vG.z, tt = vG.w;
          float o = 0., s = 0., p = 0., sh = 0.;
          if (head < mx) {
            if (a.x >= mx || b.x >= mx) {
              float tk = smoothstep(uWaist - .003, uWaist + .003, hh);
              if (is(uTop, 1.)) s = tk; else o = tk;
              if (is(uTop, 0.) || is(uTop, 3.)) { float v = tk * step(0., ff) * step(-.17, hh) * smoothstep(-.004, .004, (hh + .17) * .42 - ll); o -= v; s += v; }
              p = 1. - tk;
            } else if (a.y >= mx) {
              if (is(uTop, 4.)) o = 1. - smoothstep(.5, .58, tt); else if (is(uTop, 1.) || is(uTop, 3.)) s = 1.; else o = 1.;
            } else if (a.z >= mx) {
              if (is(uTop, 4.)) { } else if (is(uTop, 1.) || is(uTop, 3.)) s = 1.; else o = 1.;
            } else if (a.w >= mx) {
              if (is(uTop, 2.)) o = 1. - smoothstep(0., .03, hh); else s = 1. - smoothstep(-.02, -.006, hh);
            } else if (b.y >= mx) { float bt = is(uShoe, 1.) ? smoothstep(.26, .32, tt) : 0.; sh = bt; if (is(uBot, 0.)) p = 1. - bt; }
            else if (b.z >= mx) sh = 1.;
          }
          float cw = clamp(o + s + p + sh, 0., 1.);
          vec3 cc = (uO * o + uS * s + uP * p + uH * sh) / max(o + s + p + sh, .001);
          float lum = dot(diffuseColor.rgb, vec3(.3, .59, .11));
          diffuseColor.rgb = mix(diffuseColor.rgb * uSkin, cc * (.82 + .5 * lum), cw);
          float clothK = cw;`)
        .replace('#include <normal_fragment_maps>', 'vec3 nrm0 = normal;\n#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nrm0, clothK));');
    };
    m.customProgramCacheKey = () => 'liarBody5';
    return m;
  }

  /* ---------- 소품(코드로 만든 가벼운 메시) ---------- */
  const STD = (c, o) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: .7 }, o || {}));
  function makeHat(kind, col) {
    const g = new THREE.Group(), m = STD(col, { roughness: .85, side: THREE.DoubleSide });
    if (kind === 'cap') {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), m); dome.scale.set(1, .62, 1.05); g.add(dome);
      const bill = new THREE.Mesh(new THREE.CylinderGeometry(.72, .72, .04, 20, 1, false, -Math.PI / 2.6, Math.PI / 1.3), m); bill.position.set(0, .02, .55); bill.scale.set(1, 1, .9); g.add(bill);
    } else {
      const cowboy = kind === 'cowboy', pts = [];
      const br = cowboy ? 1.75 : 1.45;
      pts.push(new THREE.Vector2(0, .95), new THREE.Vector2(.55, .93), new THREE.Vector2(.88, .85), new THREE.Vector2(.92, .55), new THREE.Vector2(.94, .12), new THREE.Vector2(.95, .02));
      if (cowboy) pts.push(new THREE.Vector2(1.3, -.02), new THREE.Vector2(1.6, .08), new THREE.Vector2(br, .22));
      else pts.push(new THREE.Vector2(1.2, 0), new THREE.Vector2(br, .05));
      const lathe = new THREE.Mesh(new THREE.LatheGeometry(pts, 28), m); lathe.position.y = .05; g.add(lathe);
      if (cowboy) lathe.scale.z = .85;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(.955, .955, .14, 28, 1, true), STD(cowboy ? 0x2a1a10 : 0x111111, { side: THREE.DoubleSide })); band.position.y = .16; g.add(band);
    }
    return g;
  }
  function makeGlasses(kind) {
    const g = new THREE.Group(), m = STD(kind === 2 ? 0x8a6a2a : 0x111111, { metalness: .6, roughness: .35 });
    const lensM = new THREE.MeshStandardMaterial({ color: 0x9fb8c8, transparent: true, opacity: .18, roughness: .1 });
    [-1, 1].forEach(s => {
      const r = kind === 2 ? .22 : .24;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(r, .03, 6, 20), m); rim.position.x = s * .3; if (kind === 1) rim.scale.y = .75; g.add(rim);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(r, 20), lensM); lens.position.set(s * .3, 0, -.01); if (kind === 1) lens.scale.y = .75; g.add(lens);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(.03, .03, .9), m); arm.position.set(s * .55, .02, -.45); g.add(arm);
    });
    const br = new THREE.Mesh(new THREE.BoxGeometry(.14, .03, .03), m); br.position.y = .05; g.add(br);
    return g;
  }
  function makeTie(col) {
    const g = new THREE.Group(), m = STD(col, { roughness: .55, side: THREE.DoubleSide });
    const knot = new THREE.Mesh(new THREE.BoxGeometry(.05, .04, .03), m); g.add(knot);
    const sh = new THREE.Shape(); sh.moveTo(-.025, 0); sh.lineTo(.025, 0); sh.lineTo(.045, -.26); sh.lineTo(0, -.31); sh.lineTo(-.045, -.26); sh.closePath();
    const blade = new THREE.Mesh(new THREE.ShapeGeometry(sh), m); blade.position.set(0, -.02, .012); g.add(blade);
    return g;
  }
  function makeBandana(col) {
    const g = new THREE.Group(), m = STD(col, { roughness: .9, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1, .16, 8, 24), m); ring.rotation.x = Math.PI / 2; ring.scale.set(1, 1.05, 1); g.add(ring);
    const tri = new THREE.Mesh(new THREE.ConeGeometry(.75, 1.1, 3), m); tri.position.set(0, -.55, .78); tri.rotation.x = Math.PI + .25; tri.scale.z = .35; g.add(tri);
    return g;
  }

  /* 뼈를 따라다니는 소품 받침대: 쉬는 자세에서 캐릭터 기준 방향을 기억해 두고 매 프레임 따라간다. */
  const _q = new Q(), _p = new V(), _o = new V();
  function follower(root, bone, offset) {
    root.updateMatrixWorld(true);
    const qb = bone.getWorldQuaternion(new Q()), qr = root.getWorldQuaternion(new Q());
    const grp = new THREE.Group(); grp.matrixAutoUpdate = true;
    return { grp, bone, corr: qb.invert().multiply(qr), off: offset };
  }
  function follow(F) {
    F.bone.getWorldPosition(_p); F.bone.getWorldQuaternion(_q); _q.multiply(F.corr);
    F.grp.quaternion.copy(_q); _o.copy(F.off).applyQuaternion(_q); F.grp.position.copy(_p).add(_o);
  }
  /* 쉬는 자세(바인드 포즈)의 점들을 root 좌표로 */
  function restBox(mesh, root, pred) {
    const g = mesh.geometry, P = g.attributes.position, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight, d = norm(P);
    const box = new THREE.Box3(), v = new THREE.Vector4(), acc = new THREE.Vector4(), tmp = new THREE.Vector4(), out = new V();
    const sk = mesh.skeleton, M = sk.bones.map((b, j) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, sk.boneInverses[j]));
    const toRoot = new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(mesh.matrixWorld).multiply(mesh.bindMatrixInverse);
    for (let i = 0; i < P.count; i++) {
      if (pred && !pred(i)) continue;
      v.set(P.getX(i) / d, P.getY(i) / d, P.getZ(i) / d, 1).applyMatrix4(mesh.bindMatrix);
      acc.set(0, 0, 0, 0); let ws = 0;
      for (const c of ['X', 'Y', 'Z', 'W']) { const w = SW['get' + c](i); if (!w) continue; ws += w; tmp.copy(v).applyMatrix4(M[SI['get' + c](i)]).multiplyScalar(w); acc.add(tmp); }
      if (!ws) continue; acc.multiplyScalar(1 / ws);
      out.set(acc.x, acc.y, acc.z).applyMatrix4(toRoot); box.expandByPoint(out);
    }
    return box;
  }

  /* ---------- 캐릭터 만들기 ---------- */
  let ASSETS = null;
  async function loadAssets(load) {
    if (ASSETS) return ASSETS;
    const names = ['body_m', 'body_f', 'anims', 'hair_simpleparted', 'hair_long', 'hair_buns', 'hair_buzzed', 'hair_buzzedfemale', 'hair_beard'];
    const got = await Promise.all(names.map(n => load('assets/' + n + '.json')));
    ASSETS = { body: { m: got[0], f: got[1] }, anims: {}, hair: {} };
    got[2].animations.forEach(a => { ASSETS.anims[a.name] = a; });
    ['simpleparted', 'long', 'buns', 'buzzed', 'buzzedfemale', 'beard'].forEach((h, i) => { ASSETS.hair[h] = got[3 + i]; });
    return ASSETS;
  }
  function make(look, opts) {
    opts = opts || {};
    const L = clean(look), A = ASSETS;
    const root = THREE.SkeletonUtils.clone(A.body[L.body].scene);
    const holder = new THREE.Group(); holder.add(root);
    if (opts.seated) root.position.z = .33;
    const arm = root.getObjectByName('Armature') || root;
    let body = null, eyes = null, brows = null;
    root.traverse(o => {
      if (!o.isSkinnedMesh) return; o.frustumCulled = false;
      if (/superhero/i.test(o.name) || /Retopology/.test(o.name)) body = o;
      else if (/^Eyes$|^Face$/.test(o.name)) eyes = o; else if (/Eyebrows|Face\.001/.test(o.name)) brows = o;
    });
    if (!body) root.traverse(o => { if (o.isSkinnedMesh && (!body || o.geometry.attributes.position.count > body.geometry.attributes.position.count)) body = o; });
    const B = base(body);
    body.material = bodyMat(body.material); body.material.userData.U.uWaist.value = B.waist;
    if (eyes) eyes.material = eyes.material.clone();
    if (brows) brows.material = brows.material.clone();
    /* 머리: 모든 종류를 미리 붙이고 보이기만 바꾼다(바꿀 때 새로 만들지 않음) */
    const hairs = {};
    Object.keys(A.hair).forEach(h => {
      const s = THREE.SkeletonUtils.clone(A.hair[h].scene); const list = [];
      s.traverse(o => {
        if (!o.isSkinnedMesh) return;
        o.skeleton = new THREE.Skeleton(o.skeleton.bones.map(b => root.getObjectByName(b.name)), o.skeleton.boneInverses);
        o.material = o.material.clone(); o.frustumCulled = false;
        const keep = o.matrix.clone(); list.push([o, keep]);
      });
      list.forEach(([o, keep]) => { arm.add(o); o.matrix.copy(keep); o.matrix.decompose(o.position, o.quaternion, o.scale); o.visible = false; });
      hairs[h] = list.map(x => x[0]);
    });
    /* 소품 기준점 */
    root.updateMatrixWorld(true);
    const head = root.getObjectByName('Head'), neck = root.getObjectByName('neck_01'), sp3 = root.getObjectByName('spine_03');
    const hb = restBox(body, root, i => B.cls[i] === 0), eb = eyes ? restBox(eyes, root) : hb;
    const nb = restBox(body, root, i => B.cls[i] === 1), tb = restBox(body, root, i => B.cls[i] === 2 && B.h[i] > -0.12);
    const bonePos = b => root.worldToLocal(b.getWorldPosition(new V()));
    const hc = hb.getCenter(new V()), hs = hb.getSize(new V()), ec = eb.getCenter(new V());
    const fHat = follower(root, head, new V(hc.x, hb.max.y - hs.y * .2, hc.z - .005).sub(bonePos(head)));
    const fGl = follower(root, head, new V(ec.x, ec.y + .006, eb.max.z + .012).sub(bonePos(head)));
    const nc = nb.getCenter(new V()), ns = nb.getSize(new V());
    const fBan = follower(root, neck, new V(nc.x, nb.min.y + ns.y * .3, nc.z).sub(bonePos(neck)));
    const fTie = follower(root, sp3, new V(nc.x, nb.min.y - .005, tb.max.z + .006).sub(bonePos(sp3)));
    const accRoot = new THREE.Group(); accRoot.name = 'acc';
    const C = { L, holder, root, body, eyes, brows, hairs, head, hs, hb, B, fHat, fGl, fBan, fTie, accRoot, acc: {} };
    [fHat, fGl, fBan, fTie].forEach(F => accRoot.add(F.grp));
    /* 동작 */
    C.mixer = new THREE.AnimationMixer(root); C.acts = {};
    Object.keys(A.anims).forEach(nm => { C.acts[nm] = C.mixer.clipAction(A.anims[nm]); });
    C.cur = opts.seated ? 'Sitting_Idle_Loop' : 'Idle_Loop';
    C.acts[C.cur].play(); C.mixer.update(Math.random() * 1.2);
    apply(C, L, true);
    return C;
  }
  function setColor(c, h) { c.set(h).convertSRGBToLinear(); }
  function apply(C, look, first) {
    const L = clean(look), P = C.L;
    if (!first && L.body !== P.body) return null; // 몸이 바뀌면 다시 만들어야 함(호출 쪽에서 처리)
    const U = C.body.material.userData.U;
    U.uTop.value = TOPS.indexOf(L.top); U.uBot.value = BOTTOMS.indexOf(L.bottom); U.uShoe.value = SHOES.indexOf(L.shoes);
    setColor(U.uO.value, L.topColor); setColor(U.uS.value, L.innerColor); setColor(U.uP.value, L.bottomColor); setColor(U.uH.value, L.shoeColor);
    U.uSkin.value.set(...SKIN[L.skin]);
    C.head.scale.set(...FACE[L.face]);
    if (C.brows) setColor(C.brows.material.color, L.hairColor);
    Object.keys(C.hairs).forEach(h => C.hairs[h].forEach(o => {
      o.visible = h === L.hair || (h === 'beard' && L.beard);
      setColor(o.material.color, L.hairColor);
    }));
    /* 소품 다시 만들기(바뀐 것만) */
    const key = k => JSON.stringify(k);
    const rebuild = (slot, F, want, fn) => {
      if (C.acc[slot] && C.acc[slot].k === key(want)) return;
      if (C.acc[slot]) { F.grp.remove(C.acc[slot].m); disposeObj(C.acc[slot].m); }
      C.acc[slot] = null;
      if (!want.on) return;
      const m = fn(); F.grp.add(m); C.acc[slot] = { k: key(want), m };
    };
    const hw = C.hs.x;
    rebuild('hat', C.fHat, { on: L.hat !== 'none', h: L.hat, c: L.hatColor, hair: L.hair }, () => {
      const m = makeHat(L.hat, new THREE.Color(L.hatColor).convertSRGBToLinear());
      const big = L.hair === 'buns' || L.hair === 'long' ? 1.12 : 1.04; m.scale.setScalar(hw * .5 * big); if (L.hat === 'cap') m.position.y = hw * .1; return m;
    });
    rebuild('gl', C.fGl, { on: L.glasses > 0, k: L.glasses }, () => { const m = makeGlasses(L.glasses); m.scale.setScalar(hw * .6); return m; });
    rebuild('ban', C.fBan, { on: L.bandana, c: L.bandanaColor }, () => { const m = makeBandana(new THREE.Color(L.bandanaColor).convertSRGBToLinear()); m.scale.setScalar(hw * .36); return m; });
    rebuild('tie', C.fTie, { on: L.tie && L.top !== 'turtle' && !L.bandana, c: L.tieColor }, () => makeTie(new THREE.Color(L.tieColor).convertSRGBToLinear()));
    C.L = L; return C;
  }
  function after(C) { C.root.updateMatrixWorld(true); [C.fHat, C.fGl, C.fBan, C.fTie].forEach(follow); }
  function tick(C, dt) { C.mixer.update(dt); after(C); }
  function play(C, name, fade) {
    if (C.cur === name || !C.acts[name]) return;
    const a = C.acts[name], b = C.acts[C.cur]; a.reset().play(); a.crossFadeFrom(b, fade == null ? .35 : fade, false); C.cur = name;
  }
  function disposeObj(o) { o.traverse(x => { if (x.geometry) x.geometry.dispose(); if (x.material) [].concat(x.material).forEach(m => m.dispose()); }); }
  function dispose(C) {
    if (C.holder.parent) C.holder.parent.remove(C.holder);
    if (C.accRoot.parent) C.accRoot.parent.remove(C.accRoot);
    C.mixer.stopAllAction();
    disposeObj(C.accRoot);
    C.root.traverse(x => { if (x.material) [].concat(x.material).forEach(m => m.dispose()); });
  }
  window.LiarAvatar = { clean, defaults, randomLook, PRESETS, PAL, HAIRS, TOPS, BOTTOMS, SHOES, HATS, SKIN, EYE, loadAssets, make, apply, tick, after, play, dispose };
})();
