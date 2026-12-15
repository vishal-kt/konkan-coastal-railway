import * as THREE from 'three';
import {
  WORLD_CONSTANTS,
  type CrossingState,
  getGroundHeight,
  getRoadHeightAtZ,
  shouldTrafficStop,
} from '../math/worldMath';
import type { ProceduralTexturePack } from '../textures/proceduralTextures';

export interface IndianTrafficSystem {
  group: THREE.Group;
  update: (state: CrossingState, dt: number) => void;
  dispose: () => void;
}

interface DescendingVehicle {
  mesh: THREE.Group;
  laneX: number;
  z: number;
  direction: -1 | 1;
  maxSpeed: number;
  speed: number;
  wheels: THREE.Object3D[];
  brakeLightMat: THREE.MeshBasicMaterial;
}

interface HighwayVehicle {
  mesh: THREE.Group;
  laneZ: number;
  x: number;
  direction: -1 | 1;
  speed: number;
  wheels: THREE.Object3D[];
}

/**
 * Restrained, scale-accurate Indian coastal traffic:
 * - Iconic black-and-yellow Konkan Auto-Rickshaw descending the slope and stopping safely
 *   behind the stop line whenever the level crossing activates
 * - Indian commuter scooter parked naturally outside the Konkan Chai stall
 * - Compact white hatchback & distant red-and-cream Konkan state bus cruising gently on NH-66
 */
export function createIndianTraffic(
  textures: ProceduralTexturePack,
): IndianTrafficSystem {
  const group = new THREE.Group();
  group.name = 'IndianCoastalTraffic';
  const disposables: Array<{ dispose: () => void }> = [];

  const descendingVehicles: DescendingVehicle[] = [];
  const highwayVehicles: HighwayVehicle[] = [];

  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1d1f22, roughness: 0.88 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.35, metalness: 0.7 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x1a2c3c,
    roughness: 0.12,
    metalness: 0.4,
  });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff0c8 });
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadowMap,
    transparent: true,
    depthWrite: false,
    opacity: 0.52,
  });
  disposables.push(tireMat, rimMat, glassMat, headMat, shadowMat);

  const makeWheel = (radius: number, width: number): THREE.Group => {
    const w = new THREE.Group();
    const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 14);
    tireGeo.rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width + 0.01, 10);
    rimGeo.rotateZ(Math.PI / 2);
    w.add(new THREE.Mesh(tireGeo, tireMat), new THREE.Mesh(rimGeo, rimMat));
    disposables.push(tireGeo, rimGeo);
    return w;
  };

  // ---------------------------------------------------------------------------
  // 1. SCULPTED BLACK-AND-YELLOW KONKAN AUTO-RICKSHAW (Local +Z = forward)
  // ---------------------------------------------------------------------------
  const buildAutoRickshaw = (): {
    root: THREE.Group;
    wheels: THREE.Object3D[];
    brakeLightMat: THREE.MeshBasicMaterial;
  } => {
    const root = new THREE.Group();
    const wheels: THREE.Object3D[] = [];
    const autoBlackMat = new THREE.MeshPhysicalMaterial({
      color: 0x1a1c20,
      roughness: 0.32,
      metalness: 0.15,
      clearcoat: 0.55,
      clearcoatRoughness: 0.2,
    });
    const autoYellowMat = new THREE.MeshPhysicalMaterial({
      color: 0xe6af18,
      roughness: 0.3,
      metalness: 0.1,
      clearcoat: 0.55,
      clearcoatRoughness: 0.22,
    });
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0x242629, roughness: 0.88 });
    const chromeTrimMat = new THREE.MeshStandardMaterial({ color: 0xd0d6dc, roughness: 0.2, metalness: 0.88 });
    const brakeLightMat = new THREE.MeshBasicMaterial({ color: 0x7a1210 });
    disposables.push(autoBlackMat, autoYellowMat, canopyMat, chromeTrimMat, brakeLightMat);

    // Sculpted extruded lower yellow body & rear engine bay
    const tubShape = new THREE.Shape();
    tubShape.moveTo(-1.12, 0.26);
    tubShape.lineTo(0.88, 0.26);
    tubShape.quadraticCurveTo(1.18, 0.34, 1.18, 0.72);
    tubShape.lineTo(0.95, 0.84);
    tubShape.lineTo(-1.1, 0.84);
    tubShape.quadraticCurveTo(-1.2, 0.58, -1.12, 0.26);
    const tubGeo = new THREE.ExtrudeGeometry(tubShape, {
      depth: 1.24,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.04,
      bevelSegments: 2,
    });
    tubGeo.rotateY(-Math.PI / 2);
    tubGeo.translate(0.62, 0, 0);
    const lowerTub = new THREE.Mesh(tubGeo, autoYellowMat);
    lowerTub.castShadow = true;
    root.add(lowerTub);

    // Classic Mumbai/Konkan Kaali-Peeli black upper waist trim & sculpted front nose cowl
    const blackBand = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.3, 2.18), autoBlackMat);
    blackBand.position.set(0, 0.96, -0.06);
    blackBand.castShadow = true;
    root.add(blackBand);

    const cowl = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.78, 0.52), autoBlackMat);
    cowl.position.set(0, 0.78, 0.98);
    cowl.rotation.x = -0.16;
    cowl.castShadow = true;
    root.add(cowl);

    // Curved front wheel mudguard fender
    const fenderGeo = new THREE.CylinderGeometry(0.29, 0.29, 0.22, 14, 1, false, -Math.PI * 0.45, Math.PI * 0.9);
    fenderGeo.rotateZ(Math.PI / 2);
    const fender = new THREE.Mesh(fenderGeo, autoYellowMat);
    fender.position.set(0, 0.26, 0.98);
    root.add(fender);

    // Framed sloped front windshield with clearcoat glass & rubber gasket
    const wsFrame = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.58, 0.05), autoBlackMat);
    wsFrame.position.set(0, 1.38, 0.98);
    wsFrame.rotation.x = -0.2;
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.46, 0.06), glassMat);
    windshield.position.set(0, 1.38, 0.98);
    windshield.rotation.x = -0.2;
    root.add(wsFrame, windshield);

    // Arched domed canvas roof canopy + 4 slender tubular roof pillars + passenger side rails
    const canopyGeo = new THREE.CylinderGeometry(0.7, 0.72, 2.2, 12, 1, false, -Math.PI / 2, Math.PI);
    canopyGeo.rotateZ(Math.PI / 2);
    canopyGeo.rotateY(Math.PI / 2);
    const canopy = new THREE.Mesh(canopyGeo, canopyMat);
    canopy.scale.set(1, 0.28, 1);
    canopy.position.set(0, 1.66, -0.04);
    canopy.castShadow = true;
    root.add(canopy);

    const postGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.72, 6);
    for (const [px, pz] of [
      [-0.6, 0.92],
      [0.6, 0.92],
      [-0.6, -1.04],
      [0.6, -1.04],
    ]) {
      const p = new THREE.Mesh(postGeo, autoBlackMat);
      p.position.set(px, 1.34, pz);
      root.add(p);
    }

    // Chrome headlamp bezel + lens + front bumper bar + rear number plate & brake lights
    const hlBezel = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.12, 0.08, 14), chromeTrimMat);
    hlBezel.rotation.x = Math.PI / 2;
    hlBezel.position.set(0, 0.8, 1.24);
    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.09, 14), headMat);
    hl.rotation.x = Math.PI / 2;
    hl.position.set(0, 0.8, 1.25);
    const bumper = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.26, 8), chromeTrimMat);
    bumper.rotation.z = Math.PI / 2;
    bumper.position.set(0, 0.42, 1.24);
    root.add(hlBezel, hl, bumper);

    // Rear black canvas back-curtain with clear window & Indian yellow commercial license plate
    const rearCurtain = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.72, 0.08), canopyMat);
    rearCurtain.position.set(0, 1.32, -1.08);
    const rearWin = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.34, 0.1), glassMat);
    rearWin.position.set(0, 1.38, -1.08);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.04), autoYellowMat);
    plate.position.set(0, 0.48, -1.19);
    root.add(rearCurtain, rearWin, plate);

    for (const bx of [-0.46, 0.46]) {
      const bl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.06), brakeLightMat);
      bl.position.set(bx, 0.68, -1.19);
      root.add(bl);
    }

    // 3 wheels sitting cleanly on y = 0
    const wFront = makeWheel(0.24, 0.14);
    wFront.position.set(0, 0.24, 0.96);
    const wRL = makeWheel(0.24, 0.14);
    wRL.position.set(-0.62, 0.24, -0.78);
    const wRR = makeWheel(0.24, 0.14);
    wRR.position.set(0.62, 0.24, -0.78);
    root.add(wFront, wRL, wRR);
    wheels.push(wFront, wRL, wRR);

    const cs = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 2.8), shadowMat);
    cs.rotation.x = -Math.PI / 2;
    cs.position.y = 0.02;
    root.add(cs);

    disposables.push(tubGeo, fenderGeo, canopyGeo, postGeo);
    return { root, wheels, brakeLightMat };
  };

  // Auto-rickshaw descending the left Indian lane (x = -1.55, traveling -Z toward the crossing & NH-66)
  const auto = buildAutoRickshaw();
  group.add(auto.root);
  descendingVehicles.push({
    mesh: auto.root,
    laneX: -1.55,
    z: 27.0,
    direction: -1,
    maxSpeed: 5.4,
    speed: 4.5,
    wheels: auto.wheels,
    brakeLightMat: auto.brakeLightMat,
  });

  // ---------------------------------------------------------------------------
  // 2. PARKED INDIAN COMMUTER SCOOTER OUTSIDE KONKAN CHAI STALL
  // ---------------------------------------------------------------------------
  const buildScooter = (bodyHex: number): THREE.Group => {
    const sc = new THREE.Group();
    const scMat = new THREE.MeshPhysicalMaterial({
      color: bodyHex,
      roughness: 0.34,
      metalness: 0.22,
      clearcoat: 0.5,
    });
    const seatMat = new THREE.MeshStandardMaterial({ color: 0x222326, roughness: 0.85 });
    disposables.push(scMat, seatMat);

    const floor = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 1.38), scMat);
    floor.position.set(0, 0.34, 0);
    const rearBody = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.42, 0.78), scMat);
    rearBody.position.set(0, 0.58, -0.34);
    rearBody.castShadow = true;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.14, 0.74), seatMat);
    seat.position.set(0, 0.84, -0.26);
    const frontApron = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.68, 0.24), scMat);
    frontApron.position.set(0, 0.68, 0.56);
    frontApron.rotation.x = -0.22;
    const handlebar = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.08, 0.14), scMat);
    handlebar.position.set(0, 1.05, 0.48);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.08), headMat);
    lamp.position.set(0, 1.05, 0.56);

    const wf = makeWheel(0.22, 0.11);
    wf.position.set(0, 0.22, 0.58);
    const wr = makeWheel(0.22, 0.11);
    wr.position.set(0, 0.22, -0.54);

    const cs = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.75), shadowMat);
    cs.rotation.x = -Math.PI / 2;
    cs.position.y = 0.02;

    sc.add(floor, rearBody, seat, frontApron, handlebar, lamp, wf, wr, cs);
    return sc;
  };

  const parkedScooter = buildScooter(0x9a332b);
  const psX = 4.3;
  const psZ = 18.8;
  parkedScooter.position.set(psX, getGroundHeight(psX, psZ) + 0.02, psZ);
  parkedScooter.rotation.set(0, -1.18, 0.08); // Slight kickstand lean!
  group.add(parkedScooter);

  // ---------------------------------------------------------------------------
  // 3. COMPACT WHITE INDIAN HATCHBACK & LOCAL KONKAN BUS ON COASTAL NH-66 ROAD
  // ---------------------------------------------------------------------------
  const buildHatchback = (paintHex: number): { root: THREE.Group; wheels: THREE.Object3D[] } => {
    const car = new THREE.Group();
    const wheels: THREE.Object3D[] = [];
    const paintMat = new THREE.MeshPhysicalMaterial({
      color: paintHex,
      roughness: 0.28,
      metalness: 0.25,
      clearcoat: 0.65,
    });
    disposables.push(paintMat);

    const lower = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.64, 3.65), paintMat);
    lower.position.set(0, 0.62, 0);
    lower.castShadow = true;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.56, 2.05), paintMat);
    cabin.position.set(0, 1.18, -0.2);
    cabin.castShadow = true;
    const winBand = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.42, 1.85), glassMat);
    winBand.position.set(0, 1.18, -0.2);

    const cs = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 4.0), shadowMat);
    cs.rotation.x = -Math.PI / 2;
    cs.position.y = 0.02;

    car.add(lower, cabin, winBand, cs);
    for (const [wx, wz] of [
      [-0.82, 1.15],
      [0.82, 1.15],
      [-0.82, -1.12],
      [0.82, -1.12],
    ]) {
      const w = makeWheel(0.3, 0.19);
      w.position.set(wx, 0.3, wz);
      car.add(w);
      wheels.push(w);
    }
    return { root: car, wheels };
  };

  const buildLocalBus = (): { root: THREE.Group; wheels: THREE.Object3D[] } => {
    const bus = new THREE.Group();
    const wheels: THREE.Object3D[] = [];
    // Iconic Maharashtra/Konkan MSRTC red-and-cream coastal state transport bus livery
    const redMat = new THREE.MeshPhysicalMaterial({ color: 0xb52b25, roughness: 0.42, clearcoat: 0.3 });
    const creamMat = new THREE.MeshPhysicalMaterial({ color: 0xeee4cf, roughness: 0.45 });
    disposables.push(redMat, creamMat);

    const lower = new THREE.Mesh(new THREE.BoxGeometry(2.45, 1.25, 9.2), redMat);
    lower.position.y = 1.12;
    lower.castShadow = true;
    const upper = new THREE.Mesh(new THREE.BoxGeometry(2.42, 1.18, 9.15), creamMat);
    upper.position.y = 2.3;
    upper.castShadow = true;
    const winStrip = new THREE.Mesh(new THREE.BoxGeometry(2.46, 0.72, 8.3), glassMat);
    winStrip.position.y = 2.28;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.34, 0.2, 8.9), creamMat);
    roof.position.y = 2.96;

    const cs = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 9.6), shadowMat);
    cs.rotation.x = -Math.PI / 2;
    cs.position.y = 0.03;

    bus.add(lower, upper, winStrip, roof, cs);
    for (const [wx, wz] of [
      [-1.18, 2.95],
      [1.18, 2.95],
      [-1.18, -2.85],
      [1.18, -2.85],
    ]) {
      const w = makeWheel(0.48, 0.26);
      w.position.set(wx, 0.48, wz);
      bus.add(w);
      wheels.push(w);
    }
    return { root: bus, wheels };
  };

  const hatchback = buildHatchback(0xe7e9ec);
  group.add(hatchback.root);
  highwayVehicles.push({
    mesh: hatchback.root,
    laneZ: WORLD_CONSTANTS.NH66_Z - 1.55,
    x: -55,
    direction: 1,
    speed: 8.5,
    wheels: hatchback.wheels,
  });

  const bus = buildLocalBus();
  group.add(bus.root);
  highwayVehicles.push({
    mesh: bus.root,
    laneZ: WORLD_CONSTANTS.NH66_Z + 1.55,
    x: 68,
    direction: -1,
    speed: 7.2,
    wheels: bus.wheels,
  });

  return {
    group,
    update: (state: CrossingState, dt: number) => {
      const safeDt = Math.min(dt, 0.1);

      // Update descending road vehicles (respecting crossing warning lights & lowered barriers!)
      for (const v of descendingVehicles) {
        const mustStop = shouldTrafficStop(v.z, v.direction, state);
        const targetSpeed = mustStop ? 0 : v.maxSpeed;
        const accelRate = mustStop ? 4.2 : 1.9;
        v.speed = THREE.MathUtils.lerp(v.speed, targetSpeed, Math.min(1, safeDt * accelRate));
        if (mustStop && v.speed < 0.08) v.speed = 0;

        v.z += v.direction * v.speed * safeDt;
        // Wrap smoothly around the road loop when reaching NH-66 junction or uphill crest
        if (v.direction === -1 && v.z < -13.2) {
          v.z = 54.0;
        } else if (v.direction === 1 && v.z > 54.0) {
          v.z = -12.8;
        }

        const y = getRoadHeightAtZ(v.z) + 0.06;
        const yAhead = getRoadHeightAtZ(v.z + v.direction * 1.2) + 0.06;
        const pitch = Math.atan2(yAhead - y, 1.2);

        v.mesh.position.set(v.laneX, y, v.z);
        // Facing -Z = yaw PI, facing +Z = yaw 0
        v.mesh.rotation.set(pitch, v.direction === -1 ? Math.PI : 0, 0);
        v.brakeLightMat.color.setHex(mustStop ? 0xff2b20 : 0x6b1210);

        for (const w of v.wheels) {
          w.rotation.x += (v.speed * safeDt) / 0.24;
        }
      }

      // Update restrained coastal NH-66 highway traffic
      for (const hv of highwayVehicles) {
        hv.x += hv.direction * hv.speed * safeDt;
        if (hv.x > 115) hv.x = -115;
        if (hv.x < -115) hv.x = 115;

        hv.mesh.position.set(hv.x, WORLD_CONSTANTS.NH66_Y + 0.04, hv.laneZ);
        hv.mesh.rotation.set(0, hv.direction === 1 ? Math.PI / 2 : -Math.PI / 2, 0);
        for (const w of hv.wheels) {
          w.rotation.x += (hv.speed * safeDt) / 0.35;
        }
      }
    },
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
