/* The site photos on the home page. They change every 5 seconds while they are on
   screen, stop when the visitor pauses or picks one, and stay still when the
   visitor's device asks for less motion. Captions are in photo order. */
(() => {
  const CAPTIONS = [
    'Ramming posts for the SJVN plant in Bikaner, India',
    'Finished tracker rows in Samarkand, Uzbekistan',
    'Driving helical piles at Teesta, Bangladesh',
    'Evening on the Bikaner site, India',
    'Modules in place at Teesta, Bangladesh',
  ];
  const SECONDS = 5;
  const box = document.getElementById('photos');
  if (!box) return;
  const photos = [...box.querySelectorAll('.frame img')];
  const dots = [...box.querySelectorAll('[data-show]')];
  const caption = box.querySelector('p');
  const play = box.querySelector('.play');
  let current = 0;
  let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  let visible = false;

  function show(i) {
    current = i;
    photos.forEach((p, k) => p.classList.toggle('on', k === i));
    dots.forEach((d, k) => (k === i ? d.setAttribute('aria-current', 'true') : d.removeAttribute('aria-current')));
    caption.textContent = CAPTIONS[i];
  }
  function setPlaying(on) { playing = on; play.textContent = on ? 'Pause' : 'Play'; }

  setInterval(() => { if (playing && visible) show((current + 1) % photos.length); }, SECONDS * 1000);
  new IntersectionObserver((e) => { visible = e[0].isIntersecting; }, { threshold: 0.3 }).observe(box);
  dots.forEach((d) => d.addEventListener('click', () => { show(Number(d.dataset.show)); setPlaying(false); }));
  play.addEventListener('click', () => setPlaying(!playing));
  show(0); setPlaying(playing);
})();
