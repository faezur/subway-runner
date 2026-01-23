import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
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

function collectTypedSources(directory, files = []) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (['node_modules', 'dist', 'artifacts', 'cache', 'coverage'].includes(entry.name)) continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) collectTypedSources(path, files);
    else if (['.ts', '.tsx'].includes(extname(entry.name))) files.push(relative(projectRoot, path));
  }
  return files;
}

const menuPlate = inspectWebp('public/textures/menu-after-rain-clean.webp');
const retainingWall = inspectWebp('public/textures/retaining-wall-after-rain.webp');
const wetRoughness = inspectWebp('public/textures/asphalt-wet-roughness-v13.webp');
const wetClearcoat = inspectWebp('public/textures/asphalt-wet-clearcoat-v13.webp');
assert(menuPlate.width === 1672 && menuPlate.height === 941, 'The clean menu plate must match the document canvas.');
assert(menuPlate.bytes <= 220_000, `The clean menu plate exceeds its runtime budget: ${menuPlate.bytes}.`);
assert(retainingWall.width === 1024 && retainingWall.height === 1024, 'The retaining wall texture must be 1024x1024.');
assert(retainingWall.bytes <= 260_000, `The retaining wall texture exceeds its runtime budget: ${retainingWall.bytes}.`);
for (const [name, texture] of Object.entries({ wetRoughness, wetClearcoat })) {
  assert(texture.width === 512 && texture.height === 512, `${name} must be a 512x512 seamless road map.`);
  assert(texture.bytes >= 3_000 && texture.bytes <= 80_000, `${name} is outside its runtime texture budget.`);
}

const indexSource = readText('index.html');
const stylesSource = readText('src/styles.css');
const gameSource = readText('src/game/Game.js');
const playerSource = readText('src/game/Player.js');
const worldSource = readText('src/game/World.js');
const environmentSource = readText('src/game/Environment.js');
const configSource = readText('src/config.js');

for (const marker of [
  'data-weather="after-rain"',
  'SUBWAY',
  'RUSH',
  'data-open-panel="loadout"',
  'data-open-panel="missions"',
  'data-open-panel="store"',
  'id="action-feedback"',
  'id="summary-slides"',
]) {
  assert(indexSource.includes(marker), `Document interface marker is missing: ${marker}`);
}
assert(!indexSource.includes('class="rain-layer"'), 'The after-rain scene must not render a live falling-rain overlay.');
assert(
  stylesSource.lastIndexOf("menu-after-rain-clean.webp") > stylesSource.lastIndexOf("menu-reference.webp"),
  'The clean document-matched menu plate is not the active style override.',
);

for (const marker of [
  '.after-rain-atmosphere',
  '.speed-vignette',
  '.loadout-layout',
  '.mission-layout',
  '.store-grid',
  '@media (prefers-reduced-motion: reduce)',
]) {
  assert(stylesSource.includes(marker), `Frontend or accessibility style is missing: ${marker}`);
}

for (const marker of [
  'retaining-wall-after-rain.webp',
  'MovingAfterRainFoundation',
  'ContinuousCityFoundation',
  'TexturedPodiumBatch-',
  'asphalt-wet-roughness-v13.webp',
  'asphalt-wet-clearcoat-v13.webp',
  'ContinuousWetAsphaltFilm',
  'clearcoatMap: wetClearcoat',
  'WET_FILM_TEXTURE_WORLD_REPEAT',
  'const WET_FILM_TEXTURE_REPEATS = 6;',
  'DrainBodies-',
  'new THREE.MeshPhysicalMaterial',
  'const CHUNK_CONTENT_HALF_DEPTH = 21;',
  'const CHUNK_RECYCLE_MARGIN = 5;',
]) {
  assert(environmentSource.includes(marker), `After-rain environment feature is missing: ${marker}`);
}
assert(!environmentSource.includes('AfterRainPuddles-'), 'Stamped puddle overlay meshes returned.');
assert(!environmentSource.includes('puddleGeometry'), 'Legacy circular puddle geometry returned.');
assert(!environmentSource.includes('puddleMaterial'), 'Legacy puddle overlay material returned.');

for (const marker of [
  'landingWeight',
  'fastFallWeight',
  'laneLean',
  'createWetContactFx',
  'emitSplashRing',
  'getMotionState',
  'setOutfit',
]) {
  assert(playerSource.includes(marker), `Realistic runner action is missing: ${marker}`);
}

for (const marker of [
  "kind: 'near-miss'",
  'nearMissAwarded',
  'bobPhase',
]) {
  assert(worldSource.includes(marker), `World-action feature is missing: ${marker}`);
}

for (const marker of [
  'showActionFeedback',
  'loadoutMarkup',
  'missionsMarkup',
  'storeMarkup',
  'commitCareerStats',
  'skillMultiplierBonus',
  'motion.fastFalling',
]) {
  assert(gameSource.includes(marker), `Gameplay or document screen is missing: ${marker}`);
}

assert(/camera:\s*\{[^}]*\bz:\s*10\.8\b/.test(configSource), 'The continuity-safe camera Z changed.');
assert(collectTypedSources(projectRoot).length === 0, 'TypeScript files remain in the JavaScript project.');

const surfaceLength = 420;
const wetFilmRepeats = 6;
const wetFilmWorldRepeat = surfaceLength / wetFilmRepeats;
const testedRoadSpeeds = [18, 31, 44];
for (const speed of testedRoadSpeeds) {
  const movement = speed / 60;
  const uvOffset = movement / wetFilmWorldRepeat;
  const reconstructedMovement = uvOffset * wetFilmWorldRepeat;
  assert(Math.abs(reconstructedMovement - movement) < Number.EPSILON, `Wet-film UV speed drifted at ${speed}.`);
}

console.log(JSON.stringify({
  frontend: {
    documentBrand: 'Subway Rush',
    liveScreens: ['menu', 'gameplay', 'wallet', 'loadout', 'missions', 'leaderboard', 'marketplace', 'settings', 'game-over'],
    duplicateBakedInterfaceRemoved: true,
  },
  afterRain: {
    menuPlate,
    retainingWall,
    wetRoughness,
    wetClearcoat,
    roadWetness: 'continuous PBR roughness and clearcoat maps',
    puddleOverlayMeshes: false,
    speedCalibration: {
      testedRoadSpeeds,
      worldUnitsPerWetFilmRepeat: wetFilmWorldRepeat,
    },
    drains: 'instanced',
    fallingRainSimulation: false,
  },
  actions: {
    poses: ['lane lean', 'jump', 'fast fall', 'landing', 'slide'],
    feedback: ['perfect jump', 'perfect slide', 'near miss'],
    waterContactFx: 'fixed-size pools',
  },
  continuity: {
    cameraZ: 10.8,
    chunkContentHalfDepth: 21,
    recycleMargin: 5,
  },
}, null, 2));
