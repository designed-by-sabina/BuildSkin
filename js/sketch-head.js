// Header of the step pages (Climate Zone, Massing, Facade Subdivision, Suggest, Build Skin, Export & Save), after Sabina's sketches:
// links back to the earlier steps on the left ("Climate Zone", "Massing"), and the
// "Build Skin" wordmark with a basic assembly icon on the right, which returns to the animated cover.

// A basic wall assembly, exploded in isometric like the axons: gypsum board, wood studs,
// straw insulation, and lap siding, each layer pulled apart. Solid boxes (Sabina's
// markup, Dec 9): top, front and left end show; back edges are hidden. Thin lines.
// Drawn by js/stack-icon.js, which the cover animation also uses to end on this same icon.
import { stackParts, HEADER_STACK } from './stack-icon.js';

const ICON = `<svg class="sh-icon" viewBox="-0.5 -0.5 36 39.5" aria-hidden="true">${stackParts(HEADER_STACK).svg}</svg>`;

// The context labels are only links back to those pages; they don't repeat the values
// surfaces / selected / build: true, or the link to use (e.g. with ?m=<massing>)
export function mountHead(el, { zone = false, massing = false, surfaces = false, selected = false, build = false } = {}) {
  const parts = [];
  if (zone) parts.push('<a href="climate.html">Climate Zone</a>');
  if (massing) parts.push('<a href="massing.html">Massing</a>');
  if (surfaces) parts.push(`<a href="${surfaces === true ? 'skin.html' : surfaces}">Facade Subdivision</a>`);
  if (selected) parts.push(`<a href="${selected === true ? 'suggest.html' : selected}">Selected Assemblies</a>`);
  if (build) parts.push(`<a href="${build === true ? 'calculator.html' : build}">Build Skin</a>`);
  el.innerHTML = `<div class="sh-ctx">${parts.join('')}</div>${BRAND}`;
}

// The wordmark + icon on the right always opens the animated cover (cover.html), where the steps start
const BRAND = `<a class="sh-brand" href="cover.html" title="Cover"><span>Build<br>Skin</span>${ICON}</a>`;

// Intro pages before the animated cover (Sabina, Dec 10; About, Storyboard, Data, Precedents and
// Bibliography added Dec 21; Rule-Based Algorithm after System Diagram): "BuildSkin _ Brief _ About _ Storyboard _ System Diagram _ Rule-Based Algorithm _ Data _
// Synthetic Dataset _ Precedents _ Bibliography _".
// Each page lists the pages up to and including itself; "BuildSkin" returns to the first, still cover (index.html).
// These pages are not part of the step header above.
const INTRO = [
  ['index.html', 'BuildSkin'],
  ['brief.html', 'Brief'],
  ['about.html', 'About'],
  ['storyboard.html', 'Storyboard'],
  ['system-diagram.html', 'System Diagram'],
  ['rule-based.html', 'Rule-Based Algorithm'],
  ['data.html', 'Data'],
  ['dataset.html', 'Synthetic Dataset'],
  ['precedents.html', 'Precedents'],
  ['bibliography.html', 'Bibliography'],
];
// upTo: the page's file name (e.g. 'about.html'). The current page is found from the address
// first, so older pages that still pass a number keep working after pages were added.
export function mountIntroHead(el, upTo) {
  const here = location.pathname.split('/').pop() || 'index.html';
  let i = INTRO.findIndex(([href]) => href === here);
  if (i < 0) i = typeof upTo === 'string' ? INTRO.findIndex(([href]) => href === upTo) : upTo;
  const parts = INTRO.slice(0, i + 1).map(([href, label]) => `<a href="${href}">${label}</a>`);
  el.innerHTML = `<div class="sh-ctx">${parts.join('')}</div>${BRAND}`;
}
