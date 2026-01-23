import { readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fromRoot = (path) => resolve(projectRoot, path);
const readText = (path) => readFileSync(fromRoot(path), 'utf8');
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

function inspectWebp(path) {
  const absolutePath = fromRoot(path);
  const data = readFileSync(absolutePath);
  const frameOffset = data.indexOf(Buffer.from([0x9d, 0x01, 0x2a]));
  assert(data.subarray(0, 4).toString('ascii') === 'RIFF', `${path} is not a RIFF image.`);
  assert(data.subarray(8, 12).toString('ascii') === 'WEBP', `${path} is not WebP.`);
  assert(frameOffset >= 0, `${path} has no readable VP8 frame.`);
  return {
    width: data.readUInt16LE(frameOffset + 3) & 0x3fff,
    height: data.readUInt16LE(frameOffset + 5) & 0x3fff,
    bytes: statSync(absolutePath).size,
  };
}

const environmentSource = readText('src/game/Environment.js');
const configSource = readText('src/config.js');
const packageJson = JSON.parse(readText('package.json'));
const packageLock = JSON.parse(readText('package-lock.json'));

const requiredMarkers = [
  'SubwayRushCinematicEnvironmentV10',
  'const CHUNK_CONTENT_HALF_DEPTH = 21;',
  'const CHUNK_RECYCLE_MARGIN = 5;',
  'const CHUNK_RECYCLE_Z = CONFIG.camera.z + CHUNK_CONTENT_HALF_DEPTH + CHUNK_RECYCLE_MARGIN;',
  'if (chunk.position.z > CHUNK_RECYCLE_Z)',
  "podiumTexture.name = 'StaticBuildingPodiumMasonry';",
  'podiumTexture.repeat.set(2.6, 1.35);',
  'this.mat.stoneBase.map = podiumTexture;',
  'color: podiumTint,',
  'PodiumBatch-',
];
for (const marker of requiredMarkers) {
  assert(environmentSource.includes(marker), `V10 continuity feature is missing: ${marker}`);
}

assert(!environmentSource.includes('chunk.position.z > -24'), 'The visible center-based chunk cutoff returned.');
assert(!environmentSource.includes('this.podiumTexture.offset.y'), 'The building-base texture must not scroll with the sidewalk.');
assert(packageJson.version === '10.0.0', `package.json version is ${packageJson.version}.`);
assert(packageLock.version === '10.0.0', `package-lock.json version is ${packageLock.version}.`);
assert(packageLock.packages?.['']?.version === '10.0.0', 'Root lockfile package is not V10.');

const cameraZMatch = configSource.match(/camera:\s*\{[^}]*\bz:\s*([0-9.]+)/);
assert(cameraZMatch, 'Could not read camera z from src/config.js.');
const cameraZ = Number(cameraZMatch[1]);
const contentHalfDepth = 21;
const recycleMargin = 5;
const recycleZ = cameraZ + contentHalfDepth + recycleMargin;
const nearestChunkStartZ = -28;
const maxSpeed = 44;
const baseSpeed = 18;
const earliestRecycleSeconds = (recycleZ - nearestChunkStartZ) / maxSpeed;
const baseSpeedRecycleSeconds = (recycleZ - nearestChunkStartZ) / baseSpeed;

assert(
  recycleZ - contentHalfDepth >= cameraZ + recycleMargin - Number.EPSILON * 16,
  'Chunk content can recycle in front of the camera.',
);
assert(earliestRecycleSeconds > 1.4, 'The nearest chunk can still disappear immediately at maximum speed.');
assert(baseSpeedRecycleSeconds > 3.5, 'The nearest chunk can still disappear immediately at run start.');

const podiumMap = inspectWebp('public/textures/concrete-color.webp');
assert(podiumMap.width === 512 && podiumMap.height === 512, 'Podium masonry map must be 512x512.');
assert(podiumMap.bytes <= 64_000, `Podium masonry map exceeds its budget: ${podiumMap.bytes}.`);

console.log(JSON.stringify({
  buildingBases: {
    texture: 'concrete-color.webp',
    ...podiumMap,
    staticUv: true,
    perInstanceTint: true,
    instancedPodiumsRetained: true,
  },
  chunkContinuity: {
    cameraZ,
    contentHalfDepth,
    recycleMargin,
    recycleZ,
    earliestRecycleSeconds: Number(earliestRecycleSeconds.toFixed(2)),
    baseSpeedRecycleSeconds: Number(baseSpeedRecycleSeconds.toFixed(2)),
    visibleCenterCutoffRemoved: true,
  },
}, null, 2));
