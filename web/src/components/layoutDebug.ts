// Developer aid: open the app with ?layoutdebug=1 and a small panel at the bottom shows what the browser reports about the top of the page
// (viewport, safe-area insets, scroll, where the top bar really is, and WHICH ELEMENT sits at a few points of the top band).
// Plain DOM, no React, no network, off unless the query string asks for it.
export function startLayoutDebug(): void {
  if (!new URLSearchParams(window.location.search).has('layoutdebug')) return;
  const box = document.createElement('pre');
  box.setAttribute('aria-hidden', 'true');
  Object.assign(box.style, { position: 'fixed', left: '6px', right: '6px', bottom: '70px', zIndex: '9999', margin: '0', padding: '6px 8px', background: 'rgba(0,0,0,.86)', color: '#9cff9c', font: '10.5px/1.35 monospace', whiteSpace: 'pre-wrap', borderRadius: '8px', pointerEvents: 'none' });
  document.body.appendChild(box);
  const probe = document.createElement('div');
  Object.assign(probe.style, { position: 'fixed', visibility: 'hidden', paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)' });
  document.body.appendChild(probe);
  const who = (y: number): string => {
    const e = document.elementFromPoint(window.innerWidth / 2, y);
    return e ? `${e.tagName.toLowerCase()}${e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : ''}` : 'none';
  };
  const r = (s: string): string => {
    const e = document.querySelector(s);
    if (!e) return `${s}: -`;
    const b = e.getBoundingClientRect();
    return `${s}: top ${Math.round(b.top)} h ${Math.round(b.height)}`;
  };
  const tick = (): void => {
    const vv = window.visualViewport;
    const cs = getComputedStyle(probe);
    const modes = ['browser', 'standalone', 'minimal-ui', 'fullscreen'].filter((m) => matchMedia(`(display-mode: ${m})`).matches).join(',');
    box.textContent = [
      `win ${window.innerWidth}x${window.innerHeight} outer ${window.outerWidth}x${window.outerHeight} screen ${screen.width}x${screen.height} dpr ${window.devicePixelRatio}`,
      `visualViewport h ${vv ? Math.round(vv.height) : '-'} offsetTop ${vv ? Math.round(vv.offsetTop) : '-'} pageTop ${vv ? Math.round(vv.pageTop) : '-'} scale ${vv ? vv.scale : '-'}`,
      `scrollY ${Math.round(window.scrollY)} docEl.clientH ${document.documentElement.clientHeight} body.scrollH ${document.body.scrollHeight}`,
      `env top ${cs.paddingTop} bottom ${cs.paddingBottom}  --safe-top ${getComputedStyle(document.documentElement).getPropertyValue('--safe-top').trim()}  mode ${modes}`,
      `${r('html')}  ${r('body')}  ${r('#root')}`,
      `${r('.app')}  ${r('.topbar')}  ${r('.pagebar')}`,
      `at y=4: ${who(4)} | y=20: ${who(20)} | y=40: ${who(40)} | y=60: ${who(60)} | y=80: ${who(80)}`,
      `ua ${navigator.userAgent.replace(/^Mozilla\/5\.0 /, '').slice(0, 90)}`,
    ].join('\n');
  };
  tick();
  window.setInterval(tick, 1000);
  window.addEventListener('scroll', tick, { passive: true });
}
