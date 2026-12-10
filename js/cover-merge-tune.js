// Tuning panel for the cover merge animation (index.html#tune). Not part of the site:
// sliders for MERGE_CONFIG, the two circles around the wordmark, and a chart of which merges
// run at which closeness. Values persist in localStorage while tuning; "Copy" gives the
// config to paste into MERGE_CONFIG in js/cover-merge.js.

const KEY = 'buildskin:merge-tune';

export function mountTune(anim, wordmark, defaults) {
  let cfg = structuredClone(anim.config);
  try { const saved = JSON.parse(localStorage.getItem(KEY)); if (saved) cfg = { ...cfg, ...saved }; } catch { /* ignore */ }
  anim.setConfig(cfg);

  const panel = document.createElement('div');
  panel.className = 'mg-tune';
  document.body.append(panel);
  const rings = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  rings.classList.add('mg-rings');
  document.body.append(rings);

  const slider = (label, get, set, min, max, step) => {
    const row = document.createElement('label');
    row.innerHTML = `<span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}"><output></output>`;
    const [input, out] = [row.querySelector('input'), row.querySelector('output')];
    input.value = get();
    out.textContent = (+get()).toFixed(2);
    input.addEventListener('input', () => { set(+input.value); out.textContent = (+input.value).toFixed(2); apply(); });
    return row;
  };
  function build() {
    panel.innerHTML = `<b>Merge animation · tuning</b>
      <canvas width="560" height="220"></canvas>
      <p class="mg-read"></p>`;
    const add = (title, rows) => {
      const h = document.createElement('div');
      h.className = 'mg-group';
      h.innerHTML = `<i>${title}</i>`;
      rows.forEach(r => h.append(r));
      panel.append(h);
    };
    add('Circles (grid squares)', [
      slider('inner radius', () => cfg.rInner, v => { cfg.rInner = v; }, 0.2, 3, 0.05),
      slider('outer radius', () => cfg.rOuter, v => { cfg.rOuter = v; }, 3, 16, 0.1),
    ]);
    add('Speed vs closeness (x: 0 outer → 1 inner)', cfg.speed.map((pt, i) =>
      slider(`x ${pt[0].toFixed(2)}`, () => pt[1], v => { cfg.speed[i][1] = v; }, 0, 5, 0.05)));
    add('Overlap: gap between starts (x: merge order)', cfg.release.map((pt, i) =>
      slider(`x ${pt[0].toFixed(2)}`, () => pt[1], v => { cfg.release[i][1] = v; }, 0.02, 1.5, 0.01)));
    add('One merge', [
      slider('slide share', () => cfg.move, v => { cfg.move = v; }, 0.3, 1, 0.01),
      slider('combine starts', () => cfg.fade, v => { cfg.fade = v; }, 0.1, 0.95, 0.01),
    ]);
    add('Mouse jumps', [
      slider('smoothing (s)', () => cfg.smoothing ?? 0, v => { cfg.smoothing = v; }, 0, 1, 0.01),
    ]);
    const scrub = document.createElement('label');
    scrub.innerHTML = '<span><input type="checkbox"> scrub</span><input type="range" min="0" max="1" step="0.001" value="0">';
    const [chk, rng] = scrub.querySelectorAll('input');
    const setScrub = () => anim.setOverride(chk.checked ? +rng.value : null);
    chk.addEventListener('change', setScrub);
    rng.addEventListener('input', () => { chk.checked = true; setScrub(); });
    add('Preview', [scrub]);
    const bar = document.createElement('div');
    bar.className = 'mg-bar';
    bar.innerHTML = '<button data-a="copy">Copy config</button><button data-a="reset">Reset</button>';
    bar.addEventListener('click', e => {
      const a = e.target.dataset.a;
      if (a === 'copy') navigator.clipboard?.writeText(text()).then(() => { e.target.textContent = 'Copied'; setTimeout(() => (e.target.textContent = 'Copy config'), 1200); });
      if (a === 'reset') { cfg = structuredClone(defaults); localStorage.removeItem(KEY); anim.setConfig(cfg); build(); draw(); }
    });
    panel.append(bar);
  }
  const fmt = pts => `[${pts.map(([x, y]) => `[${+x.toFixed(3)}, ${+y.toFixed(3)}]`).join(', ')}]`;
  const text = () => `rInner: ${cfg.rInner},\nrOuter: ${cfg.rOuter},\nspeed: ${fmt(cfg.speed)},\nrelease: ${fmt(cfg.release)},\nmove: ${cfg.move},\nfade: ${cfg.fade},\nsmoothing: ${cfg.smoothing ?? 0},`;
  function apply() {
    anim.setConfig(cfg);
    try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch { /* ignore */ }
    draw();
  }

  // Chart: x = closeness (outer circle left, inner right). Top: progress curve. Bottom: one row per
  // merge, filled where it runs; the count of merges running at once is the line along the bottom.
  function draw() {
    const cv = panel.querySelector('canvas'), g = cv.getContext('2d');
    const W = cv.width, Hh = cv.height, top = 70, rowH = (Hh - top - 30) / anim.merges.length;
    g.clearRect(0, 0, W, Hh);
    g.strokeStyle = g.fillStyle = '#fff';
    g.lineWidth = 1.5;
    g.beginPath();
    for (let x = 0; x <= W; x++) { const y = top - 6 - anim.progress(x / W) * (top - 12); x ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke();
    const { times, total } = anim.schedule;
    const counts = new Array(W + 1).fill(0);
    for (let x = 0; x <= W; x++) {
      const tau = anim.progress(x / W) * total;
      times.forEach((t, i) => {
        if (tau > t.start && tau < t.end) {
          counts[x]++;
          g.globalAlpha = 0.85;
          g.fillRect(x, top + i * rowH, 1, Math.max(1, rowH - 1));
          g.globalAlpha = 1;
        }
      });
    }
    g.beginPath();
    const maxC = Math.max(1, ...counts);
    counts.forEach((c, x) => { const y = Hh - 4 - (c / maxC) * 22; x ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.stroke();
    g.font = '11px sans-serif';
    g.fillText(`progress`, 4, 12);
    g.fillText(`at once (max ${maxC})`, 4, Hh - 30);
    const p = anim.state.p;
    g.fillStyle = '#ffcc00';
    g.fillRect(p * W - 1, 0, 2, Hh);
  }

  anim.onUpdate(st => {
    const b = wordmark.getBoundingClientRect(), unit = document.querySelector('.cv-cell').getBoundingClientRect().width;
    const cx = b.left + b.width / 2, cy = b.top + b.height / 2;
    rings.innerHTML = `<circle cx="${cx}" cy="${cy}" r="${cfg.rInner * unit}"/><circle cx="${cx}" cy="${cy}" r="${cfg.rOuter * unit}"/>`;
    const { times } = anim.schedule;
    const running = times.filter(t => st.tau > t.start && st.tau < t.end).length;
    const done = times.filter(t => st.tau >= t.end).length;
    panel.querySelector('.mg-read').textContent =
      `distance ${isFinite(st.d) ? st.d.toFixed(2) : '–'} squares · closeness ${st.p.toFixed(2)} · progress ${(st.s * 100).toFixed(1)}% · ${done}/30 done, ${running} running`;
    draw();
  });
  build();
  draw();
}
