import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WORLD_CONSTANTS,
  createInitialCrossingState,
  getGroundHeight,
  getRoadHeightAtZ,
  getTotalTrainLength,
  getTrackSample,
  resolvePlayerCollision,
  shouldTrafficStop,
  stepCrossingState,
  triggerCrossingSequence,
} from './worldMath';

test('descending road slopes smoothly from uphill spawn down to level crossing and coastal highway', () => {
  const yTop = getRoadHeightAtZ(44);
  const yMid = getRoadHeightAtZ(22);
  const yCrossing = getRoadHeightAtZ(0);
  const yNH66 = getRoadHeightAtZ(WORLD_CONSTANTS.NH66_Z);

  assert.ok(yTop > yMid, `Expected top (${yTop}) > mid (${yMid})`);
  assert.ok(yMid > yCrossing, `Expected mid (${yMid}) > crossing (${yCrossing})`);
  assert.ok(yCrossing > yNH66, `Expected crossing (${yCrossing}) > NH66 (${yNH66})`);
  assert.ok(
    Math.abs(yCrossing - WORLD_CONSTANTS.TRACK_RAIL_TOP_Y) < 0.12,
    `Expected crossing road (${yCrossing}) to sit near rail top (${WORLD_CONSTANTS.TRACK_RAIL_TOP_Y})`,
  );
});

test('terrain heightfield blends cleanly into road, railway bed, and slopes below sea level offshore', () => {
  const roadGround = getGroundHeight(0, 30);
  assert.ok(Math.abs(roadGround - getRoadHeightAtZ(30)) < 0.05);

  const railBed = getGroundHeight(15, 0);
  assert.ok(Math.abs(railBed - WORLD_CONSTANTS.TRACK_BED_Y) < 0.05);

  const offshore = getGroundHeight(0, -60);
  assert.ok(offshore < WORLD_CONSTANTS.SEA_LEVEL, `Expected offshore seabed (${offshore}) below 0`);
});

test('track spline is straight through crossing and curves gently along coast with unit tangents', () => {
  const center = getTrackSample(0);
  assert.equal(center.z, 0);
  assert.equal(center.y, WORLD_CONSTANTS.TRACK_RAIL_TOP_Y);
  assert.ok(Math.abs(Math.hypot(center.tangentX, center.tangentZ) - 1) < 1e-6);

  const farSouth = getTrackSample(-120);
  assert.ok(farSouth.z < -2, 'Expected southern track to curve gently seaward');
  assert.ok(Math.abs(Math.hypot(farSouth.tangentX, farSouth.tangentZ) - 1) < 1e-6);
});

test('crossing state machine lowers barriers completely before train reaches crossing and reopens only after tail clears', () => {
  let state = createInitialCrossingState(10);
  state = triggerCrossingSequence(state);
  assert.equal(state.phase, 'WARNING');
  assert.equal(state.warningActive, true);

  let sawClosedBeforeTrainAtCrossing = false;
  let sawTrainPassing = false;
  let sawOpeningAfterClear = false;
  let returnedToIdle = false;
  const totalLen = getTotalTrainLength();

  // Simulate up to 60 seconds in 0.05s steps
  for (let i = 0; i < 1200; i++) {
    state = stepCrossingState(state, 0.05);

    if (state.trainActive && Math.abs(state.trainNoseS) < 30) {
      assert.equal(
        state.barrierClosed,
        1,
        'Barrier must be 100% lowered whenever train nose is near the crossing',
      );
      sawClosedBeforeTrainAtCrossing = true;
    }

    if (state.phase === 'TRAIN_PASSING') {
      sawTrainPassing = true;
    }

    if (state.phase === 'OPENING') {
      const tailS = state.trainNoseS - totalLen;
      assert.ok(tailS >= 23.5, `Train tail (${tailS}) must clear crossing before barriers open`);
      sawOpeningAfterClear = true;
    }

    if (sawOpeningAfterClear && state.phase === 'IDLE') {
      returnedToIdle = true;
      break;
    }
  }

  assert.equal(sawClosedBeforeTrainAtCrossing, true);
  assert.equal(sawTrainPassing, true);
  assert.equal(sawOpeningAfterClear, true);
  assert.equal(returnedToIdle, true);
});

test('road traffic stops safely before lowered barriers and resumes when clear', () => {
  const idle = createInitialCrossingState(10);
  assert.equal(shouldTrafficStop(9.0, -1, idle), false);

  const warning = triggerCrossingSequence(idle);
  assert.equal(shouldTrafficStop(9.0, -1, warning), true);
  assert.equal(shouldTrafficStop(-9.0, 1, warning), true);
  // Vehicle already well away from stop line is not halted
  assert.equal(shouldTrafficStop(35.0, -1, warning), false);
});

test('player collision blocks walking into sea, onto closed crossing, onto live rails, or into buildings', () => {
  const idle = createInitialCrossingState(10);
  const warning = triggerCrossingSequence(idle);

  // Sea boundary clamp
  const seaTry = resolvePlayerCollision(0, -25, 0, -15, idle);
  assert.equal(seaTry.blockedBySea, true);
  assert.ok(seaTry.z >= -17.5);

  // Walking onto crossing road when barrier is active is blocked safely behind barrier
  const closedTry = resolvePlayerCollision(0, 1.0, 0, 8.0, warning);
  assert.equal(closedTry.blockedByTrack, true);
  assert.ok(closedTry.z >= 5.7);

  // Walking onto track outside road apron is always blocked even when idle
  const ballastTry = resolvePlayerCollision(10, 0.5, 10, 8.0, idle);
  assert.equal(ballastTry.blockedByTrack, true);
  assert.ok(ballastTry.z >= 4.3);

  // Walking into gatekeeper hut is pushed outside
  const hutTry = resolvePlayerCollision(-8.0, 6.0, -4.0, 6.0, idle);
  assert.equal(hutTry.blockedByObstacle, true);
});
