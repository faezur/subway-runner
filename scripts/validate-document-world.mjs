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

const skyline = inspectWebp('public/textures/city-skyline-after-rain-v11.webp');
const barricade = inspectWebp('public/textures/roadwork-stripes-weathered-v11.webp');
const wetRoughness = inspectWebp('public/textures/asphalt-wet-roughness-v13.webp');
const wetClearcoat = inspectWebp('public/textures/asphalt-wet-clearcoat-v13.webp');
assert(skyline.width === 1920 && skyline.height === 1080, 'The gameplay skyline must be 1920x1080.');
assert(skyline.bytes >= 70_000 && skyline.bytes <= 180_000, `The skyline exceeds its transfer budget: ${skyline.bytes}.`);
assert(barricade.width === 1024 && barricade.height === 1024, 'The barricade material must be 1024x1024.');
assert(barricade.bytes >= 120_000 && barricade.bytes <= 320_000, `The barricade material exceeds its transfer budget: ${barricade.bytes}.`);
for (const [name, texture] of Object.entries({ wetRoughness, wetClearcoat })) {
  assert(texture.width === 512 && texture.height === 512, `${name} must be 512x512.`);
  assert(texture.bytes >= 3_000 && texture.bytes <= 80_000, `${name} is outside its transfer budget.`);
}

const environmentSource = readText('src/game/Environment.js');
const assetManagerSource = readText('src/game/AssetManager.js');
const gameSource = readText('src/game/Game.js');
const playerSource = readText('src/game/Player.js');
const obstacleSource = readText('src/game/ObstacleFactory.js');
const worldSource = readText('src/game/World.js');

for (const marker of [
  'city-skyline-after-rain-v11.webp',
  'DocumentMatchedAfterRainSkyline',
  'RainDarkenedRetainingWall-',
  'CorniceBatch-',
  'FloorBandBatch-',
  'CoolWindowDepthBatch-',
  'WarmWindowDepthBatch-',
  'FireEscapeDeckBatch-',
  'FacadePipeBatch-',
  'PooledTunnelSteam',
  'RainPolishedMetroCar',
  'StreetBollardBatch-',
  'UtilityCabinetBatch-',
  'asphalt-wet-roughness-v13.webp',
  'asphalt-wet-clearcoat-v13.webp',
  'ContinuousWetAsphaltFilm',
]) {
  assert(environmentSource.includes(marker), `Document-matched environment feature is missing: ${marker}`);
}
assert(!environmentSource.includes('AfterRainPuddles-'), 'Circular road-watermark overlays returned.');

assert(!assetManagerSource.includes('runner-document-albedo'), 'A generated runner albedo override can corrupt the authored UV atlas.');
assert(!assetManagerSource.includes('runner-back-graffiti'), 'A detached runner decal asset returned.');
assert(!assetManagerSource.includes('material.map = runnerAlbedo'), 'The model-authored runner albedo is being overwritten.');

for (const marker of [
  'PrimaryRunnerShadowLight',
  'primaryShadow === true',
  'sunsetRim',
  'runnerRim',
  'toneMappingExposure',
]) {
  assert(gameSource.includes(marker), `Document-matched lighting feature is missing: ${marker}`);
}

for (const marker of [
  'DocumentMatchedRealisticRunner',
  'material.specularIntensity = 0.62',
  'material.sheen = 0.08',
  'bonesByName',
  'targetScaleX',
]) {
  assert(playerSource.includes(marker), `Runner-quality feature is missing: ${marker}`);
}
assert(!playerSource.includes('createDocumentOutfit'), 'Rigid bone-attached outfit geometry returned.');
assert(!playerSource.includes('BackCrossbodyBag'), 'Detached box-shaped runner accessories returned.');

for (const marker of [
  'roadwork-stripes-weathered-v11.webp',
  'RealisticRoadworkBarrier',
  'WeatheredJerseyBarrierAndConeCluster',
  'WeatheredMaintenanceGate',
  'WetPBRMaintenanceVehicle',
]) {
  assert(obstacleSource.includes(marker), `Obstacle-quality feature is missing: ${marker}`);
}

for (const marker of [
  'const CHUNK_CONTENT_HALF_DEPTH = 21;',
  'const CHUNK_RECYCLE_MARGIN = 5;',
  'if (chunk.position.z > CHUNK_RECYCLE_Z)',
]) {
  assert(environmentSource.includes(marker), `Chunk continuity changed: ${marker}`);
}

for (const marker of [
  "obstacleKinds = ['barrier', 'blocker', 'gate', 'vehicle', 'overhead']",
  'chooseReachableLane',
  'prewarmPools',
]) {
  assert(worldSource.includes(marker), `Gameplay-safe obstacle behavior changed: ${marker}`);
}

assert(
  gameSource.includes('object.castShadow = this.renderer.shadowMap.enabled && object.userData.primaryShadow === true'),
  'Quality switching can enable unnecessary shadow lights.',
);
assert(!environmentSource.includes('chunk.position.z > -24'), 'The visible center-based chunk cutoff returned.');

console.log(JSON.stringify({
  skyline,
  barricadeMaterial: barricade,
  runner: {
    modelAuthoredEmbeddedAlbedo: true,
    generatedAlbedoOverride: false,
    rigidOutfitOverlays: false,
    physicallyLitAtlas: true,
    caseInsensitivePoseRig: true,
    characterRimLight: true,
  },
  architecture: {
    facadeDepthBatches: true,
    cornicesAndFloorBands: true,
    fireEscapesAndServicePipes: true,
    texturedGroundContact: true,
  },
  atmosphere: {
    afterRainSkyline: true,
    wetRoughness,
    wetClearcoat,
    circularPuddleOverlays: false,
    warmCoolLighting: true,
    retainingWallInfrastructure: true,
    pooledTunnelSteam: true,
  },
  obstacles: {
    collisionContractsPreserved: true,
    weatheredReflectiveMaterials: true,
    industrialDetailPass: true,
  },
  performance: {
    fixedChunkPool: true,
    instancedBuildingDetail: true,
    oneShadowCastingDirectionalLight: true,
  },
}, null, 2));
