// A pointer that drifts around the hero to show it can be touched. It hides while a real mouse is moving.
export function createCursor(root) {
  const el = document.createElement('div');
  el.className = 'ghost-cursor';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M4 2.5 L4 19.5 L8.6 15.4 L11.6 22 L14.6 20.7 L11.7 14.3 L18 14.3 Z" fill="#fff" stroke="#091540" stroke-width="1.6" stroke-linejoin="round"/></svg><span class="ghost-ring"></span>';
  root.append(el);
  const pos = { x: root.clientWidth * 0.62, y: root.clientHeight * 0.62 };
  const vel = { x: 0, y: 0 };
  let target = null;
  let lastReal = -1e9;
  let shown = true;
  root.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') lastReal = performance.now(); });
  return {
    get x() { return pos.x; },
    get y() { return pos.y; },
    get active() { return shown; },
    goTo(x, y) { target = { x, y }; },
    wander() { target = null; },
    click() {
      el.classList.remove('is-click');
      void el.offsetWidth;
      el.classList.add('is-click');
    },
    update(now, dt) {
      const w = root.clientWidth, h = root.clientHeight;
      const t = now / 1000;
      const goal = target || { x: w * (0.5 + 0.3 * Math.sin(t * 0.37) + 0.08 * Math.sin(t * 1.3)), y: h * (0.46 + 0.16 * Math.cos(t * 0.29) + 0.05 * Math.sin(t * 0.9)) };
      // A soft spring, so the cursor eases like a hand rather than a robot.
      const k = target ? 26 : 9, d = target ? 9 : 5;
      vel.x += ((goal.x - pos.x) * k - vel.x * d) * dt;
      vel.y += ((goal.y - pos.y) * k - vel.y * d) * dt;
      pos.x += vel.x * dt; pos.y += vel.y * dt;
      shown = now - lastReal > 2500;
      el.style.opacity = shown ? '1' : '0';
      el.style.transform = `translate3d(${pos.x - 4}px, ${pos.y - 3}px, 0)`;
    },
  };
}
