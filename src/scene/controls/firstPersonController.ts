import * as THREE from 'three';
import {
  VIEWPOINT_PRESETS,
  WORLD_CONSTANTS,
  type CrossingState,
  type ViewpointPreset,
  getGroundHeight,
  resolvePlayerCollision,
} from '../math/worldMath';

export interface FirstPersonController {
  update: (dt: number, crossingState: CrossingState, sunDirection: THREE.Vector3) => void;
  goToPreset: (presetId: string, instant?: boolean) => void;
  resetToStart: (instant?: boolean) => void;
  requestPointerLock: () => void;
  isPointerLocked: () => boolean;
  getStateSnapshot: () => {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    activePreset: string | null;
  };
  dispose: () => void;
}

/**
 * First-person Konkan coastal exploration controller:
 * - Natural adult eye height (1.70m), 26mm-equivalent wide-angle lens (FOV 62°)
 * - WASD / Arrow keys to walk, Shift to jog, Space for subtle grounded hop
 * - Pointer-lock mouse look (Escape to release) + click-and-drag mouse look fallback
 * - Subtle nausea-free head-bob, smooth velocity inertia, gradual sun/shade exposure adaptation
 * - Safe collision boundaries keeping player out of active track, train, walls, buildings, and sea
 * - Smooth exponentially damped transitions when selecting viewpoint presets
 */
export function createFirstPersonController(
  camera: THREE.PerspectiveCamera,
  renderer: THREE.WebGLRenderer,
  domElement: HTMLElement,
  onPointerLockChange?: (locked: boolean) => void,
): FirstPersonController {
  const initialPreset = VIEWPOINT_PRESETS[0];

  let posX = initialPreset.position.x;
  let posZ = initialPreset.position.z;
  let groundY = getGroundHeight(posX, posZ);
  let jumpOffset = 0;
  let jumpVel = 0;

  let yaw = initialPreset.yaw;
  let pitch = initialPreset.pitch;
  let targetYaw = yaw;
  let targetPitch = pitch;

  let velX = 0;
  let velZ = 0;
  let bobPhase = 0;
  let bobAmount = 0;
  let activePresetId: string | null = initialPreset.id;

  // Smooth scripted transition state (cancelled immediately on any user keyboard/mouse movement!)
  let transitioning = false;
  let goalX = posX;
  let goalZ = posZ;
  let goalYaw = yaw;
  let goalPitch = pitch;

  let pointerLocked = false;
  let isDragging = false;
  let lastDragX = 0;
  let lastDragY = 0;

  const keys = new Set<string>();
  const _lookDir = new THREE.Vector3();
  const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

  const applyCameraImmediate = () => {
    groundY = getGroundHeight(posX, posZ);
    camera.position.set(posX, groundY + WORLD_CONSTANTS.PLAYER_EYE_HEIGHT + jumpOffset, posZ);
    _euler.set(pitch, yaw, 0, 'YXZ');
    camera.quaternion.setFromEuler(_euler);
  };
  applyCameraImmediate();

  const cancelTransition = () => {
    if (transitioning) {
      transitioning = false;
      activePresetId = null;
    }
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    const code = e.code;
    if (
      code === 'KeyW' ||
      code === 'KeyA' ||
      code === 'KeyS' ||
      code === 'KeyD' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'ShiftLeft' ||
      code === 'ShiftRight'
    ) {
      keys.add(code);
      cancelTransition();
    } else if (code === 'Space') {
      if (jumpOffset <= 0.001) {
        jumpVel = 3.8;
      }
      cancelTransition();
    }
  };

  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.code);
  };

  const onBlur = () => {
    keys.clear();
    isDragging = false;
  };

  const onMouseMove = (e: MouseEvent) => {
    if (pointerLocked) {
      cancelTransition();
      targetYaw -= e.movementX * 0.0021;
      targetPitch = THREE.MathUtils.clamp(targetPitch - e.movementY * 0.0021, -1.05, 0.95);
    } else if (isDragging) {
      cancelTransition();
      const dx = e.clientX - lastDragX;
      const dy = e.clientY - lastDragY;
      lastDragX = e.clientX;
      lastDragY = e.clientY;
      targetYaw -= dx * 0.0042;
      targetPitch = THREE.MathUtils.clamp(targetPitch - dy * 0.0042, -1.05, 0.95);
    }
  };

  const onMouseDown = (e: MouseEvent) => {
    if (e.button !== 0) return;
    isDragging = true;
    lastDragX = e.clientX;
    lastDragY = e.clientY;
  };

  const onMouseUp = () => {
    isDragging = false;
  };

  const onLockChange = () => {
    pointerLocked = document.pointerLockElement === domElement;
    onPointerLockChange?.(pointerLocked);
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  window.addEventListener('mousemove', onMouseMove);
  domElement.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  document.addEventListener('pointerlockchange', onLockChange);

  const goToPresetObj = (preset: ViewpointPreset, instant = false) => {
    activePresetId = preset.id;
    goalX = preset.position.x;
    goalZ = preset.position.z;
    goalYaw = preset.yaw;
    goalPitch = preset.pitch;
    velX = 0;
    velZ = 0;
    jumpOffset = 0;
    jumpVel = 0;

    if (instant) {
      posX = goalX;
      posZ = goalZ;
      yaw = goalYaw;
      pitch = goalPitch;
      targetYaw = goalYaw;
      targetPitch = goalPitch;
      transitioning = false;
      applyCameraImmediate();
    } else {
      // Shortest angular path for yaw transition
      const diff = Math.atan2(Math.sin(goalYaw - yaw), Math.cos(goalYaw - yaw));
      goalYaw = yaw + diff;
      transitioning = true;
    }
  };

  return {
    goToPreset: (presetId: string, instant = false) => {
      const found = VIEWPOINT_PRESETS.find((p) => p.id === presetId);
      if (found) goToPresetObj(found, instant);
    },
    resetToStart: (instant = false) => {
      goToPresetObj(initialPreset, instant);
    },
    requestPointerLock: () => {
      if (document.pointerLockElement !== domElement && domElement.requestPointerLock) {
        domElement.requestPointerLock();
      }
    },
    isPointerLocked: () => pointerLocked,
    getStateSnapshot: () => ({
      x: Number(posX.toFixed(2)),
      y: Number(camera.position.y.toFixed(2)),
      z: Number(posZ.toFixed(2)),
      yaw: Number(yaw.toFixed(3)),
      pitch: Number(pitch.toFixed(3)),
      activePreset: activePresetId,
    }),
    update: (dt: number, crossingState: CrossingState, sunDirection: THREE.Vector3) => {
      const safeDt = Math.min(dt, 0.08);

      if (transitioning) {
        const lambda = 4.8;
        posX = THREE.MathUtils.damp(posX, goalX, lambda, safeDt);
        posZ = THREE.MathUtils.damp(posZ, goalZ, lambda, safeDt);
        yaw = THREE.MathUtils.damp(yaw, goalYaw, lambda, safeDt);
        pitch = THREE.MathUtils.damp(pitch, goalPitch, lambda, safeDt);
        targetYaw = yaw;
        targetPitch = pitch;

        const distPos = Math.hypot(posX - goalX, posZ - goalZ);
        const distAng = Math.abs(yaw - goalYaw) + Math.abs(pitch - goalPitch);
        if (distPos < 0.04 && distAng < 0.01) {
          posX = goalX;
          posZ = goalZ;
          yaw = goalYaw;
          pitch = goalPitch;
          transitioning = false;
        }
      } else {
        // Smooth look inertia
        yaw = THREE.MathUtils.damp(yaw, targetYaw, 18, safeDt);
        pitch = THREE.MathUtils.damp(pitch, targetPitch, 18, safeDt);

        // Compute horizontal WASD / Arrow movement relative to camera yaw
        const forward =
          (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) -
          (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
        const strafe =
          (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) -
          (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);

        const isJogging = keys.has('ShiftLeft') || keys.has('ShiftRight');
        const moveSpeed = isJogging ? 6.4 : 3.4;

        let wishX = 0;
        let wishZ = 0;
        if (forward !== 0 || strafe !== 0) {
          const sinY = Math.sin(yaw);
          const cosY = Math.cos(yaw);
          // Looking forward along (-sinY, -cosY), right along (cosY, -sinY)
          wishX = -sinY * forward + cosY * strafe;
          wishZ = -cosY * forward - sinY * strafe;
          const len = Math.hypot(wishX, wishZ) || 1;
          wishX = (wishX / len) * moveSpeed;
          wishZ = (wishZ / len) * moveSpeed;
          activePresetId = null;
        }

        // Smooth walking acceleration & deceleration inertia
        velX = THREE.MathUtils.damp(velX, wishX, 9.5, safeDt);
        velZ = THREE.MathUtils.damp(velZ, wishZ, 9.5, safeDt);

        const nextX = posX + velX * safeDt;
        const nextZ = posZ + velZ * safeDt;
        const resolved = resolvePlayerCollision(nextX, nextZ, posX, posZ, crossingState);
        posX = resolved.x;
        posZ = resolved.z;

        // Grounded hop physics
        if (jumpOffset > 0 || jumpVel !== 0) {
          jumpOffset += jumpVel * safeDt;
          jumpVel -= 12.5 * safeDt;
          if (jumpOffset <= 0) {
            jumpOffset = 0;
            jumpVel = 0;
          }
        }
      }

      // Subtle, comfortable natural walking head-bob
      const horizSpeed = Math.hypot(velX, velZ);
      const targetBobAmp = !transitioning && jumpOffset === 0 ? Math.min(1, horizSpeed / 3.4) * 0.032 : 0;
      bobAmount = THREE.MathUtils.damp(bobAmount, targetBobAmp, 8, safeDt);
      if (horizSpeed > 0.2) {
        bobPhase += safeDt * (horizSpeed > 4.8 ? 10.5 : 7.8);
      }
      const bobY = Math.sin(bobPhase) * bobAmount;
      const bobX = Math.cos(bobPhase * 0.5) * bobAmount * 0.45;

      // Smooth ground height following on the sloping coastal road
      const targetGroundY = getGroundHeight(posX, posZ);
      groundY = THREE.MathUtils.damp(groundY, targetGroundY, 14, safeDt);

      camera.position.set(
        posX + bobX,
        groundY + WORLD_CONSTANTS.PLAYER_EYE_HEIGHT + jumpOffset + bobY,
        posZ,
      );
      _euler.set(pitch, yaw, 0, 'YXZ');
      camera.quaternion.setFromEuler(_euler);

      // Gradual golden-hour exposure adaptation tuned for AgX tone mapping
      camera.getWorldDirection(_lookDir);
      const sunDot = THREE.MathUtils.clamp(_lookDir.dot(sunDirection), -1, 1);
      const desiredExposure = THREE.MathUtils.lerp(1.06, 0.94, (sunDot + 1) * 0.5);
      renderer.toneMappingExposure = THREE.MathUtils.damp(
        renderer.toneMappingExposure,
        desiredExposure,
        2.2,
        safeDt,
      );
    },
    dispose: () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('mousemove', onMouseMove);
      domElement.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('pointerlockchange', onLockChange);
    },
  };
}
