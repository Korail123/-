/* LIAR : THE LAST WORD — 캐릭터(LIAR-KK-01).
   자산: KayKit Adventurers 2.0 FREE + KayKit Character Animations 1.1 (Kay Lousberg, CC0).
   외형 값(look)은 { v: 2, ch: 캐릭터 이름 } 하나. 같은 방에서는 서로 다른 캐릭터를 쓴다. */
(function () {
  const CHARS = ['knight', 'barbarian', 'mage', 'rogue', 'rogue_hooded', 'ranger'];
  const FILES = { knight: 'Knight', barbarian: 'Barbarian', mage: 'Mage', rogue: 'Rogue', rogue_hooded: 'Rogue_Hooded', ranger: 'Ranger' };
  const NAMES = { knight: '기사', barbarian: '전사', mage: '마법사', rogue: '도적', rogue_hooded: '두건 도적', ranger: '궁수' };
  const ANIM = { Sitting_Idle_Loop: 'Sit_Chair_Idle', Sitting_Talking_Loop: 'Sit_Chair_Idle', Idle_Loop: 'Idle_A' };
  /* 캐릭터마다 의자 옆에 세워 둘 자기 무기(KayKit 소품, CC0) */
  const GEAR = { knight: ['sword_1handed', 'shield_badge_color'], barbarian: ['axe_2handed', 'shield_round_barbarian'], mage: ['staff'], rogue: ['dagger'], rogue_hooded: ['crossbow_1handed'], ranger: ['bow_withString', 'quiver'] };
  const PROPS = ['mug_full', 'spellbook_open', 'sword_1handed', 'shield_badge_color', 'axe_2handed', 'shield_round_barbarian', 'staff', 'dagger', 'crossbow_1handed', 'bow_withString', 'quiver'];
  const HEIGHT = 1.5;    // 화면에서의 키(m) — 2등신 캐릭터라 머리가 큼

  const valid = c => CHARS.includes(c);
  function clean(L) { return { v: 2, ch: L && valid(L.ch) ? L.ch : 'knight' }; }
  function defaults() { return { v: 2, ch: 'knight' }; }
  function randomLook(seed) {
    let s = seed || Math.floor(Math.random() * 1e9);
    s = (s * 16807) % 2147483647;
    return { v: 2, ch: CHARS[s % CHARS.length] };
  }
  /* 시드로 섞은 순서(같은 시드면 모든 기기에서 같은 순서) */
  function order(seed) {
    const a = CHARS.slice(); let s = (seed >>> 0) || 1;
    for (let i = a.length - 1; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  let ASSETS = null;
  async function loadAssets(load) {
    if (ASSETS) return ASSETS;
    const got = await Promise.all(CHARS.map(c => load('assets/kk/' + FILES[c] + '.glb')).concat([load('assets/kk/Rig_Medium_General.glb'), load('assets/kk/Rig_Medium_Simulation.glb')]));
    ASSETS = { ch: {}, anims: {} };
    CHARS.forEach((c, i) => { ASSETS.ch[c] = got[i]; });
    got.slice(CHARS.length).forEach(g => g.animations.forEach(a => { ASSETS.anims[a.name] = a; }));
    ASSETS.props = {};   // 소품은 못 불러와도 게임은 그대로(장식만 빠짐)
    await Promise.all(PROPS.map(n => load('assets/kk/props/' + n + '.glb').then(g => { ASSETS.props[n] = g.scene; }).catch(() => { })));
    return ASSETS;
  }

  function make(look, opts) {
    opts = opts || {};
    const L = clean(look), src = ASSETS.ch[L.ch];
    const root = THREE.SkeletonUtils.clone(src.scene);
    root.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.material = o.material.clone(); } });
    // 키 맞추기
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root), h = Math.max(.01, box.max.y - box.min.y), k = HEIGHT / h;
    root.scale.setScalar(k);
    const holder = new THREE.Group(); holder.add(root);
    if (opts.seated) root.position.set(0, .2, .22);   // 의자 높이·깊이에 맞춤
    let head = null; root.traverse(o => { if (!head && o.isBone && /^head$/i.test(o.name)) head = o; });
    if (!head) root.traverse(o => { if (!head && o.isBone && /head/i.test(o.name)) head = o; });
    const accRoot = new THREE.Group(); accRoot.name = 'acc';
    /* 누르기 쉬운 넓은 투명 판정 상자(그리지 않음) */
    const hitBox = new THREE.Mesh(new THREE.BoxGeometry(.8, 1.35, .7), new THREE.MeshBasicMaterial({ visible: false }));
    hitBox.position.set(0, .75, opts.seated ? .2 : 0); holder.add(hitBox);
    /* 소품: 의자 양옆에 기대 세운 무기 + 탁자 위 술잔(마법사는 펼친 책도) */
    const prop = (n, s) => { const P = ASSETS.props && ASSETS.props[n]; if (!P) return null; const m = P.clone(true); m.scale.setScalar(k * (s || 1)); m.traverse(o => { if (o.isMesh) o.frustumCulled = false; }); holder.add(m); return m; };
    const floorIt = m => { m.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(m); m.position.y -= b.min.y - (m.userData.y0 || 0); };
    if (opts.seated) {
      (GEAR[L.ch] || []).forEach((n, i) => { const m = prop(n); if (!m) return; const sd = i ? -1 : 1; m.position.set(sd * .4, 0, .05); m.rotation.set(0, sd * .4, -sd * .22); floorIt(m); });
      const ty = opts.tableY || .76, mug = prop('mug_full', .9); if (mug) { mug.position.set(.2, ty, .86); mug.rotation.y = -.5; mug.userData.y0 = ty; floorIt(mug); }
      if (L.ch === 'mage') { const bk = prop('spellbook_open', .8); if (bk) { bk.position.set(-.22, ty, .86); bk.rotation.y = .4; bk.userData.y0 = ty; floorIt(bk); } }
    }
    const C = { L, holder, root, head: head || root, accRoot, hitBox, acc: {}, talk: 0, t: Math.random() * 10 };
    C.mixer = new THREE.AnimationMixer(root); C.acts = {};
    Object.keys(ASSETS.anims).forEach(nm => { C.acts[nm] = C.mixer.clipAction(ASSETS.anims[nm]); });
    C.cur = opts.seated ? 'Sit_Chair_Idle' : 'Idle_A';
    if (C.acts[C.cur]) { C.acts[C.cur].play(); C.mixer.update(Math.random() * 1.2); }
    return C;
  }
  function apply(C, look) { return clean(look).ch === C.L.ch ? C : null; }   // 다른 캐릭터면 새로 만들어야 함(호출 쪽 처리)
  /* 말하는 중이면 머리를 살짝 끄덕임(애니메이션 위에 더함) */
  function after(C) { if (C.talk && C.head) { const t = performance.now() / 1000 + C.t; C.head.rotation.x += Math.sin(t * 9) * .07; C.head.rotation.z += Math.sin(t * 5.3) * .04; } C.root.updateMatrixWorld(true); }
  function tick(C, dt) { C.mixer.update(dt); after(C); }
  function play(C, name, fade) {
    C.talk = name === 'Sitting_Talking_Loop' ? 1 : 0;
    const n = ANIM[name] || name;
    if (C.cur === n || !C.acts[n]) return;
    const a = C.acts[n], b = C.acts[C.cur]; a.reset().play(); if (b) a.crossFadeFrom(b, fade == null ? .35 : fade, false); C.cur = n;
  }
  function disposeObj(o) { o.traverse(x => { if (x.geometry && x.geometry.dispose) { /* 공유 형상은 남김 */ } if (x.material) [].concat(x.material).forEach(m => m.dispose()); }); }
  function dispose(C) {
    if (C.holder.parent) C.holder.parent.remove(C.holder);
    if (C.accRoot.parent) C.accRoot.parent.remove(C.accRoot);
    C.mixer.stopAllAction();
    disposeObj(C.root);
  }
  /* 얼굴 그림: 캐릭터 모델을 작은 화면에 한 번씩 그려 이미지로 저장(목록·카드·투표 버튼용) */
  const THUMB = {}, FULL = {};   /* FULL: 전신 그림(캐릭터 고르기용) */
  function makeThumbs() {
    try {
      const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }); r.setSize(128, 128); r.setPixelRatio(1); r.outputEncoding = THREE.sRGBEncoding;
      const sc = new THREE.Scene(); sc.add(new THREE.HemisphereLight(0xfff2e0, 0x3a2620, 1.1)); const dl = new THREE.DirectionalLight(0xffe2b8, 1.3); dl.position.set(.8, 2, 2.5); sc.add(dl);
      const cam = new THREE.PerspectiveCamera(28, 1, .05, 20), v = new THREE.Vector3();
      CHARS.forEach(ch => {
        const A = make({ ch }, {}); sc.add(A.holder); A.mixer.update(.4); A.root.updateMatrixWorld(true); A.head.getWorldPosition(v);
        cam.position.set(v.x + .12, v.y + .22, v.z + 1.25); cam.lookAt(v.x, v.y + .2, v.z); r.render(sc, cam);
        THUMB[ch] = r.domElement.toDataURL('image/png');
        try {
          const bx = new THREE.Box3().setFromObject(A.root), ctr = bx.getCenter(new THREE.Vector3()), sz = bx.getSize(new THREE.Vector3()), asp = 0.72, t = Math.tan(THREE.MathUtils.degToRad(14));
          const dist = Math.max(sz.y * 0.56 / t, sz.x * 0.56 / (t * asp)) + sz.z / 2;
          r.setSize(144, 200); cam.aspect = asp; cam.updateProjectionMatrix();
          cam.position.set(ctr.x + dist * 0.12, ctr.y + sz.y * 0.05, ctr.z + dist); cam.lookAt(ctr.x, ctr.y, ctr.z); r.render(sc, cam);
          FULL[ch] = r.domElement.toDataURL('image/png');
          r.setSize(128, 128); cam.aspect = 1; cam.updateProjectionMatrix();
        } catch (e) { }
        sc.remove(A.holder); dispose(A);
      });
      r.dispose(); if (r.forceContextLoss) r.forceContextLoss();
    } catch (e) { }
    return THUMB;
  }
  window.LiarAvatar = { CHARS, NAMES, THUMB, FULL, makeThumbs, clean, defaults, randomLook, order, loadAssets, make, apply, after, tick, play, dispose, PAL: {}, PRESETS: {} };
})();
