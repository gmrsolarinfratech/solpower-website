/* Plays the opening film (js/plant-scene.js) on the home page.

   A still picture shows first. The 3D film loads after the page is ready and
   takes over from the same view. It stops when it is off screen, and is left out
   where 3D is not available, so the still picture stays. On a slow device it
   lowers its sharpness, but only when that really makes it run faster. */
(() => {
  const box = document.getElementById('film');
  if (!box) return;
  const canvas = document.getElementById('film-canvas');
  const melt = document.getElementById('film-melt');
  const strip = box.querySelector('.strip ol');
  const play = document.getElementById('film-play');
  const buttons = [...box.querySelectorAll('[data-stage]')];
  const less = matchMedia('(prefers-reduced-motion: reduce)');
  /* the best second to show for each stage when nothing may move */
  const STILL = [7.6, 13, 22.6, 34.2, 45, 63, 72, 97];

  function supported() {
    try { return !!document.createElement('canvas').getContext('webgl2'); } catch (e) { return false; }
  }
  if (!supported()) return;

  let scene, END, STAGES, DISSOLVE;
  let t = 0, playing = false, visible = true, last = 0, raf = 0, stage = -1;
  let sharp = 1, slow = 0, frames = 0, before = 0, settled = false, warm = false;

  function size() {
    const w = box.clientWidth, h = box.clientHeight;
    /* a computer gets up to 2 dots a point, and never fewer than 1.5 to start with: that smooths the edges on an
       ordinary screen. The limit on the total keeps very large screens running well. */
    const best = w < 700 ? Math.min(devicePixelRatio || 1, 1.75) : Math.min(Math.max(devicePixelRatio || 1, 1.5), 2, Math.sqrt(5.6e6 / (w * h)));
    scene.resize(w, h, best * sharp);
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
      /* Too slow: draw fewer dots, one step at a time. If a step does not help, the computer itself is holding the
         speed down (saving battery, for example), so go back to the sharper picture and leave it there. */
      frames += 1; slow += gap;
      if (frames === 60) {
        const average = slow / frames; frames = 0; slow = 0;
        if (!warm) warm = true;                                  // the first second is always slow: do not count it
        else if (!settled) {
          if (before && average > before * 0.88) { sharp /= 0.8; settled = true; size(); }
          else if (average > 24 && sharp > 0.55) { before = average; sharp *= 0.8; size(); }
          else before = 0;
        }
      }
    }
    paint(); next();
  }
  function next() { if (playing && visible && !document.hidden && !raf) raf = requestAnimationFrame(frame); }
  function setPlaying(on) { playing = on; play.textContent = on ? 'Pause' : 'Play'; last = performance.now(); next(); }

  async function start() {
    try {
      const film = await import('./plant-scene.js?v=e928f79e');
      ({ END, STAGES, DISSOLVE } = film);
      const people = await film.loadPeople('models/', '?v=dd672a02');
      scene = new film.PlantScene(canvas, { small: box.clientWidth < 700, people });
    } catch (e) { console.warn('The film could not start', e); return; }
    if (less.matches) t = STILL[7];
    size(); paint();
    strip.hidden = play.hidden = false; canvas.classList.add('on');
    let w = box.clientWidth, h = box.clientHeight;
    new ResizeObserver(() => {
      if (box.clientWidth === w && box.clientHeight === h) return;
      w = box.clientWidth; h = box.clientHeight; size(); paint();
    }).observe(box);
    new IntersectionObserver((e) => { visible = e[0].isIntersecting; last = performance.now(); next(); }).observe(box);
    document.addEventListener('visibilitychange', () => { last = performance.now(); next(); });
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); setPlaying(false); canvas.classList.remove('on'); strip.hidden = play.hidden = true; });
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
