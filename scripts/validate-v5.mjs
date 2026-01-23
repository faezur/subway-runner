const CONFIG = {
  lanes: [-2.8, 0, 2.8],
  baseSpeed: 18,
  maxSpeed: 44,
  cameraZ: 10.8,
  despawnZ: 6.2,
  slideHeight: 0.88,
};

const laneIds = [0, 1, 2];
let safeLane = 1;
let doubleBlockCooldown = 0;
let actionCooldown = 0;
let recoveryRows = 2;
let lastPattern = 'clear';
let rowNumber = 0;
let slideRows = 0;
let jumpRows = 0;
let doubleRows = 0;

function seeded(seed) {
  let value = seed + 0x6D2B79F5;
  value = Math.imul(value ^ (value >>> 15), value | 1);
  value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
  return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
}

function chooseReachableLane(current) {
  const candidates = laneIds.filter((lane) => Math.abs(lane - current) <= 1 && lane !== current);
  return candidates[Math.floor(seeded(rowNumber * 43 + 11) * candidates.length)] ?? current;
}

for (let i = 0; i < 100000; i += 1) {
  const difficulty = i / 100000;
  const roll = seeded(rowNumber * 911 + 37);
  const canDoubleBlock = doubleBlockCooldown === 0 && recoveryRows === 0 && difficulty > 0.35 && lastPattern !== 'double';
  const canAction = actionCooldown === 0 && recoveryRows === 0;
  let nextSafeLane = safeLane;
  let blockedLanes = [];
  let forcedJumpLane = null;
  let forcedSlideLane = null;
  let pattern = 'clear';

  if (recoveryRows > 0 || roll < 0.17) {
    recoveryRows = Math.max(0, recoveryRows - 1);
  } else if (roll < 0.45) {
    pattern = 'single';
    const candidates = laneIds.filter((lane) => lane !== safeLane);
    blockedLanes = [candidates[Math.floor(seeded(rowNumber + 5) * candidates.length)] ?? 0];
  } else if (canAction && roll < 0.61 && lastPattern !== 'jump') {
    pattern = 'jump';
    forcedJumpLane = safeLane;
    actionCooldown = 2;
    jumpRows += 1;
  } else if (canAction && difficulty > 0.08 && roll < 0.76 && lastPattern !== 'slide') {
    pattern = 'slide';
    forcedSlideLane = safeLane;
    actionCooldown = 2;
    recoveryRows = 1;
    slideRows += 1;
  } else if (canDoubleBlock && roll < 0.88) {
    pattern = 'double';
    nextSafeLane = chooseReachableLane(safeLane);
    blockedLanes = laneIds.filter((lane) => lane !== nextSafeLane);
    doubleBlockCooldown = 3;
    recoveryRows = 1;
    doubleRows += 1;
  } else {
    pattern = 'switch';
    nextSafeLane = chooseReachableLane(safeLane);
    blockedLanes = [safeLane];
  }

  const blockedSet = new Set(blockedLanes);
  if (forcedJumpLane !== null) blockedSet.delete(forcedJumpLane);
  if (forcedSlideLane !== null) blockedSet.delete(forcedSlideLane);
  if (laneIds.every((lane) => blockedSet.has(lane))) throw new Error(`All lanes blocked at row ${i}`);
  if (Math.abs(nextSafeLane - safeLane) > 1) throw new Error(`Unreachable lane transition at row ${i}`);
  if (pattern === 'slide' && lastPattern === 'slide') throw new Error(`Consecutive slide rows at ${i}`);
  if (pattern === 'jump' && lastPattern === 'jump') throw new Error(`Consecutive jump rows at ${i}`);

  safeLane = nextSafeLane;
  lastPattern = pattern;
  rowNumber += 1;
  doubleBlockCooldown = Math.max(0, doubleBlockCooldown - 1);
  actionCooldown = Math.max(0, actionCooldown - 1);
}

const standing = { min: 0.16, max: 2.03 };
const sliding = { min: 0.16, max: 0.96 };
const overhead = { min: 1.76, max: 2.38 };
const intersects = (a, b) => a.max >= b.min && a.min <= b.max;
if (!intersects(standing, overhead)) throw new Error('Standing runner should hit overhead beam.');
if (intersects(sliding, overhead)) throw new Error('Sliding runner should clear overhead beam.');
if (!(CONFIG.despawnZ < CONFIG.cameraZ)) throw new Error('Objects are not removed before reaching camera.');

console.log(JSON.stringify({
  rows: 100000,
  slideRows,
  jumpRows,
  doubleRows,
  standingHitsOverhead: true,
  slidingClearsOverhead: true,
  cameraSafeDespawn: true,
}, null, 2));
