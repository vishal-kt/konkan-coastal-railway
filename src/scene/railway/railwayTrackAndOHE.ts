import * as THREE from 'three';
import {
  WORLD_CONSTANTS,
  getGroundHeight,
  getTrackSample,
} from '../math/worldMath';
import type { ProceduralTexturePack } from '../textures/proceduralTextures';

export interface RailwayInfrastructureSystem {
  group: THREE.Group;
  setSignalGreen: (isGreen: boolean) => void;
  dispose: () => void;
}

/**
 * Builds the authentic Indian Railways broad-gauge (1.676m) track and 25kV OHE infrastructure:
 * - Raised trapezoidal crushed granite ballast prism following the coastal curve
 * - Instanced concrete PSC sleepers + steel rail clip fasteners
 * - Continuous extruded/ribbon broad-gauge steel rails (shiny steel running head + rusted oxidized web)
 * - Level-crossing concrete check-rail apron flush with the road at x in [-3.6, +3.6]
 * - Galvanized Indian Railways H-beam OHE masts, cantilevers, brown ceramic insulators, registration arms,
 *   sagging catenary wire, tensioned contact wire at y = 9.85m, and vertical droppers
 * - 3-aspect Indian colour-light railway signal, grey trackside relay cabinets, and kilometer marker post
 */
export function createRailwayTrackAndOHE(
  textures: ProceduralTexturePack,
): RailwayInfrastructureSystem {
  const group = new THREE.Group();
  group.name = 'IndianRailwayTrackAndOHE';
  const disposables: Array<{ dispose: () => void }> = [];

  const trackHalfLen = 230;
  const railTopY = WORLD_CONSTANTS.TRACK_RAIL_TOP_Y;
  const bedY = WORLD_CONSTANTS.TRACK_BED_Y;
  const halfGauge = WORLD_CONSTANTS.BROAD_GAUGE_M * 0.5; // 0.838m

  // Helper: build a continuous ribbon / prism mesh along the track curve from -trackHalfLen to +trackHalfLen
  const buildTrackExtrudedRibbon = (
    crossSection: Array<[number, number]>, // [lateralOffsetFromCenter, worldY]
    segments: number,
    material: THREE.Material,
    uScale = 1,
    vRepeatPerMeter = 0.25,
    castShadow = false,
  ) => {
    const ringCount = segments + 1;
    const ptsPerRing = crossSection.length;
    const positions = new Float32Array(ringCount * ptsPerRing * 3);
    const uvs = new Float32Array(ringCount * ptsPerRing * 2);
    const indices: number[] = [];

    for (let i = 0; i < ringCount; i++) {
      const s = -trackHalfLen + (i / segments) * (trackHalfLen * 2);
      const sample = getTrackSample(s);
      // Right-hand perpendicular normal in XZ plane (pointing toward +Z when tangent is +X)
      const normX = -sample.tangentZ;
      const normZ = sample.tangentX;

      for (let j = 0; j < ptsPerRing; j++) {
        const [lat, wy] = crossSection[j];
        const idx = i * ptsPerRing + j;
        positions[idx * 3] = sample.x + normX * lat;
        positions[idx * 3 + 1] = wy;
        positions[idx * 3 + 2] = sample.z + normZ * lat;

        uvs[idx * 2] = (j / (ptsPerRing - 1)) * uScale;
        uvs[idx * 2 + 1] = (s + trackHalfLen) * vRepeatPerMeter;
      }
    }

    for (let i = 0; i < segments; i++) {
      for (let j = 0; j < ptsPerRing - 1; j++) {
        const a = i * ptsPerRing + j;
        const b = (i + 1) * ptsPerRing + j;
        const c = (i + 1) * ptsPerRing + (j + 1);
        const d = i * ptsPerRing + (j + 1);
        indices.push(a, b, d, b, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    group.add(mesh);
    disposables.push(geo);
    return mesh;
  };

  // ---------------------------------------------------------------------------
  // 1. CRUSHED GREY-BROWN BALLAST PRISM (Full PBR Albedo + Normal + Roughness)
  // ---------------------------------------------------------------------------
  const ballastMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.ballastMap,
    normalMap: textures.ballastNormal,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: textures.ballastRoughness,
    roughness: 0.96,
    metalness: 0.02,
  });
  disposables.push(ballastMat);

  buildTrackExtrudedRibbon(
    [
      [-3.15, bedY - 0.58],
      [-1.92, bedY + 0.095],
      [1.92, bedY + 0.095],
      [3.15, bedY - 0.58],
    ],
    140,
    ballastMat,
    1.2,
    0.18,
    false,
  );

  // Concrete paved level crossing deck between & beside the rails where the road crosses (x in [-3.55, +3.55])
  const crossingSlabMat = new THREE.MeshStandardMaterial({
    color: 0x9b968d,
    map: textures.concreteMap,
    normalMap: textures.concreteNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: textures.concreteRoughness,
    roughness: 0.9,
  });
  const centerSlabGeo = new THREE.BoxGeometry(7.1, 0.18, WORLD_CONSTANTS.BROAD_GAUGE_M - 0.16);
  const centerSlab = new THREE.Mesh(centerSlabGeo, crossingSlabMat);
  centerSlab.position.set(0, railTopY - 0.1, 0);
  centerSlab.receiveShadow = true;
  group.add(centerSlab);

  const outerSlabGeo = new THREE.BoxGeometry(7.1, 0.18, 1.35);
  for (const side of [-1, 1]) {
    const outerSlab = new THREE.Mesh(outerSlabGeo, crossingSlabMat);
    outerSlab.position.set(0, railTopY - 0.11, side * (halfGauge + 0.78));
    outerSlab.receiveShadow = true;
    group.add(outerSlab);
  }
  disposables.push(crossingSlabMat, centerSlabGeo, outerSlabGeo);

  // ---------------------------------------------------------------------------
  // 2. INSTANCED CONCRETE PSC SLEEPERS & PANDROL RAIL FASTENERS
  // ---------------------------------------------------------------------------
  const sleeperGeo = new THREE.BoxGeometry(0.26, 0.16, 2.68);
  const sleeperMat = new THREE.MeshStandardMaterial({
    color: 0x9b958c,
    normalMap: textures.concreteNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.92,
    metalness: 0.02,
  });
  const clipGeo = new THREE.BoxGeometry(0.14, 0.06, 0.22);
  const clipMat = new THREE.MeshStandardMaterial({
    color: 0x4b3c32,
    roughness: 0.68,
    metalness: 0.68,
  });

  const sleeperSList: number[] = [];
  for (let s = -225; s <= 225; s += 0.68) {
    if (Math.abs(s) < 3.65) continue; // road crossing apron
    sleeperSList.push(s);
  }

  const sleeperInst = new THREE.InstancedMesh(sleeperGeo, sleeperMat, sleeperSList.length);
  const clipInst = new THREE.InstancedMesh(clipGeo, clipMat, sleeperSList.length * 2);
  const dummy = new THREE.Object3D();
  const sColor = new THREE.Color();

  sleeperSList.forEach((s, i) => {
    const sample = getTrackSample(s);
    const angle = Math.atan2(-sample.tangentZ, sample.tangentX);
    dummy.position.set(sample.x, bedY + 0.06, sample.z);
    dummy.rotation.set(0, angle, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    sleeperInst.setMatrixAt(i, dummy.matrix);
    const shade = 0.88 + ((i * 19) % 13) * 0.015;
    sColor.setRGB(shade, shade * 0.97, shade * 0.93);
    sleeperInst.setColorAt(i, sColor);

    const normX = -sample.tangentZ;
    const normZ = sample.tangentX;
    for (let k = 0; k < 2; k++) {
      const lat = k === 0 ? -halfGauge : halfGauge;
      dummy.position.set(sample.x + normX * lat, bedY + 0.16, sample.z + normZ * lat);
      dummy.updateMatrix();
      clipInst.setMatrixAt(i * 2 + k, dummy.matrix);
    }
  });
  sleeperInst.instanceMatrix.needsUpdate = true;
  if (sleeperInst.instanceColor) sleeperInst.instanceColor.needsUpdate = true;
  sleeperInst.computeBoundingSphere();
  sleeperInst.receiveShadow = true;

  clipInst.instanceMatrix.needsUpdate = true;
  clipInst.computeBoundingSphere();
  group.add(sleeperInst, clipInst);
  disposables.push(sleeperGeo, sleeperMat, clipGeo, clipMat);

  // ---------------------------------------------------------------------------
  // 3. BROAD-GAUGE STEEL RAILS (Polished metallic running head + oxidized rust web)
  // ---------------------------------------------------------------------------
  const railSideMat = new THREE.MeshStandardMaterial({
    color: 0x5c4337,
    roughness: 0.68,
    metalness: 0.58,
  });
  const railHeadMat = new THREE.MeshStandardMaterial({
    color: 0xc8ccd0,
    roughness: 0.24,
    metalness: 0.9,
  });
  disposables.push(railSideMat, railHeadMat);

  for (const side of [-1, 1]) {
    const c = side * halfGauge;
    // Rail web & base flange
    buildTrackExtrudedRibbon(
      [
        [c - 0.065, bedY + 0.13],
        [c - 0.04, railTopY - 0.015],
        [c + 0.04, railTopY - 0.015],
        [c + 0.065, bedY + 0.13],
      ],
      140,
      railSideMat,
      1,
      0.1,
      true,
    );
    // Polished steel top running surface
    buildTrackExtrudedRibbon(
      [
        [c - 0.036, railTopY],
        [c + 0.036, railTopY],
      ],
      140,
      railHeadMat,
      1,
      0.1,
      false,
    );
  }

  // ---------------------------------------------------------------------------
  // 4. INDIAN RAILWAYS 25kV OVERHEAD ELECTRIFICATION (OHE Masts, Cantilevers, Insulators, Wires)
  // ---------------------------------------------------------------------------
  const galvSteelMat = new THREE.MeshStandardMaterial({
    color: 0x868c91,
    roughness: 0.48,
    metalness: 0.72,
  });
  const concreteFootMat = new THREE.MeshStandardMaterial({
    color: 0x9b958b,
    roughness: 0.9,
  });
  const porcelainMat = new THREE.MeshStandardMaterial({
    color: 0x6b3222,
    roughness: 0.28,
    metalness: 0.1,
  });
  const oheWireMat = new THREE.MeshStandardMaterial({
    color: 0x202327,
    roughness: 0.4,
    metalness: 0.65,
  });
  const dropperMat = new THREE.LineBasicMaterial({ color: 0x24282d });
  disposables.push(galvSteelMat, concreteFootMat, porcelainMat, oheWireMat, dropperMat);

  const mastXCoords = [-212, -172, -132, -92, -52, -16, 18, 56, 96, 136, 176, 214];
  const mastFlangeGeo = new THREE.BoxGeometry(0.24, 7.8, 0.04);
  const mastWebGeo = new THREE.BoxGeometry(0.05, 7.8, 0.22);
  const mastFootGeo = new THREE.BoxGeometry(0.68, 0.9, 0.68);
  const stayInsGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.42, 8);
  const armTubeGeo = new THREE.CylinderGeometry(0.035, 0.035, 3.1, 6);
  armTubeGeo.rotateX(Math.PI / 2);
  const regArmGeo = new THREE.CylinderGeometry(0.025, 0.025, 1.3, 6);
  regArmGeo.rotateX(Math.PI / 2);
  disposables.push(mastFlangeGeo, mastWebGeo, mastFootGeo, stayInsGeo, armTubeGeo, regArmGeo);

  const contactY = WORLD_CONSTANTS.OHE_CONTACT_WIRE_Y; // 9.85m
  const catenaryAnchorY = WORLD_CONSTANTS.OHE_CATENARY_ANCHOR_Y; // 11.25m

  const mastAnchors: Array<{ s: number; x: number; z: number; catY: number; conY: number }> = [];

  for (const ms of mastXCoords) {
    const sample = getTrackSample(ms);
    const normX = -sample.tangentZ;
    const normZ = sample.tangentX;
    // Place masts on seaward/south side (-2.75m) so cantilevers reach cleanly over track center
    const mastLat = -2.75;
    const mx = sample.x + normX * mastLat;
    const mz = sample.z + normZ * mastLat;
    const baseY = Math.min(bedY - 0.1, getGroundHeight(mx, mz));

    const mastGroup = new THREE.Group();
    mastGroup.position.set(mx, baseY, mz);
    mastGroup.rotation.y = Math.atan2(-sample.tangentZ, sample.tangentX);

    // Concrete foundation pedestal
    const foot = new THREE.Mesh(mastFootGeo, concreteFootMat);
    foot.position.y = 0.28;
    foot.receiveShadow = true;
    mastGroup.add(foot);

    // Galvanized H-beam mast column
    const mastHeightOffset = bedY + 3.9 - baseY;
    const f1 = new THREE.Mesh(mastFlangeGeo, galvSteelMat);
    f1.position.set(0, mastHeightOffset, -0.1);
    f1.castShadow = true;
    const f2 = new THREE.Mesh(mastFlangeGeo, galvSteelMat);
    f2.position.set(0, mastHeightOffset, 0.1);
    f2.castShadow = true;
    const web = new THREE.Mesh(mastWebGeo, galvSteelMat);
    web.position.set(0, mastHeightOffset, 0);
    mastGroup.add(f1, f2, web);

    const localContactY = contactY - baseY;
    const localCatenaryY = catenaryAnchorY - baseY;

    // Upper stay tube sloping from mast top (z=0) down-outward to catenary clamp (z=+2.75)
    const stayTube = new THREE.Mesh(armTubeGeo, galvSteelMat);
    stayTube.position.set(0, localCatenaryY + 0.25, 1.42);
    stayTube.rotation.x = 0.18;
    mastGroup.add(stayTube);

    // Lower bracket tube sloping from mast (z=0, y=localContactY-0.35) up to catenary support
    const bracketTube = new THREE.Mesh(armTubeGeo, galvSteelMat);
    bracketTube.position.set(0, localContactY + 0.55, 1.42);
    bracketTube.rotation.x = -0.34;
    mastGroup.add(bracketTube);

    // Brown porcelain ribbed stay & bracket insulators near mast mount
    const ins1 = new THREE.Mesh(stayInsGeo, porcelainMat);
    ins1.rotation.x = Math.PI / 2;
    ins1.position.set(0, localCatenaryY + 0.42, 0.35);
    const ins2 = new THREE.Mesh(stayInsGeo, porcelainMat);
    ins2.rotation.x = Math.PI / 2;
    ins2.position.set(0, localContactY + 0.08, 0.35);
    mastGroup.add(ins1, ins2);

    // Registration / steady arm holding the contact wire horizontally over track center (z = +2.75)
    const regArm = new THREE.Mesh(regArmGeo, galvSteelMat);
    regArm.position.set(0, localContactY + 0.08, 2.25);
    regArm.rotation.x = 0.12;
    mastGroup.add(regArm);

    // Yellow-and-black Indian Railways OHE mast number plate facing track
    const plateGeo = new THREE.BoxGeometry(0.04, 0.44, 0.24);
    const plateMat = new THREE.MeshStandardMaterial({ color: 0xe6b822, roughness: 0.55 });
    const plate = new THREE.Mesh(plateGeo, plateMat);
    plate.position.set(0, bedY + 2.35 - baseY, 0.14);
    mastGroup.add(plate);
    disposables.push(plateGeo, plateMat);

    group.add(mastGroup);
    mastAnchors.push({ s: ms, x: sample.x, z: sample.z, catY: catenaryAnchorY, conY: contactY });
  }

  // Tensioned thin contact wire (straight at y = 9.85m) + gracefully sagging catenary wire + vertical droppers
  const contactWirePts: THREE.Vector3[] = [];
  const catenaryWirePts: THREE.Vector3[] = [];
  const dropperVertices: number[] = [];

  for (let i = 0; i < mastAnchors.length - 1; i++) {
    const a = mastAnchors[i];
    const b = mastAnchors[i + 1];
    const subSteps = 10;
    for (let k = 0; k < subSteps; k++) {
      const t = k / subSteps;
      const s = THREE.MathUtils.lerp(a.s, b.s, t);
      const sample = getTrackSample(s);
      // Slight realistic stagger (±0.12m) on contact wire across spans
      const stagger = (i % 2 === 0 ? 1 : -1) * Math.cos(t * Math.PI) * 0.1;
      const normX = -sample.tangentZ;
      const normZ = sample.tangentX;
      const cx = sample.x + normX * stagger;
      const cz = sample.z + normZ * stagger;

      contactWirePts.push(new THREE.Vector3(cx, contactY, cz));

      // Parabolic catenary sag between masts (maximum sag ~0.68m mid-span)
      const sag = 4 * t * (1 - t) * 0.68;
      const cy = catenaryAnchorY - sag;
      catenaryWirePts.push(new THREE.Vector3(sample.x, cy, sample.z));

      // Vertical dropper wires at 3 interior points per span
      if (k === 2 || k === 5 || k === 8) {
        dropperVertices.push(sample.x, cy, sample.z, cx, contactY, cz);
      }
    }
  }
  const lastMast = mastAnchors[mastAnchors.length - 1];
  contactWirePts.push(new THREE.Vector3(lastMast.x, contactY, lastMast.z));
  catenaryWirePts.push(new THREE.Vector3(lastMast.x, catenaryAnchorY, lastMast.z));

  // Thin crisp tubes (radius 1.4cm) so wires silhouette crisply against the golden sky without looking like thick rods
  const contactCurve = new THREE.CatmullRomCurve3(contactWirePts);
  const catenaryCurve = new THREE.CatmullRomCurve3(catenaryWirePts);
  const contactTubeGeo = new THREE.TubeGeometry(contactCurve, 120, 0.014, 5, false);
  const catenaryTubeGeo = new THREE.TubeGeometry(catenaryCurve, 120, 0.012, 5, false);
  group.add(new THREE.Mesh(contactTubeGeo, oheWireMat));
  group.add(new THREE.Mesh(catenaryTubeGeo, oheWireMat));
  disposables.push(contactTubeGeo, catenaryTubeGeo);

  const dropperGeo = new THREE.BufferGeometry();
  dropperGeo.setAttribute('position', new THREE.Float32BufferAttribute(dropperVertices, 3));
  group.add(new THREE.LineSegments(dropperGeo, dropperMat));
  disposables.push(dropperGeo);

  // ---------------------------------------------------------------------------
  // 5. INDIAN RAILWAYS 3-ASPECT COLOUR-LIGHT SIGNAL, RELAY BOXES & KM MARKER
  // ---------------------------------------------------------------------------
  const signalGroup = new THREE.Group();
  const sigS = -24;
  const sigSample = getTrackSample(sigS);
  const sigX = sigSample.x - sigSample.tangentZ * 3.1;
  const sigZ = sigSample.z + sigSample.tangentX * 3.1;

  const sigPoleGeo = new THREE.CylinderGeometry(0.08, 0.1, 5.2, 10);
  const sigPoleMat = new THREE.MeshStandardMaterial({ color: 0x2c3035, roughness: 0.6, metalness: 0.4 });
  const sigPole = new THREE.Mesh(sigPoleGeo, sigPoleMat);
  sigPole.position.y = 2.6;
  sigPole.castShadow = true;
  signalGroup.add(sigPole);

  // Black-and-white Indian signal post collar
  const sigCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.095, 0.095, 0.85, 10),
    new THREE.MeshStandardMaterial({ color: 0xe6e4de, roughness: 0.7 }),
  );
  sigCollar.position.y = 2.0;
  signalGroup.add(sigCollar);

  // Signal housing head facing approaching trains (-X)
  const sigBoxGeo = new THREE.BoxGeometry(0.36, 1.38, 0.44);
  const sigBoxMat = new THREE.MeshStandardMaterial({ color: 0x1b1e22, roughness: 0.55 });
  const sigBox = new THREE.Mesh(sigBoxGeo, sigBoxMat);
  sigBox.position.set(0, 4.95, 0);
  sigBox.castShadow = true;
  signalGroup.add(sigBox);

  const lensGeo = new THREE.CircleGeometry(0.11, 14);
  lensGeo.rotateY(-Math.PI / 2);
  const greenLensMat = new THREE.MeshBasicMaterial({ color: 0x28ff78 });
  const amberLensMat = new THREE.MeshBasicMaterial({ color: 0x3b2c12 });
  const redLensMat = new THREE.MeshBasicMaterial({ color: 0x451212 });

  const greenLens = new THREE.Mesh(lensGeo, greenLensMat);
  greenLens.position.set(-0.19, 5.32, 0);
  const amberLens = new THREE.Mesh(lensGeo, amberLensMat);
  amberLens.position.set(-0.19, 4.95, 0);
  const redLens = new THREE.Mesh(lensGeo, redLensMat);
  redLens.position.set(-0.19, 4.58, 0);
  signalGroup.add(greenLens, amberLens, redLens);

  signalGroup.position.set(sigX, bedY - 0.15, sigZ);
  group.add(signalGroup);

  // Trackside grey metallic Indian Railways S&T relay / location cabinets (seen in ref image 2)
  const cabinetGeo = new THREE.BoxGeometry(0.95, 1.35, 0.62);
  const cabinetMat = new THREE.MeshStandardMaterial({
    color: 0x8b9094,
    roughness: 0.62,
    metalness: 0.35,
  });
  const cabinetBaseGeo = new THREE.BoxGeometry(1.08, 0.45, 0.74);
  for (const [cx, cz] of [
    [-12.6, 3.6],
    [-14.0, 3.6],
    [11.5, -3.4],
  ]) {
    const cy = getGroundHeight(cx, cz);
    const cabBase = new THREE.Mesh(cabinetBaseGeo, concreteFootMat);
    cabBase.position.set(cx, cy + 0.15, cz);
    const cab = new THREE.Mesh(cabinetGeo, cabinetMat);
    cab.position.set(cx, cy + 0.98, cz);
    cab.castShadow = true;
    cab.receiveShadow = true;
    group.add(cabBase, cab);
  }

  // Indian Railway concrete Kilometer post ("412/6")
  const kmPostGeo = new THREE.BoxGeometry(0.18, 0.88, 0.42);
  const kmPostMat = new THREE.MeshStandardMaterial({ color: 0xe6e0d2, roughness: 0.85 });
  const kmPost = new THREE.Mesh(kmPostGeo, kmPostMat);
  kmPost.position.set(14.8, bedY + 0.25, 3.15);
  kmPost.castShadow = true;
  group.add(kmPost);

  disposables.push(
    sigPoleGeo,
    sigPoleMat,
    sigBoxGeo,
    sigBoxMat,
    lensGeo,
    greenLensMat,
    amberLensMat,
    redLensMat,
    cabinetGeo,
    cabinetMat,
    cabinetBaseGeo,
    kmPostGeo,
    kmPostMat,
  );

  return {
    group,
    setSignalGreen: (isGreen: boolean) => {
      greenLensMat.color.setHex(isGreen ? 0x26ff78 : 0x10331e);
      amberLensMat.color.setHex(isGreen ? 0x382a10 : 0xffb824);
      redLensMat.color.setHex(isGreen ? 0x3b1010 : 0x451212);
    },
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
