import type { CrossingState } from '../math/worldMath';

export interface CoastalAudioSystem {
  setEnabled: (enabled: boolean) => void;
  isEnabled: () => boolean;
  update: (state: CrossingState, dt: number) => void;
  dispose: () => void;
}

/**
 * 100% Procedural Web Audio API soundscape (never blocks startup, starts muted until user opts in):
 * - Arabian Sea evening surf wash (low-pass filtered noise with slow wave swell modulation)
 * - Indian level-crossing metallic warning bell (clang-clang harmonic strike during warning phase)
 * - Indian Railways electric locomotive twin-tone horn (classic WAP-7 harmonic chord on approach)
 * - Rhythmic rail clack-clack & rolling rumble scaled by train proximity to the crossing
 */
export function createCoastalAudio(): CoastalAudioSystem {
  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let surfGain: GainNode | null = null;
  let trainRumbleGain: GainNode | null = null;
  let enabled = false;
  let bellTimer = 0;
  let clackTimer = 0;
  let hornPlayedForRun = false;

  const ensureContext = () => {
    if (ctx) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    ctx = new AudioCtx();
    masterGain = ctx.createGain();
    masterGain.gain.value = 0;
    masterGain.connect(ctx.destination);

    // Create 3-second noise buffer shared by surf wash & train rumble
    const bufferSize = ctx.sampleRate * 3;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.03 * white) / 1.03;
      data[i] = lastOut * 3.2;
    }

    // Gentle Arabian Sea surf loop
    const surfSrc = ctx.createBufferSource();
    surfSrc.buffer = noiseBuffer;
    surfSrc.loop = true;
    const surfFilter = ctx.createBiquadFilter();
    surfFilter.type = 'lowpass';
    surfFilter.frequency.value = 380;
    surfGain = ctx.createGain();
    surfGain.gain.value = 0.22;
    surfSrc.connect(surfFilter).connect(surfGain).connect(masterGain);
    surfSrc.start();

    // Train rolling rumble loop
    const rumbleSrc = ctx.createBufferSource();
    rumbleSrc.buffer = noiseBuffer;
    rumbleSrc.loop = true;
    const rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = 'bandpass';
    rumbleFilter.frequency.value = 115;
    rumbleFilter.Q.value = 0.9;
    trainRumbleGain = ctx.createGain();
    trainRumbleGain.gain.value = 0;
    rumbleSrc.connect(rumbleFilter).connect(trainRumbleGain).connect(masterGain);
    rumbleSrc.start();
  };

  const triggerCrossingBell = () => {
    if (!ctx || !masterGain) return;
    const now = ctx.currentTime;
    const freqs = [920, 1890, 2740];
    freqs.forEach((f, idx) => {
      const osc = ctx!.createOscillator();
      const g = ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now);
      const amp = idx === 0 ? 0.08 : idx === 1 ? 0.045 : 0.02;
      g.gain.setValueAtTime(amp, now);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 0.42);
      osc.connect(g).connect(masterGain!);
      osc.start(now);
      osc.stop(now + 0.45);
    });
  };

  const triggerIndianLocoHorn = () => {
    if (!ctx || !masterGain) return;
    const now = ctx.currentTime;
    // Authentic Indian Railways WAP-7 twin-tone harmonic airhorn (D#4 + G4)
    for (const freq of [311.1, 392.0]) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      filter.type = 'lowpass';
      filter.frequency.value = 950;
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.065, now + 0.14);
      g.gain.setValueAtTime(0.065, now + 1.15);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.65);
      osc.connect(filter).connect(g).connect(masterGain);
      osc.start(now);
      osc.stop(now + 1.7);
    }
  };

  const triggerRailClack = (proximity: number) => {
    if (!ctx || !masterGain || proximity < 0.08) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.07);
    g.gain.setValueAtTime(0.09 * proximity, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g).connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.1);
  };

  return {
    setEnabled: (nextEnabled: boolean) => {
      enabled = nextEnabled;
      if (enabled) {
        ensureContext();
        if (ctx && ctx.state === 'suspended') {
          void ctx.resume();
        }
        if (ctx && masterGain) {
          masterGain.gain.setTargetAtTime(0.75, ctx.currentTime, 0.15);
        }
      } else if (ctx && masterGain) {
        masterGain.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
      }
    },
    isEnabled: () => enabled,
    update: (state: CrossingState, dt: number) => {
      if (!enabled || !ctx || !trainRumbleGain || !surfGain) return;

      // Subtle ocean surf swell breathing
      const waveSwell = 0.18 + 0.07 * Math.sin(ctx.currentTime * 0.45);
      surfGain.gain.setTargetAtTime(waveSwell, ctx.currentTime, 0.2);

      // Level crossing bell while warning is active & train not yet loud
      if (state.warningActive) {
        bellTimer += dt;
        if (bellTimer >= 0.72) {
          bellTimer = 0;
          triggerCrossingBell();
        }
      } else {
        bellTimer = 0.6;
      }

      // Approaching Indian locomotive horn once per crossing cycle
      if (state.trainActive && state.trainNoseS > -135 && state.trainNoseS < -85 && !hornPlayedForRun) {
        hornPlayedForRun = true;
        triggerIndianLocoHorn();
      }
      if (!state.trainActive) {
        hornPlayedForRun = false;
      }

      // Proximity-scaled train rumble & rhythmic rail joint clack-clack
      if (state.trainActive) {
        const trainCenterS = state.trainNoseS - 95;
        const dist = Math.abs(trainCenterS);
        const prox = Math.max(0, 1 - dist / 150);
        trainRumbleGain.gain.setTargetAtTime(prox * 0.42, ctx.currentTime, 0.15);
        clackTimer += dt;
        if (clackTimer >= 0.34) {
          clackTimer = 0;
          triggerRailClack(prox);
        }
      } else {
        trainRumbleGain.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
      }
    },
    dispose: () => {
      if (ctx) {
        void ctx.close();
        ctx = null;
      }
    },
  };
}
