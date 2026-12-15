import * as THREE from 'three';

/**
 * Deterministic PRNG so all procedural PBR textures remain identical across runs.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finishTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  options: {
    srgb?: boolean;
    repeatX?: number;
    repeatY?: number;
    clamp?: boolean;
  } = {},
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = options.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.wrapS = options.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = options.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  if (options.repeatX !== undefined || options.repeatY !== undefined) {
    tex.repeat.set(options.repeatX ?? 1, options.repeatY ?? 1);
  }
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Converts a grayscale height canvas into a true tangent-space normal map via wrapping Sobel filter.
 */
function heightCanvasToNormalTexture(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  anisotropy: number,
  options: { repeatX?: number; repeatY?: number; clamp?: boolean } = {},
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d')!;
  const srcData = srcCtx.getImageData(0, 0, w, h).data;

  const [outCanvas, outCtx] = makeCanvas(w, h);
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;

  const sampleH = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return srcData[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sampleH(x - 1, y - 1);
      const t = sampleH(x, y - 1);
      const tr = sampleH(x + 1, y - 1);
      const l = sampleH(x - 1, y);
      const r = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1);
      const b = sampleH(x, y + 1);
      const br = sampleH(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  return finishTexture(outCanvas, anisotropy, {
    srgb: false,
    repeatX: options.repeatX,
    repeatY: options.repeatY,
    clamp: options.clamp,
  });
}

export interface ProceduralTexturePack {
  asphaltMap: THREE.CanvasTexture;
  asphaltNormal: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  nh66AsphaltMap: THREE.CanvasTexture;
  concreteMap: THREE.CanvasTexture;
  concreteNormal: THREE.CanvasTexture;
  concreteRoughness: THREE.CanvasTexture;
  lateriteWallMap: THREE.CanvasTexture;
  lateriteWallNormal: THREE.CanvasTexture;
  lateriteWallRoughness: THREE.CanvasTexture;
  lateriteMap: THREE.CanvasTexture;
  lateriteNormal: THREE.CanvasTexture;
  ballastMap: THREE.CanvasTexture;
  ballastNormal: THREE.CanvasTexture;
  ballastRoughness: THREE.CanvasTexture;
  roofTileMap: THREE.CanvasTexture;
  roofTileNormal: THREE.CanvasTexture;
  roofTileRoughness: THREE.CanvasTexture;
  plasterMap: THREE.CanvasTexture;
  plasterNormal: THREE.CanvasTexture;
  plasterRoughness: THREE.CanvasTexture;
  palmBarkMap: THREE.CanvasTexture;
  palmBarkNormal: THREE.CanvasTexture;
  palmFrondMap: THREE.CanvasTexture;
  tropicalBushMap: THREE.CanvasTexture;
  fernGrassMap: THREE.CanvasTexture;
  bananaLeafMap: THREE.CanvasTexture;
  wap7SideMap: THREE.CanvasTexture;
  wap7SideNormal: THREE.CanvasTexture;
  wap7SideRoughness: THREE.CanvasTexture;
  wap7FrontMap: THREE.CanvasTexture;
  lhbCoachSideMap: THREE.CanvasTexture;
  lhbCoachNormal: THREE.CanvasTexture;
  crossingSignMap: THREE.CanvasTexture;
  roadWarningSignMap: THREE.CanvasTexture;
  chaiStallSignMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  rectShadowMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTexturePack(
  renderer: THREE.WebGLRenderer,
): ProceduralTexturePack {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const allTextures: THREE.CanvasTexture[] = [];
  const track = (t: THREE.CanvasTexture) => {
    allTextures.push(t);
    return t;
  };

  // =========================================================================
  // 1. WEATHERED KONKAN ASPHALT (Albedo + Normal + Roughness, 1024x1024)
  //    Neutral dark slate-charcoal bitumen with aggregate grain, sealed cracks,
  //    smooth glossy wheel tracks, and restrained coastal red dust at shoulders.
  // =========================================================================
  const [asphC, asphCtx] = makeCanvas(1024, 1024);
  const [asphHC, asphHCtx] = makeCanvas(512, 512);
  const [asphRC, asphRCtx] = makeCanvas(512, 512);
  {
    const rand = mulberry32(1011);
    // Rich neutral dark charcoal asphalt (realistic weathered Konkan bitumen)
    asphCtx.fillStyle = '#25282e';
    asphCtx.fillRect(0, 0, 1024, 1024);
    asphHCtx.fillStyle = '#808080';
    asphHCtx.fillRect(0, 0, 512, 512);
    asphRCtx.fillStyle = '#dcdcdc';
    asphRCtx.fillRect(0, 0, 512, 512);

    // Subtle tonal patches & bitumen wear
    for (let i = 0; i < 48; i++) {
      const x = rand() * 1024;
      const y = rand() * 1024;
      const r = 36 + rand() * 110;
      const g = asphCtx.createRadialGradient(x, y, 4, x, y, r);
      const dark = rand() < 0.5;
      g.addColorStop(0, dark ? 'rgba(18,20,24,0.22)' : 'rgba(58,62,68,0.16)');
      g.addColorStop(1, 'rgba(38,40,46,0)');
      asphCtx.fillStyle = g;
      asphCtx.fillRect(x - r, y - r, r * 2, r * 2);
    }

    // Fine mineral aggregate micro-grain (subtle height variance so road looks like real tarmac, not gravel)
    for (let i = 0; i < 42000; i++) {
      const x = rand() * 1024;
      const y = rand() * 1024;
      const v = 26 + Math.floor(rand() * 34);
      const sz = 1 + rand() * 1.8;
      asphCtx.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
      asphCtx.fillRect(x, y, sz, sz);

      if (i < 18000) {
        const hv = 114 + Math.floor(rand() * 28);
        asphHCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
        asphHCtx.fillRect(x * 0.5, y * 0.5, 1.5, 1.5);
      }
    }

    // Darker, slightly polished wheel tracks (lower roughness in roughness map!)
    const drawWheelTrack = (cx: number) => {
      const g = asphCtx.createLinearGradient(cx - 85, 0, cx + 85, 0);
      g.addColorStop(0, 'rgba(20,22,26,0)');
      g.addColorStop(0.5, 'rgba(20,22,26,0.34)');
      g.addColorStop(1, 'rgba(20,22,26,0)');
      asphCtx.fillStyle = g;
      asphCtx.fillRect(cx - 85, 0, 170, 1024);

      const rg = asphRCtx.createLinearGradient((cx - 85) * 0.5, 0, (cx + 85) * 0.5, 0);
      rg.addColorStop(0, 'rgba(155,155,155,0)');
      rg.addColorStop(0.5, 'rgba(148,148,148,0.68)'); // smoother ~0.58 roughness in tire tracks
      rg.addColorStop(1, 'rgba(155,155,155,0)');
      asphRCtx.fillStyle = rg;
      asphRCtx.fillRect((cx - 85) * 0.5, 0, 85, 512);
    };
    drawWheelTrack(268);
    drawWheelTrack(756);

    // Repaired dark bitumen patches (slightly glossier)
    for (const [px, py, pw, ph] of [
      [380, 170, 210, 140],
      [540, 680, 175, 118],
    ]) {
      asphCtx.fillStyle = 'rgba(24,26,30,0.46)';
      asphCtx.fillRect(px, py, pw, ph);
      asphRCtx.fillStyle = 'rgba(142,142,142,0.55)';
      asphRCtx.fillRect(px * 0.5, py * 0.5, pw * 0.5, ph * 0.5);
    }

    // Subtle hairline tarmac cracks (restrained so surface remains smooth asphalt)
    asphCtx.strokeStyle = 'rgba(14,15,18,0.45)';
    asphHCtx.strokeStyle = '#626262';
    for (let i = 0; i < 10; i++) {
      let cx = 130 + rand() * 764;
      let cy = rand() * 1024;
      asphCtx.lineWidth = 1.1;
      asphHCtx.lineWidth = 0.8;
      asphCtx.beginPath();
      asphHCtx.beginPath();
      asphCtx.moveTo(cx, cy);
      asphHCtx.moveTo(cx * 0.5, cy * 0.5);
      for (let s = 0; s < 6; s++) {
        cx += (rand() - 0.5) * 32;
        cy += 14 + rand() * 34;
        asphCtx.lineTo(cx, cy);
        asphHCtx.lineTo(cx * 0.5, cy * 0.5);
      }
      asphCtx.stroke();
      asphHCtx.stroke();
    }

    // Subtle Konkan laterite dust strictly on extreme road margins
    const leftDust = asphCtx.createLinearGradient(0, 0, 96, 0);
    leftDust.addColorStop(0, 'rgba(116,70,48,0.62)');
    leftDust.addColorStop(0.45, 'rgba(102,64,44,0.16)');
    leftDust.addColorStop(1, 'rgba(102,64,44,0)');
    asphCtx.fillStyle = leftDust;
    asphCtx.fillRect(0, 0, 96, 1024);

    const rightDust = asphCtx.createLinearGradient(1024, 0, 928, 0);
    rightDust.addColorStop(0, 'rgba(116,70,48,0.62)');
    rightDust.addColorStop(0.45, 'rgba(102,64,44,0.16)');
    rightDust.addColorStop(1, 'rgba(102,64,44,0)');
    asphCtx.fillStyle = rightDust;
    asphCtx.fillRect(928, 0, 96, 1024);

    // Rough matte dust on edges
    asphRCtx.fillStyle = '#f2f2f2';
    asphRCtx.fillRect(0, 0, 48, 512);
    asphRCtx.fillRect(464, 0, 48, 512);

    // Faded weathered white Indian road markings
    asphCtx.fillStyle = 'rgba(222,220,214,0.78)';
    asphCtx.fillRect(78, 0, 20, 1024);
    asphCtx.fillRect(926, 0, 20, 1024);
    asphCtx.fillStyle = 'rgba(222,220,214,0.62)';
    for (let y = 40; y < 1024; y += 256) {
      asphCtx.fillRect(503, y, 18, 122);
    }

    // Wear chipping on painted lines
    for (let i = 0; i < 1200; i++) {
      const pick = rand();
      const x = pick < 0.35 ? 74 + rand() * 28 : pick < 0.7 ? 922 + rand() * 28 : 499 + rand() * 26;
      const y = rand() * 1024;
      asphCtx.fillStyle = 'rgba(40,42,48,0.68)';
      asphCtx.fillRect(x, y, 2 + rand() * 5, 2 + rand() * 6);
    }
  }
  const asphaltMap = track(finishTexture(asphC, maxAniso, { srgb: true, repeatX: 1, repeatY: 8 }));
  const asphaltNormal = track(heightCanvasToNormalTexture(asphHC, 0.75, maxAniso, { repeatX: 1, repeatY: 8 }));
  const asphaltRoughness = track(finishTexture(asphRC, maxAniso, { srgb: false, repeatX: 1, repeatY: 8 }));

  // NH-66 Coastal Highway Asphalt
  const nh66AsphaltMap = track(
    (() => {
      const [c, ctx] = makeCanvas(512, 512);
      const rand = mulberry32(1033);
      ctx.fillStyle = '#2f3339';
      ctx.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 18000; i++) {
        const v = 35 + Math.floor(rand() * 34);
        ctx.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
        ctx.fillRect(rand() * 512, rand() * 512, 1.5, 1.5);
      }
      ctx.fillStyle = 'rgba(20,22,26,0.28)';
      ctx.fillRect(112, 0, 58, 512);
      ctx.fillRect(342, 0, 58, 512);
      ctx.fillStyle = 'rgba(218,176,58,0.74)';
      ctx.fillRect(32, 0, 10, 512);
      ctx.fillRect(470, 0, 10, 512);
      ctx.fillStyle = 'rgba(226,224,218,0.76)';
      for (let y = 18; y < 512; y += 128) {
        ctx.fillRect(250, y, 12, 66);
      }
      return finishTexture(c, maxAniso, { srgb: true, repeatX: 1, repeatY: 18 });
    })(),
  );

  // =========================================================================
  // 2. KONKAN CHIRA LATERITE STONE MASONRY (Retaining walls & house plinths!)
  // =========================================================================
  const [lwC, lwCtx] = makeCanvas(512, 512);
  const [lwHC, lwHCtx] = makeCanvas(512, 512);
  const [lwRC, lwRCtx] = makeCanvas(512, 512);
  {
    const rand = mulberry32(2044);
    // Recessed weathered grey-brown lime mortar background
    lwCtx.fillStyle = '#5e554d';
    lwCtx.fillRect(0, 0, 512, 512);
    lwHCtx.fillStyle = '#282828';
    lwHCtx.fillRect(0, 0, 512, 512);
    lwRCtx.fillStyle = '#ececec';
    lwRCtx.fillRect(0, 0, 512, 512);

    const rows = 8;
    const cols = 4;
    const rh = 512 / rows;
    const cw = 512 / cols;

    for (let r = 0; r < rows; r++) {
      const stagger = (r % 2) * (cw * 0.5);
      for (let col = -1; col <= cols; col++) {
        const bx = col * cw + stagger;
        const by = r * rh;
        const pad = 4;
        const shade = (rand() - 0.5) * 34;
        const cr = Math.min(255, Math.max(40, 134 + shade));
        const cg = Math.min(255, Math.max(24, 66 + shade * 0.55));
        const cb = Math.min(255, Math.max(18, 45 + shade * 0.42));

        // Block face
        lwCtx.fillStyle = `rgb(${cr},${cg},${cb})`;
        lwCtx.fillRect(bx + pad, by + pad, cw - pad * 2, rh - pad * 2);

        // Chiseled block highlight top edge & shadow bottom edge
        lwCtx.fillStyle = 'rgba(220,175,140,0.16)';
        lwCtx.fillRect(bx + pad, by + pad, cw - pad * 2, 5);
        lwCtx.fillStyle = 'rgba(30,16,12,0.34)';
        lwCtx.fillRect(bx + pad, by + rh - pad - 6, cw - pad * 2, 6);

        // Raised block in heightmap
        const hv = 168 + Math.floor((rand() - 0.5) * 35);
        lwHCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
        lwHCtx.fillRect(bx + pad + 1, by + pad + 1, cw - pad * 2 - 2, rh - pad * 2 - 2);

        // Porous laterite cavities inside each block
        for (let p = 0; p < 22; p++) {
          const px = bx + pad + 4 + rand() * (cw - pad * 2 - 8);
          const py = by + pad + 4 + rand() * (rh - pad * 2 - 8);
          const pr = 1.5 + rand() * 3.8;
          lwCtx.fillStyle = 'rgba(42,20,14,0.52)';
          lwCtx.beginPath();
          lwCtx.arc(px, py, pr, 0, Math.PI * 2);
          lwCtx.fill();

          lwHCtx.fillStyle = '#3c3c3c';
          lwHCtx.beginPath();
          lwHCtx.arc(px, py, pr, 0, Math.PI * 2);
          lwHCtx.fill();
        }
      }
    }

    // Monsoon algae / moss staining along lower courses & vertical drips
    for (let i = 0; i < 42; i++) {
      const mx = rand() * 512;
      const g = lwCtx.createLinearGradient(0, 0, 0, 260 + rand() * 250);
      g.addColorStop(0, 'rgba(46,56,34,0.35)');
      g.addColorStop(0.6, 'rgba(42,52,32,0.12)');
      g.addColorStop(1, 'rgba(42,52,32,0)');
      lwCtx.fillStyle = g;
      lwCtx.fillRect(mx, 0, 4 + rand() * 14, 512);
    }
    const baseMoss = lwCtx.createLinearGradient(0, 360, 0, 512);
    baseMoss.addColorStop(0, 'rgba(38,52,28,0)');
    baseMoss.addColorStop(1, 'rgba(34,48,26,0.58)');
    lwCtx.fillStyle = baseMoss;
    lwCtx.fillRect(0, 360, 512, 152);
  }
  const lateriteWallMap = track(finishTexture(lwC, maxAniso, { srgb: true, repeatX: 1, repeatY: 1 }));
  const lateriteWallNormal = track(heightCanvasToNormalTexture(lwHC, 3.6, maxAniso, { repeatX: 1, repeatY: 1 }));
  const lateriteWallRoughness = track(finishTexture(lwRC, maxAniso, { srgb: false, repeatX: 1, repeatY: 1 }));

  // =========================================================================
  // 3. WEATHERED COASTAL CONCRETE (Seawall, curbs, OHE pedestals, gate cabin plinth)
  // =========================================================================
  const [conC, conCtx] = makeCanvas(512, 512);
  const [conHC, conHCtx] = makeCanvas(512, 512);
  const [conRC, conRCtx] = makeCanvas(512, 512);
  {
    const rand = mulberry32(2019);
    conCtx.fillStyle = '#8e8a82';
    conCtx.fillRect(0, 0, 512, 512);
    conHCtx.fillStyle = '#808080';
    conHCtx.fillRect(0, 0, 512, 512);
    conRCtx.fillStyle = '#dfdfdf';
    conRCtx.fillRect(0, 0, 512, 512);

    // Subtle poured concrete formwork seam lines
    conCtx.strokeStyle = 'rgba(48,46,42,0.28)';
    conCtx.lineWidth = 2;
    conHCtx.strokeStyle = '#404040';
    conHCtx.lineWidth = 2;
    for (let y = 128; y < 512; y += 128) {
      conCtx.beginPath();
      conCtx.moveTo(0, y);
      conCtx.lineTo(512, y);
      conCtx.stroke();
      conHCtx.beginPath();
      conHCtx.moveTo(0, y);
      conHCtx.lineTo(512, y);
      conHCtx.stroke();
    }

    for (let i = 0; i < 12000; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const v = 104 + Math.floor(rand() * 58);
      conCtx.fillStyle = `rgba(${v},${v - 2},${v - 6},0.35)`;
      conCtx.fillRect(x, y, 2 + rand() * 4, 2 + rand() * 4);
      const hv = 95 + Math.floor(rand() * 68);
      conHCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      conHCtx.fillRect(x, y, 2, 2);
    }

    // Monsoon rain streaks & damp bottom lichen
    for (let i = 0; i < 72; i++) {
      const x = rand() * 512;
      const w = 3 + rand() * 14;
      const g = conCtx.createLinearGradient(0, 0, 0, 210 + rand() * 300);
      g.addColorStop(0, 'rgba(44,47,42,0.38)');
      g.addColorStop(0.55, 'rgba(54,58,48,0.16)');
      g.addColorStop(1, 'rgba(54,58,48,0)');
      conCtx.fillStyle = g;
      conCtx.fillRect(x, 0, w, 512);
    }
    const moss = conCtx.createLinearGradient(0, 380, 0, 512);
    moss.addColorStop(0, 'rgba(46,60,36,0)');
    moss.addColorStop(1, 'rgba(40,54,32,0.52)');
    conCtx.fillStyle = moss;
    conCtx.fillRect(0, 380, 512, 132);
  }
  const concreteMap = track(finishTexture(conC, maxAniso, { srgb: true, repeatX: 2, repeatY: 1 }));
  const concreteNormal = track(heightCanvasToNormalTexture(conHC, 2.4, maxAniso, { repeatX: 2, repeatY: 1 }));
  const concreteRoughness = track(finishTexture(conRC, maxAniso, { srgb: false, repeatX: 2, repeatY: 1 }));

  // =========================================================================
  // 4. KONKAN LATERITE ROCK & TERRAIN DETAIL (Albedo + Normal)
  // =========================================================================
  const [latC, latCtx] = makeCanvas(512, 512);
  const [latHC, latHCtx] = makeCanvas(512, 512);
  {
    const rand = mulberry32(3015);
    latCtx.fillStyle = '#85452d';
    latCtx.fillRect(0, 0, 512, 512);
    latHCtx.fillStyle = '#808080';
    latHCtx.fillRect(0, 0, 512, 512);

    for (let i = 0; i < 14000; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const pick = rand();
      latCtx.fillStyle =
        pick < 0.34
          ? 'rgba(112,54,34,0.55)'
          : pick < 0.68
            ? 'rgba(148,80,50,0.45)'
            : 'rgba(64,34,24,0.58)';
      const sz = 2 + rand() * 6;
      latCtx.fillRect(x, y, sz, sz);
      const hv = 65 + Math.floor(rand() * 125);
      latHCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      latHCtx.fillRect(x, y, sz * 0.7, sz * 0.7);
    }
    for (let i = 0; i < 520; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const r = 1.5 + rand() * 4.5;
      latCtx.fillStyle = 'rgba(40,18,12,0.52)';
      latCtx.beginPath();
      latCtx.arc(x, y, r, 0, Math.PI * 2);
      latCtx.fill();
      latHCtx.fillStyle = '#242424';
      latHCtx.beginPath();
      latHCtx.arc(x, y, r, 0, Math.PI * 2);
      latHCtx.fill();
    }
  }
  const lateriteMap = track(finishTexture(latC, maxAniso, { srgb: true, repeatX: 16, repeatY: 16 }));
  const lateriteNormal = track(heightCanvasToNormalTexture(latHC, 3.0, maxAniso, { repeatX: 16, repeatY: 16 }));

  // =========================================================================
  // 5. CRUSHED RAILWAY GRANITE BALLAST (Albedo + Normal + Roughness)
  // =========================================================================
  const [balC, balCtx] = makeCanvas(512, 512);
  const [balHC, balHCtx] = makeCanvas(512, 512);
  const [balRC, balRCtx] = makeCanvas(512, 512);
  {
    const rand = mulberry32(4019);
    balCtx.fillStyle = '#38332f';
    balCtx.fillRect(0, 0, 512, 512);
    balHCtx.fillStyle = '#202020';
    balHCtx.fillRect(0, 0, 512, 512);
    balRCtx.fillStyle = '#f0f0f0';
    balRCtx.fillRect(0, 0, 512, 512);

    const palette = ['#64625e', '#76736e', '#4c4a47', '#84807a', '#5e564f', '#52504d', '#3e3c39'];
    for (let i = 0; i < 6500; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const r = 2.2 + rand() * 4.8;
      const col = palette[Math.floor(rand() * palette.length)];
      const hv = 115 + Math.floor(rand() * 120);
      const rv = 205 + Math.floor(rand() * 45);

      const pts: Array<[number, number]> = [];
      for (let k = 0; k < 5; k++) {
        const ang = (k / 5) * Math.PI * 2 + (rand() - 0.5) * 0.45;
        const rad = r * (0.62 + rand() * 0.48);
        pts.push([x + Math.cos(ang) * rad, y + Math.sin(ang) * rad]);
      }

      const drawPoly = (ctx: CanvasRenderingContext2D, fill: string, offY = 0) => {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1] + offY);
        for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1] + offY);
        ctx.closePath();
        ctx.fill();
      };

      drawPoly(balCtx, 'rgba(18,16,15,0.42)', 1.2);
      drawPoly(balCtx, col, 0);
      drawPoly(balHCtx, `rgb(${hv},${hv},${hv})`, 0);
      drawPoly(balRCtx, `rgb(${rv},${rv},${rv})`, 0);
    }
  }
  const ballastMap = track(finishTexture(balC, maxAniso, { srgb: true, repeatX: 3, repeatY: 16 }));
  const ballastNormal = track(heightCanvasToNormalTexture(balHC, 2.4, maxAniso, { repeatX: 3, repeatY: 16 }));
  const ballastRoughness = track(finishTexture(balRC, maxAniso, { srgb: false, repeatX: 3, repeatY: 16 }));

  // =========================================================================
  // 6. MANGALORE TERRACOTTA ROOF TILES (Albedo + Normal + Roughness)
  // =========================================================================
  const [rtC, rtCtx] = makeCanvas(512, 512);
  const [rtHC, rtHCtx] = makeCanvas(512, 512);
  const [rtRC, rtRCtx] = makeCanvas(512, 512);
  {
    const rand = mulberry32(5017);
    rtCtx.fillStyle = '#7c3b25';
    rtCtx.fillRect(0, 0, 512, 512);
    rtHCtx.fillStyle = '#383838';
    rtHCtx.fillRect(0, 0, 512, 512);
    rtRCtx.fillStyle = '#d4d4d4';
    rtRCtx.fillRect(0, 0, 512, 512);

    const cols = 16;
    const rows = 12;
    const cw = 512 / cols;
    const rh = 512 / rows;

    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        const shade = (rand() - 0.5) * 32;
        const cr = Math.min(255, Math.max(40, 144 + shade));
        const cg = Math.min(255, Math.max(20, 66 + shade * 0.58));
        const cb = Math.min(255, Math.max(16, 40 + shade * 0.48));
        const x = col * cw;
        const y = r * rh;

        const g = rtCtx.createLinearGradient(x, y, x + cw, y);
        g.addColorStop(0, `rgb(${cr * 0.65},${cg * 0.65},${cb * 0.65})`);
        g.addColorStop(0.28, `rgb(${cr * 1.06},${cg * 1.04},${cb * 1.02})`);
        g.addColorStop(0.55, `rgb(${cr * 0.92},${cg * 0.92},${cb * 0.92})`);
        g.addColorStop(0.82, `rgb(${cr * 1.05},${cg * 1.02},${cb})`);
        g.addColorStop(1, `rgb(${cr * 0.58},${cg * 0.58},${cb * 0.58})`);
        rtCtx.fillStyle = g;
        rtCtx.fillRect(x, y, cw - 0.5, rh - 1.5);

        // Shadow overlap lip
        rtCtx.fillStyle = 'rgba(24,13,10,0.5)';
        rtCtx.fillRect(x, y + rh - 4.5, cw, 4.5);

        // Twin fluted Mangalore tile height ridge
        const hg = rtHCtx.createLinearGradient(x, y, x + cw, y);
        hg.addColorStop(0, '#303030');
        hg.addColorStop(0.28, '#e8e8e8');
        hg.addColorStop(0.52, '#787878');
        hg.addColorStop(0.78, '#dcdcdc');
        hg.addColorStop(1, '#282828');
        rtHCtx.fillStyle = hg;
        rtHCtx.fillRect(x, y, cw, rh - 3);
        rtHCtx.fillStyle = '#181818';
        rtHCtx.fillRect(x, y + rh - 3, cw, 3);

        // Coastal monsoon mildew & roughness patch
        if (rand() < 0.28) {
          rtCtx.fillStyle = `rgba(38,39,30,${0.25 + rand() * 0.28})`;
          rtCtx.fillRect(x + 2, y + 3, cw - 4, rh * 0.65);
          rtRCtx.fillStyle = '#f2f2f2';
          rtRCtx.fillRect(x + 2, y + 3, cw - 4, rh * 0.65);
        }
      }
    }
  }
  const roofTileMap = track(finishTexture(rtC, maxAniso, { srgb: true, repeatX: 2, repeatY: 2 }));
  const roofTileNormal = track(heightCanvasToNormalTexture(rtHC, 3.8, maxAniso, { repeatX: 2, repeatY: 2 }));
  const roofTileRoughness = track(finishTexture(rtRC, maxAniso, { srgb: false, repeatX: 2, repeatY: 2 }));

  // =========================================================================
  // 7. WEATHERED KONKAN LIME PLASTER (Albedo + Normal + Roughness)
  // =========================================================================
  const [plC, plCtx] = makeCanvas(512, 512);
  const [plHC, plHCtx] = makeCanvas(512, 512);
  const [plRC, plRCtx] = makeCanvas(512, 512);
  {
    const rand = mulberry32(6011);
    plCtx.fillStyle = '#e5dfd2';
    plCtx.fillRect(0, 0, 512, 512);
    plHCtx.fillStyle = '#808080';
    plHCtx.fillRect(0, 0, 512, 512);
    plRCtx.fillStyle = '#e4e4e4';
    plRCtx.fillRect(0, 0, 512, 512);

    // Subtle hand-troweled lime variation
    for (let i = 0; i < 65; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const r = 24 + rand() * 68;
      const g = plCtx.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(0, rand() < 0.5 ? 'rgba(182,172,155,0.22)' : 'rgba(248,244,234,0.2)');
      g.addColorStop(1, 'rgba(220,214,200,0)');
      plCtx.fillStyle = g;
      plCtx.fillRect(x - r, y - r, r * 2, r * 2);

      const hg = plHCtx.createRadialGradient(x, y, 2, x, y, r);
      hg.addColorStop(0, rand() < 0.5 ? 'rgba(155,155,155,0.35)' : 'rgba(105,105,105,0.35)');
      hg.addColorStop(1, 'rgba(128,128,128,0)');
      plHCtx.fillStyle = hg;
      plHCtx.fillRect(x - r, y - r, r * 2, r * 2);
    }

    for (let i = 0; i < 8000; i++) {
      const v = 195 + Math.floor(rand() * 44);
      plCtx.fillStyle = `rgba(${v},${v - 4},${v - 11},0.25)`;
      plCtx.fillRect(rand() * 512, rand() * 512, 2 + rand() * 4, 2 + rand() * 4);
    }

    // Monsoon water drip streaks from roof eaves & damp bottom rising patina
    for (let i = 0; i < 38; i++) {
      const x = rand() * 512;
      const g = plCtx.createLinearGradient(0, 0, 0, 120 + rand() * 240);
      g.addColorStop(0, 'rgba(84,82,70,0.28)');
      g.addColorStop(1, 'rgba(84,82,70,0)');
      plCtx.fillStyle = g;
      plCtx.fillRect(x, 0, 3 + rand() * 12, 360);
    }
    const damp = plCtx.createLinearGradient(0, 385, 0, 512);
    damp.addColorStop(0, 'rgba(72,70,56,0)');
    damp.addColorStop(1, 'rgba(64,62,48,0.44)');
    plCtx.fillStyle = damp;
    plCtx.fillRect(0, 385, 512, 127);
  }
  const plasterMap = track(finishTexture(plC, maxAniso, { srgb: true, repeatX: 2, repeatY: 1 }));
  const plasterNormal = track(heightCanvasToNormalTexture(plHC, 1.5, maxAniso, { repeatX: 2, repeatY: 1 }));
  const plasterRoughness = track(finishTexture(plRC, maxAniso, { srgb: false, repeatX: 2, repeatY: 1 }));

  // =========================================================================
  // 8. COCONUT PALM RINGED FIBROUS BARK (Albedo + Normal)
  // =========================================================================
  const [pbC, pbCtx] = makeCanvas(256, 512);
  const [pbHC, pbHCtx] = makeCanvas(256, 512);
  {
    const rand = mulberry32(7013);
    pbCtx.fillStyle = '#6b5c4d';
    pbCtx.fillRect(0, 0, 256, 512);
    pbHCtx.fillStyle = '#808080';
    pbHCtx.fillRect(0, 0, 256, 512);

    // Distinct ringed leaf-base scars wrapping coconut trunk
    for (let y = 0; y < 512; y += 14) {
      const wave = Math.sin(y * 0.08) * 2;
      pbCtx.fillStyle = 'rgba(38,29,22,0.55)';
      pbCtx.fillRect(0, y + wave, 256, 3.5);
      pbCtx.fillStyle = 'rgba(156,142,126,0.34)';
      pbCtx.fillRect(0, y + wave + 3.5, 256, 4.5);

      pbHCtx.fillStyle = '#282828';
      pbHCtx.fillRect(0, y + wave, 256, 3.5);
      pbHCtx.fillStyle = '#d4d4d4';
      pbHCtx.fillRect(0, y + wave + 3.5, 256, 4.5);
    }

    // Vertical fibrous bark fissures
    for (let i = 0; i < 3200; i++) {
      const x = rand() * 256;
      const y = rand() * 512;
      pbCtx.fillStyle = rand() < 0.5 ? 'rgba(42,34,26,0.32)' : 'rgba(142,130,115,0.24)';
      pbCtx.fillRect(x, y, 2, 4 + rand() * 8);
      pbHCtx.fillStyle = rand() < 0.5 ? '#585858' : '#b2b2b2';
      pbHCtx.fillRect(x, y, 1.5, 5);
    }
  }
  const palmBarkMap = track(finishTexture(pbC, maxAniso, { srgb: true, repeatX: 1, repeatY: 7 }));
  const palmBarkNormal = track(heightCanvasToNormalTexture(pbHC, 3.2, maxAniso, { repeatX: 1, repeatY: 7 }));

  // =========================================================================
  // 9. HIGH-DETAIL BOTANICAL ALPHA-CUTOUT FOLIAGE MAPS (Zero Cartoon Blobs!)
  // =========================================================================

  // 9a. Coconut Palm Frond (512x1024 with 72 tapering individual leaflets + rachis midrib)
  const palmFrondMap = track(
    (() => {
      const [c, ctx] = makeCanvas(512, 1024);
      const rand = mulberry32(8101);
      ctx.clearRect(0, 0, 512, 1024);

      // Tapered woody-green central rachis stem
      const stemGrad = ctx.createLinearGradient(0, 1024, 0, 20);
      stemGrad.addColorStop(0, '#6e6a32');
      stemGrad.addColorStop(0.5, '#7e8e38');
      stemGrad.addColorStop(1, '#98aa44');
      ctx.strokeStyle = stemGrad;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(256, 1024);
      ctx.lineTo(256, 18);
      ctx.stroke();

      // 38 pairs = 76 finely articulated leaflets with natural droop, slight gaps, and golden-green translucency
      const pairs = 38;
      for (let i = 0; i < pairs; i++) {
        const t = i / (pairs - 1);
        const y = 985 - t * 955;
        const env = Math.sin(t * Math.PI * 0.91 + 0.14);
        const baseSpan = (38 + env * 204) * (0.9 + rand() * 0.16);
        const wBase = 8.5 + (1 - t) * 5.5;

        for (const side of [-1, 1]) {
          const jitter = (rand() - 0.5) * 14;
          const span = baseSpan + jitter;
          const droopY = 38 + env * 44 + (rand() - 0.5) * 16;
          const isDryTip = rand() < 0.09;
          const rCol = isDryTip ? 118 + Math.floor(rand() * 25) : 44 + Math.floor(t * 28 + rand() * 14);
          const gCol = isDryTip ? 104 + Math.floor(rand() * 20) : 84 + Math.floor(t * 34 + rand() * 18);
          const bCol = isDryTip ? 42 : 26 + Math.floor(t * 10 + rand() * 8);

          const tipX = 256 + side * span;
          const tipY = y - droopY;
          const midX = 256 + side * span * 0.54;
          const midY = y - droopY * 0.42;

          const lg = ctx.createLinearGradient(256, y, tipX, tipY);
          lg.addColorStop(0, `rgb(${rCol * 0.85},${gCol * 0.85},${bCol})`);
          lg.addColorStop(0.55, `rgb(${rCol},${gCol},${bCol})`);
          lg.addColorStop(1, `rgb(${Math.min(255, rCol + 26)},${Math.min(255, gCol + 28)},${bCol + 6})`);

          ctx.fillStyle = lg;
          ctx.beginPath();
          ctx.moveTo(256, y);
          ctx.quadraticCurveTo(midX, midY - wBase * 0.45, tipX, tipY);
          ctx.quadraticCurveTo(midX, midY + wBase * 0.72, 256, y + wBase * 0.65);
          ctx.closePath();
          ctx.fill();

          // Subtle sunlit midrib highlight on each leaflet
          ctx.strokeStyle = 'rgba(182,206,96,0.28)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(256, y + wBase * 0.25);
          ctx.quadraticCurveTo(midX, midY + wBase * 0.1, tipX, tipY);
          ctx.stroke();
        }
      }
      return finishTexture(c, maxAniso, { srgb: true, clamp: true });
    })(),
  );

  // 9b. Dense Konkan Tropical Shrub Foliage Cluster (512x512 alpha-cutout multi-leaf canopy sprite)
  //     Completely replaces cartoon IcosahedronGeometry blobs!
  const tropicalBushMap = track(
    (() => {
      const [c, ctx] = makeCanvas(512, 512);
      const rand = mulberry32(8202);
      ctx.clearRect(0, 0, 512, 512);

      // Subtle dark woody twigs radiating from bottom center
      ctx.strokeStyle = '#3b2e22';
      for (let b = 0; b < 9; b++) {
        const ang = -Math.PI * 0.85 + (b / 8) * Math.PI * 0.7 + (rand() - 0.5) * 0.14;
        const len = 150 + rand() * 195;
        ctx.lineWidth = 5 - (len / 360) * 2.5;
        ctx.beginPath();
        ctx.moveTo(256 + (rand() - 0.5) * 40, 495);
        ctx.quadraticCurveTo(
          256 + Math.cos(ang) * len * 0.55,
          485 + Math.sin(ang) * len * 0.52,
          256 + Math.cos(ang) * len,
          475 + Math.sin(ang) * len,
        );
        ctx.stroke();
      }

      // Draw 340 overlapping individual botanical broadleaves (deep shaded inner -> vibrant sunlit outer)
      interface LeafSpec {
        x: number;
        y: number;
        ang: number;
        len: number;
        wid: number;
        layer: number;
      }
      const leaves: LeafSpec[] = [];
      for (let i = 0; i < 340; i++) {
        const rad = Math.pow(rand(), 0.62) * 215;
        const theta = -Math.PI * 0.96 + rand() * Math.PI * 0.92;
        const lx = 256 + Math.cos(theta) * rad * 1.05;
        const ly = 445 + Math.sin(theta) * rad * 1.65;
        if (lx < 28 || lx > 484 || ly < 26 || ly > 496) continue;
        const layer = Math.max(0, Math.min(1, (470 - ly) / 410 + (rand() - 0.5) * 0.25));
        leaves.push({
          x: lx,
          y: ly,
          ang: theta + (rand() - 0.5) * 1.15,
          len: 26 + rand() * 34,
          wid: 11 + rand() * 15,
          layer,
        });
      }
      // Paint darker shadowed interior leaves first, sunlit crown leaves last
      leaves.sort((a, b) => a.layer - b.layer);

      for (const lf of leaves) {
        ctx.save();
        ctx.translate(lf.x, lf.y);
        ctx.rotate(lf.ang);

        const lum = 0.52 + lf.layer * 0.62 + (rand() - 0.5) * 0.16;
        const r = Math.min(255, Math.round((34 + lf.layer * 38) * lum));
        const g = Math.min(255, Math.round((64 + lf.layer * 58) * lum));
        const b = Math.min(255, Math.round((20 + lf.layer * 16) * lum));

        const lg = ctx.createLinearGradient(0, 0, lf.len, 0);
        lg.addColorStop(0, `rgb(${Math.round(r * 0.72)},${Math.round(g * 0.72)},${Math.round(b * 0.78)})`);
        lg.addColorStop(0.65, `rgb(${r},${g},${b})`);
        lg.addColorStop(1, `rgb(${Math.min(255, r + 24)},${Math.min(255, g + 28)},${Math.min(255, b + 8)})`);

        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.bezierCurveTo(lf.len * 0.3, -lf.wid, lf.len * 0.76, -lf.wid * 0.75, lf.len, 0);
        ctx.bezierCurveTo(lf.len * 0.76, lf.wid * 0.75, lf.len * 0.3, lf.wid, 0, 0);
        ctx.closePath();
        ctx.fill();

        // Leaf central vein
        ctx.strokeStyle = `rgba(175,198,95,${0.18 + lf.layer * 0.18})`;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(2, 0);
        ctx.lineTo(lf.len * 0.88, 0);
        ctx.stroke();
        ctx.restore();
      }

      return finishTexture(c, maxAniso, { srgb: true, clamp: true });
    })(),
  );

  // 9c. Konkan Roadside Tropical Ferns & Tall Wild Coastal Grasses (512x512 alpha-cutout)
  const fernGrassMap = track(
    (() => {
      const [c, ctx] = makeCanvas(512, 512);
      const rand = mulberry32(8303);
      ctx.clearRect(0, 0, 512, 512);

      // Tall arching wild coastal grass blades (varied olive, golden-green, and dry straw tips)
      for (let i = 0; i < 95; i++) {
        const bx = 64 + rand() * 384;
        const h = 175 + rand() * 290;
        const lean = (bx - 256) * 0.55 + (rand() - 0.5) * 140;
        const isDry = rand() < 0.24;
        const baseW = 4.5 + rand() * 5.5;

        const g = ctx.createLinearGradient(bx, 512, bx + lean, 512 - h);
        if (isDry) {
          g.addColorStop(0, '#4a4722');
          g.addColorStop(0.6, '#877d3e');
          g.addColorStop(1, '#bba95e');
        } else {
          g.addColorStop(0, '#233b18');
          g.addColorStop(0.55, '#466f26');
          g.addColorStop(1, '#7a9e3c');
        }
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(bx - baseW * 0.5, 512);
        ctx.quadraticCurveTo(bx + lean * 0.35 - baseW * 0.2, 512 - h * 0.55, bx + lean, 512 - h);
        ctx.quadraticCurveTo(bx + lean * 0.35 + baseW * 0.35, 512 - h * 0.55, bx + baseW * 0.5, 512);
        ctx.closePath();
        ctx.fill();
      }

      // 7 arching feathered tropical fern fronds interspersed in the grass
      for (let f = 0; f < 7; f++) {
        const fx = 115 + (f / 6) * 280;
        const ang = -Math.PI * 0.5 + (f - 3) * 0.22;
        const flen = 230 + rand() * 140;
        const tipX = fx + Math.cos(ang) * flen;
        const tipY = 500 + Math.sin(ang) * flen;

        ctx.strokeStyle = '#38571e';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(fx, 504);
        ctx.lineTo(tipX, tipY);
        ctx.stroke();

        for (let p = 2; p < 18; p++) {
          const t = p / 18;
          const px = fx + (tipX - fx) * t;
          const py = 504 + (tipY - 504) * t;
          const pLen = (1 - t * 0.72) * 34;
          const nx = -Math.sin(ang);
          const ny = Math.cos(ang);
          ctx.fillStyle = `rgb(${44 + Math.round(t * 28)},${86 + Math.round(t * 36)},${24 + Math.round(t * 10)})`;
          for (const s of [-1, 1]) {
            ctx.beginPath();
            ctx.ellipse(
              px + nx * s * pLen * 0.5,
              py + ny * s * pLen * 0.5,
              pLen * 0.55,
              5.5 * (1 - t * 0.4),
              ang + s * 1.15,
              0,
              Math.PI * 2,
            );
            ctx.fill();
          }
        }
      }

      return finishTexture(c, maxAniso, { srgb: true, clamp: true });
    })(),
  );

  // 9d. Realistic Ribbed & Wind-Split Konkan Banana Leaf (512x1024 alpha-cutout)
  const bananaLeafMap = track(
    (() => {
      const [c, ctx] = makeCanvas(512, 1024);
      const rand = mulberry32(8404);
      ctx.clearRect(0, 0, 512, 1024);

      const lg = ctx.createLinearGradient(0, 1024, 0, 20);
      lg.addColorStop(0, '#36601e');
      lg.addColorStop(0.5, '#4c8028');
      lg.addColorStop(1, '#70a038');
      ctx.fillStyle = lg;

      ctx.beginPath();
      ctx.moveTo(256, 1018);
      ctx.bezierCurveTo(60, 860, 42, 320, 256, 22);
      ctx.bezierCurveTo(470, 320, 452, 860, 256, 1018);
      ctx.closePath();
      ctx.fill();

      // Natural parallel lateral veins
      ctx.strokeStyle = 'rgba(135,175,68,0.34)';
      ctx.lineWidth = 2.2;
      for (let y = 70; y < 960; y += 16) {
        ctx.beginPath();
        ctx.moveTo(256, y);
        ctx.lineTo(52, y - 34);
        ctx.moveTo(256, y);
        ctx.lineTo(460, y - 34);
        ctx.stroke();
      }

      // Authentic coastal wind splits/tears cut into banana leaf margin
      ctx.globalCompositeOperation = 'destination-out';
      for (let s = 0; s < 10; s++) {
        const side = s % 2 === 0 ? -1 : 1;
        const sy = 180 + rand() * 680;
        const depth = 65 + rand() * 110;
        ctx.beginPath();
        ctx.moveTo(256 + side * 230, sy - 42);
        ctx.lineTo(256 + side * (230 - depth), sy);
        ctx.lineTo(256 + side * 230, sy - 22);
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';

      // Thick sunlit central midrib
      ctx.strokeStyle = '#92b44c';
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.moveTo(256, 1024);
      ctx.lineTo(256, 30);
      ctx.stroke();

      return finishTexture(c, maxAniso, { srgb: true, clamp: true });
    })(),
  );

  // =========================================================================
  // 10. HIGH-RES INDIAN RAILWAYS WAP-7 SIDE & FRONT MAPS (2048x512 + Normal + Roughness)
  // =========================================================================
  const [w7C, w7Ctx] = makeCanvas(2048, 512);
  const [w7HC, w7HCtx] = makeCanvas(1024, 256);
  const [w7RC, w7RCtx] = makeCanvas(1024, 256);
  {
    const rand = mulberry32(9011);
    // Weathered railway off-white paint
    w7Ctx.fillStyle = '#e4e1d8';
    w7Ctx.fillRect(0, 0, 2048, 512);
    w7HCtx.fillStyle = '#808080';
    w7HCtx.fillRect(0, 0, 1024, 256);
    w7RCtx.fillStyle = '#6e6e6e'; // semi-gloss painted steel (~0.43)
    w7RCtx.fillRect(0, 0, 1024, 256);

    // Roof exhaust/carbon grime streak at top
    const topGrime = w7Ctx.createLinearGradient(0, 0, 0, 96);
    topGrime.addColorStop(0, 'rgba(54,52,48,0.52)');
    topGrime.addColorStop(1, 'rgba(54,52,48,0)');
    w7Ctx.fillStyle = topGrime;
    w7Ctx.fillRect(0, 0, 2048, 96);

    // Bold iconic WAP-7 Orange-Red livery band + thin white pin-border + dark grey lower skirt
    w7Ctx.fillStyle = '#cb3a1d';
    w7Ctx.fillRect(0, 294, 2048, 48);
    w7Ctx.fillStyle = '#282c32';
    w7Ctx.fillRect(0, 444, 2048, 68);

    // Lower body brake-dust / Konkan laterite iron-oxide road grime (higher roughness!)
    const lowerDust = w7Ctx.createLinearGradient(0, 360, 0, 512);
    lowerDust.addColorStop(0, 'rgba(92,64,46,0)');
    lowerDust.addColorStop(0.65, 'rgba(84,58,42,0.44)');
    lowerDust.addColorStop(1, 'rgba(34,32,30,0.88)');
    w7Ctx.fillStyle = lowerDust;
    w7Ctx.fillRect(0, 360, 2048, 152);

    const lowerRough = w7RCtx.createLinearGradient(0, 175, 0, 256);
    lowerRough.addColorStop(0, 'rgba(110,110,110,0)');
    lowerRough.addColorStop(1, 'rgba(225,225,225,0.92)');
    w7RCtx.fillStyle = lowerRough;
    w7RCtx.fillRect(0, 175, 1024, 81);

    // Vertical panel seam grooves & rivets (etched into normal map)
    w7Ctx.strokeStyle = 'rgba(38,40,44,0.28)';
    w7Ctx.lineWidth = 2.5;
    w7HCtx.strokeStyle = '#383838';
    w7HCtx.lineWidth = 2;
    for (let px = 280; px <= 1760; px += 180) {
      w7Ctx.beginPath();
      w7Ctx.moveTo(px, 36);
      w7Ctx.lineTo(px, 444);
      w7Ctx.stroke();
      w7HCtx.beginPath();
      w7HCtx.moveTo(px * 0.5, 18);
      w7HCtx.lineTo(px * 0.5, 222);
      w7HCtx.stroke();
    }

    // Machine-room cooling louver grilles positioned cleanly outside the central lettering bay
    for (const gx of [375, 555, 1375, 1555]) {
      w7Ctx.fillStyle = '#3d4147';
      w7Ctx.fillRect(gx, 96, 122, 142);
      w7Ctx.strokeStyle = '#23262b';
      w7Ctx.lineWidth = 4;
      w7Ctx.strokeRect(gx, 96, 122, 142);

      w7HCtx.fillStyle = '#363636';
      w7HCtx.fillRect(gx * 0.5, 48, 61, 71);
      for (let ly = 108; ly < 232; ly += 13) {
        w7Ctx.fillStyle = '#1d2025';
        w7Ctx.fillRect(gx + 8, ly, 106, 5);
        w7Ctx.fillStyle = '#737880';
        w7Ctx.fillRect(gx + 8, ly + 5, 106, 3);

        w7HCtx.fillStyle = '#dcdcdc';
        w7HCtx.fillRect(gx * 0.5 + 4, ly * 0.5, 53, 3);
      }
    }

    // Authentic Indian Railways typography (clean margin from louver grilles!)
    w7Ctx.fillStyle = '#1b1f24';
    w7Ctx.textAlign = 'center';
    w7Ctx.font = 'bold 54px "Plus Jakarta Sans", sans-serif';
    w7Ctx.fillText('INDIAN RAILWAYS', 1024, 174);
    w7Ctx.font = 'bold 42px sans-serif';
    w7Ctx.fillText('भारतीय रेल', 1024, 240);

    w7Ctx.font = 'bold 50px "JetBrains Mono", monospace';
    w7Ctx.fillText('WAP-7   30297', 1024, 404);
    w7Ctx.font = 'bold 34px "JetBrains Mono", monospace';
    w7Ctx.fillText('30297', 310, 404);
    w7Ctx.fillText('30297', 1738, 404);

    // Subtle rain drips & realistic service scuffs
    for (let i = 0; i < 65; i++) {
      const dx = rand() * 2048;
      const dg = w7Ctx.createLinearGradient(0, 60, 0, 260 + rand() * 160);
      dg.addColorStop(0, 'rgba(72,62,52,0.16)');
      dg.addColorStop(1, 'rgba(72,62,52,0)');
      w7Ctx.fillStyle = dg;
      w7Ctx.fillRect(dx, 60, 3 + rand() * 8, 340);
    }
    for (let i = 0; i < 2800; i++) {
      w7Ctx.fillStyle = `rgba(88,68,52,${0.05 + rand() * 0.08})`;
      w7Ctx.fillRect(rand() * 2048, rand() * 512, 2 + rand() * 5, 2 + rand() * 4);
    }
  }
  const wap7SideMap = track(finishTexture(w7C, maxAniso, { srgb: true, clamp: true }));
  const wap7SideNormal = track(heightCanvasToNormalTexture(w7HC, 2.8, maxAniso, { clamp: true }));
  const wap7SideRoughness = track(finishTexture(w7RC, maxAniso, { srgb: false, clamp: true }));

  // WAP-7 Front Nose Panel (note: windshields, frames, wipers & stone-guards are now REAL 3D meshes!)
  const wap7FrontMap = track(
    (() => {
      const [c, ctx] = makeCanvas(512, 512);
      const rand = mulberry32(9022);
      ctx.fillStyle = '#e4e1d8';
      ctx.fillRect(0, 0, 512, 512);

      // Subtle top brow shadow
      const brow = ctx.createLinearGradient(0, 0, 0, 82);
      brow.addColorStop(0, 'rgba(65,62,58,0.34)');
      brow.addColorStop(1, 'rgba(65,62,58,0)');
      ctx.fillStyle = brow;
      ctx.fillRect(0, 0, 512, 82);

      // Bold orange-red nose band
      ctx.fillStyle = '#cb3a1d';
      ctx.fillRect(0, 294, 512, 52);
      // Lower black bumper skirt
      ctx.fillStyle = '#24282e';
      ctx.fillRect(0, 434, 512, 78);

      // Dark backing bays where 3D recessed windshields sit
      ctx.fillStyle = '#111820';
      ctx.fillRect(58, 92, 174, 134);
      ctx.fillRect(280, 92, 174, 134);

      // Circular golden Indian Railways nose emblem
      ctx.fillStyle = '#e5b62c';
      ctx.beginPath();
      ctx.arc(256, 258, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#1f2328';
      ctx.lineWidth = 3;
      ctx.stroke();

      // Crisp WAP-7 30297 markings
      ctx.fillStyle = '#1e2126';
      ctx.font = 'bold 30px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText('WAP-7', 38, 410);
      ctx.textAlign = 'right';
      ctx.fillText('30297', 474, 410);

      for (let i = 0; i < 650; i++) {
        ctx.fillStyle = `rgba(92,68,50,${0.04 + rand() * 0.06})`;
        ctx.fillRect(rand() * 512, rand() * 512, 3, 3);
      }
      return finishTexture(c, maxAniso, { srgb: true, clamp: true });
    })(),
  );

  // =========================================================================
  // 11. HIGH-RES BLUE-AND-GREY LHB COACH SIDE MAP (2048x512 + Corrugated Normal)
  // =========================================================================
  const [lhbC, lhbCtx] = makeCanvas(2048, 512);
  const [lhbHC, lhbHCtx] = makeCanvas(1024, 256);
  {
    const rand = mulberry32(1109);
    // Metallic light-grey upper/lower stainless steel shell
    lhbCtx.fillStyle = '#cdd3da';
    lhbCtx.fillRect(0, 0, 2048, 512);
    lhbHCtx.fillStyle = '#808080';
    lhbHCtx.fillRect(0, 0, 1024, 256);

    // Authentic corrugated horizontal LHB lower-body beads (rendered in normal map!)
    for (let by = 192; by < 232; by += 8) {
      lhbHCtx.fillStyle = '#c8c8c8';
      lhbHCtx.fillRect(0, by, 1024, 3);
      lhbHCtx.fillStyle = '#424242';
      lhbHCtx.fillRect(0, by + 4, 1024, 2);
    }

    // Royal blue window livery band + sky-blue accent stripe + metallic silver borders
    lhbCtx.fillStyle = '#1b4a86';
    lhbCtx.fillRect(0, 114, 2048, 218);
    lhbCtx.fillStyle = '#2965ad';
    lhbCtx.fillRect(0, 332, 2048, 46);
    lhbCtx.fillStyle = '#e0e6ec';
    lhbCtx.fillRect(0, 104, 2048, 10);
    lhbCtx.fillRect(0, 378, 2048, 10);
    lhbCtx.fillStyle = '#2d3138';
    lhbCtx.fillRect(0, 452, 2048, 60);

    // Subtle vertical panel weld seams
    lhbCtx.strokeStyle = 'rgba(20,24,30,0.22)';
    lhbCtx.lineWidth = 2;
    for (let px = 160; px < 1920; px += 152) {
      lhbCtx.beginPath();
      lhbCtx.moveTo(px, 20);
      lhbCtx.lineTo(px, 452);
      lhbCtx.stroke();
    }

    // Entry door outlines (actual recessed 3D doors & grab handles added in indianTrain.ts!)
    for (const dx of [36, 1920]) {
      lhbCtx.fillStyle = '#8793a1';
      lhbCtx.fillRect(dx, 64, 92, 382);
      lhbCtx.strokeStyle = '#252b33';
      lhbCtx.lineWidth = 4;
      lhbCtx.strokeRect(dx, 64, 92, 382);
      lhbCtx.fillStyle = '#14202c';
      lhbCtx.fillRect(dx + 20, 116, 52, 108);
    }

    // Warm interior cabin backdrop behind the 3D recessed windows (curtains, seats, warm ceiling glow)
    const startX = 192;
    const stride = 152;
    for (let i = 0; i < 11; i++) {
      const wx = startX + i * stride;
      const wy = 144;
      const ww = 112;
      const wh = 132;
      const lit = rand() < 0.65;
      const g = lhbCtx.createLinearGradient(wx, wy, wx, wy + wh);
      if (lit) {
        g.addColorStop(0, '#6a5b44');
        g.addColorStop(0.45, '#463f38');
        g.addColorStop(1, '#1d2229');
      } else {
        g.addColorStop(0, '#223142');
        g.addColorStop(1, '#121820');
      }
      lhbCtx.fillStyle = g;
      lhbCtx.fillRect(wx, wy, ww, wh);
      // Subtle curtain fold on one side of window interior
      lhbCtx.fillStyle = 'rgba(135,148,168,0.28)';
      lhbCtx.fillRect(wx + 2, wy + 2, 16, wh - 4);
    }

    // Crisp Indian Railways coach numbering
    lhbCtx.fillStyle = '#edf1f6';
    lhbCtx.font = 'bold 32px "JetBrains Mono", monospace';
    lhbCtx.textAlign = 'center';
    lhbCtx.fillText('INDIAN RAILWAYS', 1024, 82);
    lhbCtx.font = 'bold 28px "JetBrains Mono", monospace';
    lhbCtx.fillText('KR 184206', 296, 428);
    lhbCtx.fillText('LHB · 2A', 1752, 428);

    // Realistic underbody Konkan dust weathering
    const dust = lhbCtx.createLinearGradient(0, 365, 0, 468);
    dust.addColorStop(0, 'rgba(90,66,48,0)');
    dust.addColorStop(1, 'rgba(78,56,42,0.42)');
    lhbCtx.fillStyle = dust;
    lhbCtx.fillRect(0, 365, 2048, 103);
  }
  const lhbCoachSideMap = track(finishTexture(lhbC, maxAniso, { srgb: true, clamp: true }));
  const lhbCoachNormal = track(heightCanvasToNormalTexture(lhbHC, 2.2, maxAniso, { clamp: true }));

  // =========================================================================
  // 12. AUTHENTIC INDIAN RAILWAYS SIGNBOARDS & CHAI STALL SIGN (Weathered)
  // =========================================================================
  const crossingSignMap = track(
    (() => {
      const [c, ctx] = makeCanvas(512, 320);
      const rand = mulberry32(1201);
      ctx.fillStyle = '#e5ad22';
      ctx.fillRect(0, 0, 512, 320);
      ctx.strokeStyle = '#1b1d20';
      ctx.lineWidth = 14;
      ctx.strokeRect(10, 10, 492, 300);

      ctx.fillStyle = '#b92620';
      ctx.fillRect(18, 18, 476, 72);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = 'bold 34px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('STOP · LOOK · LISTEN', 256, 65);

      ctx.fillStyle = '#16181c';
      ctx.font = 'bold 42px sans-serif';
      ctx.fillText('सावधान · रेल्वे फाटक', 256, 152);
      ctx.font = 'bold 34px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('RAILWAY LEVEL CROSSING', 256, 216);
      ctx.font = 'bold 24px "JetBrains Mono", monospace';
      ctx.fillText('LC GATE NO. 42 · BROAD GAUGE', 256, 272);

      // Subtle rust spots & coastal salt weathering
      for (let i = 0; i < 45; i++) {
        ctx.fillStyle = `rgba(98,52,28,${0.12 + rand() * 0.22})`;
        ctx.fillRect(rand() * 512, rand() * 320, 3 + rand() * 10, 2 + rand() * 6);
      }
      return finishTexture(c, maxAniso, { srgb: true, clamp: true });
    })(),
  );

  const roadWarningSignMap = track(
    (() => {
      const [c, ctx] = makeCanvas(256, 320);
      ctx.fillStyle = '#e8e5dd';
      ctx.fillRect(0, 0, 256, 320);
      ctx.strokeStyle = '#bf2620';
      ctx.lineWidth = 14;
      ctx.strokeRect(10, 10, 236, 300);

      ctx.beginPath();
      ctx.moveTo(128, 36);
      ctx.lineTo(212, 174);
      ctx.lineTo(44, 174);
      ctx.closePath();
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 12;
      ctx.strokeStyle = '#bf2620';
      ctx.stroke();

      ctx.fillStyle = '#181a1d';
      ctx.fillRect(88, 128, 80, 7);
      ctx.fillRect(88, 146, 80, 7);
      for (let gx = 94; gx <= 158; gx += 16) ctx.fillRect(gx, 118, 6, 44);

      ctx.fillStyle = '#181a1d';
      ctx.textAlign = 'center';
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText('पुढे रेल्वे क्रॉसिंग', 128, 224);
      ctx.font = 'bold 20px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('RAILWAY CROSSING', 128, 258);
      ctx.fillStyle = '#bf2620';
      ctx.font = 'bold 20px "JetBrains Mono", monospace';
      ctx.fillText('SLOW · 20 KM/H', 128, 290);
      return finishTexture(c, maxAniso, { srgb: true, clamp: true });
    })(),
  );

  const chaiStallSignMap = track(
    (() => {
      const [c, ctx] = makeCanvas(512, 160);
      const rand = mulberry32(1401);
      ctx.fillStyle = '#1d4a4e';
      ctx.fillRect(0, 0, 512, 160);
      ctx.strokeStyle = '#e5c474';
      ctx.lineWidth = 8;
      ctx.strokeRect(10, 10, 492, 140);

      ctx.fillStyle = '#f6e3b4';
      ctx.textAlign = 'center';
      ctx.font = 'bold 46px sans-serif';
      ctx.fillText('कोकण चहा व स्नॅक्स', 256, 72);
      ctx.fillStyle = '#f0eee6';
      ctx.font = 'bold 25px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('KONKAN CHAI · VADA PAV · COLD DRINKS', 256, 124);

      for (let i = 0; i < 35; i++) {
        ctx.fillStyle = 'rgba(255,245,220,0.08)';
        ctx.fillRect(rand() * 512, rand() * 160, 4 + rand() * 14, 2);
      }
      return finishTexture(c, maxAniso, { srgb: true, clamp: true });
    })(),
  );

  // =========================================================================
  // 13. GROUNDED CONTACT SHADOW MAPS (Radial + Soft Rectangular AO)
  // =========================================================================
  const contactShadowMap = track(
    (() => {
      const [c, ctx] = makeCanvas(128, 128);
      const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
      grad.addColorStop(0, 'rgba(10,12,15,0.76)');
      grad.addColorStop(0.55, 'rgba(10,12,15,0.3)');
      grad.addColorStop(1, 'rgba(10,12,15,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 128, 128);
      return finishTexture(c, maxAniso, { srgb: true, clamp: true });
    })(),
  );

  const rectShadowMap = track(
    (() => {
      const [c, ctx] = makeCanvas(128, 128);
      ctx.clearRect(0, 0, 128, 128);
      ctx.filter = 'blur(12px)';
      ctx.fillStyle = 'rgba(10,12,16,0.78)';
      ctx.fillRect(22, 22, 84, 84);
      ctx.filter = 'none';
      return finishTexture(c, maxAniso, { srgb: true, clamp: true });
    })(),
  );

  return {
    asphaltMap,
    asphaltNormal,
    asphaltRoughness,
    nh66AsphaltMap,
    concreteMap,
    concreteNormal,
    concreteRoughness,
    lateriteWallMap,
    lateriteWallNormal,
    lateriteWallRoughness,
    lateriteMap,
    lateriteNormal,
    ballastMap,
    ballastNormal,
    ballastRoughness,
    roofTileMap,
    roofTileNormal,
    roofTileRoughness,
    plasterMap,
    plasterNormal,
    plasterRoughness,
    palmBarkMap,
    palmBarkNormal,
    palmFrondMap,
    tropicalBushMap,
    fernGrassMap,
    bananaLeafMap,
    wap7SideMap,
    wap7SideNormal,
    wap7SideRoughness,
    wap7FrontMap,
    lhbCoachSideMap,
    lhbCoachNormal,
    crossingSignMap,
    roadWarningSignMap,
    chaiStallSignMap,
    contactShadowMap,
    rectShadowMap,
    dispose: () => {
      for (const tex of allTextures) {
        tex.dispose();
      }
    },
  };
}
