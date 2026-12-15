import * as THREE from 'three';
import {
  WORLD_CONSTANTS,
  type CrossingState,
  getGroundHeight,
  getRoadHeightAtZ,
} from '../math/worldMath';
import type { ProceduralTexturePack } from '../textures/proceduralTextures';

export interface LevelCrossingSystem {
  group: THREE.Group;
  update: (state: CrossingState) => void;
  dispose: () => void;
}

interface BarrierRig {
  pivot: THREE.Group;
  sideSign: 1 | -1;
}

interface WarningLampPair {
  lampLeftMat: THREE.MeshStandardMaterial;
  lampRightMat: THREE.MeshStandardMaterial;
  glowLight: THREE.PointLight;
}

/**
 * Authentic Indian Railways Level Crossing (LC Gate No. 42):
 * - Alternating RED and WHITE painted lifting barrier booms with counterweights & hanging fringe skirts
 *   (explicitly Indian Railways style — zero Japanese yellow-and-black barriers)
 * - Synchronized twin alternating flashing RED warning lights with subtle non-washing glow
 * - Bilingual English + Devanagari Indian Railways level crossing boards ("सावधान · रेल्वे फाटक")
 * - Weathered Konkan gatekeeper control cabin with Mangalore clay-tile roof & watch window
 * - Indian road stop lines and approach zebra stripes on both sides of the crossing
 */
export function createLevelCrossing(
  textures: ProceduralTexturePack,
): LevelCrossingSystem {
  const group = new THREE.Group();
  group.name = 'IndianLevelCrossing';
  const disposables: Array<{ dispose: () => void }> = [];

  const barrierRigs: BarrierRig[] = [];
  const lampPairs: WarningLampPair[] = [];

  const castIronMat = new THREE.MeshStandardMaterial({
    color: 0x3a3f45,
    roughness: 0.62,
    metalness: 0.55,
  });
  const redPaintMat = new THREE.MeshStandardMaterial({
    color: 0xc92622,
    roughness: 0.48,
    metalness: 0.12,
  });
  const whitePaintMat = new THREE.MeshStandardMaterial({
    color: 0xedeae2,
    roughness: 0.54,
    metalness: 0.08,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x24282d,
    roughness: 0.52,
    metalness: 0.6,
  });
  const signBoardMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.crossingSignMap,
    roughness: 0.52,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x9c968c,
    map: textures.concreteMap,
    roughness: 0.88,
  });
  disposables.push(castIronMat, redPaintMat, whitePaintMat, darkMetalMat, signBoardMat, concreteMat);

  // ---------------------------------------------------------------------------
  // 1. TWO RED-AND-WHITE INDIAN RAILWAYS LIFTING BARRIERS (Inland z=+5.1, Seaward z=-5.1)
  // ---------------------------------------------------------------------------
  const buildBarrierGate = (zPos: number, postX: number, sweepDir: 1 | -1) => {
    const baseY = getRoadHeightAtZ(zPos);
    const gateGroup = new THREE.Group();
    gateGroup.position.set(postX, baseY, zPos);

    // Concrete pedestal base
    const pedGeo = new THREE.BoxGeometry(0.82, 0.42, 0.82);
    const ped = new THREE.Mesh(pedGeo, concreteMat);
    ped.position.y = 0.16;
    ped.receiveShadow = true;
    gateGroup.add(ped);

    // Heavy cast-iron pedestal housing & gearbox
    const housingGeo = new THREE.BoxGeometry(0.46, 1.15, 0.52);
    const housing = new THREE.Mesh(housingGeo, castIronMat);
    housing.position.y = 0.88;
    housing.castShadow = true;
    gateGroup.add(housing);

    // Hinge axle drum
    const axleGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.62, 12);
    axleGeo.rotateX(Math.PI / 2);
    const axle = new THREE.Mesh(axleGeo, darkMetalMat);
    axle.position.set(0, 1.12, 0);
    gateGroup.add(axle);

    // Rotating boom pivot (hinges around Z axis so boom swings vertically upward to +84° when open)
    const pivot = new THREE.Group();
    pivot.position.set(0, 1.12, 0);

    // Alternating RED and WHITE boom segments spanning full 7.2m road width
    const segCount = 12;
    const segLen = 0.62;
    const boomSegGeo = new THREE.CylinderGeometry(0.048, 0.052, segLen, 10);
    boomSegGeo.rotateZ(Math.PI / 2);
    for (let i = 0; i < segCount; i++) {
      const seg = new THREE.Mesh(boomSegGeo, i % 2 === 0 ? redPaintMat : whitePaintMat);
      seg.position.set(sweepDir * (0.35 + i * segLen), 0, 0);
      seg.castShadow = true;
      pivot.add(seg);
    }

    // Center red circular STOP target disc mounted on the barrier boom (authentic Indian LC gate detail!)
    const discGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.04, 18);
    discGeo.rotateX(Math.PI / 2);
    const disc = new THREE.Mesh(discGeo, redPaintMat);
    disc.position.set(sweepDir * 3.85, 0, 0);
    pivot.add(disc);
    const discBorderGeo = new THREE.RingGeometry(0.21, 0.27, 18);
    const discBorderF = new THREE.Mesh(discBorderGeo, whitePaintMat);
    discBorderF.position.set(sweepDir * 3.85, 0, 0.025);
    const discBorderB = discBorderF.clone();
    discBorderB.rotation.y = Math.PI;
    discBorderB.position.z = -0.025;
    pivot.add(discBorderF, discBorderB);

    // Hanging lattice fringe bars beneath the Indian barrier boom (deters two-wheelers ducking under)
    const fringeGeo = new THREE.BoxGeometry(0.025, 0.44, 0.025);
    for (let f = 0; f < 9; f++) {
      const fx = sweepDir * (1.2 + f * 0.68);
      const fringe = new THREE.Mesh(fringeGeo, f % 2 === 0 ? whitePaintMat : redPaintMat);
      fringe.position.set(fx, -0.24, 0);
      pivot.add(fringe);
    }

    // Rear iron counterweight arm on opposite side of pivot
    const cwArmGeo = new THREE.BoxGeometry(1.15, 0.08, 0.14);
    const cwArm = new THREE.Mesh(cwArmGeo, darkMetalMat);
    cwArm.position.set(-sweepDir * 0.62, 0, 0);
    pivot.add(cwArm);

    const cwWeightGeo = new THREE.BoxGeometry(0.38, 0.32, 0.36);
    const cwWeight = new THREE.Mesh(cwWeightGeo, redPaintMat);
    cwWeight.position.set(-sweepDir * 1.15, 0, 0);
    cwWeight.castShadow = true;
    pivot.add(cwWeight);

    gateGroup.add(pivot);
    group.add(gateGroup);

    // Opposite-side barrier resting fork post so the lowered boom rests naturally in its cradle
    const forkGroup = new THREE.Group();
    const forkPostGeo = new THREE.CylinderGeometry(0.05, 0.06, 1.08, 8);
    const forkPost = new THREE.Mesh(forkPostGeo, whitePaintMat);
    forkPost.position.y = 0.54;
    const forkU = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.14), redPaintMat);
    forkU.position.y = 1.08;
    forkGroup.add(forkPost, forkU);
    forkGroup.position.set(-postX, baseY, zPos);
    group.add(forkGroup);

    barrierRigs.push({ pivot, sideSign: sweepDir });
    disposables.push(
      pedGeo,
      housingGeo,
      axleGeo,
      boomSegGeo,
      discGeo,
      discBorderGeo,
      fringeGeo,
      cwArmGeo,
      cwWeightGeo,
      forkPostGeo,
    );
  };

  // Inland gate hinges from left (-X = -3.95) sweeping across road to +X
  buildBarrierGate(WORLD_CONSTANTS.BARRIER_INLAND_Z, -3.95, 1);
  // Seaward gate hinges from right (+X = +3.95) sweeping across road to -X
  buildBarrierGate(WORLD_CONSTANTS.BARRIER_SEAWARD_Z, 3.95, -1);

  // ---------------------------------------------------------------------------
  // 2. INDIAN RAILWAYS CROSSING WARNING POSTS, FLASHING RED LAMPS & BILINGUAL BOARDS
  // ---------------------------------------------------------------------------
  const buildWarningPost = (xPos: number, zPos: number, faceTowardPositiveZ: boolean) => {
    const py = getRoadHeightAtZ(zPos);
    const postGroup = new THREE.Group();
    postGroup.position.set(xPos, py, zPos);
    if (!faceTowardPositiveZ) {
      postGroup.rotation.y = Math.PI;
    }

    // Alternating red-and-white striped signal post
    const postSegGeo = new THREE.CylinderGeometry(0.065, 0.072, 0.55, 10);
    for (let i = 0; i < 7; i++) {
      const seg = new THREE.Mesh(postSegGeo, i % 2 === 0 ? whitePaintMat : redPaintMat);
      seg.position.y = 0.275 + i * 0.55;
      seg.castShadow = true;
      postGroup.add(seg);
    }

    // Horizontal crossbar carrying twin hooded red flashing lamps
    const barGeo = new THREE.BoxGeometry(0.96, 0.08, 0.08);
    const bar = new THREE.Mesh(barGeo, darkMetalMat);
    bar.position.set(0, 3.05, 0.08);
    postGroup.add(bar);

    const hoodGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.22, 14);
    hoodGeo.rotateX(Math.PI / 2);
    const lensGeo = new THREE.CircleGeometry(0.135, 16);

    const lampLeftMat = new THREE.MeshStandardMaterial({
      color: 0x450b0b,
      emissive: 0xff1e18,
      emissiveIntensity: 0,
      roughness: 0.25,
    });
    const lampRightMat = new THREE.MeshStandardMaterial({
      color: 0x450b0b,
      emissive: 0xff1e18,
      emissiveIntensity: 0,
      roughness: 0.25,
    });

    for (const [lx, mat] of [
      [-0.36, lampLeftMat],
      [0.36, lampRightMat],
    ] as const) {
      const hood = new THREE.Mesh(hoodGeo, darkMetalMat);
      hood.position.set(lx, 3.05, 0.14);
      postGroup.add(hood);

      const lens = new THREE.Mesh(lensGeo, mat);
      lens.position.set(lx, 3.05, 0.255);
      postGroup.add(lens);
    }

    // Bell/siren gong dome mounted at top of post
    const bellGeo = new THREE.SphereGeometry(0.14, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.6);
    const bell = new THREE.Mesh(bellGeo, castIronMat);
    bell.position.set(0, 3.92, 0);
    postGroup.add(bell);

    // Bilingual Indian Railways Level Crossing Warning Signboard
    const boardGeo = new THREE.BoxGeometry(1.36, 0.84, 0.04);
    const board = new THREE.Mesh(boardGeo, signBoardMat);
    board.position.set(0, 2.22, 0.1);
    board.castShadow = true;
    postGroup.add(board);

    // Subtle localized red warning glow (kept gentle so it never washes out the scene)
    const glowLight = new THREE.PointLight(0xff261e, 0, 11, 2);
    glowLight.position.set(0, 3.05, 0.55);
    postGroup.add(glowLight);

    group.add(postGroup);
    lampPairs.push({ lampLeftMat, lampRightMat, glowLight });
    disposables.push(postSegGeo, barGeo, hoodGeo, lensGeo, lampLeftMat, lampRightMat, bellGeo, boardGeo);
  };

  // Inland warning post (right side of approaching traffic looking down at the crossing)
  buildWarningPost(4.15, 6.1, true);
  // Seaward warning post (facing traffic coming up from NH-66)
  buildWarningPost(-4.15, -6.1, false);

  // ---------------------------------------------------------------------------
  // 3. WEATHERED KONKAN GATEKEEPER CONTROL CABIN (x = -8.1, z = 5.8)
  // ---------------------------------------------------------------------------
  const hutGroup = new THREE.Group();
  const hutX = -8.1;
  const hutZ = 5.8;
  const hutY = getGroundHeight(hutX, hutZ);

  const hutPlasterMat = new THREE.MeshStandardMaterial({
    color: 0xe7dbc2,
    map: textures.plasterMap,
    normalMap: textures.plasterNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: textures.plasterRoughness,
    roughness: 0.9,
  });
  const hutTrimMat = new THREE.MeshStandardMaterial({
    color: 0xb03a2a, // Traditional Indian Railways terracotta red lower dado band
    normalMap: textures.plasterNormal,
    normalScale: new THREE.Vector2(0.4, 0.4),
    roughness: 0.82,
  });
  const hutRoofMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.roofTileMap,
    normalMap: textures.roofTileNormal,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughnessMap: textures.roofTileRoughness,
    roughness: 0.84,
  });
  const hutWoodMat = new THREE.MeshStandardMaterial({ color: 0x3f2a1d, roughness: 0.8 });
  const hutGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x1b2d3b,
    emissive: 0xffb35c,
    emissiveIntensity: 0.24,
    roughness: 0.1,
    metalness: 0.18,
    clearcoat: 0.85,
  });
  const hutShadowMat = new THREE.MeshBasicMaterial({
    map: textures.rectShadowMap,
    transparent: true,
    depthWrite: false,
    opacity: 0.55,
  });

  const hutBase = new THREE.Mesh(new THREE.BoxGeometry(4.45, 0.9, 3.65), concreteMat);
  hutBase.position.y = -0.25;
  hutGroup.add(hutBase);

  const hutWall = new THREE.Mesh(new THREE.BoxGeometry(4.0, 2.75, 3.2), hutPlasterMat);
  hutWall.position.y = 1.55;
  hutWall.castShadow = true;
  hutWall.receiveShadow = true;
  hutGroup.add(hutWall);

  // Red Indian Railways lower plinth dado stripe + white roof cornice
  const hutDado = new THREE.Mesh(new THREE.BoxGeometry(4.05, 0.72, 3.25), hutTrimMat);
  hutDado.position.y = 0.56;
  const hutCornice = new THREE.Mesh(new THREE.BoxGeometry(4.12, 0.12, 3.32), whitePaintMat);
  hutCornice.position.y = 2.9;
  hutGroup.add(hutDado, hutCornice);

  // Pitched Mangalore tiled roof with ridge cap & wooden rafters
  const hutRoof = new THREE.Mesh(new THREE.ConeGeometry(3.32, 1.5, 4), hutRoofMat);
  hutRoof.rotation.y = Math.PI / 4;
  hutRoof.scale.set(1.16, 1, 0.98);
  hutRoof.position.y = 3.68;
  hutRoof.castShadow = true;
  hutGroup.add(hutRoof);

  // Framed recessed watch windows facing crossing (+X) and seaward track (-Z) with sills & chajja hoods
  const winFrontFrame = new THREE.Mesh(new THREE.BoxGeometry(1.62, 1.16, 0.12), hutWoodMat);
  winFrontFrame.position.set(0.35, 1.85, -1.59);
  const winFront = new THREE.Mesh(new THREE.BoxGeometry(1.46, 1.0, 0.14), hutGlassMat);
  winFront.position.set(0.35, 1.85, -1.6);
  const winFrontSill = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.08, 0.24), whitePaintMat);
  winFrontSill.position.set(0.35, 1.26, -1.64);
  const winFrontHood = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.08, 0.34), whitePaintMat);
  winFrontHood.position.set(0.35, 2.48, -1.68);
  winFrontHood.rotation.x = -0.15;

  const winSideFrame = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.16, 1.48), hutWoodMat);
  winSideFrame.position.set(1.99, 1.85, 0);
  const winSide = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.0, 1.32), hutGlassMat);
  winSide.position.set(2.0, 1.85, 0);
  const winSideSill = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 1.6), whitePaintMat);
  winSideSill.position.set(2.04, 1.26, 0);
  const winSideHood = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 1.68), whitePaintMat);
  winSideHood.position.set(2.08, 2.48, 0);
  winSideHood.rotation.z = -0.15;
  hutGroup.add(winFrontFrame, winFront, winFrontSill, winFrontHood, winSideFrame, winSide, winSideSill, winSideHood);

  // Steel gate-winch wheel box outside the cabin
  const winchBox = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.9, 0.45), castIronMat);
  winchBox.position.set(2.35, 0.65, -0.75);
  const winchWheel = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.03, 10, 18), redPaintMat);
  winchWheel.position.set(2.35, 0.95, -0.5);
  hutGroup.add(winchBox, winchWheel);

  const hutShadow = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 5.2), hutShadowMat);
  hutShadow.rotation.x = -Math.PI / 2;
  hutShadow.position.y = 0.06;
  hutGroup.add(hutShadow);

  hutGroup.position.set(hutX, hutY, hutZ);
  group.add(hutGroup);
  disposables.push(hutPlasterMat, hutTrimMat, hutRoofMat, hutWoodMat, hutGlassMat, hutShadowMat);

  // ---------------------------------------------------------------------------
  // 4. INDIAN ROAD STOP LINES, ZEBRA STRIPES & SPEED RUMBLE BARS
  // ---------------------------------------------------------------------------
  const paintLineMat = new THREE.MeshStandardMaterial({
    color: 0xe6e1d5,
    roughness: 0.85,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const yellowRumbleMat = new THREE.MeshStandardMaterial({
    color: 0xd9a62e,
    roughness: 0.78,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const addRoadStripe = (zPos: number, width: number, depth: number, mat: THREE.Material, xOff = 0) => {
    const geo = new THREE.PlaneGeometry(width, depth);
    geo.rotateX(-Math.PI / 2);
    const y0 = getRoadHeightAtZ(zPos - depth * 0.5);
    const y1 = getRoadHeightAtZ(zPos + depth * 0.5);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(xOff, (y0 + y1) * 0.5 + 0.085, zPos);
    mesh.rotation.x = Math.atan2(y1 - y0, depth);
    mesh.receiveShadow = true;
    group.add(mesh);
    disposables.push(geo);
  };

  // Bold white STOP lines before both barriers
  addRoadStripe(7.35, 5.6, 0.42, paintLineMat);
  addRoadStripe(-7.35, 5.6, 0.42, paintLineMat);

  // Modest faded zebra crossing stripes just uphill of inland stop line
  for (let i = -3; i <= 3; i++) {
    addRoadStripe(8.65, 0.38, 1.35, paintLineMat, i * 0.76);
  }

  // Yellow Indian approach rumble strips further uphill to warn motorists of the railway crossing
  for (const rz of [14.0, 14.55, 15.1]) {
    addRoadStripe(rz, 5.4, 0.22, yellowRumbleMat);
  }

  disposables.push(paintLineMat, yellowRumbleMat);

  return {
    group,
    update: (state: CrossingState) => {
      // Smoothly rotate red-and-white barrier booms around their hinges:
      // barrierClosed = 0 -> raised ~82° vertically (open)
      // barrierClosed = 1 -> 0° horizontal across the road (closed)
      const openAngle = THREE.MathUtils.degToRad(82);
      const currentAngle = openAngle * (1 - state.barrierClosed);
      for (const rig of barrierRigs) {
        rig.pivot.rotation.z = rig.sideSign * currentAngle;
      }

      // Synchronized alternating red flashing warning lamps
      for (const pair of lampPairs) {
        if (state.warningActive) {
          const leftOn = state.lampBlinkIndex === 0;
          pair.lampLeftMat.emissiveIntensity = leftOn ? 4.2 : 0.08;
          pair.lampRightMat.emissiveIntensity = leftOn ? 0.08 : 4.2;
          pair.glowLight.intensity = 3.2;
        } else {
          pair.lampLeftMat.emissiveIntensity = 0;
          pair.lampRightMat.emissiveIntensity = 0;
          pair.glowLight.intensity = 0;
        }
      }
    },
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
