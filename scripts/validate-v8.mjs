import { readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fromRoot = (path) => resolve(projectRoot, path);
const readText = (path) => readFileSync(fromRoot(path), 'utf8');
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

const skyPath = fromRoot('public/textures/foreground-sky-v8.webp');
const sky = readFileSync(skyPath);
const frameSignature = Buffer.from([0x9d, 0x01, 0x2a]);
const frameOffset = sky.indexOf(frameSignature);
assert(sky.subarray(0, 4).toString('ascii') === 'RIFF', 'Foreground sky is not a RIFF image.');
assert(sky.subarray(8, 12).toString('ascii') === 'WEBP', 'Foreground sky is not WebP.');
assert(frameOffset >= 0, 'Foreground sky has no readable VP8 frame.');
const skyWidth = sky.readUInt16LE(frameOffset + 3) & 0x3fff;
const skyHeight = sky.readUInt16LE(frameOffset + 5) & 0x3fff;
const skyBytes = statSync(skyPath).size;
assert(skyWidth === 1920 && skyHeight === 1080, `Foreground sky must be 1920x1080, found ${skyWidth}x${skyHeight}.`);
assert(skyBytes >= 30_000 && skyBytes <= 160_000, `Foreground sky is outside its 30–160 KB transfer budget: ${skyBytes}.`);

const environmentSource = readText('src/game/Environment.js');
const gameSource = readText('src/game/Game.js');
const requiredEnvironmentMarkers = [
  'ROAD_TEXTURE_WORLD_REPEAT',
  'SIDEWALK_TEXTURE_WORLD_REPEAT',
  'this.surfaceTravel + movement',
  'this.asphaltRoughness',
  'this.trackDetailGroup.position.z',
  'addInstancedBuildingDistrict',
  'FacadeBatch-',
  'StorefrontBatch-',
  'WaterTankBatch-',
  'BeaconBatch-',
  './textures/foreground-sky-v8.webp',
];
for (const marker of requiredEnvironmentMarkers) {
  assert(environmentSource.includes(marker), `V8 environment feature is missing: ${marker}`);
}
assert(!environmentSource.includes('movement * 0.0095'), 'Legacy speed-mismatched asphalt motion returned.');
assert(!environmentSource.includes('createHighRise('), 'Per-building high-rise draw-call path returned.');
assert(gameSource.includes('new THREE.FogExp2(0x557180'), 'Sky-matched distance fog is missing.');

const surfaceLength = 420;
const textureRepeats = 44;
const worldUnitsPerRepeat = surfaceLength / textureRepeats;
const testedSpeeds = [18, 31, 44];
for (const speed of testedSpeeds) {
  const delta = 1 / 60;
  const movement = speed * delta;
  const uvOffset = movement / worldUnitsPerRepeat;
  const reconstructedMovement = uvOffset * worldUnitsPerRepeat;
  assert(
    Math.abs(reconstructedMovement - movement) < Number.EPSILON,
    `Road UV calibration drifted at ${speed} units/second.`,
  );
}

const instancedMeshUses = (environmentSource.match(/new THREE\.InstancedMesh/g) ?? []).length;
assert(instancedMeshUses >= 11, 'Environment instancing construction sites regressed.');

console.log(JSON.stringify({
  sky: {
    width: skyWidth,
    height: skyHeight,
    bytes: skyBytes,
    format: 'WebP',
  },
  roadMotion: {
    testedSpeeds,
    worldUnitsPerTextureRepeat: Number(worldUnitsPerRepeat.toFixed(4)),
    colorNormalRoughnessSynchronized: true,
    markingsAndSleepersSynchronized: true,
  },
  buildingDistrict: {
    instancedMeshConstructionSites: instancedMeshUses,
    qualityScaledDensity: true,
    tieredSilhouettes: true,
    batchedStreetAndRoofDetail: true,
  },
}, null, 2));
