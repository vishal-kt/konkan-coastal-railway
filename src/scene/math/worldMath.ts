/**
 * Pure mathematical model for the Konkan Coastal Railway world.
 * Zero DOM or Three.js dependencies so all elevation, spline, crossing state,
 * train kinematics, and collision logic can be unit-tested deterministically.
 *
 * Coordinate system (1 unit = 1 meter, right-handed Y-up):
 *   +Z = Inland / East (uphill descending road starting at z = 44m)
 *   -Z = Seaward / West (Arabian Sea & setting sun)
 *   +X = North (right when facing the sea)
 *   -X = South (left when facing the sea)
 *    Y = Elevation above mean Arabian Sea level (y = 0)
 */

export const WORLD_CONSTANTS = {
  SEA_LEVEL: 0.0,
  TRACK_RAIL_TOP_Y: 4.35,
  TRACK_BED_Y: 4.2,
  BROAD_GAUGE_M: 1.676, // Authentic Indian Railways Broad Gauge (5 ft 6 in)
  OHE_CONTACT_WIRE_Y: 9.85, // 5.50m above rail top (authentic 25kV Indian OHE)
  OHE_CATENARY_ANCHOR_Y: 11.25,
  ROAD_HALF_WIDTH: 3.3,
  NH66_Z: -14.5,
  NH66_HALF_WIDTH: 3.6,
  NH66_Y: 3.85,
  SEAWALL_Z: -18.8,
  BARRIER_INLAND_Z: 5.1,
  BARRIER_SEAWARD_Z: -5.1,
  PLAYER_EYE_HEIGHT: 1.7,
  TRAIN_PATH_HALF_LENGTH: 320,
  LOCO_LENGTH: 20.5,
  COACH_LENGTH: 23.2,
  COACH_GAP: 0.65,
  COACH_COUNT: 8,
} as const;

export type CrossingPhase =
  | 'IDLE'
  | 'WARNING'
  | 'CLOSING'
  | 'TRAIN_APPROACHING'
  | 'TRAIN_PASSING'
  | 'OPENING';

export interface CrossingState {
  phase: CrossingPhase;
  phaseTime: number;
  /** 0 = fully raised (vertical/open), 1 = fully lowered (horizontal/closed) */
  barrierClosed: number;
  /** True while crossing warning lamps & bell should be active */
  warningActive: boolean;
  /** Blinking phase toggle (0 or 1) for alternating red warning lamps */
  lampBlinkIndex: 0 | 1;
  /** Train nose distance along track s (meters, negative = south/left, positive = north/right) */
  trainNoseS: number;
  /** Current train speed along track in m/s */
  trainSpeed: number;
  /** True when the train is visible/active on the track */
  trainActive: boolean;
  /** Seconds remaining until the next automatic crossing cycle when IDLE */
  cooldownRemaining: number;
}

export interface TrackSample {
  x: number;
  y: number;
  z: number;
  tangentX: number;
  tangentZ: number;
  yaw: number;
}

export interface Vec2 {
  x: number;
  z: number;
}

export interface CollisionResult {
  x: number;
  z: number;
  blockedByTrack: boolean;
  blockedBySea: boolean;
  blockedByObstacle: boolean;
}

export interface BoxObstacle {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  label?: string;
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Centerline Z coordinate of the coastal railway track as a function of X.
 * Straight through the level crossing (|x| <= 28) for clean road intersection,
 * then curves gently seaward/inland along the Konkan coastline.
 */
export function getTrackZAtX(x: number): number {
  const absX = Math.abs(x);
  if (absX <= 28) return 0;
  const excess = absX - 28;
  // Gentle coastal S-curve: curves slightly seaward to the south (-X) and slightly inland/seaward to the north (+X)
  const curve = Math.min(18, excess * excess * 0.00055);
  return x < 0 ? -curve * 0.65 : -curve * 0.45;
}

/**
 * Sample track world position and forward tangent (traveling from -X to +X) at track coordinate s (approx X in meters).
 */
export function getTrackSample(s: number): TrackSample {
  const x = s;
  const z = getTrackZAtX(x);
  const eps = 0.5;
  const zPrev = getTrackZAtX(x - eps);
  const zNext = getTrackZAtX(x + eps);
  const dx = eps * 2;
  const dz = zNext - zPrev;
  const len = Math.hypot(dx, dz) || 1;
  const tangentX = dx / len;
  const tangentZ = dz / len;
  // Yaw in Three.js Y-up where local +Z is forward -> atan2(tangentX, tangentZ)
  const yaw = Math.atan2(tangentX, tangentZ);
  return {
    x,
    y: WORLD_CONSTANTS.TRACK_RAIL_TOP_Y,
    z,
    tangentX,
    tangentZ,
    yaw,
  };
}

/**
 * Elevation of the descending Konkan coastal road along x = 0 as a function of z.
 * Starts high at z = 54 (y ≈ 12.0m), descends cleanly toward the level crossing at z = 0 (y = 4.30m),
 * then gently steps down to the coastal NH-66 road at z = -14.5 (y = 3.85m).
 */
export function getRoadHeightAtZ(z: number): number {
  if (z >= 6.5) {
    // Smooth descending slope from z = 6.5 (y = 4.30) up to z = 64 (y = 13.4)
    const dist = z - 6.5;
    const rampIn = smoothstep(0, 8, dist);
    const linearRise = dist * 0.162; // ~9.2 degree coastal hill descent
    const gentleCrest = Math.sin(clamp(dist / 52, 0, 1) * Math.PI * 0.5) * 0.65;
    return 4.3 + linearRise * (0.72 + 0.28 * rampIn) + gentleCrest * rampIn;
  }
  if (z >= -4.8) {
    // Level crossing apron flush with rail top (4.35) minus tiny flange groove
    const t = smoothstep(-4.8, 6.5, z);
    return lerp(4.26, 4.32, t);
  }
  if (z >= -11.0) {
    // Smooth ramp down from crossing (-4.8, y=4.26) to NH-66 (-11.0, y=3.85)
    const t = smoothstep(-4.8, -11.0, z);
    return lerp(4.26, WORLD_CONSTANTS.NH66_Y, t);
  }
  return WORLD_CONSTANTS.NH66_Y;
}

/**
 * Deterministic low-frequency organic coastal noise for natural Konkan hills and terrain.
 */
export function terrainNoise(x: number, z: number): number {
  const n1 = Math.sin(x * 0.032 + 0.7) * Math.cos(z * 0.028 - 0.4);
  const n2 = Math.sin(x * 0.071 - z * 0.053 + 1.9) * 0.45;
  const n3 = Math.cos(x * 0.14 + z * 0.11 - 0.8) * 0.18;
  return n1 + n2 + n3;
}

/**
 * Continuous heightfield for the entire Konkan coastal terrain (in meters above sea level).
 * Guarantees smooth transitions into the descending road, railway embankment, NH-66 coastal road,
 * beach slope, and submerged seabed.
 */
export function getGroundHeight(x: number, z: number): number {
  const trackZ = getTrackZAtX(x);
  const distToTrack = Math.abs(z - trackZ);
  const distToMainRoad = Math.abs(x);
  const distToNH66 = Math.abs(z - WORLD_CONSTANTS.NH66_Z);

  // Base coastal slope profile from ocean (-Z) to Konkan hills (+Z)
  let baseHeight: number;
  if (z < -36) {
    // Offshore seabed sloping beneath the Arabian Sea
    baseHeight = -2.2 - smoothstep(-36, -90, z) * 4.5 + terrainNoise(x, z) * 0.35;
  } else if (z < WORLD_CONSTANTS.SEAWALL_Z) {
    // Beach & rocky laterite foreshore transitioning from seawall base (~2.2m) to water (-0.8m)
    const beachT = smoothstep(-36, WORLD_CONSTANTS.SEAWALL_Z, z);
    baseHeight = lerp(-1.2, 2.35, beachT) + terrainNoise(x * 1.4, z * 1.4) * 0.28;
  } else if (z < 6.5) {
    // Coastal shelf holding NH-66 and the railway embankment
    const shelfT = smoothstep(WORLD_CONSTANTS.SEAWALL_Z, 6.5, z);
    baseHeight = lerp(3.82, 4.3, shelfT) + terrainNoise(x, z) * 0.25;
  } else {
    // Rising Konkan laterite hills framing both sides of the descending road
    const inlandDist = z - 6.5;
    const hillRise = inlandDist * 0.175 + smoothstep(8, 70, inlandDist) * 3.8;
    // Extra flanking laterite hill shoulders away from x=0 to create the iconic valley framing
    const flankRise =
      smoothstep(6, 32, distToMainRoad) *
      (2.4 + smoothstep(0, 40, inlandDist) * 5.2 + Math.max(0, terrainNoise(x * 0.8, z * 0.8)) * 2.8);
    // Keep a gentle village terrace on the right (x in 5..24, z in 12..34) for coastal houses & chai stall
    const terraceMask =
      smoothstep(4.5, 8.5, x) *
      (1 - smoothstep(22, 30, x)) *
      smoothstep(10, 15, z) *
      (1 - smoothstep(32, 40, z));
    const organic = terrainNoise(x, z) * (0.65 + smoothstep(10, 60, distToMainRoad) * 1.4);
    const naturalHill = 4.3 + hillRise + flankRise + organic;
    const roadRef = getRoadHeightAtZ(z);
    baseHeight = lerp(naturalHill, roadRef + 0.15, terraceMask * 0.72);
  }

  // Blend smoothly into the railway embankment corridor
  if (distToTrack < 9.5) {
    const railBlend = 1 - smoothstep(3.0, 9.5, distToTrack);
    baseHeight = lerp(baseHeight, WORLD_CONSTANTS.TRACK_BED_Y, railBlend);
  }

  // Blend smoothly into the NH-66 coastal road corridor
  if (distToNH66 < 7.5 && z > WORLD_CONSTANTS.SEAWALL_Z - 0.5) {
    const nhBlend = 1 - smoothstep(3.8, 7.5, distToNH66);
    baseHeight = lerp(baseHeight, WORLD_CONSTANTS.NH66_Y, nhBlend);
  }

  // Blend cleanly into the descending main coastal road (x near 0, z from -14.5 to 64)
  if (z >= -15.5 && z <= 66 && distToMainRoad < 9.0) {
    const roadY = getRoadHeightAtZ(z);
    const roadBlend = 1 - smoothstep(WORLD_CONSTANTS.ROAD_HALF_WIDTH + 0.8, 9.0, distToMainRoad);
    baseHeight = lerp(baseHeight, roadY, roadBlend);
  }

  return baseHeight;
}

/**
 * Total length of the WAP-7 locomotive + 8 LHB coaches train consist.
 */
export function getTotalTrainLength(): number {
  return (
    WORLD_CONSTANTS.LOCO_LENGTH +
    WORLD_CONSTANTS.COACH_COUNT * (WORLD_CONSTANTS.COACH_LENGTH + WORLD_CONSTANTS.COACH_GAP)
  );
}

/**
 * Initial crossing state: starts with a short 6-second scenic countdown so the user
 * enjoys the calm coastal view briefly before the first train sequence begins automatically.
 */
export function createInitialCrossingState(initialCooldown = 6.0): CrossingState {
  return {
    phase: 'IDLE',
    phaseTime: 0,
    barrierClosed: 0,
    warningActive: false,
    lampBlinkIndex: 0,
    trainNoseS: -WORLD_CONSTANTS.TRAIN_PATH_HALF_LENGTH,
    trainSpeed: 0,
    trainActive: false,
    cooldownRemaining: initialCooldown,
  };
}

/**
 * Manually trigger a train sequence immediately (when IDLE or OPENING).
 */
export function triggerCrossingSequence(state: CrossingState): CrossingState {
  if (state.phase === 'IDLE' || state.phase === 'OPENING') {
    return {
      ...state,
      phase: 'WARNING',
      phaseTime: 0,
      warningActive: true,
      cooldownRemaining: 0,
    };
  }
  return state;
}

/**
 * Deterministic crossing & train state machine step.
 * Sequence:
 *   IDLE (22s cooldown) ->
 *   WARNING (3.2s lights flash, traffic stops) ->
 *   CLOSING (4.0s barrier arms lower smoothly from 0 to 1) ->
 *   TRAIN_APPROACHING (train accelerates smoothly from -320m toward crossing) ->
 *   TRAIN_PASSING (loco + 8 LHB coaches pass crossing at ~19 m/s / ~68 km/h until tail clears +25m) ->
 *   OPENING (3.5s barrier arms rise smoothly back to 0) -> IDLE
 */
export function stepCrossingState(state: CrossingState, dt: number): CrossingState {
  const safeDt = clamp(dt, 0, 0.1);
  const next: CrossingState = { ...state, phaseTime: state.phaseTime + safeDt };
  const totalTrainLen = getTotalTrainLength();
  const cruiseSpeed = 19.5; // ~70 km/h authentic Konkan passenger express speed

  switch (state.phase) {
    case 'IDLE': {
      next.barrierClosed = 0;
      next.warningActive = false;
      next.trainActive = false;
      next.trainSpeed = 0;
      next.trainNoseS = -WORLD_CONSTANTS.TRAIN_PATH_HALF_LENGTH;
      next.cooldownRemaining = Math.max(0, state.cooldownRemaining - safeDt);
      if (next.cooldownRemaining <= 0) {
        next.phase = 'WARNING';
        next.phaseTime = 0;
        next.warningActive = true;
      }
      break;
    }

    case 'WARNING': {
      next.warningActive = true;
      next.barrierClosed = 0;
      next.trainActive = false;
      if (next.phaseTime >= 3.2) {
        next.phase = 'CLOSING';
        next.phaseTime = 0;
      }
      break;
    }

    case 'CLOSING': {
      next.warningActive = true;
      const closeDuration = 4.0;
      next.barrierClosed = smoothstep(0, closeDuration, next.phaseTime);
      next.trainActive = false;
      if (next.phaseTime >= closeDuration) {
        next.barrierClosed = 1;
        next.phase = 'TRAIN_APPROACHING';
        next.phaseTime = 0;
        next.trainActive = true;
        next.trainNoseS = -225;
        next.trainSpeed = 14.0;
      }
      break;
    }

    case 'TRAIN_APPROACHING': {
      next.warningActive = true;
      next.barrierClosed = 1;
      next.trainActive = true;
      next.trainSpeed = lerp(state.trainSpeed, cruiseSpeed, clamp(safeDt * 0.9, 0, 1));
      next.trainNoseS = state.trainNoseS + next.trainSpeed * safeDt;
      if (next.trainNoseS >= -16) {
        next.phase = 'TRAIN_PASSING';
        next.phaseTime = 0;
      }
      break;
    }

    case 'TRAIN_PASSING': {
      next.warningActive = true;
      next.barrierClosed = 1;
      next.trainActive = true;
      const tailS = state.trainNoseS - totalTrainLen;
      // Gently ease speed slightly when far past the crossing
      const targetSpeed = tailS > 65 ? 16.5 : cruiseSpeed;
      next.trainSpeed = lerp(state.trainSpeed, targetSpeed, clamp(safeDt * 0.8, 0, 1));
      next.trainNoseS = state.trainNoseS + next.trainSpeed * safeDt;
      // Only open barriers after the tail of the last coach has cleared the crossing safely (+24m)
      const nextTailS = next.trainNoseS - totalTrainLen;
      if (nextTailS >= 24) {
        next.phase = 'OPENING';
        next.phaseTime = 0;
      }
      break;
    }

    case 'OPENING': {
      const openDuration = 3.5;
      next.barrierClosed = 1 - smoothstep(0, openDuration, next.phaseTime);
      next.warningActive = next.barrierClosed > 0.15;
      // Keep train gliding smoothly out of view until off-map
      if (state.trainActive) {
        next.trainSpeed = state.trainSpeed;
        next.trainNoseS = state.trainNoseS + next.trainSpeed * safeDt;
        if (next.trainNoseS - totalTrainLen > WORLD_CONSTANTS.TRAIN_PATH_HALF_LENGTH) {
          next.trainActive = false;
        }
      }
      if (next.phaseTime >= openDuration) {
        next.barrierClosed = 0;
        next.warningActive = false;
        next.phase = 'IDLE';
        next.phaseTime = 0;
        next.cooldownRemaining = 20.0;
      }
      break;
    }
  }

  // Alternating ~1.4 Hz warning lamp blink
  next.lampBlinkIndex = next.warningActive && Math.floor(next.phaseTime * 2.8) % 2 === 1 ? 1 : 0;
  return next;
}

/**
 * Determines whether a road vehicle approaching the crossing from +Z or -Z must stop.
 * Guarantees no vehicle ever enters the barrier zone when warning/closing/passing.
 */
export function shouldTrafficStop(
  vehicleZ: number,
  direction: 1 | -1, // -1 = heading seaward toward crossing, +1 = heading inland toward crossing
  crossingState: CrossingState,
): boolean {
  if (!crossingState.warningActive && crossingState.barrierClosed < 0.05) {
    return false;
  }
  if (direction === -1) {
    // Heading downhill (+Z -> -Z): stop before inland stop line at z = 7.4m
    return vehicleZ >= 6.8 && vehicleZ <= 16.5;
  }
  // Heading uphill (-Z -> +Z): stop before seaward stop line at z = -7.4m
  return vehicleZ <= -6.8 && vehicleZ >= -13.5;
}

/**
 * Static world collision bounds for buildings, walls, and gatekeeper hut.
 */
export const STATIC_OBSTACLES: BoxObstacle[] = [
  // Gatekeeper hut (inland left of crossing)
  { minX: -10.8, maxX: -5.4, minZ: 3.4, maxZ: 8.2, label: 'gatekeeper-hut' },
  // Konkan Chai tea stall (inland right of road)
  { minX: 5.0, maxX: 10.6, minZ: 15.0, maxZ: 20.4, label: 'chai-stall' },
  // Coastal house 1 (right terrace, mid-slope)
  { minX: 7.2, maxX: 16.8, minZ: 24.0, maxZ: 33.8, label: 'house-1' },
  // Coastal house 2 (left terrace, upper-slope)
  { minX: -17.5, maxX: -7.5, minZ: 21.0, maxZ: 31.5, label: 'house-2' },
  // Coastal house 3 (near NH-66 right)
  { minX: 13.0, maxX: 23.0, minZ: -9.5, maxZ: -3.2, label: 'house-3' },
];

/**
 * Resolves player horizontal (x, z) position against walkable boundaries:
 * - Prevents walking onto the active railway track corridor (|z - trackZ| < 3.6m when crossing is closed,
 *   and outside the road crossing apron |x| > 3.2m everywhere so player stays off live ballast/rails).
 * - Prevents walking off the seawall into the sea (z < -17.6m).
 * - Keeps player within the scenic Konkan exploration perimeter and outside buildings.
 */
export function resolvePlayerCollision(
  desiredX: number,
  desiredZ: number,
  prevX: number,
  prevZ: number,
  crossingState: CrossingState,
): CollisionResult {
  let x = clamp(desiredX, -28, 28);
  let z = clamp(desiredZ, -17.4, 52.0);
  let blockedByTrack = false;
  const blockedBySea = desiredZ < -17.4;
  let blockedByObstacle = false;

  const trackZ = getTrackZAtX(x);
  const onCrossingApron = Math.abs(x) <= 3.1;
  const barrierDownOrWarning = crossingState.barrierClosed > 0.08 || crossingState.warningActive;
  const trackNoGoHalfWidth = onCrossingApron
    ? barrierDownOrWarning
      ? 5.8 // Safely behind the red-and-white barrier arms (at ±5.1m)
      : 0 // Allowed to cross the road apron when gates are fully open & no train
    : 4.4; // Never allow walking onto live ballast/track outside the road apron

  if (trackNoGoHalfWidth > 0 && Math.abs(z - trackZ) < trackNoGoHalfWidth) {
    blockedByTrack = true;
    const prevSide = prevZ >= getTrackZAtX(prevX) ? 1 : -1;
    z = trackZ + prevSide * trackNoGoHalfWidth;
  }

  // Push out of static building / hut bounding boxes (with 0.55m player radius)
  const pad = 0.55;
  for (const box of STATIC_OBSTACLES) {
    if (
      x > box.minX - pad &&
      x < box.maxX + pad &&
      z > box.minZ - pad &&
      z < box.maxZ + pad
    ) {
      blockedByObstacle = true;
      const penLeft = Math.abs(x - (box.minX - pad));
      const penRight = Math.abs(box.maxX + pad - x);
      const penBack = Math.abs(z - (box.minZ - pad));
      const penFront = Math.abs(box.maxZ + pad - z);
      const minPen = Math.min(penLeft, penRight, penBack, penFront);
      if (minPen === penLeft) x = box.minX - pad;
      else if (minPen === penRight) x = box.maxX + pad;
      else if (minPen === penBack) z = box.minZ - pad;
      else z = box.maxZ + pad;
    }
  }

  return { x, z, blockedByTrack, blockedBySea, blockedByObstacle };
}

export interface ViewpointPreset {
  id: string;
  label: string;
  position: { x: number; y?: number; z: number };
  yaw: number; // radians, 0 = looking toward -Z (Arabian Sea)
  pitch: number; // radians, negative = looking down
}

export const VIEWPOINT_PRESETS: ViewpointPreset[] = [
  {
    id: 'upper-road',
    label: 'Upper Road',
    position: { x: 1.35, z: 43.0 },
    yaw: 0.03,
    pitch: -0.11,
  },
  {
    id: 'mid-slope',
    label: 'Mid Slope',
    position: { x: 1.5, z: 22.5 },
    yaw: 0.06,
    pitch: -0.07,
  },
  {
    id: 'crossing-close',
    label: 'Crossing',
    position: { x: 3.1, z: 9.2 },
    yaw: 0.24,
    pitch: -0.02,
  },
  {
    id: 'train-side',
    label: 'Trackside',
    position: { x: 9.4, z: 8.4 },
    yaw: 0.46,
    pitch: 0.01,
  },
  {
    id: 'coastal-sea',
    label: 'Coastal View',
    position: { x: -7.2, z: -17.35 },
    yaw: -0.22,
    pitch: -0.15,
  },
  {
    id: 'reverse-hill',
    label: 'Uphill View',
    position: { x: -2.2, z: -13.2 },
    yaw: Math.PI - 0.08,
    pitch: 0.08,
  },
];
