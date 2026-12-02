// Number of floors and floor-to-floor heights for the selected massing (on the Skin viewer).
// Saved per massing (see floors-data.js). Heights are never changed: the top floor of each
// stack takes whatever height is left. Optionally each volume of the massing gets its own floors.
import { storageSet } from './common.js';
import { floorsKey, loadFloorSet, floorStacks, maxCount, floorHeights, MAX_FLOORS } from './floors-data.js';

const $ = id => document.getElementById(id);

let info = null;
let massing = null;
let set = null; // { perVolume, all, volumes }
let stacks = []; // from floorStacks()
let active = 0; // index into stacks
let notice = ''; // one-off message under the count
let onChange = () => {};

const cur = () => stacks[active];
const cfg = () => cur().cfg;

const fmt = v => (Math.round(v * 100) / 100).toLocaleString('en-US');
const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : w === w.toUpperCase() ? 'S' : 's'}`;

// Show the floors form for a massing (info from massings.js, massing from buildMassing), or a message.
// cb(desc) is called with a short summary ("12 FLOORS") whenever the floors change.
export function showFloors(mInfo, mBuilt, cb = () => {}) {
  onChange = cb;
  $('floorsForm').hidden = !mBuilt;
  $('floorsMsg').hidden = !!mBuilt;
  if (!mBuilt) {
    $('floorsMsg').textContent = mInfo ? `Could not read ${mInfo.name}.` : 'Pick or drop a massing on Project input first.';
    info = massing = null;
    return cb('');
  }
  if (info?.id !== mInfo.id) active = 0;
  info = mInfo;
  massing = mBuilt;
  set = loadFloorSet(info.id);
  const nv = massing.volumes.length;
  $('volBox').hidden = nv < 2;
  $('volCount').textContent = `· ${nv} volumes in this massing`;
  $('perVol').checked = set.perVolume;
  restack();
  storageSet(floorsKey(info.id), set); // so the next steps see the floors even if nothing was edited
}

function restack() {
  stacks = floorStacks(set, massing);
  active = Math.min(active, stacks.length - 1);
  fillInputs();
  render();
}

function fillInputs() {
  const c = cfg();
  $('count').value = c.count;
  $('typical').value = c.typical;
  $('first').value = c.first;
  $('second').value = c.second;
}

const num = (el, min = 0.1) => {
  const v = parseFloat(el.value);
  return Number.isFinite(v) && v >= min ? v : null;
};

// Keep the floor count within what fits under the stack's height
function setCount(v) {
  const max = maxCount(cfg(), cur().height);
  cfg().count = Math.max(1, Math.min(v, max, MAX_FLOORS));
  if (v > max) notice = `Only ${max} floors fit in ${fmt(cur().height)} FT at these heights.`;
  $('count').value = cfg().count;
}

function save() {
  setCount(cfg().count); // heights may have changed what fits
  for (const k of Object.keys(cfg().custom)) if (+k >= cfg().count) delete cfg().custom[k];
  storageSet(floorsKey(info.id), set);
  render();
}

// ---------- Inputs ----------

$('perVol').addEventListener('change', () => {
  if (!massing) return;
  set.perVolume = $('perVol').checked;
  active = 0;
  storageSet(floorsKey(info.id), set);
  restack();
});

for (const id of ['typical', 'first', 'second']) {
  $(id).addEventListener('input', () => {
    const v = num($(id));
    if (v == null || !massing) return;
    cfg()[id] = v;
    save();
  });
}
$('count').addEventListener('change', () => {
  if (!massing) return;
  const v = Math.round(num($('count'), 1) ?? 0);
  if (v >= 1) setCount(v);
  save();
});
document.querySelectorAll('[data-step]').forEach(b =>
  b.addEventListener('click', () => {
    if (!massing) return;
    setCount(cfg().count + +b.dataset.step);
    save();
  })
);
$('fitBtn').addEventListener('click', () => {
  if (!massing) return;
  setCount(MAX_FLOORS);
  notice = '';
  save();
});

// ---------- Custom floors: one row per customized floor, plus an empty row for the next ----------

function renderCustomRows(focusNew = false) {
  const c = cfg();
  const entries = Object.entries(c.custom).map(([k, v]) => [+k, v]).sort((a, b) => a[0] - b[0]);
  const used = new Set(entries.map(e => e[0]));
  let next = Math.max(3, ...entries.map(e => e[0] + 1));
  while (used.has(next)) next++;
  const rows = entries.map(([n, h]) => customRow(n, h));
  if (next < c.count) rows.push(customRow(null, null, next));
  else if (!entries.length) rows.push(Object.assign(document.createElement('p'), { className: 'f-note', textContent: 'Add more floors to customize one — the top floor always takes the leftover height.' }));
  $('customRows').replaceChildren(...rows);
  if (focusNew) $('customRows').querySelector('.f-crow.new input[data-k="h"]')?.focus();
}

function customRow(n, h, suggest) {
  const row = document.createElement('div');
  row.className = 'f-crow' + (n == null ? ' new' : '');
  row.innerHTML = `
    <label class="f-field">FLOOR NO. <input type="number" data-k="n" min="1" step="1"></label>
    <label class="f-field">HEIGHT <span class="f-unit"><input type="number" data-k="h" min="1" step="0.5"> FT</span></label>
    ${n == null ? '<span class="f-hint">Type a height to customize this floor</span>' : '<button type="button" class="link">Remove</button>'}`;
  const [fi, hi] = row.querySelectorAll('input');
  fi.value = n ?? suggest;
  if (h != null) hi.value = h;
  row.querySelector('button')?.addEventListener('click', () => {
    delete cfg().custom[n];
    save();
  });
  const commit = () => {
    const nn = Math.round(num(fi, 1) ?? 0);
    const hh = num(hi);
    if (nn < 1 || hh == null) return;
    const c = cfg();
    if (nn >= c.count) {
      notice = nn === c.count
        ? `The ${ordinal(nn)} floor is the top floor — it always takes the leftover height.`
        : `There are only ${c.count} floors.`;
      return render();
    }
    if (n != null && n !== nn) delete c.custom[n];
    if (nn === 1) { c.first = hh; $('first').value = hh; }
    else if (nn === 2) { c.second = hh; $('second').value = hh; }
    else c.custom[nn] = hh;
    save();
    if (n == null) renderCustomRows(true);
  };
  fi.addEventListener('change', commit);
  hi.addEventListener('change', commit);
  return row;
}

// ---------- Output ----------

function render() {
  const st = cur();
  const c = cfg();
  const hs = floorHeights(c, st.height);

  // Volume tabs
  $('volTabs').hidden = stacks.length < 2;
  $('volTabs').replaceChildren(...(stacks.length < 2 ? [] : stacks.map((s, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tab' + (i === active ? ' active' : '');
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-selected', i === active);
    b.textContent = `VOLUME ${i + 1} · ${fmt(s.height)}′ · ${plural(s.cfg.count, 'FLOOR')}`;
    b.addEventListener('click', () => {
      active = i;
      fillInputs();
      render();
    });
    return b;
  })));
  $('volName').textContent = st.volume == null ? '' : `· Volume ${st.volume + 1}`;

  renderCustomRows();

  // Top floor absorbs the difference to the height
  const where = st.volume == null ? 'Massing' : `Volume ${st.volume + 1}`;
  const msg = c.count === 1
    ? `One floor fills the whole ${fmt(st.height)} FT.`
    : `${where} is ${fmt(st.height)} FT tall · the top floor (${ordinal(c.count)}) is ${fmt(hs[hs.length - 1])} FT to make up the difference.`;
  $('fitNote').textContent = notice || msg;
  $('fitNote').classList.toggle('warn', !!notice);
  notice = '';

  const desc = stacks.map((s, i) => (stacks.length > 1 ? `V${i + 1} ` : '') + plural(s.cfg.count, 'FLOOR')).join(' · ');
  onChange(desc);
}
