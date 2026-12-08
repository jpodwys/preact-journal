// The sidebar: groups the reader opened stay open across pages, and below 720px it is a slide-out menu.
const aside = document.getElementById('nav'), button = document.querySelector('.menu'), root = document.documentElement;

for (const d of aside.querySelectorAll('details')) {
  const k = 'kyvo-nav:' + d.dataset.g;
  if (sessionStorage.getItem(k) === '1') d.open = true;
  d.addEventListener('toggle', () => sessionStorage.setItem(k, d.open ? '1' : '0'));
}
// Animations start after the first frame, so groups restored above appear open without sliding.
requestAnimationFrame(() => requestAnimationFrame(() => aside.classList.add('ready')));

const setOpen = open => {
  root.classList.toggle('nav-open', open);
  button.setAttribute('aria-expanded', open);
  if (open) (aside.querySelector('.here') || aside.querySelector('a')).focus({ preventScroll: true });
};
button.addEventListener('click', () => setOpen(!root.classList.contains('nav-open')));
document.querySelector('.scrim').addEventListener('click', () => setOpen(false));
aside.addEventListener('click', e => { if (e.target.closest('a')) setOpen(false); });
addEventListener('keydown', e => {
  if (e.key === 'Escape' && root.classList.contains('nav-open')) { setOpen(false); button.focus(); }
});
// Opening it scrolls the current page into view in the menu.
const here = aside.querySelector('.here');
if (here) here.scrollIntoView({ block: 'center' });

// ← and → go to the previous and next page, unless the reader is typing, holding a modifier, or in the menu.
addEventListener('keydown', e => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented || root.classList.contains('nav-open')) return;
  const t = e.target;
  if (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
  const to = document.querySelector(`link[rel="${e.key === 'ArrowLeft' ? 'prev' : 'next'}"]`);
  if (to) location.href = to.href;
});
