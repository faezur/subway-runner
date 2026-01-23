import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { createServer } from 'vite';

globalThis.self ??= globalThis;
globalThis.ProgressEvent ??= class ProgressEvent {
  constructor(type, init = {}) {
    this.type = type;
    Object.assign(this, init);
  }
};
globalThis.createImageBitmap ??= async () => ({ width: 1, height: 1, close() {} });

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const vite = await createServer({
  root: projectRoot,
  configFile: false,
  appType: 'custom',
  server: { middlewareMode: true, hmr: false },
  optimizeDeps: { noDiscovery: true, include: [] },
});
const { Player } = await vite.ssrLoadModule('/src/game/Player.js');
const bytes = await readFile(resolve(projectRoot, 'public/models/athlete-run-optimized.glb'));
const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const gltf = await loader.parseAsync(buffer, './');
const player = new Player({ root: gltf.scene, animations: gltf.animations, sourceUrl: null });

function renderedBounds(root) {
  root.updateMatrixWorld(true);
  const bounds = new THREE.Box3();
  const vertex = new THREE.Vector3();
  let skinnedVertices = 0;
  let rigidOverlayMeshes = 0;
  root.traverse((object) => {
    if (!object.visible) return;
    if (object instanceof THREE.SkinnedMesh) {
      object.skeleton.update();
      const position = object.geometry.getAttribute('position');
      for (let index = 0; index < position.count; index += 1) {
        vertex.fromBufferAttribute(position, index);
        object.applyBoneTransform(index, vertex);
        vertex.applyMatrix4(object.matrixWorld);
        bounds.expandByPoint(vertex);
      }
      skinnedVertices += position.count;
    } else if (object instanceof THREE.Mesh && object.geometry) {
      object.geometry.computeBoundingBox();
      if (object.geometry.boundingBox) {
        bounds.union(object.geometry.boundingBox.clone().applyMatrix4(object.matrixWorld));
        rigidOverlayMeshes += 1;
      }
    }
  });
  if (bounds.isEmpty()) throw new Error('No rendered runner geometry was found.');
  return { bounds, skinnedVertices, rigidOverlayMeshes };
}

function step(seconds, speed = 24) {
  const frame = 1 / 120;
  for (let elapsed = 0; elapsed < seconds; elapsed += frame) player.update(frame, speed);
}

player.reset();
step(0.12);
const standing = renderedBounds(player.visual);

if (!player.slide()) throw new Error('Ground slide did not start.');
step(0.36);
const sliding = renderedBounds(player.visual);
const slideCollision = player.getBox(new THREE.Box3());

step(0.8);
const recovered = renderedBounds(player.visual);

const standingSize = standing.bounds.getSize(new THREE.Vector3());
const slidingSize = sliding.bounds.getSize(new THREE.Vector3());
const recoveredSize = recovered.bounds.getSize(new THREE.Vector3());
const heightRatio = slidingSize.y / standingSize.y;
const recoveryRatio = recoveredSize.y / standingSize.y;
const overheadBeamBottom = 1.86;

const summary = {
  skinnedVertices: standing.skinnedVertices,
  rigidOverlayMeshes: standing.rigidOverlayMeshes,
  standingHeight: Number(standingSize.y.toFixed(3)),
  slidingHeight: Number(slidingSize.y.toFixed(3)),
  slideHeightRatio: Number(heightRatio.toFixed(3)),
  recoveredHeight: Number(recoveredSize.y.toFixed(3)),
  slideCollisionMaxY: Number(slideCollision.max.y.toFixed(3)),
  visualBeamClearance: Number((overheadBeamBottom - sliding.bounds.max.y).toFixed(3)),
};
await vite.close();
console.log(JSON.stringify(summary, null, 2));

if (heightRatio >= 0.82) throw new Error(`Slide silhouette is not low enough: ${heightRatio.toFixed(3)}`);
if (heightRatio <= 0.62) throw new Error(`Slide silhouette is excessively squashed: ${heightRatio.toFixed(3)}`);
if (standing.bounds.max.y <= overheadBeamBottom) throw new Error('Standing silhouette should intersect the overhead beam.');
if (sliding.bounds.max.y >= overheadBeamBottom) throw new Error('Sliding silhouette clips the overhead beam.');
if (slideCollision.max.y >= 1.76) throw new Error('Slide collision does not clear the overhead beam.');
if (Math.abs(recoveryRatio - 1) > 0.08) throw new Error(`Runner did not recover its standing proportions: ${recoveryRatio.toFixed(3)}`);
if (standing.rigidOverlayMeshes !== 0) throw new Error(`Rigid runner overlays returned: ${standing.rigidOverlayMeshes}`);
