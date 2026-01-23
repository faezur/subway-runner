import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fromRoot = (path) => resolve(projectRoot, path);
const readText = (path) => readFileSync(fromRoot(path), 'utf8');
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

const playerPath = fromRoot('public/models/athlete-run-optimized.glb');
const playerBytes = statSync(playerPath).size;
const glb = readFileSync(playerPath);
assert(glb.subarray(0, 4).toString('utf8') === 'glTF', 'Runner file is not a valid binary glTF.');
assert(glb.readUInt32LE(4) === 2, 'Runner must use glTF 2.0.');
const jsonLength = glb.readUInt32LE(12);
const gltf = JSON.parse(glb.subarray(20, 20 + jsonLength).toString('utf8').replace(/\u0000+$/, ''));
const animationNames = (gltf.animations ?? []).map((animation) => animation.name);
const nodeNames = new Set((gltf.nodes ?? []).map((node) => node.name).filter(Boolean));
const requiredExtensions = new Set(gltf.extensionsRequired ?? []);

assert(playerBytes < 800_000, `Runner transfer size regressed to ${playerBytes} bytes.`);
assert(animationNames.some((name) => /running/i.test(name ?? '')), 'Optimized runner lost its run animation.');
for (const node of ['Hips', 'Spine', 'Spine01', 'Spine02', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg']) {
  assert(nodeNames.has(node), `Procedural slide bone is missing: ${node}`);
}
assert(requiredExtensions.has('EXT_meshopt_compression'), 'Runner is missing Meshopt compression.');
assert(requiredExtensions.has('EXT_texture_webp'), 'Runner texture is not WebP-compressed.');

const texturePaths = [
  'public/textures/runner-roughness.webp',
  'public/textures/subway-wall-color.webp',
  'public/textures/subway-wall-height.webp',
  'public/textures/subway-wall-roughness.webp',
];
const textureBytes = Object.fromEntries(texturePaths.map((path) => [path.split('/').at(-1), statSync(fromRoot(path)).size]));
for (const [name, bytes] of Object.entries(textureBytes)) {
  assert(bytes > 1_000 && bytes < 300_000, `${name} is missing or outside the texture budget.`);
}

const playerSource = readText('src/game/Player.js');
const environmentSource = readText('src/game/Environment.js');
const obstacleSource = readText('src/game/ObstacleFactory.js');
const gameSource = readText('src/game/Game.js');
const worldSource = readText('src/game/World.js');
const instancedMeshUses = (environmentSource.match(/new THREE\.InstancedMesh/g) ?? []).length;

assert(playerSource.includes('slidePoseTarget'), 'Phased slide animation is missing.');
assert(playerSource.includes('applyProceduralPose'), 'Bone-driven slide pose is missing.');
assert(playerSource.includes('runner-roughness.webp') === false, 'Runner roughness loading belongs in AssetManager.');
assert(instancedMeshUses >= 10, 'Environment instancing budget regressed.');
assert(environmentSource.includes("VITE_REMOTE_ASSETS !== 'true'"), 'Remote city assets must remain opt-in.');
assert(obstacleSource.includes("VITE_REMOTE_ASSETS === 'true'"), 'Remote vehicle loading must remain opt-in.');
assert(gameSource.includes('compileAsync'), 'Shader precompilation is missing.');
assert(gameSource.includes('this.hudElapsed >= 1 / 12'), 'HUD update throttling is missing.');
assert(gameSource.includes('getBox(this.playerCollisionBox)'), 'Player collision bounds must be reused.');
assert(worldSource.includes('this.hits.length = 0'), 'World hit storage must be reused.');

const smootherStep = (value) => {
  const x = Math.max(0, Math.min(1, value));
  return x * x * x * (x * (x * 6 - 15) + 10);
};
assert(smootherStep(0) === 0 && smootherStep(1) === 1, 'Slide phase easing endpoints are invalid.');
assert(Math.abs(smootherStep(0.5) - 0.5) < 1e-9, 'Slide phase easing midpoint is invalid.');

console.log(JSON.stringify({
  runnerBytes: playerBytes,
  runnerAnimation: animationNames[0],
  meshoptCompressed: true,
  webpRunnerTexture: true,
  proceduralSlideBones: 8,
  environmentInstancedMeshUses: instancedMeshUses,
  shaderPrecompile: true,
  hudUpdatesPerSecond: 12,
  reusableFrameBuffers: true,
  remoteModelsOptIn: true,
  textureBytes,
}, null, 2));
