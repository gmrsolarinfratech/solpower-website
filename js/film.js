/* Plays the opening film (js/plant-scene.js) on the home page.

   A still picture shows first. The 3D film loads after the page is ready and
   takes over from the same view. It stops when it is off screen, lowers its
   sharpness on slow devices, and is left out where 3D is not available, so the
   still picture stays. */
(() => {
  const box = document.getElementById('film');
  if (!box) return;
  const canvas = document.getElementById('film-canvas');
  const view = box.querySelector('.film');
  const melt = document.getElementById('film-melt');
  const strip = box.querySelector('.strip .wrap');
  const play = document.getElementById('film-play');
  const buttons = [...box.querySelectorAll('[data-stage]')];
  const less = matchMedia('(prefers-reduced-motion: reduce)');
  /* the best second to show for each stage when nothing may move */
  const STILL = [7.2, 13, 21.3, 31.2, 45.5, 58, 65, 88];

  function supported() {
    try { return !!document.createElement('canvas').getContext('webgl2'); } catch (e) { return false; }
  }
  if (!supported()) return;

  let scene, END, STAGES, DISSOLVE;
  let t = 0, playing = false, visible = true, last = 0, raf = 0, stage = -1, sharp = 1, slow = 0, frames = 0;

  function size() {
    const w = view.clientWidth, h = view.clientHeight;
    scene.resize(w, h, Math.min(devicePixelRatio || 1, w < 700 ? 1.75 : 1.6) * sharp);
  }
  function progress() {
    let s = STAGES.length - 1;                                   // before the survey we look at the finished plant
    if (t >= STAGES[0]) s = STAGES.filter((x) => t >= x).length - 1;
    buttons.forEach((b, i) => {
      const from = STAGES[i], to = STAGES[i + 1] || END;
      b.querySelector('b').style.transform = `scaleX(${t < STAGES[0] ? 0 : Math.max(0, Math.min(1, (t - from) / (to - from)))})`;
    });
    if (s === stage) return;
    stage = s;
    buttons.forEach((b, i) => (i === s ? b.parentNode.setAttribute('aria-current', 'step') : b.parentNode.removeAttribute('aria-current')));
  }
  /* keeps the last picture on top for a moment and fades it out, so scenes flow into each other */
  let shown = 0;
  function dissolve() {
    if (less.matches) return;
    scene.draw(shown);
    const k = Math.min(1, 1400 / canvas.width); melt.width = canvas.width * k; melt.height = canvas.height * k;
    melt.getContext('2d').drawImage(canvas, 0, 0, melt.width, melt.height);
    melt.classList.remove('on'); void melt.offsetWidth; melt.classList.add('on');
  }
  function paint(jump) {
    if (jump || DISSOLVE.some((c) => shown < c && t >= c && t - shown < 1)) dissolve();
    scene.draw(t); shown = t; progress();
  }

  function frame(time) {
    raf = 0;
    const gap = Math.max(0, time - last); last = time;
    if (gap < 400) {
      t += Math.min(gap, 60) / 1000; if (t >= END) t -= END;
      /* too slow for this device: draw fewer dots, in steps */
      frames += 1; slow += gap;
      if (frames === 45) {
        const average = slow / frames; frames = 0; slow = 0;
        if (average > 26 && sharp > 0.5) { sharp *= 0.8; size(); }
      }
    }
    paint(); next();
  }
  function next() { if (playing && visible && !document.hidden && !raf) raf = requestAnimationFrame(frame); }
  function setPlaying(on) { playing = on; play.textContent = on ? 'Pause' : 'Play'; last = performance.now(); next(); }

  async function start() {
    try {
      const film = await import('./plant-scene.js');
      ({ END, STAGES, DISSOLVE } = film);
      const people = await film.loadPeople('models/');
      scene = new film.PlantScene(canvas, { small: view.clientWidth < 700, people });
    } catch (e) { console.warn('The film could not start', e); return; }
    if (less.matches) t = STILL[7];
    size(); paint();
    strip.hidden = false; canvas.classList.add('on');
    let w = view.clientWidth, h = view.clientHeight;
    new ResizeObserver(() => {
      if (view.clientWidth === w && view.clientHeight === h) return;
      w = view.clientWidth; h = view.clientHeight; size(); paint();
    }).observe(view);
    new IntersectionObserver((e) => { visible = e[0].isIntersecting; last = performance.now(); next(); }).observe(view);
    document.addEventListener('visibilitychange', () => { last = performance.now(); next(); });
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); setPlaying(false); canvas.classList.remove('on'); strip.hidden = true; });
    play.addEventListener('click', () => setPlaying(!playing));
    buttons.forEach((b, i) => b.addEventListener('click', () => {
      if (playing) t = STAGES[i] + 0.05; else t = STILL[i];
      paint(true);
    }));
    setPlaying(!less.matches);
  }
  const later = window.requestIdleCallback || ((f) => setTimeout(f, 200));
  if (document.readyState === 'complete') later(start); else addEventListener('load', () => later(start));
  window.solpowerFilm = { get t() { return t; }, seek(x) { t = x; paint(); } };   // used by the tests
})();
