// Number of floors and floor-to-floor heights for the selected massing (on the Facade Subdivision page).
// Saved per massing (see floors-data.js); cfg.fill keeps the count at the most that fit. Heights are never changed: the top floor of each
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
    $('floorsMsg').textContent = mInfo ? `Could not read ${mInfo.name}.` : 'Pick or drop a massing on the Massing page first.';
    info = massing = null;
    return cb('');
  }
  if (info?.id !== mInfo.id) active = 0;
  info = mInfo;
  massing = mBuilt;
  set = loadFloorSet(info.id);
  const nv = massing.volumes.length;
  $('volCount').textContent = nv < 2 ? '' : `· ${nv} volumes in this massing`;
  $('perVol').checked = set.perVolume;
  freshStart();
  restack();
  storageSet(floorsKey(info.id), set); // so the next steps see the floors even if nothing was edited
}

// "Fill" stacks always hold as many floors as fit under their height
const fillCount = st => Math.min(maxCount(st.cfg, st.height), MAX_FLOORS);

function restack() {
  stacks = floorStacks(set, massing);
  for (const st of stacks) if (st.cfg.fill) st.cfg.count = fillCount(st);
  active = Math.min(active, stacks.length - 1);
  fillInputs();
  render();
}

// Each time the page opens: First and Second Floor start blank (= typical) and only one custom floor is kept
function freshStart() {
  for (const st of floorStacks(set, massing)) {
    const c = st.cfg;
    // First and Second Floor start blank (= typical); floor 1/2 never stay as custom floors
    delete c.custom[1];
    delete c.custom[2];
    c.first = null;
    c.second = null;
    const [keep] = Object.keys(c.custom).map(Number).sort((a, b) => a - b);
    c.custom = keep == null ? {} : { [keep]: c.custom[keep] };
  }
}

function fillInputs() {
  const c = cfg();
  $('count').value = c.count;
  $('fitAll').checked = !!c.fill;
  $('typical').value = c.typical;
  $('first').value = c.first ?? ''; // blank = same as typical
  $('second').value = c.second ?? '';
}

// − / + buttons around a number input (same look as the Floors stepper). Each press moves the
// value by the input's step, within its min, and fires input + change like typing would.
// A blank input steps from base() (e.g. First Floor from the typical height).
function stepper(input, base = () => 0) {
  const wrap = document.createElement('span');
  wrap.className = 'f-step';
  const button = d => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn muted';
    b.textContent = d < 0 ? '−' : '+';
    b.setAttribute('aria-label', d < 0 ? 'Less' : 'More');
    b.addEventListener('click', () => {
      const step = parseFloat(input.step) || 1;
      const min = parseFloat(input.min);
      let v = parseFloat(input.value);
      if (!Number.isFinite(v)) v = base();
      v = Math.round((v + d * step) / step) * step;
      if (Number.isFinite(min)) v = Math.max(min, v);
      input.value = v;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    return b;
  };
  input.replaceWith(wrap);
  wrap.append(button(-1), input, button(1));
}
stepper($('typical'));
stepper($('first'), () => parseFloat($('typical').value) || 0);
stepper($('second'), () => parseFloat($('typical').value) || 0);

const num = (el, min = 0.1) => {
  const v = parseFloat(el.value);
  return Number.isFinite(v) && v >= min ? v : null;
};

// Keep the floor count within what fits under the stack's height
function setCount(v) {
  const max = maxCount(cfg(), cur().height);
  cfg().count = Math.max(0, Math.min(v, max, MAX_FLOORS));
  if (v > max) notice = cfg().typical > 0
    ? `Only ${max} floors fit in ${fmt(cur().height)} FT at these heights.`
    : 'Type a typical floor height first.';
  $('count').value = cfg().count;
}

function save() {
  if (cfg().fill) cfg().count = fillCount(cur()); // heights may have changed how many fit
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

$('typical').addEventListener('input', () => {
  const v = num($('typical'));
  if (v == null || !massing) return;
  cfg().typical = v;
  save();
});
// First and second floor: blank = same as typical
for (const id of ['first', 'second']) {
  $(id).addEventListener('input', () => {
    if (!massing) return;
    const v = num($(id));
    if (v == null && $(id).value.trim() !== '') return;
    cfg()[id] = v;
    save();
  });
}
$('count').addEventListener('change', () => {
  if (!massing) return;
  const v = Math.round(num($('count'), 0) ?? -1);
  if (v >= 0) { cfg().fill = false; $('fitAll').checked = false; setCount(v); }
  save();
});
document.querySelectorAll('[data-step]').forEach(b =>
  b.addEventListener('click', () => {
    if (!massing) return;
    cfg().fill = false;
    $('fitAll').checked = false;
    setCount(cfg().count + +b.dataset.step);
    save();
  })
);
// Checked: the count follows the most floors that fit; unchecked: the count stays where it is
$('fitAll').addEventListener('change', () => {
  if (!massing) return;
  cfg().fill = $('fitAll').checked;
  save();
});

// ---------- Custom floors: one row per customized floor, plus an empty row for the next ----------

// Just one Type Floor row: the customized floor if there is one, otherwise blank
function renderCustomRows() {
  const c = cfg();
  const [entry] = Object.entries(c.custom).map(([k, v]) => [+k, v]).sort((a, b) => a[0] - b[0]);
  $('customRows').replaceChildren(entry ? customRow(entry[0], entry[1]) : customRow(null, null, 3 < c.count ? 3 : null));
}

function customRow(n, h, suggest) {
  const row = document.createElement('div');
  row.className = 'f-crow' + (n == null ? ' new' : '');
  row.innerHTML = `
    <label class="f-field">SELECT FLOOR <input type="number" data-k="n" min="3" step="1" placeholder="no."></label>
    <label class="f-field">HEIGHT <span class="f-unit"><input type="number" data-k="h" min="1" step="0.5"> FT</span></label>
    ${n == null ? '' : '<button type="button" class="link f-remove">Remove</button>'}`;
  const [fi, hi] = row.querySelectorAll('input');
  stepper(fi, () => 2);
  stepper(hi, () => parseFloat($('typical').value) || 0);
  fi.value = n ?? suggest ?? '';
  if (h != null) hi.value = h;
  row.querySelector('.f-remove')?.addEventListener('click', () => {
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
        : `There ${c.count === 1 ? 'is' : 'are'} only ${plural(c.count, 'floor')}.`;
      return render();
    }
    if (nn === 1) { c.first = hh; $('first').value = hh; }
    else if (nn === 2) { c.second = hh; $('second').value = hh; }
    else c.custom = { [nn]: hh }; // one customized floor at a time
    save();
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
  const msg = c.count === 0
    ? `${where} is ${fmt(st.height)} FT tall · type a typical height and the number of floors.`
    : c.count === 1
    ? `One floor fills the whole ${fmt(st.height)} FT.`
    : `${where} is ${fmt(st.height)} FT tall · the top floor (${ordinal(c.count)}) is ${fmt(hs[hs.length - 1])} FT to make up the difference.`;
  $('fitNote').textContent = notice || msg;
  $('fitNote').classList.toggle('warn', !!notice);
  notice = '';

  const desc = stacks.map((s, i) => (stacks.length > 1 ? `V${i + 1} ` : '') + plural(s.cfg.count, 'FLOOR')).join(' · ');
  onChange(desc);
}
