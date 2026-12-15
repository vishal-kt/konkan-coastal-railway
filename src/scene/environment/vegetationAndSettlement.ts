import * as THREE from 'three';
import {
  WORLD_CONSTANTS,
  getGroundHeight,
  getRoadHeightAtZ,
  getTrackZAtX,
} from '../math/worldMath';
import type { ProceduralTexturePack } from '../textures/proceduralTextures';
import type { QualityLevel } from './skyAndLighting';

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Merges an array of non-indexed BufferGeometries (matching position, normal, uv) into a single InstancedMesh-ready geometry.
 */
function mergeSimpleGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  let totalVerts = 0;
  for (const g of nonIndexed) totalVerts += g.attributes.position.count;

  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);

  let offset = 0;
  for (const g of nonIndexed) {
    const count = g.attributes.position.count;
    pos.set(g.attributes.position.array as Float32Array, offset * 3);
    norm.set(g.attributes.normal.array as Float32Array, offset * 3);
    uv.set(g.attributes.uv.array as Float32Array, offset * 2);
    offset += count;
    if (g !== geos[nonIndexed.indexOf(g)]) g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return merged;
}

/**
 * Builds an organic 4-plane curved botanical shrub cluster (3 radial fanned cards + 1 arched crown cap)
 * so alpha-cutout foliage looks lush and volumetric from both ground-level and elevated viewpoints.
 */
function createBotanicalBushClusterGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 3; k++) {
    const plane = new THREE.PlaneGeometry(1.75, 1.55, 2, 2);
    plane.translate(0, 0.72, 0);
    const p = plane.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      // Gentle outward dome curve + slight lean so cards never look like rigid intersecting X's
      const dome = (1 - (x * x) / 0.95) * 0.22 + (y / 1.55) * 0.14;
      p.setZ(i, dome);
    }
    plane.rotateY((k / 3) * Math.PI + (k === 1 ? 0.12 : 0));
    plane.rotateX(0.12 * (k - 1));
    plane.computeVertexNormals();
    // Tilt normals softly upward for cohesive botanical shading without dark cross-plane seams
    const n = plane.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < n.count; i++) {
      const v = new THREE.Vector3(n.getX(i), n.getY(i), n.getZ(i)).lerp(new THREE.Vector3(0, 1, 0), 0.55).normalize();
      n.setXYZ(i, v.x, v.y, v.z);
    }
    parts.push(plane);
  }
  // Slanted upper foliage crown card for overhead views (Upper Road & Mid Slope!)
  const crown = new THREE.PlaneGeometry(1.65, 1.45, 2, 2);
  crown.rotateX(-Math.PI * 0.34);
  crown.translate(0, 0.92, 0.08);
  crown.computeVertexNormals();
  parts.push(crown);

  const merged = mergeSimpleGeometries(parts);
  parts.forEach((g) => g.dispose());
  return merged;
}

/**
 * Builds a 3-plane fanned wild Konkan roadside grass & tropical fern clump geometry.
 */
function createFernGrassClusterGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 3; k++) {
    const plane = new THREE.PlaneGeometry(1.15, 0.95, 2, 2);
    plane.translate(0, 0.44, 0);
    const p = plane.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      p.setZ(i, (y / 0.95) * (y / 0.95) * 0.18);
    }
    plane.rotateY((k / 3) * Math.PI + 0.25);
    plane.computeVertexNormals();
    const n = plane.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < n.count; i++) {
      const v = new THREE.Vector3(n.getX(i), n.getY(i), n.getZ(i)).lerp(new THREE.Vector3(0, 1, 0), 0.65).normalize();
      n.setXYZ(i, v.x, v.y, v.z);
    }
    parts.push(plane);
  }
  const merged = mergeSimpleGeometries(parts);
  parts.forEach((g) => g.dispose());
  return merged;
}

export interface VegetationAndSettlementSystem {
  group: THREE.Group;
  applyQuality: (quality: QualityLevel) => void;
  update: (elapsedTime: number) => void;
  dispose: () => void;
}

/**
 * Photorealistic Konkan tropical coastal flora & village architecture:
 * - Zero polyhedral cartoon shrubs! Uses multi-plane curved alpha-cutout tropical leaf bushes,
 *   roadside ferns/wild coastal grass clumps, ribbed wind-split banana/plantain groves,
 *   high-detail curved coconut palms (16–19 multi-tiered 76-leaflet fronds + fibrous ringed bark),
 *   and slender Konkan areca (supari) palms
 * - Detailed Konkan coastal villas with Chira laterite stone plinths, recessed louvered wooden windows,
 *   concrete chajja awnings, Mangalore clay-tile roofs with wooden rafters/ridge caps, compound walls,
 *   and soft grounded contact shadows
 * - Lived-in Konkan Chai roadside tea stall with open counter, stainless tea boiler, stools & awning
 */
export function createVegetationAndSettlement(
  textures: ProceduralTexturePack,
): VegetationAndSettlementSystem {
  const group = new THREE.Group();
  group.name = 'KonkanVegetationAndSettlement';
  const disposables: Array<{ dispose: () => void }> = [];
  const palmCrownGroups: Array<{ group: THREE.Object3D; phase: number; amp: number }> = [];

  // Shared PBR materials
  const barkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.palmBarkMap,
    normalMap: textures.palmBarkNormal,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughness: 0.92,
    metalness: 0.0,
  });

  // Palm frond material with subtle backlit translucent warm-olive sheen
  const frondMat = new THREE.MeshStandardMaterial({
    color: 0xdbe6b8,
    map: textures.palmFrondMap,
    alphaTest: 0.36,
    side: THREE.DoubleSide,
    roughness: 0.56,
    metalness: 0.02,
    emissive: new THREE.Color(0x222c0d),
    emissiveIntensity: 0.22,
  });

  // Dry lower coconut frond variant for authentic tropical realism
  const dryFrondMat = new THREE.MeshStandardMaterial({
    color: 0xbba26b,
    map: textures.palmFrondMap,
    alphaTest: 0.36,
    side: THREE.DoubleSide,
    roughness: 0.78,
    metalness: 0.0,
  });

  const coconutMat = new THREE.MeshStandardMaterial({
    color: 0x5c6f2b,
    roughness: 0.54,
  });

  const roofMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.roofTileMap,
    normalMap: textures.roofTileNormal,
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughnessMap: textures.roofTileRoughness,
    roughness: 0.86,
    metalness: 0.02,
  });

  const ridgeCapMat = new THREE.MeshStandardMaterial({
    color: 0x7a3a26,
    roughness: 0.84,
  });

  const plasterBaseMat = new THREE.MeshStandardMaterial({
    color: 0xeee4d2,
    map: textures.plasterMap,
    normalMap: textures.plasterNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: textures.plasterRoughness,
    roughness: 0.92,
  });

  const plasterOchreMat = new THREE.MeshStandardMaterial({
    color: 0xe3c288,
    map: textures.plasterMap,
    normalMap: textures.plasterNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: textures.plasterRoughness,
    roughness: 0.9,
  });

  const plasterTerracottaMat = new THREE.MeshStandardMaterial({
    color: 0xd49678,
    map: textures.plasterMap,
    normalMap: textures.plasterNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: textures.plasterRoughness,
    roughness: 0.9,
  });

  const plinthMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.lateriteWallMap,
    normalMap: textures.lateriteWallNormal,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughnessMap: textures.lateriteWallRoughness,
    roughness: 0.94,
  });

  const trimWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xebe6dc,
    roughness: 0.82,
  });

  const darkWoodMat = new THREE.MeshStandardMaterial({
    color: 0x422c1e,
    roughness: 0.78,
  });

  const shutterTealMat = new THREE.MeshStandardMaterial({
    color: 0x2f5a5c, // Classic Konkan/Goan painted wooden louvered shutters!
    roughness: 0.68,
  });

  const windowGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x162533,
    roughness: 0.08,
    metalness: 0.15,
    clearcoat: 0.85,
    clearcoatRoughness: 0.08,
  });

  const metalPoleMat = new THREE.MeshStandardMaterial({
    color: 0x6b7076,
    roughness: 0.48,
    metalness: 0.62,
  });

  const concretePoleMat = new THREE.MeshStandardMaterial({
    color: 0xa49e94,
    map: textures.concreteMap,
    normalMap: textures.concreteNormal,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughness: 0.9,
  });

  const rectShadowMat = new THREE.MeshBasicMaterial({
    map: textures.rectShadowMap,
    transparent: true,
    depthWrite: false,
    opacity: 0.58,
  });

  const radialShadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadowMap,
    transparent: true,
    depthWrite: false,
    opacity: 0.44,
  });

  disposables.push(
    barkMat,
    frondMat,
    dryFrondMat,
    coconutMat,
    roofMat,
    ridgeCapMat,
    plasterBaseMat,
    plasterOchreMat,
    plasterTerracottaMat,
    plinthMat,
    trimWhiteMat,
    darkWoodMat,
    shutterTealMat,
    windowGlassMat,
    metalPoleMat,
    concretePoleMat,
    rectShadowMat,
    radialShadowMat,
  );

  // ---------------------------------------------------------------------------
  // 1. HIGH-DETAIL CURVED KONKAN COCONUT PALMS & SLENDER ARECA PALMS
  // ---------------------------------------------------------------------------
  const frondGeo = new THREE.PlaneGeometry(1.55, 4.35, 3, 9);
  frondGeo.translate(0, 2.175, 0);
  const fPos = frondGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < fPos.count; i++) {
    const fx = fPos.getX(i);
    const fy = fPos.getY(i);
    const t = fy / 4.35;
    // Authentic graceful coconut palm arch: rises steeply near crown, sweeps out, droops at tip
    const zOut = t * 3.85;
    const yArch = Math.sin(t * Math.PI * 0.74) * 1.28 - t * t * 1.38;
    // Natural V-rib leaflet fold & twist
    const vDrop = -Math.abs(fx) * (0.22 + t * 0.24);
    fPos.setXYZ(i, fx, yArch + vDrop, zOut);
  }
  frondGeo.computeVertexNormals();
  disposables.push(frondGeo);

  const coconutGeo = new THREE.SphereGeometry(0.14, 8, 7);
  const crownCollarGeo = new THREE.CylinderGeometry(0.18, 0.25, 0.55, 8);
  const palmBaseShadowGeo = new THREE.PlaneGeometry(3.2, 3.2);
  disposables.push(coconutGeo, crownCollarGeo, palmBaseShadowGeo);

  const buildCoconutPalm = (
    px: number,
    pz: number,
    height: number,
    leanX: number,
    leanZ: number,
    seedVal: number,
    isAreca = false,
  ) => {
    const rand = seededRandom(seedVal);
    const py = getGroundHeight(px, pz);
    const palmGroup = new THREE.Group();
    palmGroup.position.set(px, py - 0.14, pz);

    // Smoothly curved fibrous trunk with natural S-curve and root flare
    const midX = leanX * 0.42 + (rand() - 0.5) * (isAreca ? 0.35 : 0.75);
    const midZ = leanZ * 0.42 + (rand() - 0.5) * (isAreca ? 0.35 : 0.75);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(midX * 0.45, height * 0.32, midZ * 0.45),
      new THREE.Vector3(midX, height * 0.68, midZ),
      new THREE.Vector3(leanX, height, leanZ),
    ]);
    const baseRadius = isAreca ? 0.12 : 0.24;
    const trunkGeo = new THREE.TubeGeometry(curve, 16, baseRadius, 9, false);
    const tPos = trunkGeo.attributes.position as THREE.BufferAttribute;
    const centerPt = new THREE.Vector3();
    for (let i = 0; i < tPos.count; i++) {
      const vx = tPos.getX(i);
      const vy = tPos.getY(i);
      const vz = tPos.getZ(i);
      const u = THREE.MathUtils.clamp(vy / height, 0, 1);
      curve.getPoint(u, centerPt);
      // Root bole flare at bottom (u < 0.12) + graceful taper to slender neck
      const rootFlare = u < 0.14 ? 1 + Math.pow(1 - u / 0.14, 2) * 0.42 : 1;
      const taper = THREE.MathUtils.lerp(1.18, 0.48, u) * rootFlare;
      tPos.setXYZ(
        i,
        centerPt.x + (vx - centerPt.x) * taper,
        vy,
        centerPt.z + (vz - centerPt.z) * taper,
      );
    }
    trunkGeo.computeVertexNormals();
    const trunk = new THREE.Mesh(trunkGeo, barkMat);
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    palmGroup.add(trunk);
    disposables.push(trunkGeo);

    // Soft contact shadow around trunk root
    const ps = new THREE.Mesh(palmBaseShadowGeo, radialShadowMat);
    ps.rotation.x = -Math.PI / 2;
    ps.position.y = 0.18;
    palmGroup.add(ps);

    // Rich multi-tiered swaying crown
    const crown = new THREE.Group();
    crown.position.set(leanX, height, leanZ);

    const collar = new THREE.Mesh(crownCollarGeo, barkMat);
    collar.scale.setScalar(isAreca ? 0.58 : 1.0);
    collar.position.y = -0.18;
    crown.add(collar);

    const frondCount = isAreca ? 11 : 15 + Math.floor(rand() * 4);
    for (let f = 0; f < frondCount; f++) {
      const tier = f < 4 ? 0 : f < frondCount - 3 ? 1 : 2;
      const isDry = !isAreca && tier === 2 && rand() < 0.45;
      const frond = new THREE.Mesh(frondGeo, isDry ? dryFrondMat : frondMat);
      const angle = (f / frondCount) * Math.PI * 2 + (rand() - 0.5) * 0.32;
      // Tier 0: upright inner shoots; Tier 1: sweeping mid-crown; Tier 2: lower drooping mature fronds
      const pitch = tier === 0 ? -0.46 : tier === 1 ? -0.06 + (rand() - 0.5) * 0.18 : 0.34 + rand() * 0.14;
      const baseScale = isAreca ? 0.56 : 0.85 + rand() * 0.32;
      const scale = baseScale * (height / 11.5);
      frond.rotation.set(pitch, angle, (rand() - 0.5) * 0.22);
      frond.scale.setScalar(THREE.MathUtils.clamp(scale, 0.48, 1.32));
      frond.castShadow = true;
      crown.add(frond);
    }

    // Coconut clusters nestled beneath the crown
    if (!isAreca) {
      const nutCount = 5 + Math.floor(rand() * 3);
      for (let c = 0; c < nutCount; c++) {
        const nut = new THREE.Mesh(coconutGeo, coconutMat);
        const ca = (c / nutCount) * Math.PI * 2 + rand();
        nut.position.set(Math.cos(ca) * 0.27, -0.24 - rand() * 0.16, Math.sin(ca) * 0.27);
        nut.scale.set(0.95, 1.18, 0.95);
        crown.add(nut);
      }
    }

    palmGroup.add(crown);
    palmCrownGroups.push({
      group: crown,
      phase: rand() * Math.PI * 2,
      amp: 0.02 + rand() * 0.015,
    });
    group.add(palmGroup);
  };

  // Curated hero & coastal coconut palms framing the road, crossing, and Arabian Sea vista
  const palmPlacements: Array<[number, number, number, number, number, boolean?]> = [
    // Left flank of descending road
    [-9.5, 39.0, 12.4, 1.35, -1.45],
    [-14.2, 33.5, 14.0, 0.95, -1.85],
    [-8.6, 26.8, 10.8, 1.15, -1.05],
    [-16.8, 19.5, 13.4, -0.85, -1.65],
    [-11.8, 12.2, 11.6, 0.75, -1.55],
    [-19.5, 6.8, 13.0, -1.0, -1.25],
    // Right flank of descending road
    [9.4, 41.0, 12.0, -1.15, -1.25],
    [13.6, 35.0, 13.8, -1.35, -1.55],
    [11.5, 22.0, 12.6, -0.85, -1.45],
    [17.8, 14.5, 14.4, -1.25, -1.15],
    [12.8, 7.2, 11.0, -0.95, -1.65],
    [22.5, 9.5, 13.1, 0.65, -1.55],
    // Beyond railway / coastal strip flanking left & right (center vista kept wide open!)
    [-14.5, -8.5, 11.8, 1.25, -1.85],
    [-23.0, -11.0, 13.6, 0.85, -2.05],
    [-34.0, -9.2, 12.4, -0.75, -1.65],
    [-46.0, -6.5, 14.2, 1.05, -1.55],
    [11.2, -9.8, 11.2, -1.15, -1.95],
    [24.5, -10.5, 12.8, -0.75, -1.75],
    [35.0, -8.4, 13.8, 0.95, -1.65],
    [48.0, -5.0, 12.0, -0.95, -1.45],
    // Hillside backdrop palms
    [-26.0, 28.0, 14.8, 0.85, -1.25],
    [-34.0, 18.0, 13.2, -0.55, -1.55],
    [28.0, 26.0, 14.0, -0.95, -1.35],
    [36.0, 17.0, 12.8, 0.65, -1.45],
    [-22.0, 46.0, 12.7, 1.15, -0.85],
    [20.0, 48.0, 13.4, -1.05, -0.95],
    [-58.0, 8.0, 13.8, 0.75, -1.45],
    [56.0, 10.0, 13.0, -0.85, -1.35],
    // Slender Konkan Areca (Betel) palms nestled near coastal homes for botanical variety
    [-7.8, 33.8, 9.6, 0.4, -0.5, true],
    [-17.2, 31.0, 10.2, -0.35, -0.6, true],
    [8.2, 36.2, 9.4, -0.45, -0.4, true],
    [16.2, 23.5, 10.5, -0.3, -0.55, true],
    [13.4, 15.2, 9.2, -0.4, -0.5, true],
    [-20.5, 13.0, 10.0, 0.35, -0.45, true],
    [23.5, -4.5, 9.8, -0.35, -0.6, true],
    [-19.5, -7.8, 9.5, 0.45, -0.55, true],
  ];

  palmPlacements.forEach(([x, z, h, lx, lz, isAreca], idx) => {
    buildCoconutPalm(x, z, h, lx, lz, 1200 + idx * 37, Boolean(isAreca));
  });

  // ---------------------------------------------------------------------------
  // 2. REALISTIC ALPHA-CUTOUT TROPICAL BUSHES, ROADSIDE FERNS & WILD GRASS
  //    (Zero IcosahedronGeometry blobs!)
  // ---------------------------------------------------------------------------
  const rand = seededRandom(5505);
  const isClearOfInfrastructure = (x: number, z: number, margin = 5.1): boolean => {
    if (Math.abs(x) < margin && z > -18 && z < 60) return false;
    if (Math.abs(z - getTrackZAtX(x)) < 5.3) return false;
    if (z < -10.2 && z > -19.8) return false;
    if (z < -22.2) return false;
    // Buildings & huts
    if (x > -11.8 && x < -4.6 && z > 2.6 && z < 9.0) return false; // Gatekeeper hut
    if (x > 4.4 && x < 11.4 && z > 14.4 && z < 21.2) return false; // Chai stall
    if (x > 6.3 && x < 17.8 && z > 22.8 && z < 35.0) return false; // House 1
    if (x > -18.5 && x < -6.6 && z > 19.8 && z < 32.8) return false; // House 2
    if (x > 12.0 && x < 24.0 && z > -10.4 && z < -2.2) return false; // House 3
    return true;
  };

  // 2a. Multi-leaf Tropical Coastal Shrub Clusters
  const bushGeo = createBotanicalBushClusterGeometry();
  const bushMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.tropicalBushMap,
    alphaTest: 0.38,
    side: THREE.DoubleSide,
    roughness: 0.72,
    metalness: 0.0,
    emissive: new THREE.Color(0x16200b),
    emissiveIntensity: 0.16,
  });

  interface PlantTransform {
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    rot: number;
    tint: THREE.Color;
  }

  const bushList: PlantTransform[] = [];
  for (let attempt = 0; attempt < 1200 && bushList.length < 360; attempt++) {
    const sx = (rand() - 0.5) * 155;
    const sz = -10 + rand() * 76;
    if (!isClearOfInfrastructure(sx, sz, 5.25)) continue;
    const sy = getGroundHeight(sx, sz);
    const baseScale = 0.72 + rand() * 1.48;
    // Natural botanical chlorophyll & golden-olive variation
    const tint = new THREE.Color().setHSL(
      0.23 + (rand() - 0.5) * 0.07,
      0.26 + rand() * 0.18,
      0.72 + rand() * 0.34,
    );
    bushList.push({
      x: sx,
      y: sy - 0.08,
      z: sz,
      sx: baseScale * (0.85 + rand() * 0.42),
      sy: baseScale * (0.72 + rand() * 0.52),
      sz: baseScale * (0.85 + rand() * 0.42),
      rot: rand() * Math.PI * 2,
      tint,
    });
  }

  const bushInst = new THREE.InstancedMesh(bushGeo, bushMat, bushList.length);
  const dummy = new THREE.Object3D();
  bushList.forEach((b, i) => {
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.set(0, b.rot, 0);
    dummy.scale.set(b.sx, b.sy, b.sz);
    dummy.updateMatrix();
    bushInst.setMatrixAt(i, dummy.matrix);
    bushInst.setColorAt(i, b.tint);
  });
  bushInst.instanceMatrix.needsUpdate = true;
  if (bushInst.instanceColor) bushInst.instanceColor.needsUpdate = true;
  bushInst.computeBoundingSphere();
  bushInst.castShadow = true;
  bushInst.receiveShadow = true;
  group.add(bushInst);
  disposables.push(bushGeo, bushMat);

  // 2b. Dense Konkan Roadside Ferns & Wild Coastal Grass Clumps (hugging retaining walls, tracks & embankments!)
  const grassGeo = createFernGrassClusterGeometry();
  const grassMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.fernGrassMap,
    alphaTest: 0.34,
    side: THREE.DoubleSide,
    roughness: 0.78,
    metalness: 0.0,
    emissive: new THREE.Color(0x1b220c),
    emissiveIntensity: 0.18,
  });

  const grassList: PlantTransform[] = [];
  // Intentional roadside & embankment edge grasses for realistic organic transitions
  for (let i = 0; i < 140; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const gz = 8.5 + rand() * 48;
    const gx = side * (4.95 + rand() * 3.6);
    if (!isClearOfInfrastructure(gx, gz, 4.75)) continue;
    const gy = getGroundHeight(gx, gz);
    const sc = 0.65 + rand() * 0.95;
    grassList.push({
      x: gx,
      y: gy - 0.05,
      z: gz,
      sx: sc * (0.85 + rand() * 0.35),
      sy: sc * (0.75 + rand() * 0.45),
      sz: sc * (0.85 + rand() * 0.35),
      rot: rand() * Math.PI * 2,
      tint: new THREE.Color().setHSL(0.21 + (rand() - 0.5) * 0.08, 0.25 + rand() * 0.16, 0.76 + rand() * 0.32),
    });
  }
  // Embankment shoulder & hillside scattered grass/fern clumps
  for (let attempt = 0; attempt < 900 && grassList.length < 360; attempt++) {
    const gx = (rand() - 0.5) * 125;
    const gz = -10.5 + rand() * 68;
    if (!isClearOfInfrastructure(gx, gz, 4.85)) continue;
    const gy = getGroundHeight(gx, gz);
    const sc = 0.75 + rand() * 1.15;
    grassList.push({
      x: gx,
      y: gy - 0.06,
      z: gz,
      sx: sc,
      sy: sc * (0.75 + rand() * 0.45),
      sz: sc,
      rot: rand() * Math.PI * 2,
      tint: new THREE.Color().setHSL(0.22 + (rand() - 0.5) * 0.08, 0.28 + rand() * 0.16, 0.72 + rand() * 0.34),
    });
  }

  const grassInst = new THREE.InstancedMesh(grassGeo, grassMat, grassList.length);
  grassList.forEach((g, i) => {
    dummy.position.set(g.x, g.y, g.z);
    dummy.rotation.set(0, g.rot, 0);
    dummy.scale.set(g.sx, g.sy, g.sz);
    dummy.updateMatrix();
    grassInst.setMatrixAt(i, dummy.matrix);
    grassInst.setColorAt(i, g.tint);
  });
  grassInst.instanceMatrix.needsUpdate = true;
  if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
  grassInst.computeBoundingSphere();
  grassInst.receiveShadow = true;
  group.add(grassInst);
  disposables.push(grassGeo, grassMat);

  // 2c. Ribbed & Wind-Split Konkan Banana / Plantain Groves
  const bananaLeafGeo = new THREE.PlaneGeometry(0.76, 2.25, 2, 6);
  bananaLeafGeo.translate(0, 1.125, 0);
  const blp = bananaLeafGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < blp.count; i++) {
    const fx = blp.getX(i);
    const y = blp.getY(i);
    const t = y / 2.25;
    blp.setZ(i, t * 1.35);
    blp.setY(i, Math.sin(t * Math.PI * 0.82) * 1.35 - t * t * 0.48 - Math.abs(fx) * 0.18);
  }
  bananaLeafGeo.computeVertexNormals();
  const bananaLeafMat = new THREE.MeshStandardMaterial({
    color: 0xdce8b6,
    map: textures.bananaLeafMap,
    alphaTest: 0.36,
    roughness: 0.46,
    side: THREE.DoubleSide,
    emissive: new THREE.Color(0x1f2d0d),
    emissiveIntensity: 0.2,
  });
  const bananaStemGeo = new THREE.CylinderGeometry(0.08, 0.13, 1.35, 7);
  const bananaStemMat = new THREE.MeshStandardMaterial({ color: 0x4b5c2c, roughness: 0.85 });

  const bananaSpots: Array<[number, number]> = [
    [-6.2, 16.5],
    [-6.6, 29.0],
    [6.4, 22.8],
    [11.2, 16.2],
    [10.8, 34.5],
    [-12.2, 9.5],
    [11.5, -5.2],
    [-9.5, -7.2],
    [-7.4, 39.2],
    [7.4, 38.5],
  ];
  const bananaInst = new THREE.InstancedMesh(bananaLeafGeo, bananaLeafMat, bananaSpots.length * 8);
  const bananaStemInst = new THREE.InstancedMesh(bananaStemGeo, bananaStemMat, bananaSpots.length);
  let bLeafIdx = 0;
  bananaSpots.forEach(([bx, bz], sIdx) => {
    const by = getGroundHeight(bx, bz);
    dummy.position.set(bx, by + 0.62, bz);
    dummy.rotation.set(0, rand() * Math.PI, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    bananaStemInst.setMatrixAt(sIdx, dummy.matrix);

    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * Math.PI * 2 + rand() * 0.32;
      dummy.position.set(bx, by + 0.92 + (k % 2) * 0.18, bz);
      dummy.rotation.set(-0.24 + rand() * 0.32, ang, (rand() - 0.5) * 0.14);
      dummy.scale.setScalar(0.82 + rand() * 0.34);
      dummy.updateMatrix();
      bananaInst.setMatrixAt(bLeafIdx++, dummy.matrix);
    }
  });
  bananaInst.instanceMatrix.needsUpdate = true;
  bananaInst.computeBoundingSphere();
  bananaInst.castShadow = true;
  bananaStemInst.instanceMatrix.needsUpdate = true;
  bananaStemInst.computeBoundingSphere();
  group.add(bananaInst, bananaStemInst);
  disposables.push(bananaLeafGeo, bananaLeafMat, bananaStemGeo, bananaStemMat);

  // ---------------------------------------------------------------------------
  // 3. DETAILED KONKAN COASTAL ARCHITECTURE (Chira Plinths, Recessed Louvered Windows,
  //    Wooden Rafters, Mangalore Tile Roofs, Ridge Caps, Compound Walls, Contact AO)
  // ---------------------------------------------------------------------------
  const buildKonkanHouse = (
    hx: number,
    hz: number,
    width: number,
    depth: number,
    height: number,
    yaw: number,
    wallMat: THREE.Material,
  ) => {
    const house = new THREE.Group();
    const baseGround = getGroundHeight(hx, hz);

    // Chira laterite stone foundation plinth & front steps
    const plinthGeo = new THREE.BoxGeometry(width + 0.5, 2.2, depth + 0.5);
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.y = -0.78;
    plinth.receiveShadow = true;
    house.add(plinth);

    const stepGeo = new THREE.BoxGeometry(1.75, 0.24, 0.55);
    const step = new THREE.Mesh(stepGeo, concretePoleMat);
    step.position.set(0, 0.14, depth * 0.5 + 1.65);
    house.add(step);

    // Main weathered lime-plaster house walls
    const bodyGeo = new THREE.BoxGeometry(width, height, depth);
    const body = new THREE.Mesh(bodyGeo, wallMat);
    body.position.y = height * 0.5 + 0.3;
    body.castShadow = true;
    body.receiveShadow = true;
    house.add(body);

    // Subtle white coastal cornice band under roof eaves
    const corniceGeo = new THREE.BoxGeometry(width + 0.16, 0.14, depth + 0.16);
    const cornice = new THREE.Mesh(corniceGeo, trimWhiteMat);
    cornice.position.y = height + 0.24;
    house.add(cornice);

    // Sculpted overhanging hipped/gabled Mangalore clay-tile roof + dark terracotta ridge cap + wooden rafter tails
    const roofPeak = height * 0.5;
    const roofGeo = new THREE.ConeGeometry(Math.max(width, depth) * 0.84, roofPeak, 4);
    roofGeo.rotateY(Math.PI / 4);
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.scale.set(
      (width + 1.65) / (Math.max(width, depth) * 1.16),
      1,
      (depth + 1.65) / (Math.max(width, depth) * 1.16),
    );
    roof.position.y = height + 0.28 + roofPeak * 0.5;
    roof.castShadow = true;
    roof.receiveShadow = true;
    house.add(roof);

    // Terracotta ridge cap crown at apex
    const ridgeGeo = new THREE.CylinderGeometry(0.12, 0.16, 0.55, 8);
    const ridgeCap = new THREE.Mesh(ridgeGeo, ridgeCapMat);
    ridgeCap.position.y = height + 0.28 + roofPeak + 0.04;
    house.add(ridgeCap);

    // Wooden rafter tails peeking under the front & side monsoon eaves
    const rafterGeo = new THREE.BoxGeometry(0.08, 0.1, 0.55);
    const rafterCount = Math.max(5, Math.floor(width / 1.1));
    for (let r = 0; r < rafterCount; r++) {
      const rx = -width * 0.45 + (r / (rafterCount - 1)) * (width * 0.9);
      const rf = new THREE.Mesh(rafterGeo, darkWoodMat);
      rf.position.set(rx, height + 0.18, depth * 0.5 + 0.35);
      rf.rotation.x = 0.25;
      house.add(rf);
    }

    // Shaded Konkan veranda (balcão) with tiled lean-to roof, structural timber beams & wooden posts on stone pedestals
    const verandaDepth = 1.7;
    const verandaRoofGeo = new THREE.BoxGeometry(width + 0.6, 0.12, verandaDepth + 0.28);
    const verandaRoof = new THREE.Mesh(verandaRoofGeo, roofMat);
    verandaRoof.position.set(0, height * 0.72 + 0.08, depth * 0.5 + verandaDepth * 0.48);
    verandaRoof.rotation.x = 0.22;
    verandaRoof.castShadow = true;
    house.add(verandaRoof);

    const verandaHeaderGeo = new THREE.BoxGeometry(width + 0.2, 0.14, 0.14);
    const verandaHeader = new THREE.Mesh(verandaHeaderGeo, darkWoodMat);
    verandaHeader.position.set(0, height * 0.68 + 0.02, depth * 0.5 + verandaDepth * 0.86);
    house.add(verandaHeader);

    const verandaLedger = new THREE.Mesh(verandaHeaderGeo, darkWoodMat);
    verandaLedger.position.set(0, height * 0.77 + 0.06, depth * 0.5 + 0.06);
    house.add(verandaLedger);

    const verandaDeckGeo = new THREE.BoxGeometry(width + 0.4, 0.55, verandaDepth);
    const verandaDeck = new THREE.Mesh(verandaDeckGeo, plinthMat);
    verandaDeck.position.set(0, 0.04, depth * 0.5 + verandaDepth * 0.5);
    house.add(verandaDeck);

    const pillarGeo = new THREE.CylinderGeometry(0.075, 0.09, height * 0.66, 8);
    const pBaseGeo = new THREE.BoxGeometry(0.24, 0.42, 0.24);
    for (const px of [-width * 0.43, -width * 0.15, width * 0.15, width * 0.43]) {
      const pillar = new THREE.Mesh(pillarGeo, darkWoodMat);
      pillar.position.set(px, height * 0.35 + 0.28, depth * 0.5 + verandaDepth * 0.86);
      pillar.castShadow = true;
      house.add(pillar);
      const pBase = new THREE.Mesh(pBaseGeo, trimWhiteMat);
      pBase.position.set(px, 0.48, depth * 0.5 + verandaDepth * 0.86);
      house.add(pBase);
    }
    disposables.push(verandaHeaderGeo);

    // Recessed framed doorway + carved wooden door + concrete threshold lintel
    const doorFrameGeo = new THREE.BoxGeometry(1.24, 2.18, 0.16);
    const doorFrame = new THREE.Mesh(doorFrameGeo, darkWoodMat);
    doorFrame.position.set(0, 1.38, depth * 0.5 + 0.03);
    house.add(doorFrame);

    // Helper: detailed recessed Konkan window with wooden frame, sill, concrete chajja hood & painted teal shutters
    const addWindow = (wx: number, wy: number, wz: number, rotY: number) => {
      const wg = new THREE.Group();
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.06, 1.24, 0.12), darkWoodMat);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(0.88, 1.06, 0.04), windowGlassMat);
      glass.position.z = 0.05;
      const mullionV = new THREE.Mesh(new THREE.BoxGeometry(0.045, 1.06, 0.08), darkWoodMat);
      mullionV.position.z = 0.06;
      const mullionH = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.045, 0.08), darkWoodMat);
      mullionH.position.z = 0.06;
      const sill = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.09, 0.22), trimWhiteMat);
      sill.position.set(0, -0.64, 0.07);
      const chajja = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.08, 0.36), trimWhiteMat);
      chajja.position.set(0, 0.68, 0.14);
      chajja.rotation.x = 0.14;
      // Open louvered Konkan shutters flanking the window!
      const shutterGeo = new THREE.BoxGeometry(0.36, 1.12, 0.05);
      const shL = new THREE.Mesh(shutterGeo, shutterTealMat);
      shL.position.set(-0.68, 0, 0.07);
      shL.rotation.y = 0.22;
      const shR = new THREE.Mesh(shutterGeo, shutterTealMat);
      shR.position.set(0.68, 0, 0.07);
      shR.rotation.y = -0.22;

      wg.add(frame, glass, mullionV, mullionH, sill, chajja, shL, shR);
      wg.position.set(wx, wy, wz);
      wg.rotation.y = rotY;
      house.add(wg);
    };

    for (const wx of [-width * 0.29, width * 0.29]) {
      addWindow(wx, height * 0.56 + 0.3, depth * 0.5 + 0.03, 0);
      addWindow(wx, height * 0.56 + 0.3, -depth * 0.5 - 0.03, Math.PI);
    }
    // Side windows facing the descending road / sea breeze
    addWindow(width * 0.5 + 0.03, height * 0.56 + 0.3, 0, Math.PI / 2);
    addWindow(-width * 0.5 - 0.03, height * 0.56 + 0.3, 0, -Math.PI / 2);

    // Authentic black Konkan rooftop Sintex water tank on a small rear concrete corner pad
    const tankGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.92, 12);
    const tankMat = new THREE.MeshStandardMaterial({ color: 0x1b1e22, roughness: 0.52 });
    const tank = new THREE.Mesh(tankGeo, tankMat);
    tank.position.set(-width * 0.32, height + 0.72, -depth * 0.32);
    house.add(tank);

    // Grounded soft AO contact shadow under house footprint
    const hShadowGeo = new THREE.PlaneGeometry(width + 3.2, depth + 3.8);
    const hShadow = new THREE.Mesh(hShadowGeo, rectShadowMat);
    hShadow.rotation.x = -Math.PI / 2;
    hShadow.position.set(0, 0.08, 0.5);
    house.add(hShadow);

    house.position.set(hx, baseGround, hz);
    house.rotation.y = yaw;
    group.add(house);
    disposables.push(
      plinthGeo,
      stepGeo,
      bodyGeo,
      corniceGeo,
      roofGeo,
      ridgeGeo,
      rafterGeo,
      verandaRoofGeo,
      verandaDeckGeo,
      pillarGeo,
      pBaseGeo,
      doorFrameGeo,
      tankGeo,
      tankMat,
      hShadowGeo,
    );
  };

  // Curated Konkan coastal homes framing the hillside & village strip
  buildKonkanHouse(12.0, 29.0, 8.2, 7.6, 3.6, -Math.PI * 0.52, plasterOchreMat);
  buildKonkanHouse(-12.5, 26.2, 8.6, 7.2, 3.8, Math.PI * 0.48, plasterBaseMat);
  buildKonkanHouse(18.0, -6.2, 8.0, 5.4, 3.4, Math.PI, plasterTerracottaMat);
  buildKonkanHouse(-32.0, -6.8, 7.4, 5.2, 3.2, Math.PI * 0.96, plasterBaseMat);
  buildKonkanHouse(33.5, -6.0, 7.8, 5.6, 3.5, Math.PI * 1.04, plasterOchreMat);

  // ---------------------------------------------------------------------------
  // 4. LIVED-IN KONKAN ROADSIDE CHAI STALL ("कोकण चहा व स्नॅक्स")
  // ---------------------------------------------------------------------------
  const chaiGroup = new THREE.Group();
  const chaiX = 8.4;
  const chaiZ = 17.8;
  const chaiY = getGroundHeight(chaiX, chaiZ);

  const stallPlinthGeo = new THREE.BoxGeometry(5.3, 1.4, 4.7);
  const stallPlinth = new THREE.Mesh(stallPlinthGeo, plinthMat);
  stallPlinth.position.y = -0.54;
  chaiGroup.add(stallPlinth);

  const stallBodyGeo = new THREE.BoxGeometry(4.4, 2.75, 3.8);
  const stallBody = new THREE.Mesh(stallBodyGeo, plasterBaseMat);
  stallBody.position.y = 1.48;
  stallBody.castShadow = true;
  stallBody.receiveShadow = true;
  chaiGroup.add(stallBody);

  // Recessed open serving window bay with warm interior glow
  const openBayMat = new THREE.MeshStandardMaterial({
    color: 0x3b2d22,
    emissive: 0xffa64d,
    emissiveIntensity: 0.25,
    roughness: 0.88,
  });
  const openBay = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.35, 2.55), openBayMat);
  openBay.position.set(-2.16, 1.65, 0);
  chaiGroup.add(openBay);

  // Overhanging Mangalore-tiled shed roof + slender galvanized steel awning posts
  const stallRoofGeo = new THREE.BoxGeometry(5.8, 0.14, 5.0);
  const stallRoof = new THREE.Mesh(stallRoofGeo, roofMat);
  stallRoof.position.set(-0.45, 3.12, 0);
  stallRoof.rotation.z = 0.13;
  stallRoof.castShadow = true;
  chaiGroup.add(stallRoof);

  const awningPostGeo = new THREE.CylinderGeometry(0.038, 0.042, 2.72, 8);
  for (const pz of [-2.15, 2.15]) {
    const post = new THREE.Mesh(awningPostGeo, metalPoleMat);
    post.position.set(-3.08, 1.42, pz);
    post.castShadow = true;
    chaiGroup.add(post);
  }

  // Timber serving counter + stainless-steel chai boiler kettle + glass snack jar
  const counterGeo = new THREE.BoxGeometry(0.68, 0.96, 2.85);
  const counter = new THREE.Mesh(counterGeo, darkWoodMat);
  counter.position.set(-2.34, 0.62, 0);
  chaiGroup.add(counter);

  const steelKettleMat = new THREE.MeshStandardMaterial({
    color: 0xd0d6dc,
    roughness: 0.22,
    metalness: 0.88,
  });
  const kettle = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.36, 12), steelKettleMat);
  kettle.position.set(-2.36, 1.28, -0.65);
  const glassJar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.28, 10), windowGlassMat);
  glassJar.position.set(-2.34, 1.24, 0.55);
  chaiGroup.add(kettle, glassJar);

  // Bilingual Konkan Chai signboard mounted cleanly under overhanging eave
  const signBoardGeo = new THREE.BoxGeometry(0.08, 0.72, 2.95);
  const signFaceMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.chaiStallSignMap,
    roughness: 0.54,
  });
  const signBoard = new THREE.Mesh(signBoardGeo, signFaceMat);
  signBoard.position.set(-2.72, 2.42, 0);
  chaiGroup.add(signBoard);

  // Customer wooden bench & blue stools positioned cleanly inside apron
  const benchGeo = new THREE.BoxGeometry(0.42, 0.45, 1.45);
  const bench = new THREE.Mesh(benchGeo, darkWoodMat);
  bench.position.set(-2.95, 0.35, 1.15);
  chaiGroup.add(bench);

  const stoolGeo = new THREE.CylinderGeometry(0.18, 0.22, 0.42, 12);
  const stoolMat = new THREE.MeshStandardMaterial({ color: 0x245c9c, roughness: 0.44 });
  const stool1 = new THREE.Mesh(stoolGeo, stoolMat);
  stool1.position.set(-2.85, 0.32, -0.75);
  const stool2 = stool1.clone();
  stool2.position.set(-3.0, 0.32, -1.35);
  chaiGroup.add(stool1, stool2);

  const chaiShadow = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 6.2), rectShadowMat);
  chaiShadow.rotation.x = -Math.PI / 2;
  chaiShadow.position.set(-0.4, 0.08, 0);
  chaiGroup.add(chaiShadow);

  chaiGroup.position.set(chaiX, chaiY, chaiZ);
  group.add(chaiGroup);
  disposables.push(
    stallPlinthGeo,
    stallBodyGeo,
    openBayMat,
    stallRoofGeo,
    awningPostGeo,
    counterGeo,
    steelKettleMat,
    signBoardGeo,
    signFaceMat,
    benchGeo,
    stoolGeo,
    stoolMat,
  );

  // ---------------------------------------------------------------------------
  // 5. UTILITY POLES, OVERHEAD WIRES, STREETLIGHTS, CONVEX MIRROR & ROAD SIGN
  // ---------------------------------------------------------------------------
  const poleGeo = new THREE.CylinderGeometry(0.1, 0.145, 7.6, 10);
  const crossArmGeo = new THREE.BoxGeometry(1.5, 0.08, 0.08);
  const insulatorGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.14, 8);
  const insulatorMat = new THREE.MeshStandardMaterial({ color: 0x6b3526, roughness: 0.28 });
  const lampHeadGeo = new THREE.BoxGeometry(0.55, 0.1, 0.24);
  const lampGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffd9a0,
    emissive: 0xffae4a,
    emissiveIntensity: 0.9,
    roughness: 0.25,
  });
  const wireMat = new THREE.LineBasicMaterial({ color: 0x1b1d21 });

  const roadPolePoints: THREE.Vector3[] = [];
  const poleZCoords = [46, 31, 16];
  for (const pz of poleZCoords) {
    const px = -4.25;
    const py = getRoadHeightAtZ(pz);
    const poleGroup = new THREE.Group();
    const pole = new THREE.Mesh(poleGeo, concretePoleMat);
    pole.position.y = 3.8;
    pole.castShadow = true;
    poleGroup.add(pole);

    const arm = new THREE.Mesh(crossArmGeo, metalPoleMat);
    arm.position.set(0, 7.1, 0);
    poleGroup.add(arm);

    for (const ix of [-0.6, 0, 0.6]) {
      const ins = new THREE.Mesh(insulatorGeo, insulatorMat);
      ins.position.set(ix, 7.22, 0);
      poleGroup.add(ins);
    }

    const lampArm = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.06, 0.06), metalPoleMat);
    lampArm.position.set(0.65, 6.45, 0);
    lampArm.rotation.z = 0.16;
    poleGroup.add(lampArm);

    const lampHead = new THREE.Mesh(lampHeadGeo, lampGlowMat);
    lampHead.position.set(1.3, 6.56, 0);
    poleGroup.add(lampHead);

    poleGroup.position.set(px, py, pz);
    group.add(poleGroup);
    roadPolePoints.push(new THREE.Vector3(px, py + 7.26, pz));
  }

  for (let i = 0; i < roadPolePoints.length - 1; i++) {
    const a = roadPolePoints[i];
    const b = roadPolePoints[i + 1];
    for (const xOff of [-0.6, 0, 0.6]) {
      const pts: THREE.Vector3[] = [];
      for (let s = 0; s <= 12; s++) {
        const t = s / 12;
        const wx = THREE.MathUtils.lerp(a.x, b.x, t) + xOff;
        const wz = THREE.MathUtils.lerp(a.z, b.z, t);
        const sag = Math.sin(t * Math.PI) * 0.42;
        const wy = THREE.MathUtils.lerp(a.y, b.y, t) - sag;
        pts.push(new THREE.Vector3(wx, wy, wz));
      }
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
      group.add(new THREE.Line(lineGeo, wireMat));
      disposables.push(lineGeo);
    }
  }

  // Roadside Indian Convex Traffic Mirror at NH-66 T-junction
  const mirrorGroup = new THREE.Group();
  const mPoleGeo = new THREE.CylinderGeometry(0.045, 0.055, 2.85, 10);
  const mPole = new THREE.Mesh(mPoleGeo, metalPoleMat);
  mPole.position.y = 1.42;
  mirrorGroup.add(mPole);

  const mHoodGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.12, 24);
  mHoodGeo.rotateX(Math.PI / 2);
  const mHoodMat = new THREE.MeshStandardMaterial({ color: 0xd8491c, roughness: 0.42 });
  const mHood = new THREE.Mesh(mHoodGeo, mHoodMat);
  mHood.position.set(0, 2.65, -0.02);
  mirrorGroup.add(mHood);

  const mGlassGeo = new THREE.SphereGeometry(0.42, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.36);
  mGlassGeo.rotateX(Math.PI / 2);
  const mGlassMat = new THREE.MeshStandardMaterial({
    color: 0xdde6ee,
    metalness: 0.96,
    roughness: 0.04,
  });
  const mGlass = new THREE.Mesh(mGlassGeo, mGlassMat);
  mGlass.position.set(0, 2.65, 0.02);
  mirrorGroup.add(mGlass);

  const my = getGroundHeight(4.5, -10.8);
  mirrorGroup.position.set(4.5, my, -10.8);
  mirrorGroup.rotation.y = -0.65;
  group.add(mirrorGroup);

  // Indian Road Warning Sign ("पुढे रेल्वे क्रॉसिंग / RAILWAY CROSSING · SLOW 20 KM/H")
  const roadSignGroup = new THREE.Group();
  const rsPostGeo = new THREE.CylinderGeometry(0.04, 0.045, 2.5, 8);
  const rsPost = new THREE.Mesh(rsPostGeo, metalPoleMat);
  rsPost.position.y = 1.25;
  roadSignGroup.add(rsPost);

  const rsPlateGeo = new THREE.BoxGeometry(0.76, 0.94, 0.03);
  const rsPlateMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.roadWarningSignMap,
    roughness: 0.52,
  });
  const rsPlate = new THREE.Mesh(rsPlateGeo, rsPlateMat);
  rsPlate.position.set(0, 2.25, 0.02);
  roadSignGroup.add(rsPlate);

  const rsZ = 24.5;
  roadSignGroup.position.set(3.95, getRoadHeightAtZ(rsZ), rsZ);
  roadSignGroup.rotation.y = -0.18;
  group.add(roadSignGroup);

  disposables.push(
    poleGeo,
    crossArmGeo,
    insulatorGeo,
    insulatorMat,
    lampHeadGeo,
    lampGlowMat,
    wireMat,
    mPoleGeo,
    mHoodGeo,
    mHoodMat,
    mGlassGeo,
    mGlassMat,
    rsPostGeo,
    rsPlateGeo,
    rsPlateMat,
  );

  const fullBushCount = bushList.length;
  const fullGrassCount = grassList.length;

  return {
    group,
    applyQuality: (quality: QualityLevel) => {
      bushInst.count =
        quality === 'low'
          ? Math.floor(fullBushCount * 0.5)
          : quality === 'medium'
            ? Math.floor(fullBushCount * 0.78)
            : fullBushCount;
      grassInst.count =
        quality === 'low'
          ? Math.floor(fullGrassCount * 0.45)
          : quality === 'medium'
            ? Math.floor(fullGrassCount * 0.75)
            : fullGrassCount;
    },
    update: (elapsedTime: number) => {
      for (let i = 0; i < palmCrownGroups.length; i++) {
        const p = palmCrownGroups[i];
        p.group.rotation.z = Math.sin(elapsedTime * 1.1 + p.phase) * p.amp;
        p.group.rotation.x = Math.cos(elapsedTime * 0.85 + p.phase) * p.amp * 0.7;
      }
    },
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
