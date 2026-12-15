import * as THREE from 'three';
import {
  WORLD_CONSTANTS,
  type CrossingState,
  getTrackSample,
} from '../math/worldMath';
import type { ProceduralTexturePack } from '../textures/proceduralTextures';

export interface IndianTrainSystem {
  group: THREE.Group;
  update: (state: CrossingState, dt: number) => void;
  dispose: () => void;
}

interface TrainUnit {
  root: THREE.Group;
  length: number;
  offsetFromNose: number;
  wheels: THREE.Object3D[];
}

/**
 * Builds a sculpted, high-detail Indian Railways Passenger Express:
 * - Lead Locomotive: Authentic WAP-7 Electric Locomotive (weathered off-white body with normal/roughness
 *   panel seams & louvers, bold orange-red waist band, angled twin-cab noses, 3D recessed windshields with
 *   stone-guard mesh bars & wipers, chrome-bezel twin headlamps, V-shaped cattle guard with vertical bars,
 *   hydraulic buffers, CBC coupler, dangling brake hoses, cab handrails, footsteps, roof cooling fans,
 *   copper HV busbars on ribbed porcelain insulators, detailed Co-Co coil-spring bogies with flanged wheels,
 *   and articulated red single-arm pantograph contacting the 25kV OHE wire at exact y = 9.85m!)
 * - Rake: 8 Blue-and-Grey LHB Passenger Coaches with corrugated normal-mapped stainless steel shells,
 *   ribbed arched metallic roofs, sculpted AC pods, REAL 3D recessed window frames & reflective clearcoat glass,
 *   recessed end doors with stainless grab rails, detailed underframe air-brake/battery tanks,
 *   coil-spring FIAT bogies, and pleated rubber vestibules.
 */
export function createIndianTrain(
  textures: ProceduralTexturePack,
): IndianTrainSystem {
  const group = new THREE.Group();
  group.name = 'IndianWAP7PassengerTrain';
  const disposables: Array<{ dispose: () => void }> = [];
  const units: TrainUnit[] = [];

  const railTopY = WORLD_CONSTANTS.TRACK_RAIL_TOP_Y;
  const halfGauge = WORLD_CONSTANTS.BROAD_GAUGE_M * 0.5; // 0.838m
  const contactWireLocalY = WORLD_CONSTANTS.OHE_CONTACT_WIRE_Y - railTopY; // 5.50m above rail top

  // Shared PBR materials
  const locoWhiteMat = new THREE.MeshPhysicalMaterial({
    color: 0xe4e1d8,
    roughness: 0.38,
    metalness: 0.1,
    clearcoat: 0.35,
    clearcoatRoughness: 0.32,
  });
  const locoOrangeMat = new THREE.MeshPhysicalMaterial({
    color: 0xcb3a1d,
    roughness: 0.36,
    metalness: 0.08,
    clearcoat: 0.35,
  });
  const locoSideMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: textures.wap7SideMap,
    normalMap: textures.wap7SideNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: textures.wap7SideRoughness,
    roughness: 0.82,
    metalness: 0.12,
    clearcoat: 0.32,
    clearcoatRoughness: 0.34,
  });
  const locoFrontMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: textures.wap7FrontMap,
    roughness: 0.38,
    metalness: 0.1,
    clearcoat: 0.34,
  });
  const locoRoofMat = new THREE.MeshStandardMaterial({
    color: 0x8e9296,
    normalMap: textures.concreteNormal,
    normalScale: new THREE.Vector2(0.28, 0.28),
    roughness: 0.64,
    metalness: 0.3,
  });
  const darkChassisMat = new THREE.MeshStandardMaterial({
    color: 0x2b3036,
    roughness: 0.62,
    metalness: 0.48,
  });
  const springSteelMat = new THREE.MeshStandardMaterial({
    color: 0x454b54,
    roughness: 0.45,
    metalness: 0.72,
  });
  const steelWheelMat = new THREE.MeshStandardMaterial({
    color: 0x767c84,
    roughness: 0.28,
    metalness: 0.85,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xd6dce2,
    roughness: 0.18,
    metalness: 0.92,
  });
  const copperBusMat = new THREE.MeshStandardMaterial({
    color: 0xa66238,
    roughness: 0.34,
    metalness: 0.84,
  });
  const pantoRedMat = new THREE.MeshStandardMaterial({
    color: 0xd03022,
    roughness: 0.4,
    metalness: 0.32,
  });
  const insulatorMat = new THREE.MeshStandardMaterial({
    color: 0x6b2f20,
    roughness: 0.26,
    metalness: 0.1,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x162432,
    roughness: 0.08,
    metalness: 0.18,
    clearcoat: 0.9,
    clearcoatRoughness: 0.06,
    transparent: true,
    opacity: 0.78,
  });
  const gasketMat = new THREE.MeshStandardMaterial({
    color: 0x1a1d22,
    roughness: 0.82,
  });
  const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfff6dc });
  const redTailMat = new THREE.MeshBasicMaterial({ color: 0xff2820 });

  const coachSideMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: textures.lhbCoachSideMap,
    normalMap: textures.lhbCoachNormal,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughness: 0.34,
    metalness: 0.22,
    clearcoat: 0.42,
    clearcoatRoughness: 0.24,
  });
  const coachEndMat = new THREE.MeshStandardMaterial({
    color: 0x24487a,
    roughness: 0.54,
    metalness: 0.22,
  });
  const coachRoofMat = new THREE.MeshStandardMaterial({
    color: 0x878d96,
    roughness: 0.52,
    metalness: 0.48,
  });
  const vestibuleMat = new THREE.MeshStandardMaterial({
    color: 0x1a1d21,
    roughness: 0.92,
  });

  disposables.push(
    locoWhiteMat,
    locoOrangeMat,
    locoSideMat,
    locoFrontMat,
    locoRoofMat,
    darkChassisMat,
    springSteelMat,
    steelWheelMat,
    chromeMat,
    copperBusMat,
    pantoRedMat,
    insulatorMat,
    glassMat,
    gasketMat,
    headlightMat,
    redTailMat,
    coachSideMat,
    coachEndMat,
    coachRoofMat,
    vestibuleMat,
  );

  // Reusable sculpted flanged broad-gauge wheelset + coil-spring bogie geometry
  const wheelRadius = 0.52;
  const wheelTreadGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.13, 20);
  wheelTreadGeo.rotateZ(Math.PI / 2);
  const wheelFlangeGeo = new THREE.CylinderGeometry(wheelRadius + 0.035, wheelRadius + 0.035, 0.03, 20);
  wheelFlangeGeo.rotateZ(Math.PI / 2);
  const wheelHubGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.17, 12);
  wheelHubGeo.rotateZ(Math.PI / 2);
  const axleGeo = new THREE.CylinderGeometry(0.085, 0.085, WORLD_CONSTANTS.BROAD_GAUGE_M + 0.12, 10);
  axleGeo.rotateZ(Math.PI / 2);
  const coilSpringGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.28, 10);
  const axleBoxGeo = new THREE.BoxGeometry(0.24, 0.28, 0.34);
  const damperGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.44, 8);
  disposables.push(wheelTreadGeo, wheelFlangeGeo, wheelHubGeo, axleGeo, coilSpringGeo, axleBoxGeo, damperGeo);

  const buildDetailedBogie = (axles: number, spacing: number, wheelCollector: THREE.Object3D[]): THREE.Group => {
    const bogie = new THREE.Group();
    const frameLen = (axles - 1) * spacing + 1.42;

    // Profiled steel sideframes + lower tie bar + central bolster + secondary coil springs
    const sideFrameGeo = new THREE.BoxGeometry(0.17, 0.36, frameLen);
    const lowerBarGeo = new THREE.BoxGeometry(0.11, 0.12, frameLen - 0.3);
    for (const sx of [-halfGauge - 0.18, halfGauge + 0.18]) {
      const frame = new THREE.Mesh(sideFrameGeo, darkChassisMat);
      frame.position.set(sx, wheelRadius + 0.14, 0);
      frame.castShadow = true;
      bogie.add(frame);

      const lBar = new THREE.Mesh(lowerBarGeo, darkChassisMat);
      lBar.position.set(sx, wheelRadius - 0.16, 0);
      bogie.add(lBar);

      // Twin secondary suspension coil springs + vertical shock damper at bolster center
      for (const sz of [-0.24, 0.24]) {
        const spring = new THREE.Mesh(coilSpringGeo, springSteelMat);
        spring.position.set(sx * 0.95, wheelRadius + 0.36, sz);
        bogie.add(spring);
      }
      const damper = new THREE.Mesh(damperGeo, pantoRedMat);
      damper.position.set(sx * 1.04, wheelRadius + 0.28, 0);
      damper.rotation.x = 0.28;
      bogie.add(damper);
    }

    const bolsterGeo = new THREE.BoxGeometry(WORLD_CONSTANTS.BROAD_GAUGE_M + 0.5, 0.32, 0.88);
    const bolster = new THREE.Mesh(bolsterGeo, darkChassisMat);
    bolster.position.set(0, wheelRadius + 0.32, 0);
    bogie.add(bolster);
    disposables.push(sideFrameGeo, lowerBarGeo, bolsterGeo);

    const startZ = -((axles - 1) * spacing) * 0.5;
    for (let i = 0; i < axles; i++) {
      const wz = startZ + i * spacing;
      const wheelset = new THREE.Group();
      wheelset.position.set(0, wheelRadius, wz);

      for (const side of [-1, 1]) {
        const tread = new THREE.Mesh(wheelTreadGeo, steelWheelMat);
        tread.position.x = side * halfGauge;
        const flange = new THREE.Mesh(wheelFlangeGeo, steelWheelMat);
        flange.position.x = side * (halfGauge - 0.065);
        const hub = new THREE.Mesh(wheelHubGeo, darkChassisMat);
        hub.position.x = side * halfGauge;
        wheelset.add(tread, flange, hub);

        // Non-rotating external axlebox & primary coil spring on bogie frame
        const aBox = new THREE.Mesh(axleBoxGeo, springSteelMat);
        aBox.position.set(side * (halfGauge + 0.22), wheelRadius, wz);
        bogie.add(aBox);

        const pSpring = new THREE.Mesh(coilSpringGeo, springSteelMat);
        pSpring.scale.set(0.72, 0.72, 0.72);
        pSpring.position.set(side * (halfGauge + 0.2), wheelRadius + 0.22, wz);
        bogie.add(pSpring);
      }
      const axle = new THREE.Mesh(axleGeo, darkChassisMat);
      wheelset.add(axle);

      bogie.add(wheelset);
      wheelCollector.push(wheelset);
    }
    return bogie;
  };

  // Articulated 3D Indian Railways single-arm red high-reach pantograph
  const buildPantograph = (raised: boolean): THREE.Group => {
    const panto = new THREE.Group();
    const roofY = 4.24;
    const topY = raised ? contactWireLocalY : roofY + 0.34;
    const h = topY - roofY;

    const baseFrame = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.08, 1.38), darkChassisMat);
    baseFrame.position.y = roofY + 0.18;
    panto.add(baseFrame);

    // Ribbed porcelain base insulators
    for (const [ix, iz] of [
      [-0.46, -0.54],
      [0.46, -0.54],
      [0, 0.56],
    ]) {
      const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.2, 10), insulatorMat);
      ins.position.set(ix, roofY + 0.09, iz);
      panto.add(ins);
    }

    const kneeY = roofY + 0.22 + h * 0.46;
    const kneeZ = raised ? -0.96 : -1.16;

    const addStrut = (p0: THREE.Vector3, p1: THREE.Vector3, radius: number, mat: THREE.Material) => {
      const dir = new THREE.Vector3().subVectors(p1, p0);
      const len = dir.length();
      const geo = new THREE.CylinderGeometry(radius, radius, len, 8);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(p0).addScaledVector(dir, 0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      panto.add(mesh);
      disposables.push(geo);
    };

    const basePt = new THREE.Vector3(0, roofY + 0.22, 0.44);
    const kneePt = new THREE.Vector3(0, kneeY, kneeZ);
    const headPtL = new THREE.Vector3(-0.36, topY - 0.05, 0.08);
    const headPtR = new THREE.Vector3(0.36, topY - 0.05, 0.08);
    // Main lower tube + secondary parallel balancing rod + V-shaped upper collector frame
    addStrut(basePt, kneePt, 0.038, pantoRedMat);
    addStrut(
      new THREE.Vector3(0, roofY + 0.34, 0.36),
      new THREE.Vector3(0, kneeY + 0.08, kneeZ + 0.05),
      0.018,
      pantoRedMat,
    );
    addStrut(kneePt, headPtL, 0.028, pantoRedMat);
    addStrut(kneePt, headPtR, 0.028, pantoRedMat);

    // Dual carbon collector strips meeting OHE contact wire at exact y = 5.50m above rail top!
    for (const cz of [-0.04, 0.2]) {
      const panBar = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.035, 0.055), darkChassisMat);
      panBar.position.set(0, topY - 0.02, cz);
      panto.add(panBar);
    }

    const hornGeo = new THREE.BoxGeometry(0.3, 0.03, 0.06);
    for (const sx of [-1, 1]) {
      const horn = new THREE.Mesh(hornGeo, pantoRedMat);
      horn.position.set(sx * 0.9, topY - 0.085, 0.08);
      horn.rotation.z = -sx * 0.42;
      panto.add(horn);
    }
    return panto;
  };

  // ---------------------------------------------------------------------------
  // 1. SCULPTED WAP-7 ELECTRIC LOCOMOTIVE (Local +Z = forward nose direction)
  // ---------------------------------------------------------------------------
  const locoLen = WORLD_CONSTANTS.LOCO_LENGTH; // 20.5m
  const locoGroup = new THREE.Group();
  const locoWheels: THREE.Object3D[] = [];

  // Heavy underframe steel solebars, central main transformer belly & air tanks
  const chassisGeo = new THREE.BoxGeometry(3.04, 0.48, locoLen - 0.45);
  const chassis = new THREE.Mesh(chassisGeo, darkChassisMat);
  chassis.position.y = 1.28;
  chassis.castShadow = true;
  locoGroup.add(chassis);

  const bellyGeo = new THREE.BoxGeometry(2.42, 0.64, 5.8);
  const belly = new THREE.Mesh(bellyGeo, darkChassisMat);
  belly.position.y = 0.84;
  locoGroup.add(belly);

  // Underframe cylindrical air-brake reservoirs tucked between bogies
  const airTankGeo = new THREE.CylinderGeometry(0.22, 0.22, 2.2, 12);
  airTankGeo.rotateX(Math.PI / 2);
  for (const ax of [-1.24, 1.24]) {
    const tank = new THREE.Mesh(airTankGeo, springSteelMat);
    tank.position.set(ax, 0.82, 0);
    locoGroup.add(tank);
  }
  disposables.push(airTankGeo);

  // Main WAP-7 superstructure body (center section) with high-res PBR side maps
  const coreLen = locoLen - 1.5;
  const bodyGeo = new THREE.BoxGeometry(3.12, 2.52, coreLen);
  const bodyMats = [
    locoSideMat, // +X
    locoSideMat, // -X
    locoRoofMat, // +Y
    darkChassisMat, // -Y
    locoFrontMat, // +Z
    locoFrontMat, // -Z
  ];
  const locoBody = new THREE.Mesh(bodyGeo, bodyMats);
  locoBody.position.y = 2.74;
  locoBody.castShadow = true;
  locoBody.receiveShadow = true;
  locoGroup.add(locoBody);

  // Sculpted beveled roof cant-rails & aerodynamic crown shroud
  const crownShape = new THREE.Shape();
  crownShape.moveTo(-1.54, 0);
  crownShape.lineTo(-1.32, 0.36);
  crownShape.lineTo(1.32, 0.36);
  crownShape.lineTo(1.54, 0);
  crownShape.closePath();
  const crownGeo = new THREE.ExtrudeGeometry(crownShape, {
    depth: coreLen - 0.25,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.08,
    bevelSegments: 2,
  });
  crownGeo.translate(0, 0, -(coreLen - 0.25) * 0.5);
  const crown = new THREE.Mesh(crownGeo, locoRoofMat);
  crown.position.y = 3.98;
  crown.castShadow = true;
  locoGroup.add(crown);

  // Side cab doors (3D recessed frames, glazing, vertical stainless grab handrails & iron footsteps!)
  const handrailGeo = new THREE.CylinderGeometry(0.016, 0.016, 1.52, 6);
  const cabStepGeo = new THREE.BoxGeometry(0.24, 0.05, 0.58);
  const cabWinFrameGeo = new THREE.BoxGeometry(0.06, 0.68, 0.54);
  const cabWinGlassGeo = new THREE.BoxGeometry(0.08, 0.56, 0.42);
  for (const side of [-1, 1]) {
    for (const dz of [-7.65, 7.65]) {
      // Twin vertical stainless handrails flanking each cab door
      for (const hz of [-0.34, 0.34]) {
        const rail = new THREE.Mesh(handrailGeo, chromeMat);
        rail.position.set(side * 1.61, 2.38, dz + hz);
        locoGroup.add(rail);
      }
      // Footstep ladder beneath door
      for (const sy of [1.02, 0.68]) {
        const step = new THREE.Mesh(cabStepGeo, darkChassisMat);
        step.position.set(side * 1.54, sy, dz);
        locoGroup.add(step);
      }
      // 3D recessed cab door window + adjacent lookout window
      const wFrame = new THREE.Mesh(cabWinFrameGeo, gasketMat);
      wFrame.position.set(side * 1.56, 3.16, dz);
      const wGlass = new THREE.Mesh(cabWinGlassGeo, glassMat);
      wGlass.position.set(side * 1.56, 3.16, dz);
      locoGroup.add(wFrame, wGlass);
    }
  }
  disposables.push(handrailGeo, cabStepGeo, cabWinFrameGeo, cabWinGlassGeo);

  // Detailed Roof Equipment: dynamic brake grids, twin circular cooling fans, porcelain insulators & copper HV busbar
  const fanHousingGeo = new THREE.CylinderGeometry(0.62, 0.66, 0.22, 16);
  const fanCoreGeo = new THREE.CylinderGeometry(0.54, 0.54, 0.24, 14);
  for (const fz of [-2.4, 2.4]) {
    const fh = new THREE.Mesh(fanHousingGeo, locoRoofMat);
    fh.position.set(0, 4.44, fz);
    const fc = new THREE.Mesh(fanCoreGeo, darkChassisMat);
    fc.position.set(0, 4.45, fz);
    locoGroup.add(fh, fc);
  }
  for (const rz of [-4.6, 0.0, 4.6]) {
    const resBox = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.24, 1.85), locoRoofMat);
    resBox.position.set(0, 4.42, rz);
    locoGroup.add(resBox);
  }
  // Copper 25kV HV rooftop busbar linking both pantographs across ribbed porcelain standoffs
  const busBarGeo = new THREE.CylinderGeometry(0.022, 0.022, 12.6, 6);
  busBarGeo.rotateX(Math.PI / 2);
  const busBar = new THREE.Mesh(busBarGeo, copperBusMat);
  busBar.position.set(0.82, 4.54, 0);
  locoGroup.add(busBar);
  for (let iz = -5.5; iz <= 5.5; iz += 2.2) {
    const rIns = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.22, 8), insulatorMat);
    rIns.position.set(0.82, 4.42, iz);
    locoGroup.add(rIns);
  }
  disposables.push(fanHousingGeo, fanCoreGeo, busBarGeo);

  // Sculpted Front & Rear Cab Noses (angled upper brow, 3D recessed grilled windshields, wipers, chrome headlamps,
  // V-shaped cattle guard with bars, hydraulic buffers, CBC coupler & brake hoses!)
  const guardBarGeo = new THREE.BoxGeometry(0.05, 0.42, 0.05);
  const bufStemGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.44, 12);
  bufStemGeo.rotateX(Math.PI / 2);
  const bufPlateGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.06, 16);
  bufPlateGeo.rotateX(Math.PI / 2);
  const lampBezelGeo = new THREE.CylinderGeometry(0.145, 0.155, 0.12, 14);
  lampBezelGeo.rotateX(Math.PI / 2);
  const lampLensGeo = new THREE.CylinderGeometry(0.115, 0.115, 0.13, 14);
  lampLensGeo.rotateX(Math.PI / 2);
  const hornGeo = new THREE.ConeGeometry(0.08, 0.34, 8);
  hornGeo.rotateX(Math.PI / 2);
  disposables.push(guardBarGeo, bufStemGeo, bufPlateGeo, lampBezelGeo, lampLensGeo, hornGeo);

  for (const dir of [1, -1]) {
    const noseZ = dir * (coreLen * 0.5);
    const noseGroup = new THREE.Group();
    noseGroup.position.set(0, 0, noseZ);
    if (dir === -1) noseGroup.rotation.y = Math.PI;

    // Angled upper cab windshield hood & lower nose apron
    const upperBrow = new THREE.Mesh(new THREE.BoxGeometry(2.92, 0.28, 0.34), locoWhiteMat);
    upperBrow.position.set(0, 3.88, 0.08);
    upperBrow.rotation.x = 0.22;
    noseGroup.add(upperBrow);

    // Twin air-horn trumpets atop cab brow
    for (const hx of [-0.36, 0.36]) {
      const horn = new THREE.Mesh(hornGeo, darkChassisMat);
      horn.position.set(hx, 4.22, -0.18);
      noseGroup.add(horn);
    }

    // 3D Recessed Dual Windshields with Rubber Gaskets, Stone-Guard Steel Mesh Bars & Wipers!
    for (const wx of [-0.66, 0.66]) {
      const wGasket = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.78, 0.08), gasketMat);
      wGasket.position.set(wx, 3.24, 0.05);
      wGasket.rotation.x = -0.12;
      const wGlass = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.66, 0.06), glassMat);
      wGlass.position.set(wx, 3.24, 0.07);
      wGlass.rotation.x = -0.12;
      noseGroup.add(wGasket, wGlass);

      // Protective metal stone-guard mesh bars (signature Indian WAP-7 detail seen in Ref Image 2!)
      for (const gy of [-0.22, 0, 0.22]) {
        const hBar = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.018, 0.018), darkChassisMat);
        hBar.position.set(wx, 3.24 + gy, 0.12);
        noseGroup.add(hBar);
      }
      for (const gx of [-0.32, 0, 0.32]) {
        const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.7, 0.018), darkChassisMat);
        vBar.position.set(wx + gx, 3.24, 0.12);
        noseGroup.add(vBar);
      }

      // 3D windshield wiper blade
      const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.44, 0.02), darkChassisMat);
      wiper.position.set(wx + 0.1, 3.06, 0.13);
      wiper.rotation.z = 0.28;
      noseGroup.add(wiper);
    }

    // 3D Twin Central Headlamp Pod with Chrome Bezels
    const lampPod = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.36, 0.12), darkChassisMat);
    lampPod.position.set(0, 2.34, 0.05);
    noseGroup.add(lampPod);
    for (const lx of [-0.18, 0.18]) {
      const bezel = new THREE.Mesh(lampBezelGeo, chromeMat);
      bezel.position.set(lx, 2.34, 0.08);
      const lens = new THREE.Mesh(lampLensGeo, dir === 1 ? headlightMat : darkChassisMat);
      lens.position.set(lx, 2.34, 0.09);
      noseGroup.add(bezel, lens);
    }

    // Side marker light housings + horizontal nose grab bar below windscreens
    const noseBar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 2.35, 6), chromeMat);
    noseBar.rotation.z = Math.PI / 2;
    noseBar.position.set(0, 2.74, 0.12);
    noseGroup.add(noseBar);

    for (const mx of [-1.14, 1.14]) {
      const mPod = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 0.1), darkChassisMat);
      mPod.position.set(mx, 2.26, 0.05);
      const mLens = new THREE.Mesh(
        new THREE.BoxGeometry(0.15, 0.16, 0.12),
        dir === 1 ? headlightMat : redTailMat,
      );
      mLens.position.set(mx, 2.26, 0.05);
      noseGroup.add(mPod, mLens);
    }

    // Heavy buffer beam, hydraulic twin buffers with strike plates, CBC coupler & brake hoses
    const beam = new THREE.Mesh(new THREE.BoxGeometry(3.02, 0.36, 0.28), darkChassisMat);
    beam.position.set(0, 1.26, 0.16);
    noseGroup.add(beam);

    for (const bx of [-0.98, 0.98]) {
      const stem = new THREE.Mesh(bufStemGeo, darkChassisMat);
      stem.position.set(bx, 1.24, 0.42);
      const plate = new THREE.Mesh(bufPlateGeo, springSteelMat);
      plate.position.set(bx, 1.24, 0.65);
      noseGroup.add(stem, plate);
    }

    const coupler = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.32, 0.58), darkChassisMat);
    coupler.position.set(0, 1.18, 0.46);
    noseGroup.add(coupler);

    // Angled V-shaped Indian Railways cattle guard (railguard) with vertical iron bars
    const guardTop = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.08, 0.34), darkChassisMat);
    guardTop.position.set(0, 0.88, 0.26);
    const guardBot = new THREE.Mesh(new THREE.BoxGeometry(2.54, 0.09, 0.28), darkChassisMat);
    guardBot.position.set(0, 0.46, 0.44);
    noseGroup.add(guardTop, guardBot);
    for (let gx = -1.16; gx <= 1.16; gx += 0.29) {
      const bar = new THREE.Mesh(guardBarGeo, darkChassisMat);
      bar.position.set(gx, 0.67, 0.36);
      bar.rotation.x = -0.34;
      noseGroup.add(bar);
    }

    locoGroup.add(noseGroup);
  }

  // Forward warm headlamp beam illuminating rails ahead
  const locoHeadLight = new THREE.PointLight(0xffefc8, 5.2, 24, 1.8);
  locoHeadLight.position.set(0, 2.38, locoLen * 0.5 + 0.8);
  locoGroup.add(locoHeadLight);

  // Dual Co-Co 3-axle detailed broad-gauge bogies
  const frontBogie = buildDetailedBogie(3, 1.86, locoWheels);
  frontBogie.position.z = 5.65;
  const rearBogie = buildDetailedBogie(3, 1.86, locoWheels);
  rearBogie.position.z = -5.65;
  locoGroup.add(frontBogie, rearBogie);

  // Two articulated red pantographs: rear pantograph RAISED touching OHE contact wire (y = 9.85m)!
  const rearPanto = buildPantograph(true);
  rearPanto.position.z = -6.2;
  const frontPanto = buildPantograph(false);
  frontPanto.position.z = 6.2;
  frontPanto.rotation.y = Math.PI;
  locoGroup.add(rearPanto, frontPanto);

  // Grounded contact shadow beneath locomotive
  const locoShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.6, locoLen + 0.5),
    new THREE.MeshBasicMaterial({
      map: textures.contactShadowMap,
      transparent: true,
      depthWrite: false,
      opacity: 0.64,
    }),
  );
  locoShadow.rotation.x = -Math.PI / 2;
  locoShadow.position.y = 0.03;
  locoGroup.add(locoShadow);

  group.add(locoGroup);
  units.push({
    root: locoGroup,
    length: locoLen,
    offsetFromNose: locoLen * 0.5,
    wheels: locoWheels,
  });
  disposables.push(chassisGeo, bellyGeo, bodyGeo, crownGeo);

  // ---------------------------------------------------------------------------
  // 2. RAKE OF 8 SCULPTED BLUE-AND-GREY LHB PASSENGER COACHES
  // ---------------------------------------------------------------------------
  const coachLen = WORLD_CONSTANTS.COACH_LENGTH; // 23.2m
  const coachGap = WORLD_CONSTANTS.COACH_GAP; // 0.65m
  const coachBodyGeo = new THREE.BoxGeometry(3.16, 2.66, coachLen);
  const coachCrownGeo = new THREE.CylinderGeometry(1.58, 1.58, coachLen, 16, 1, false, -Math.PI / 2, Math.PI);
  coachCrownGeo.rotateZ(Math.PI / 2);
  coachCrownGeo.rotateY(Math.PI / 2);
  const roofRibGeo = new THREE.BoxGeometry(0.06, 0.045, coachLen - 0.6);
  const coachUnderGeo = new THREE.BoxGeometry(2.42, 0.56, coachLen - 4.6);
  const acPodGeo = new THREE.BoxGeometry(2.12, 0.24, 3.35);
  const acGrilleGeo = new THREE.BoxGeometry(1.75, 0.04, 2.6);
  const vestibuleRibGeo = new THREE.BoxGeometry(1.68, 2.38, 0.2);
  const winFrameGeo = new THREE.BoxGeometry(0.045, 0.8, 1.38);
  const winGlassGeo = new THREE.BoxGeometry(0.055, 0.68, 1.24);
  const winBarGeo = new THREE.BoxGeometry(0.065, 0.03, 1.24);
  const doorGrabGeo = new THREE.CylinderGeometry(0.015, 0.015, 1.35, 6);
  const coachShadowGeo = new THREE.PlaneGeometry(3.55, coachLen + 0.3);
  const coachShadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadowMap,
    transparent: true,
    depthWrite: false,
    opacity: 0.6,
  });
  disposables.push(
    coachBodyGeo,
    coachCrownGeo,
    roofRibGeo,
    coachUnderGeo,
    acPodGeo,
    acGrilleGeo,
    vestibuleRibGeo,
    winFrameGeo,
    winGlassGeo,
    winBarGeo,
    doorGrabGeo,
    coachShadowGeo,
    coachShadowMat,
  );

  const coachMats = [
    coachSideMat, // +X
    coachSideMat, // -X
    coachRoofMat, // +Y
    darkChassisMat, // -Y
    coachEndMat, // +Z
    coachEndMat, // -Z
  ];

  // Build reusable window-strip & door-handrail InstancedMesh per coach? Actually building one clean
  // merged/instanced set per coach is ultra-fast (11 windows x 2 sides = 22 instances) and gives real 3D relief!
  const dummy = new THREE.Object3D();
  let cursorFromNose = locoLen + coachGap;

  for (let c = 0; c < WORLD_CONSTANTS.COACH_COUNT; c++) {
    const coachGroup = new THREE.Group();
    const coachWheels: THREE.Object3D[] = [];

    const body = new THREE.Mesh(coachBodyGeo, coachMats);
    body.position.y = 2.66;
    body.castShadow = true;
    body.receiveShadow = true;
    coachGroup.add(body);

    // Arched metallic LHB roofline + longitudinal roof bead ribs
    const roof = new THREE.Mesh(coachCrownGeo, coachRoofMat);
    roof.scale.set(1, 0.24, 1);
    roof.position.y = 3.98;
    roof.castShadow = true;
    coachGroup.add(roof);

    for (const rx of [-0.95, 0, 0.95]) {
      const rib = new THREE.Mesh(roofRibGeo, springSteelMat);
      rib.position.set(rx, rx === 0 ? 4.36 : 4.26, 0);
      coachGroup.add(rib);
    }

    // Twin sculpted LHB rooftop AC pods with dark recessed vent grilles
    for (const az of [-6.9, 6.9]) {
      const pod = new THREE.Mesh(acPodGeo, coachRoofMat);
      pod.position.set(0, 4.3, az);
      const grille = new THREE.Mesh(acGrilleGeo, darkChassisMat);
      grille.position.set(0, 4.43, az);
      coachGroup.add(pod, grille);
    }

    // REAL 3D recessed window gaskets, reflective clearcoat glass panes & horizontal bars along both sides!
    const winCount = 11;
    const frameInst = new THREE.InstancedMesh(winFrameGeo, gasketMat, winCount * 2);
    const glassInst = new THREE.InstancedMesh(winGlassGeo, glassMat, winCount * 2);
    const barInst = new THREE.InstancedMesh(winBarGeo, chromeMat, winCount * 2);
    let wIdx = 0;
    for (const side of [-1, 1]) {
      for (let i = 0; i < winCount; i++) {
        const wz = -8.6 + i * 1.72;
        dummy.position.set(side * 1.575, 2.86, wz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        frameInst.setMatrixAt(wIdx, dummy.matrix);
        glassInst.setMatrixAt(wIdx, dummy.matrix);
        dummy.position.set(side * 1.585, 2.74, wz);
        dummy.updateMatrix();
        barInst.setMatrixAt(wIdx, dummy.matrix);
        wIdx++;
      }
    }
    frameInst.instanceMatrix.needsUpdate = true;
    glassInst.instanceMatrix.needsUpdate = true;
    barInst.instanceMatrix.needsUpdate = true;
    coachGroup.add(frameInst, glassInst, barInst);

    // Stainless vertical grab rails beside the 4 end passenger doors
    for (const side of [-1, 1]) {
      for (const dz of [-10.75, 10.75]) {
        const grab = new THREE.Mesh(doorGrabGeo, chromeMat);
        grab.position.set(side * 1.61, 2.25, dz);
        coachGroup.add(grab);
      }
    }

    // Detailed underframe battery boxes, air reservoirs & bio-toilet tanks
    const under = new THREE.Mesh(coachUnderGeo, darkChassisMat);
    under.position.y = 1.06;
    coachGroup.add(under);

    for (const tx of [-1.05, 1.05]) {
      const tank = new THREE.Mesh(airTankGeo, springSteelMat);
      tank.position.set(tx, 0.92, -1.6);
      coachGroup.add(tank);
    }

    // Pleated 3-rib flexible rubber inter-coach vestibule
    for (const vr of [-0.22, 0, 0.22]) {
      const vRib = new THREE.Mesh(vestibuleRibGeo, vestibuleMat);
      vRib.position.set(0, 2.52, coachLen * 0.5 + coachGap * 0.5 + vr);
      coachGroup.add(vRib);
    }

    // Last coach authentic Indian Railways yellow "X" tail marker & glowing red LV lamp
    if (c === WORLD_CONSTANTS.COACH_COUNT - 1) {
      const tailLamp = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), redTailMat);
      tailLamp.position.set(0.88, 2.15, -coachLen * 0.5 - 0.08);
      const xMat = new THREE.MeshBasicMaterial({ color: 0xf4c830 });
      const xBar1 = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.16, 0.04), xMat);
      xBar1.position.set(0, 2.65, -coachLen * 0.5 - 0.04);
      xBar1.rotation.z = 0.72;
      const xBar2 = xBar1.clone();
      xBar2.rotation.z = -0.72;
      coachGroup.add(tailLamp, xBar1, xBar2);
      disposables.push(xMat);
    }

    // Dual 2-axle FIAT broad-gauge coil-spring bogies
    const bFront = buildDetailedBogie(2, 2.56, coachWheels);
    bFront.position.z = 7.45;
    const bRear = buildDetailedBogie(2, 2.56, coachWheels);
    bRear.position.z = -7.45;
    coachGroup.add(bFront, bRear);

    // Grounded contact shadow beneath coach
    const cShadow = new THREE.Mesh(coachShadowGeo, coachShadowMat);
    cShadow.rotation.x = -Math.PI / 2;
    cShadow.position.y = 0.03;
    coachGroup.add(cShadow);

    group.add(coachGroup);
    units.push({
      root: coachGroup,
      length: coachLen,
      offsetFromNose: cursorFromNose + coachLen * 0.5,
      wheels: coachWheels,
    });
    cursorFromNose += coachLen + coachGap;
  }

  group.visible = false;

  let wheelAngle = 0;

  return {
    group,
    update: (state: CrossingState, dt: number) => {
      group.visible = state.trainActive;
      if (!state.trainActive) return;

      wheelAngle += (state.trainSpeed * dt) / wheelRadius;

      for (let i = 0; i < units.length; i++) {
        const u = units[i];
        const centerS = state.trainNoseS - u.offsetFromNose;
        const halfBogieSpan = u.length * 0.32;
        const frontPt = getTrackSample(centerS + halfBogieSpan);
        const rearPt = getTrackSample(centerS - halfBogieSpan);

        const midX = (frontPt.x + rearPt.x) * 0.5;
        const midZ = (frontPt.z + rearPt.z) * 0.5;
        const yaw = Math.atan2(frontPt.x - rearPt.x, frontPt.z - rearPt.z);

        u.root.position.set(midX, railTopY, midZ);
        u.root.rotation.set(0, yaw, 0);

        for (let w = 0; w < u.wheels.length; w++) {
          u.wheels[w].rotation.x = wheelAngle;
        }
      }
    },
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
