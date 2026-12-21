// Rule-Based Algorithm page
// Line notes sit in the left column, level with the code line they describe (never overlapping)
function placeNotes() {
  document.querySelectorAll('.rb-notes').forEach(ul => {
    const label = ul.parentElement;
    if (getComputedStyle(label).position !== 'relative') { ul.classList.remove('rb-placed'); label.style.minHeight = ''; return; }
    ul.classList.add('rb-placed');
    const base = label.getBoundingClientRect().top;
    let floor = label.querySelector('h3').getBoundingClientRect().bottom - base;
    const p = label.querySelector('p'); if (p) floor = p.getBoundingClientRect().bottom - base;
    floor += 10;
    ul.querySelectorAll('li').forEach(li => {
      const line = document.getElementById(li.dataset.line);
      const top = Math.max(line.getBoundingClientRect().top - base, floor);
      li.style.top = top + 'px';
      floor = top + li.offsetHeight + 4;
    });
    label.style.minHeight = floor + 'px'; // grow the step if the notes run past the code
  });
}
addEventListener('load', placeNotes); addEventListener('resize', placeNotes);
document.fonts && document.fonts.ready.then(placeNotes);
