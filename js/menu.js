/* The Menu button in the header, used on phones and tablets. */
(() => {
  const button = document.querySelector('.menu');
  const nav = document.getElementById('nav');
  const set = (open) => { nav.classList.toggle('open', open); button.setAttribute('aria-expanded', open); button.textContent = open ? 'Close' : 'Menu'; };
  button.addEventListener('click', () => set(!nav.classList.contains('open')));
  nav.addEventListener('click', (e) => { if (e.target.closest('a')) set(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav.classList.contains('open')) { set(false); button.focus(); } });
})();
