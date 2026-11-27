(() => {
  "use strict";
  const THREE = AFRAME.THREE, $ = id => document.getElementById(id), q = new URLSearchParams(location.search);
  const scene = $("scene"), anchor = $("anchor"), rig = $("rig"), mover = $("mover"), spin = $("spin"), mdl = $("mdl");
  const DEF = { x: 0, y: -0.3, scale: 1, yaw: 0 };
  const S = { ...DEF, auto: true, mode: "move", shown: false, vel: 0, last: 0, dragging: false, intro: -1, tween: null };
  const ar = window.__ar = { S, events: [], found: 0, lost: 0, firstFoundMs: null, t0: performance.now(), hikeDone: 0, shots: 0 };
  const log = t => ar.events.push({ type: t, t: Math.round(performance.now() - ar.t0) });
  const ease = { out3: x => 1 - Math.pow(1 - x, 3), io: x => x < .5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2,
    spring: x => { if (x <= 0) return 0; if (x >= 1) return 1; const c = (2 * Math.PI) / 3; return Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * c) + 1; } };
  const sys = () => scene.systems["mindar-image-system"];
  if (q.get("debug")) $("dbg").style.display = "block";

  // ---------- стани інтерфейсу
  const setState = (cls, text) => { $("state").className = "chip " + cls; $("stateTxt").textContent = text; };
  const show = (id, on) => $(id).classList.toggle("hidden", !on);
  let toastT = 0, infoT = 0; function toast(t, ms = 2200) { $("toastTxt").textContent = t; show("toast", true); clearTimeout(toastT); toastT = setTimeout(() => show("toast", false), ms); }
  let coachT = 0; function coach(on) { clearTimeout(coachT); show("coach", on); if (on) coachT = setTimeout(() => show("coach", false), 7000); }
  const scanUI = on => $("scan").classList.toggle("hide", !on);

  // ---------- старт
  scene.addEventListener("loaded", () => {
    const s = sys(); if (!s) return;
    s.filterMinCF = +(q.get("minCF") ?? 0.0001); s.filterBeta = +(q.get("beta") ?? 0.1); s.missTolerance = +(q.get("miss") ?? 8);
    if (q.get("warm")) s.warmupTolerance = +q.get("warm");
    s.start();
  });
  scene.addEventListener("arReady", () => { $("boot").classList.add("hide"); log("arReady"); setState("", "Наведіть камеру на зображення"); scanUI(true); });
  scene.addEventListener("arError", () => { log("arError"); $("boot").classList.remove("hide"); $("boot").querySelector(".spin").style.display = "none"; $("bootTxt").textContent = "Немає доступу до камери. Дозвольте камеру для цього сайту в налаштуваннях браузера й оновіть сторінку."; });
  if (!window.isSecureContext) addEventListener("load", () => { $("boot").classList.remove("hide"); $("boot").querySelector(".spin").style.display = "none"; $("bootTxt").textContent = "Потрібне захищене з’єднання (https). Відкрийте адресу, що починається з https://."; });

  // ---------- додаткові 3D-елементи в системі координат моделі (метри): маршрут, мандрівник, хмари, хвилі
  let curve, tube, pin, clouds = [], ringS, route;
  const AMBER = 0xE9B44C;
  async function buildExtras() {
    route = await (await fetch("assets/data/route.json")).json();
    const root = mdl.object3D, pts = route.trail.map(p => new THREE.Vector3(...p));
    curve = new THREE.CatmullRomCurve3(pts, false, "centripetal");
    tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 240, 0.0017, 6, false), new THREE.MeshBasicMaterial({ color: AMBER }));
    tube.geometry.setDrawRange(0, 0); tube.frustumCulled = false; root.add(tube);
    pin = new THREE.Group(); const m = new THREE.MeshStandardMaterial({ color: AMBER, emissive: 0x6b4a10, roughness: .4, metalness: .1 });
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 20, 14), m); head.position.y = 0.0165;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.0042, 0.012, 16), m); tip.rotation.x = Math.PI; tip.position.y = 0.0065;
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.002, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff })); dot.position.set(0, 0.0165, 0.0035);
    pin.add(head, tip, dot); pin.visible = false; root.add(pin);
    ringS = new THREE.Mesh(new THREE.RingGeometry(0.004, 0.0056, 40), new THREE.MeshBasicMaterial({ color: AMBER, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
    ringS.rotation.x = -Math.PI / 2; ringS.position.set(route.summit[0], route.summit[1] + 0.0025, route.summit[2]); root.add(ringS);
    // хмари: м’які спрайти, що повільно кружляють навколо вершини
    const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d"), gr = g.createRadialGradient(64, 64, 2, 64, 64, 62);
    gr.addColorStop(0, "rgba(255,255,255,.95)"); gr.addColorStop(.5, "rgba(255,255,255,.35)"); gr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    [[0, .085, .165, .00018, .085], [2.2, .07, .185, -.00013, .07], [4.1, .095, .150, .00011, .095]].forEach(([a, r, y, sp, w]) => {
      const sp_ = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: .2, depthWrite: false }));
      sp_.scale.set(w, w * .5, 1); sp_.userData = { a, r, y, sp }; root.add(sp_); clouds.push(sp_);
    });
    $("bHike").disabled = false;
  }
  mdl.addEventListener("model-loaded", () => buildExtras().catch(e => console.error("extras", e)));

  // ---------- проєкція точки екрана на площину обкладинки
  const rc = new THREE.Raycaster(), inv = new THREE.Matrix4(), tmpO = new THREE.Vector3(), tmpD = new THREE.Vector3();
  function planePoint(cx, cy) {
    const cam = scene.camera, r = scene.canvas.getBoundingClientRect();
    rc.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), cam);
    anchor.object3D.updateMatrixWorld(true); inv.copy(anchor.object3D.matrixWorld).invert();
    tmpO.copy(rc.ray.origin).applyMatrix4(inv); tmpD.copy(rc.ray.direction).transformDirection(inv);
    if (Math.abs(tmpD.z) < 1e-4) return null; const t = (0.004 - tmpO.z) / tmpD.z; if (t < 0) return null;
    return { x: tmpO.x + tmpD.x * t, y: tmpO.y + tmpD.y * t };
  }
  const tweenHome = () => { S.last = performance.now(); S.tween = { t: 0, f: { x: S.x, y: S.y, scale: S.scale, yaw: S.yaw }, d: 450 }; S.vel = 0; };
  Gestures.init({ surface: $("touch"), state: S, planePoint, onInteract: () => { coach(false); S.vel = 0; }, onDoubleTap: () => { tweenHome(); toast("Положення скинуто"); } });

  // ---------- цикл анімацій
  const H = { t: -1, dur: +(q.get('hikedur') || 7000), done: false }; let pulse = -1, bob = 0;
  AFRAME.registerComponent("app-loop", { tick(time, dt) {
    if (!S.shown) return; dt = Math.min(dt, 80);
    let introYaw = 0;
    if (S.intro >= 0) {                                                          // поява: пружинний «виліт» + поворот
      S.intro += dt; const k = Math.min(S.intro / 900, 1), y = Math.min(S.intro / 1600, 1);
      rig.object3D.scale.setScalar(Math.max(ease.spring(k), 0.0001)); introYaw = -(1 - ease.out3(y)) * Math.PI * 1.5;
      if (S.intro > 1600) { S.intro = -1; rig.object3D.scale.setScalar(1); }
    }
    if (S.tween) {                                                               // плавне скидання
      const T = S.tween; T.t += dt; const k = ease.io(Math.min(T.t / T.d, 1)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
      S.x = T.f.x + (DEF.x - T.f.x) * k; S.y = T.f.y + (DEF.y - T.f.y) * k; S.scale = T.f.scale + (DEF.scale - T.f.scale) * k; S.yaw = T.f.yaw + (wrap(DEF.yaw - T.f.yaw)) * k;
      if (T.t >= T.d) S.tween = null;
    }
    const now = performance.now();
    if (!S.dragging && Math.abs(S.vel) > 1e-5) { S.yaw += S.vel * dt; S.vel *= Math.exp(-dt / 350); }
    else if (S.auto && !S.dragging && now - S.last > 2500 && !S.tween) S.yaw += dt * 0.00035;
    mover.object3D.position.set(S.x, S.y, 0); mover.object3D.scale.setScalar(S.scale);
    spin.object3D.rotation.y = S.yaw + introYaw;
    bob += dt; mdl.object3D.position.y = 0.0035 * (0.5 + 0.5 * Math.sin(bob / 850));   // ледь помітне «дихання»
    for (const c of clouds) { const u = c.userData; u.a += u.sp * dt; c.position.set(Math.cos(u.a) * u.r, u.y + 0.006 * Math.sin(bob / 1300 + u.a), Math.sin(u.a) * u.r); }
    if (ringS && pulse >= 0) {                                                    // хвилі на вершині
      pulse += dt; const k = (pulse % 1100) / 1100; ringS.scale.setScalar(1 + k * 6); ringS.material.opacity = 0.9 * (1 - k); if (pulse > 3300) { pulse = -1; ringS.material.opacity = 0; }
    }
    if (H.t >= 0 && curve) {                                                      // «похід» маршрутом
      H.t += dt; const u = Math.min(H.t / H.dur, 1), e = ease.io(u), p = curve.getPointAt(e);
      pin.position.copy(p); pin.position.y += 0.0015 * Math.sin(H.t / 120); pin.visible = true;
      const n = tube.geometry.index.count; tube.geometry.setDrawRange(0, Math.floor(e * n / 3) * 3);
      if (u >= 1) { H.t = -1; H.done = true; ar.hikeDone++; log("hikeDone"); pulse = 0; toast("Вершину досягнуто"); $("bHike").classList.remove("on"); }
    }
  } });
  scene.setAttribute("app-loop", "");

  // ---------- події цілі
  anchor.addEventListener("targetFound", () => {
    ar.found++; log("targetFound"); if (ar.firstFoundMs === null) ar.firstFoundMs = Math.round(performance.now() - ar.t0);
    S.shown = true; rig.object3D.visible = true; S.intro = 0; S.last = performance.now(); scanUI(false); setState("found", "Мітку розпізнано");
    show("info", true); clearTimeout(infoT); infoT = setTimeout(() => show("info", false), 6000); if (ar.found === 1) coach(true);
    if (ringS) { const r = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.5, 72), new THREE.MeshBasicMaterial({ color: AMBER, transparent: true, opacity: .9, depthWrite: false, side: THREE.DoubleSide })); r.position.set(0, 0, 0.003); anchor.object3D.add(r); let t = 0;
      const step = () => { t += 16; const k = Math.min(t / 1100, 1); r.scale.setScalar(.3 + 1.3 * ease.out3(k)); r.material.opacity = .9 * (1 - k); if (k < 1) requestAnimationFrame(step); else { anchor.object3D.remove(r); r.geometry.dispose(); r.material.dispose(); } }; step(); }
  });
  anchor.addEventListener("targetLost", () => {
    ar.lost++; log("targetLost"); S.shown = false; rig.object3D.visible = false; rig.object3D.scale.setScalar(0.0001); S.dragging = false;
    setState("lost", "Мітку втрачено · наведіть камеру на зображення"); show("info", false); coach(false); scanUI(true);
  });

  // ---------- кнопки
  const on = (id, fn) => $(id).addEventListener("click", e => { e.stopPropagation(); fn(e); });
  on("bHike", () => {
    if (!curve || !S.shown) { toast("Спочатку наведіть камеру на зображення"); return; }
    if (H.t >= 0) { H.t = -1; $("bHike").classList.remove("on"); return; }                 // повторне натискання – зупинка
    tube.geometry.setDrawRange(0, 0); H.t = 0; H.done = false; $("bHike").classList.add("on"); show("info", false); log("hikeStart");
  });
  on("bAuto", () => { S.auto = !S.auto; $("bAuto").classList.toggle("on", S.auto); S.last = performance.now(); toast(S.auto ? "Автообертання увімкнено" : "Автообертання вимкнено", 1500); });
  on("bMode", () => { S.mode = S.mode === "move" ? "rotate" : "move"; $("bModeTxt").textContent = S.mode === "move" ? "Рух" : "Поворот"; $("bMode").classList.toggle("on", S.mode === "rotate"); toast(S.mode === "move" ? "Один палець: переміщення" : "Один палець: обертання", 1600); });
  on("bReset", () => { tweenHome(); if (curve) { H.t = -1; tube.geometry.setDrawRange(0, 0); pin.visible = false; ringS.material.opacity = 0; pulse = -1; $("bHike").classList.remove("on"); } toast("Положення скинуто", 1400); });
  on("bShot", async () => {
    if (!S.shown) { toast("Спочатку наведіть камеру на зображення"); return; }
    const cv = scene.canvas, v = document.querySelector("video"), W = cv.width, Hh = cv.height, out = document.createElement("canvas"); out.width = W; out.height = Hh; const g = out.getContext("2d");
    if (v && v.videoWidth) { const k = Math.max(W / v.videoWidth, Hh / v.videoHeight), dw = v.videoWidth * k, dh = v.videoHeight * k; g.drawImage(v, (W - dw) / 2, (Hh - dh) / 2, dw, dh); }
    scene.renderer.render(scene.object3D, scene.camera); g.drawImage(cv, 0, 0);
    g.font = `600 ${Math.round(W * 0.032)}px Inter, system-ui, sans-serif`; g.fillStyle = "rgba(255,255,255,.85)"; g.textAlign = "right"; g.fillText("Карпатський маршрут · AR", W - W * 0.04, Hh - W * 0.04);
    out.toBlob(async b => {
      ar.shots++; ar.lastShotBytes = b.size; const file = new File([b], "karpatsky-ar.png", { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: "Карпатський маршрут · AR" }); return; } catch (e) { if (e.name === "AbortError") return; } }
      const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "karpatsky-ar.png"; document.body.appendChild(a); a.click(); a.remove(); toast("Знімок збережено");
    }, "image/png");
  });

  if (q.get("debug")) setInterval(() => { const o = anchor.object3D, e = o.matrix.elements, d = Math.hypot(e[12], e[13], e[14]) / (1080 / 14.8);
    $("dbg").textContent = `target: ${o.visible ? "TRACKING" : "—"}\nfound/lost: ${ar.found}/${ar.lost}\nx ${S.x.toFixed(2)} y ${S.y.toFixed(2)} s ${S.scale.toFixed(2)} yaw ${(S.yaw * 57.3).toFixed(0)}°\nвідстань: ${o.visible ? d.toFixed(1) + " см" : "—"}`; }, 200);
  ar.dist = () => { const o = anchor.object3D, e = o.matrix.elements; return o.visible ? Math.hypot(e[12], e[13], e[14]) / (1080 / 14.8) : null; };
})();
