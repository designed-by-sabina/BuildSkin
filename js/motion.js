// Small motion helpers shared by the step pages (the styles are in css/style.css, "Motion").
// Every helper does nothing when the system asks for reduced motion.
// Lists here are rebuilt with innerHTML on every change, so the helpers compare before and after
// and only move what actually changed: nothing replays when the whole list is redrawn.

export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Restart a one-off CSS animation class on an element (e.g. mo-flash)
export function replay(el, cls) {
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth; // so removing and adding again restarts the animation
  el.classList.add(cls);
  el.addEventListener('animationend', () => el.classList.remove(cls), { once: true });
}

// Brief highlight that fades out (a changed value, a picked row)
export const flash = el => !reduced() && replay(el, 'mo-flash');

// The children of a container fade and rise in one after another
export function ripple(container, { step = 45, max = 14, selector = ':scope > *' } = {}) {
  if (!container || reduced()) return;
  [...container.querySelectorAll(selector)].forEach((el, i) => {
    el.style.setProperty('--mo-i', Math.min(i, max));
    el.style.setProperty('--mo-step', step + 'ms');
    replay(el, 'mo-in');
  });
}

// Fade and rise one element in (once per call)
export const rise = el => !reduced() && replay(el, 'mo-in');

// Fade an element out, then run done() (it runs at once with reduced motion)
export function fadeOut(el, done) {
  if (!el || reduced()) return done();
  el.classList.add('mo-out');
  let called = false;
  const finish = () => { if (!called) { called = true; done(); } };
  el.addEventListener('animationend', finish, { once: true });
  setTimeout(finish, 400); // in case the animation never runs
}

// A keyed list (children carry data-key): set its new markup and animate the difference.
// Added items slide in, removed ones fade out where they were, and the
// others glide to their new places. The first call only renders.
export function liveList(list) {
  let known = null;
  return html => {
    const before = new Map();
    for (const li of list.querySelectorAll(':scope > [data-key]')) {
      before.set(li.dataset.key, { el: li, top: li.offsetTop, left: li.offsetLeft, w: li.offsetWidth, h: li.offsetHeight });
    }
    list.innerHTML = html;
    const first = known == null;
    known = true;
    if (first || reduced()) return;
    const after = new Set();
    for (const li of list.querySelectorAll(':scope > [data-key]')) {
      const k = li.dataset.key;
      after.add(k);
      const old = before.get(k);
      if (!old) { replay(li, 'mo-added'); continue; }
      const dy = old.top - li.offsetTop;
      if (dy) li.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.2, .7, .2, 1)' });
    }
    for (const [k, old] of before) {
      if (after.has(k)) continue;
      const ghost = old.el;
      Object.assign(ghost.style, { position: 'absolute', top: old.top + 'px', left: old.left + 'px', width: old.w + 'px', height: old.h + 'px', margin: 0, pointerEvents: 'none' });
      ghost.classList.add('mo-ghost');
      ghost.removeAttribute('data-key');
      list.append(ghost);
      ghost.addEventListener('animationend', () => ghost.remove(), { once: true });
      setTimeout(() => ghost.remove(), 500);
    }
  };
}

// A row of option buttons (.seg, .tabs) rebuilt from markup: when the same buttons come back,
// only their state is copied over, so the active state can fade instead of jumping.
export function morphButtons(container, html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  const next = [...t.content.children];
  const cur = [...container.children];
  const same = next.length === cur.length && next.every((n, i) => n.textContent === cur[i].textContent && n.tagName === cur[i].tagName);
  if (!same) return void (container.innerHTML = html);
  next.forEach((n, i) => {
    for (const a of ['class', 'aria-checked', 'aria-selected', 'aria-pressed']) {
      if (n.hasAttribute(a)) cur[i].setAttribute(a, n.getAttribute(a));
      else cur[i].removeAttribute(a);
    }
  });
}
