import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  type CrossingPhase,
  createInitialCrossingState,
  stepCrossingState,
  triggerCrossingSequence,
} from './math/worldMath';
import { createProceduralTexturePack } from './textures/proceduralTextures';
import { createSkyAndLighting, type QualityLevel } from './environment/skyAndLighting';
import { createTerrainAndSea } from './environment/terrainAndSea';
import { createVegetationAndSettlement } from './environment/vegetationAndSettlement';
import { createRailwayTrackAndOHE } from './railway/railwayTrackAndOHE';
import { createLevelCrossing } from './railway/levelCrossing';
import { createIndianTrain } from './railway/indianTrain';
import { createIndianTraffic } from './traffic/indianTraffic';
import { createCoastalAudio } from './audio/coastalAudio';
import { createFirstPersonController } from './controls/firstPersonController';

export interface ExperienceHudState {
  crossingPhase: CrossingPhase;
  barrierClosed: number;
  trainActive: boolean;
  pointerLocked: boolean;
  audioEnabled: boolean;
  quality: QualityLevel;
  activePreset: string | null;
}

export interface KonkanExperienceHandle {
  triggerTrain: () => void;
  goToPreset: (presetId: string, instant?: boolean) => void;
  resetView: () => void;
  setQuality: (quality: QualityLevel) => void;
  toggleAudio: () => void;
  requestPointerLock: () => void;
  dispose: () => void;
}

declare global {
  interface Window {
    __konkanScene?: {
      goToPreset: (presetId: string, instant?: boolean) => void;
      triggerTrain: () => void;
      advanceTrainToCrossing: () => void;
      getCameraState: () => Record<string, unknown>;
      getCrossingState: () => Record<string, unknown>;
    };
  }
}

/**
 * Detects CPU software WebGL (SwiftShader / llvmpipe / WARP) via the renderer string.
 * Used strictly for rendering cost & frame pacing (afterDraw), never altering scene objects or layout.
 */
function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function mountKonkanRailwayExperience(
  container: HTMLElement,
  onHudUpdate: (state: ExperienceHudState) => void,
  onContextError?: (msg: string) => void,
): KonkanExperienceHandle {
  const isSoftwareGl = detectSoftwareWebGL();
  let currentQuality: QualityLevel = 'high';

  const initW = container.clientWidth || window.innerWidth;
  const initH = Math.max(1, container.clientHeight || window.innerHeight);

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Photographic AgX tone mapping: crisp highlight roll-off without orange oversaturation
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setSize(initW, initH);

  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  container.appendChild(renderer.domElement);

  const onContextLost = (e: Event) => {
    e.preventDefault();
    onContextError?.('WebGL rendering context paused. Restoring automatically…');
  };
  const onContextRestored = () => {
    onContextError?.('');
  };
  renderer.domElement.addEventListener('webglcontextlost', onContextLost);
  renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

  const scene = new THREE.Scene();

  // Wide-angle 26mm-equivalent full-frame lens (60° vertical FOV on 16:9)
  const camera = new THREE.PerspectiveCamera(60, initW / initH, 0.15, 2400);

  // Build all modular world subsystems
  const textures = createProceduralTexturePack(renderer);
  const lighting = createSkyAndLighting(scene, renderer, isSoftwareGl);
  const terrainAndSea = createTerrainAndSea(textures, lighting.sunDirection);
  const vegAndVillage = createVegetationAndSettlement(textures);
  const railway = createRailwayTrackAndOHE(textures);
  const crossing = createLevelCrossing(textures);
  const train = createIndianTrain(textures);
  const traffic = createIndianTraffic(textures);
  const audio = createCoastalAudio();

  scene.add(
    terrainAndSea.group,
    vegAndVillage.group,
    railway.group,
    crossing.group,
    train.group,
    traffic.group,
  );

  // Hardware-GPU EffectComposer post-processing pipeline (selective bloom + SMAA + OutputPass)
  let composer: EffectComposer | null = null;
  let bloomPass: UnrealBloomPass | null = null;
  let smaaPass: SMAAPass | null = null;

  if (!isSoftwareGl) {
    composer = new EffectComposer(renderer);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(initW, initH);

    const renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);

    // Subtle selective bloom strictly on specular sun glints, headlamps, and red warning signals
    bloomPass = new UnrealBloomPass(new THREE.Vector2(initW, initH), 0.18, 0.35, 1.08);
    composer.addPass(bloomPass);

    smaaPass = new SMAAPass();
    composer.addPass(smaaPass);

    const outputPass = new OutputPass();
    composer.addPass(outputPass);
  }

  let pointerLocked = false;
  const controller = createFirstPersonController(camera, renderer, renderer.domElement, (locked) => {
    pointerLocked = locked;
    emitHud(true);
  });

  // Pre-warm shaders once on hardware GPUs
  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  let crossingState = createInitialCrossingState(5.5);
  let lastHudEmit = 0;
  let disposed = false;
  let frameHandle = 0;
  let lastFrameTs = performance.now();
  let elapsedSec = 0;

  const renderFrame = () => {
    if (composer && !isSoftwareGl && currentQuality !== 'low') {
      composer.render();
    } else {
      renderer.render(scene, camera);
    }
  };

  const emitHud = (force = false) => {
    const now = performance.now();
    if (!force && now - lastHudEmit < 160) return;
    lastHudEmit = now;
    const camSnap = controller.getStateSnapshot();
    onHudUpdate({
      crossingPhase: crossingState.phase,
      barrierClosed: crossingState.barrierClosed,
      trainActive: crossingState.trainActive,
      pointerLocked,
      audioEnabled: audio.isEnabled(),
      quality: currentQuality,
      activePreset: camSnap.activePreset,
    });
  };

  // Initial sync so first paint shows everything grounded and properly positioned
  crossing.update(crossingState);
  railway.setSignalGreen(false);
  traffic.update(crossingState, 0.016);
  emitHud(true);

  const onResize = () => {
    const w = container.clientWidth || window.innerWidth;
    const h = Math.max(1, container.clientHeight || window.innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    if (composer) {
      composer.setSize(w, h);
    }
    if (bloomPass) {
      bloomPass.resolution.set(w, h);
    }
  };
  window.addEventListener('resize', onResize);

  // Software-WebGL fence pacing so headless browser verification never starves the main thread
  function afterDraw(cb: () => void) {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameHandle = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameHandle = window.setTimeout(cb, 80);
        }
      };
      frameHandle = window.setTimeout(poll, 5);
    } else {
      frameHandle = window.setTimeout(cb, 90);
    }
  }

  function tick() {
    if (disposed) return;

    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0.001, (now - lastFrameTs) / 1000));
    lastFrameTs = now;
    elapsedSec += dt;

    crossingState = stepCrossingState(crossingState, dt);
    crossing.update(crossingState);
    railway.setSignalGreen(crossingState.phase === 'TRAIN_APPROACHING' || crossingState.phase === 'TRAIN_PASSING');
    train.update(crossingState, dt);
    traffic.update(crossingState, dt);
    lighting.update(elapsedSec);
    terrainAndSea.update(elapsedSec);
    vegAndVillage.update(elapsedSec);
    controller.update(dt, crossingState, lighting.sunDirection);
    audio.update(crossingState, dt);

    renderFrame();
    emitHud(false);

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameHandle = requestAnimationFrame(tick);
    }
  }

  // Render first frame immediately and start loop
  tick();

  const applyQuality = (q: QualityLevel) => {
    currentQuality = q;
    lighting.applyQuality(q, isSoftwareGl);
    vegAndVillage.applyQuality(q);
    if (!isSoftwareGl) {
      const maxDpr = q === 'low' ? 1 : q === 'medium' ? 1.5 : Math.min(window.devicePixelRatio || 1, 2);
      renderer.setPixelRatio(maxDpr);
      if (composer) {
        composer.setPixelRatio(maxDpr);
        if (smaaPass) smaaPass.enabled = q === 'high';
        if (bloomPass) bloomPass.enabled = q !== 'low';
      }
    }
    emitHud(true);
  };

  // Expose deterministic inspection hook for automated Playwright multi-viewpoint testing
  window.__konkanScene = {
    goToPreset: (presetId: string, instant = true) => {
      controller.goToPreset(presetId, instant);
      renderFrame();
      emitHud(true);
    },
    triggerTrain: () => {
      crossingState = triggerCrossingSequence(crossingState);
      crossing.update(crossingState);
      emitHud(true);
    },
    advanceTrainToCrossing: () => {
      if (crossingState.phase === 'IDLE' || crossingState.phase === 'OPENING') {
        crossingState = triggerCrossingSequence(crossingState);
      }
      for (let i = 0; i < 600; i++) {
        crossingState = stepCrossingState(crossingState, 0.05);
        traffic.update(crossingState, 0.05);
        if (crossingState.trainActive && crossingState.trainNoseS >= 14.5) {
          break;
        }
      }
      crossing.update(crossingState);
      railway.setSignalGreen(true);
      train.update(crossingState, 0.016);
      renderFrame();
      emitHud(true);
    },
    getCameraState: () => controller.getStateSnapshot(),
    getCrossingState: () => ({
      phase: crossingState.phase,
      barrierClosed: Number(crossingState.barrierClosed.toFixed(2)),
      trainActive: crossingState.trainActive,
      trainNoseS: Number(crossingState.trainNoseS.toFixed(1)),
    }),
  };

  return {
    triggerTrain: () => {
      crossingState = triggerCrossingSequence(crossingState);
      emitHud(true);
    },
    goToPreset: (presetId: string, instant = false) => {
      controller.goToPreset(presetId, instant);
      emitHud(true);
    },
    resetView: () => {
      controller.resetToStart(false);
      emitHud(true);
    },
    setQuality: applyQuality,
    toggleAudio: () => {
      audio.setEnabled(!audio.isEnabled());
      emitHud(true);
    },
    requestPointerLock: () => controller.requestPointerLock(),
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(frameHandle);
      clearTimeout(frameHandle);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      delete window.__konkanScene;
      composer?.dispose();
      controller.dispose();
      audio.dispose();
      traffic.dispose();
      train.dispose();
      crossing.dispose();
      railway.dispose();
      vegAndVillage.dispose();
      terrainAndSea.dispose();
      lighting.dispose();
      textures.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
