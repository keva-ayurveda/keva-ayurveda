/**
 * Point the browser's own UI (mobile address bar, installed-app title bar) at the admin theme.
 *
 * index.html ships the engine default in `<meta name="theme-color">`; a client's
 * `public/brand-theme.css` can change `--theme-color` (it follows `--sidebar` by default), and this
 * copies the resolved colour into the meta tag once the stylesheets have loaded.
 */
export function syncThemeColor(): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) return;
  if (getComputedStyle(document.documentElement).getPropertyValue('--theme-color').trim() === '') return;
  // Resolve through a probe so var() and color-mix() come back as a colour the meta tag accepts.
  const probe = document.createElement('span');
  probe.style.cssText = 'position:absolute;visibility:hidden;color:var(--theme-color)';
  document.body.appendChild(probe);
  const colour = getComputedStyle(probe).color;
  probe.remove();
  if (colour) meta.content = colour;
}
