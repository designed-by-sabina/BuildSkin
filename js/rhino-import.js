// Rhino .3dm -> OBJ text, in the browser. Same rules as tools/3dm_to_obj.py: uses the render
// meshes saved in the file (Rhino saves them by default; a file without them needs a shaded view
// and a save in Rhino), converts to Y-up (Rhino +Y becomes OBJ -Z, so north stays north).
// rhino3dm.js (McNeel, MIT) is loaded from jsdelivr only when a .3dm is dropped.
const RHINO_URL = 'https://cdn.jsdelivr.net/npm/rhino3dm@8.35.0/rhino3dm.module.min.js';

let rhinoPromise = null;
export function loadRhino(url = RHINO_URL) {
  if (!rhinoPromise) {
    rhinoPromise = import(url).then(m => m.default({ locateFile: f => url.replace(/[^/]*$/, f) }));
  }
  return rhinoPromise;
}

// Feet, inches and metric units the massing reader knows
function unitsOf(rhino, model) {
  const u = model.settings().modelUnitSystem;
  const U = rhino.UnitSystem;
  if (u === U.Inches) return 'in';
  if (u === U.Meters) return 'm';
  if (u === U.Centimeters) return 'cm';
  if (u === U.Millimeters) return 'mm';
  return 'ft';
}

function meshOf(rhino, geom) {
  const T = rhino.ObjectType;
  if (geom.objectType === T.Mesh) return geom;
  if (geom.objectType === T.Extrusion) return geom.getMesh(rhino.MeshType.Any);
  if (geom.objectType === T.Brep) {
    const faces = geom.faces();
    const joined = new rhino.Mesh();
    for (let i = 0; i < faces.count; i++) {
      const m = faces.get(i).getMesh(rhino.MeshType.Any);
      if (!m) return null;
      joined.append(m);
    }
    return joined;
  }
  return null;
}

// bytes (ArrayBuffer) -> { text, units, meshes, skipped }
export function convert3dm(rhino, bytes, name = 'model') {
  const model = rhino.File3dm.fromByteArray(new Uint8Array(bytes));
  if (!model) throw new Error(`Could not read ${name}`);
  const units = unitsOf(rhino, model);
  const lines = [`# from ${name}, units: ${units}, Y-up`];
  let base = 1;
  let meshes = 0;
  let skipped = 0;
  const objects = model.objects();
  for (let n = 0; n < objects.count; n++) {
    const obj = objects.get(n);
    const mesh = meshOf(rhino, obj.geometry());
    if (!mesh || !mesh.vertices().count) {
      skipped++;
      continue;
    }
    meshes++;
    lines.push(`o ${obj.attributes().name || 'object_' + n}`);
    const verts = mesh.vertices();
    for (let i = 0; i < verts.count; i++) {
      const [x, y, z] = verts.get(i);
      lines.push(`v ${x.toFixed(6)} ${z.toFixed(6)} ${(-y).toFixed(6)}`);
    }
    const faces = mesh.faces();
    for (let i = 0; i < faces.count; i++) {
      const [a, b, c, d] = faces.get(i);
      const idx = c === d ? [a, b, c] : [a, b, c, d];
      lines.push('f ' + idx.map(k => base + k).join(' '));
    }
    base += verts.count;
  }
  if (!meshes) throw new Error(`${name} has no render meshes. Open it in Rhino, shade the view and save it again`);
  return { text: lines.join('\n') + '\n', units, meshes, skipped };
}
