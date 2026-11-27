/* Жести для керування 3D-об’єктом: 1 палець – рух по площині обкладинки (або обертання, залежно від режиму),
   2 пальці – масштаб і поворот, подвійний дотик – скидання. Працює на Pointer Events (дотик і миша). */
window.Gestures = (() => {
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  function init(o) {
    const el = o.surface, S = o.state, P = new Map();
    let g = null, tapT = 0, tapX = 0, tapY = 0, down = null;
    const pt = e => ({ x: e.clientX, y: e.clientY });
    const limits = () => ({ mx: 0.5 - 0.12, my: 0.709 - 0.12 });
    function startOne(id) {
      const p = P.get(id), hit = o.planePoint(p.x, p.y);
      g = { type: S.mode === "move" ? "move" : "rotate", hit0: hit, x0: S.x, y0: S.y, lx: p.x, lt: performance.now() };
      S.vel = 0;
    }
    function startTwo() {
      const [a, b] = [...P.values()], mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      g = { type: "pinch", d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, s0: S.scale, a0: Math.atan2(b.y - a.y, b.x - a.x), yaw0: S.yaw, hit0: o.planePoint(mid.x, mid.y), x0: S.x, y0: S.y };
    }
    el.addEventListener("pointerdown", e => {
      if (!S.shown) return;
      try { el.setPointerCapture(e.pointerId); } catch (_) {} P.set(e.pointerId, pt(e)); S.last = performance.now(); o.onInteract && o.onInteract();
      if (P.size === 1) { down = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false }; startOne(e.pointerId); }
      else if (P.size === 2) { if (down) down.moved = true; startTwo(); }
      S.dragging = true;
    });
    el.addEventListener("pointermove", e => {
      if (!P.has(e.pointerId) || !g) return; P.set(e.pointerId, pt(e)); S.last = performance.now();
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) down.moved = true;
      const L = limits();
      if (g.type === "move" && P.size === 1) {
        const h = o.planePoint(e.clientX, e.clientY); if (!h || !g.hit0) return;
        S.x = clamp(g.x0 + h.x - g.hit0.x, -L.mx, L.mx); S.y = clamp(g.y0 + h.y - g.hit0.y, -L.my, L.my);
      } else if (g.type === "rotate" && P.size === 1) {
        const p = P.get(e.pointerId), now = performance.now(), dx = p.x - g.lx, dt = Math.max(now - g.lt, 1);
        S.yaw += dx * 0.011; S.vel = clamp(dx * 0.011 / dt, -0.004, 0.004); g.lx = p.x; g.lt = now;
      } else if (g.type === "pinch" && P.size === 2) {
        const [a, b] = [...P.values()], mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        S.scale = clamp(g.s0 * Math.hypot(a.x - b.x, a.y - b.y) / g.d0, 0.45, 2.4);
        S.yaw = g.yaw0 - (Math.atan2(b.y - a.y, b.x - a.x) - g.a0);
        const h = o.planePoint(mid.x, mid.y); if (h && g.hit0) { S.x = clamp(g.x0 + h.x - g.hit0.x, -L.mx, L.mx); S.y = clamp(g.y0 + h.y - g.hit0.y, -L.my, L.my); }
      }
    });
    const up = e => {
      if (!P.has(e.pointerId)) return; P.delete(e.pointerId); const now = performance.now();
      if (P.size === 0) {
        S.dragging = false; g = null; S.last = now;
        if (down && !down.moved && now - down.t < 300) {                     // тап
          if (now - tapT < 350 && Math.hypot(e.clientX - tapX, e.clientY - tapY) < 40) { o.onDoubleTap && o.onDoubleTap(); tapT = 0; } else { tapT = now; tapX = e.clientX; tapY = e.clientY; }
        }
        down = null;
      } else if (P.size === 1) { startOne([...P.keys()][0]); if (down) down.moved = true; }
    };
    el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", e => { if (!S.shown) return; e.preventDefault(); S.scale = clamp(S.scale * (e.deltaY < 0 ? 1.06 : 0.94), 0.45, 2.4); S.last = performance.now(); }, { passive: false });
  }
  return { init };
})();
