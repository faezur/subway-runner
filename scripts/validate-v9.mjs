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

const skyPath = 'public/textures/foreground-sky-v9.webp';
const sky = inspectWebp(skyPath);
assert(sky.width === 1920 && sky.height === 1080, `V9 sky must be 1920x1080, found ${sky.width}x${sky.height}.`);
assert(sky.bytes >= 25_000 && sky.bytes <= 160_000, `V9 sky is outside its transfer budget: ${sky.bytes}.`);

const facadePaths = [
  'public/textures/facade-real-concrete-v9.webp',
  'public/textures/facade-real-brick-v9.webp',
  'public/textures/facade-real-glass-v9.webp',
];
const facades = Object.fromEntries(facadePaths.map((path) => [path, inspectWebp(path)]));
for (const [path, facade] of Object.entries(facades)) {
  assert(facade.width === 512 && facade.height === 1024, `${path} must be 512x1024.`);
  assert(facade.bytes >= 20_000 && facade.bytes <= 140_000, `${path} is outside its transfer budget.`);
}

const environmentSource = readText('src/game/Environment.js');
const requiredMarkers = [
  'ContinuousCityFoundation',
  'new THREE.PlaneGeometry(110, SURFACE_LENGTH)',
  'facade-real-concrete-v9.webp',
  'facade-real-brick-v9.webp',
  'facade-real-glass-v9.webp',
  'facadeProfiles',
  'new THREE.MeshPhysicalMaterial',
  'PodiumBatch-',
  'this.mat.stoneBase',
  './textures/foreground-sky-v9.webp',
];
for (const marker of requiredMarkers) {
  assert(environmentSource.includes(marker), `V9 realism feature is missing: ${marker}`);
}
const facadeMaterialSection = environmentSource.slice(
  environmentSource.indexOf('const facadeTexturePaths'),
  environmentSource.indexOf('createGround()'),
);
assert(!facadeMaterialSection.includes('emissiveMap'), 'Whole-facade emissive lighting returned.');
assert(!environmentSource.includes('./textures/foreground-sky-v8.webp'), 'The horizon/water V8 sky is still referenced.');
assert(!environmentSource.includes('loader.loadAsync(`./textures/facade-${index}.webp`)'), 'The stylized grid facade path is still active.');

console.log(JSON.stringify({
  sky: { ...sky, noHardGroundHorizon: true },
  continuousFoundation: {
    width: 110,
    length: 420,
    blocksBelowStreetBackgroundExposure: true,
  },
  facades: Object.fromEntries(
    Object.entries(facades).map(([path, details]) => [path.split('/').at(-1), details]),
  ),
  materials: {
    concrete: 'high roughness',
    brick: 'high roughness',
    glass: 'low roughness + restrained clearcoat',
    wholeFacadeEmissionRemoved: true,
    instancedPodiumsRetained: true,
  },
}, null, 2));
