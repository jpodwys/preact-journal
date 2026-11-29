// Loaded BEFORE the app. kyvo is the only user of requestAnimationFrame in the page, so wrapping it times every
// render; reading offsetHeight afterwards forces style and layout, so their cost lands on the render that caused it.
// Painting happens later and is not timed.
(() => {
  const raf = window.requestAnimationFrame.bind(window);
  window.__raf = raf;                  // the real one, for the measuring code itself
  window.__onRender = null;            // called after each render with { js, layout, end }
  window.requestAnimationFrame = cb => raf(t => {
    const a = performance.now();
    cb(t);
    const b = performance.now();
    void document.body.offsetHeight;
    const end = performance.now();
    if (window.__onRender) window.__onRender({ js: b - a, layout: end - b, end });
  });
})();
