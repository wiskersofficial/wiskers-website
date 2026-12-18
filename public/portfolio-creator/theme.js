/* The site's three themes (Day, Night, Twilight), same names and saved choice as the main site (localStorage "wiskers-theme"). Loaded in the
   head so the page never flashes the wrong colours. With no saved choice it follows the device's dark mode. */
(() => {
  const ok = ['day', 'night', 'twilight'], root = document.documentElement;
  const system = () => matchMedia('(prefers-color-scheme: dark)').matches ? 'night' : 'day';
  let saved = null; try { saved = localStorage.getItem('wiskers-theme'); } catch {}
  const apply = (theme, persist) => {
    if (!ok.includes(theme)) return;
    root.dataset.theme = theme;
    document.querySelectorAll('[data-theme-choice]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themeChoice === theme)));
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = theme === 'day' ? '#f3f0e9' : theme === 'night' ? '#000000' : '#160f24';
    if (persist) { try { localStorage.setItem('wiskers-theme', theme); } catch {} }
  };
  apply(ok.includes(saved) ? saved : system(), false);
  document.addEventListener('DOMContentLoaded', () => {
    apply(root.dataset.theme, false);
    document.querySelectorAll('[data-theme-choice]').forEach((b) => b.addEventListener('click', () => apply(b.dataset.themeChoice, true)));
  });
})();
