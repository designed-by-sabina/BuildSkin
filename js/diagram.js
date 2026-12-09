// BuildSkin diagram: the massing with its assemblies applied, drawn off-screen in the same ink style
// as the Build Skin page and rendered from the four corners (axon views). Used by the Export page.
import * as THREE from 'three';
import { EXISTING } from './common.js';
import { createMassingGroup, createFloorLines, baseMaterial, fitOrtho, inkRender } from './viewer.js';
import { floorLineGroups } from './floors-data.js';
import { createPanelGroup } from './panels.js';
import { patternCanvas } from './patterns.js';
import { lookFor, repeatFt } from './finish.js';
import { loadTile } from './dataset.js';

// Model north = -Z, east = +X. Each view looks at the building from that corner, from above.
export const AXON_VIEWS = [
  { id: 'NE', label: 'Northeast', dir: new THREE.Vector3(1, 0.85, -1).normalize() },
  { id: 'SE', label: 'Southeast', dir: new THREE.Vector3(1, 0.85, 1).normalize() },
  { id: 'SW', label: 'Southwest', dir: new THREE.Vector3(-1, 0.85, 1).normalize() },
  { id: 'NW', label: 'Northwest', dir: new THREE.Vector3(-1, 0.85, -1).normalize() },
];

// p: a project from project.js loadProject(). -> [{ id, label, url }] (PNG data URLs)
export async function renderAxons(p, { width = 1800, height = 1350 } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  const scene = new THREE.Scene();
  scene.add(createMassingGroup(p.massing));
  scene.add(createFloorLines(floorLineGroups(p.floorSet, p.massing)));
  scene.add(createPanelGroup(p.massing, p.panels));

  // Each panel in its assembly's real finish (textures loaded before rendering)
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const texture = (canvas, w, h) => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / w, 1 / h);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = maxAniso;
    return t;
  };
  const materials = new Map();
  const pending = [];
  const materialFor = id => {
    if (materials.has(id)) return materials.get(id);
    const m = baseMaterial();
    if (id === EXISTING) {
      m.color.set(0xffffff);
      m.map = texture(patternCanvas('existing'), 6, 6);
    } else {
      const look = lookFor(p.byId.get(id));
      m.color.set(look?.color ?? '#d9d9d6');
      const { w, h } = repeatFt(look);
      pending.push(loadTile(look).then(tile => {
        if (!tile) return;
        m.map = texture(tile, w, h);
        m.color.set(0xffffff);
        m.needsUpdate = true;
      }).catch(() => {}));
    }
    materials.set(id, m);
    return m;
  };
  for (const s of p.panels) {
    const id = p.assignments.get(s.key);
    if (id) s.mesh.material = materialFor(id);
  }
  await Promise.all(pending);

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000);
  const out = AXON_VIEWS.map(v => {
    fitOrtho(camera, p.massing.viewBounds, width / height, v.dir, new THREE.Vector3());
    camera.updateProjectionMatrix();
    inkRender(renderer, scene, camera, 3);
    return { id: v.id, label: v.label, url: renderer.domElement.toDataURL('image/png') };
  });

  scene.traverse(o => o.isLineSegments2 && o.geometry.dispose());
  materials.forEach(m => (m.map?.dispose(), m.dispose()));
  renderer.dispose();
  return out;
}
