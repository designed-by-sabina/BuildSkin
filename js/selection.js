// The assemblies picked for this project (page 4, and the vocabulary / builder windows of page 5).
// Page 6 lists them on the right to apply to the massing. Stored in the browser as library ids:
// ids from data/assemblies.json, or "user-…" ids of assemblies saved to MY ASSEMBLIES.
// Windows share it through localStorage; listen with onSelectionChange.
import { storageGet, storageSet } from './common.js';
import { toLibraryAssembly, saveUserAssembly, listUserAssemblies } from './catalog.js';

const KEY = 'buildskin:selection';

export const getSelection = () => storageGet(KEY, []);
const put = ids => storageSet(KEY, [...new Set(ids)]);
export const addToSelection = id => put([...getSelection(), id]);
export const removeFromSelection = id => put(getSelection().filter(x => x !== id));
export const isSelected = id => getSelection().includes(id);

// A slot configuration (suggestion, vocabulary type, custom build) -> saved assembly -> selected.
// The same configuration is saved only once.
export function selectConfig(cat, config, name) {
  const same = listUserAssemblies().find(a => JSON.stringify(a.built_from) === JSON.stringify(config));
  let id = same?.id;
  if (!id) {
    const a = toLibraryAssembly(cat, config, { name });
    saveUserAssembly(a);
    id = a.id;
  }
  addToSelection(id);
  return id;
}

// Id of the saved assembly for a configuration, if it is selected
export function selectedIdFor(config) {
  const same = listUserAssemblies().find(a => JSON.stringify(a.built_from) === JSON.stringify(config));
  return same && isSelected(same.id) ? same.id : null;
}

export function onSelectionChange(fn) {
  window.addEventListener('storage', e => {
    if (e.key === null || e.key === KEY || e.key === 'buildskin:userAssemblies') fn();
  });
}
