// Home page entry. Keeps first paint light: the 3D hero loads after the page is idle.
const hero = document.querySelector('[data-hero]');
const canvas = hero.querySelector('.hero-canvas');
const controls = hero.querySelector('[data-hero-controls]');
const dotsBox = hero.querySelector('[data-style-dots]');
const numEl = hero.querySelector('[data-style-num]');
const nameEl = hero.querySelector('[data-style-name]');
const pauseBtn = hero.querySelector('[data-hero-pause]');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

function hasWebGL2() {
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; }
}

async function start() {
  let api;
  try {
    const { startHero } = await import('./hero-gl.js');
    api = await startHero({
      root: hero,
      canvas,
      pin: document.querySelector('[data-hero-pin]'),
      reduced,
      onReady: () => hero.classList.add('is-live'),
      onStyle: (i) => {
        numEl.textContent = String(i + 1).padStart(2, '0');
        nameEl.textContent = api.styles[i].name;
        dots.forEach((d, j) => d.setAttribute('aria-pressed', String(i === j)));
      },
    });
  } catch (error) {
    hero.classList.add('is-fallback');
    console.warn('Hero fell back to plain text:', error);
    return;
  }
  const dots = api.styles.map((s, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'style-dot';
    b.setAttribute('aria-label', `Show the ${s.name} style`);
    b.setAttribute('aria-pressed', String(i === 0));
    b.addEventListener('click', () => api.go(i));
    dotsBox.append(b);
    return b;
  });
  controls.hidden = false;

  let paused = reduced;
  const syncPause = () => { pauseBtn.textContent = paused ? 'Play' : 'Pause'; pauseBtn.setAttribute('aria-pressed', String(paused)); };
  if (reduced) { pauseBtn.hidden = true; } else syncPause();
  pauseBtn.addEventListener('click', () => { paused = !paused; api.setPaused(paused); syncPause(); });

  // A tap or click on the headline (not a drag) moves to the next style.
  let down = null;
  canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  canvas.addEventListener('pointerup', (e) => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    if (moved < 8 && performance.now() - down.t < 500) api.next();
    down = null;
  });
}

if (hasWebGL2()) {
  const go = () => start();
  if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 500 });
  else setTimeout(go, 50);
} else {
  hero.classList.add('is-fallback');
}

// Use-case carousel: loads (with GSAP) only when the visitor is close to it, so the hero stays light.
const useCases = document.querySelector('[data-uc]');
if (useCases) {
  const mountUseCases = () => import('../use-cases-carousel/carousel.js')
    .then((m) => m.mountUseCases(useCases))
    .catch((error) => console.warn('Use-case carousel did not load:', error));
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { io.disconnect(); mountUseCases(); }
    }, { rootMargin: '900px 0px' });
    io.observe(useCases);
  } else mountUseCases();
}
