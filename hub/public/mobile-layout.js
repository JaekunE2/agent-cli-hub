// visualViewport also shrinks on iOS when the keyboard overlays the layout viewport.
// Ignore pinch zoom so zooming does not resize the application underneath the user.
(() => {
  const mobile = matchMedia('(max-width: 760px)');
  const root = document.documentElement;
  let frame = 0;
  function update() {
    frame = 0;
    const viewport = window.visualViewport;
    if (!mobile.matches) { root.style.removeProperty('--mobile-vh'); return; }
    if (viewport && Math.abs(viewport.scale - 1) > 0.01) return;
    root.style.setProperty('--mobile-vh', `${Math.round(viewport?.height || innerHeight)}px`);
  }
  function schedule() { if (!frame) frame = requestAnimationFrame(update); }
  window.addEventListener('resize', schedule, { passive: true });
  window.visualViewport?.addEventListener('resize', schedule, { passive: true });
  mobile.addEventListener('change', schedule);
  update();
})();
