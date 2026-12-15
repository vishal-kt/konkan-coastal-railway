import * as THREE from 'three';
import {
  WORLD_CONSTANTS,
  clamp,
  getGroundHeight,
  getRoadHeightAtZ,
  getTrackZAtX,
  smoothstep,
  terrainNoise,
} from '../math/worldMath';
import type { ProceduralTexturePack } from '../textures/proceduralTextures';

export interface TerrainAndSeaSystem {
  group: THREE.Group;
  update: (elapsedTime: number) => void;
  dispose: () => void;
}

/**
 * Builds the photorealistic Konkan coastal landscape:
 * 1. Continuous terrain with baked edge/embankment AO, laterite normal micro-relief, and tidal wet-sand gradient
 * 2. Neutral weathered charcoal asphalt descending road & NH-66 with normal + wheel-track roughness maps
 * 3. Authentic Konkan Chira laterite stone masonry retaining walls with concrete coping caps, pilasters & drainage gutters
 * 4. Photorealistic Arabian Sea GLSL shader: 5-wave Gerstner displacement, 3-scale rotated capillary normal synthesis
 *    (zero tiling), deep sapphire-teal water, Schlick Fresnel azure sky reflection, crisp golden sun glitter path,
 *    subsurface emerald wave-crest glow, and multi-band breaking shoreline surf
 * 5. Sculpted laterite foreshore rock outcrops & detailed wooden Konkan fishing boats with ribs & outriggers
 * 6. Craggy stratified Konkan coastal headlands & forested ridges fading naturally through coastal marine mist
 */
export function createTerrainAndSea(
  textures: ProceduralTexturePack,
  sunDirection: THREE.Vector3,
): TerrainAndSeaSystem {
  const group = new THREE.Group();
  group.name = 'KonkanTerrainAndSea';
  const disposables: Array<{ dispose: () => void }> = [];

  // ---------------------------------------------------------------------------
  // 1. ROLLING KONKAN COASTAL TERRAIN (Baked AO + Laterite Normal Micro-Relief)
  // ---------------------------------------------------------------------------
  const terrainW = 380;
  const terrainD = 230;
  const segX = 160;
  const segZ = 112;
  const terrainGeo = new THREE.PlaneGeometry(terrainW, terrainD, segX, segZ);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);

  const cDrySand = new THREE.Color('#c8ae86');
  const cWetSand = new THREE.Color('#6f5b44');
  const cLaterite = new THREE.Color('#8e462d');
  const cLateriteDark = new THREE.Color('#5a2d1e');
  const cGrassWarm = new THREE.Color('#47622c');
  const cGrassDeep = new THREE.Color('#27431f');
  const cEmbankment = new THREE.Color('#5d4e43');
  const tmpColor = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i) + 15; // range [-100, +130]
    const y = getGroundHeight(x, z);
    posAttr.setXYZ(i, x, y, z);

    const yDx = getGroundHeight(x + 1.1, z);
    const yDz = getGroundHeight(x, z + 1.1);
    const slope = Math.hypot(yDx - y, yDz - y) / 1.1;

    const n = terrainNoise(x * 1.35, z * 1.35) * 0.5 + 0.5;
    const nFine = terrainNoise(x * 4.2 + 11.7, z * 4.2 - 7.3) * 0.5 + 0.5;
    const distTrack = Math.abs(z - getTrackZAtX(x));

    if (z < WORLD_CONSTANTS.SEAWALL_Z - 0.35) {
      // Beach foreshore: wet dark swash zone -> warm dry Konkan sand -> rocky laterite toe near seawall
      const wetT = smoothstep(-0.15, 0.95, y);
      tmpColor.copy(cWetSand).lerp(cDrySand, wetT);
      const seawallFootAO = smoothstep(WORLD_CONSTANTS.SEAWALL_Z - 2.6, WORLD_CONSTANTS.SEAWALL_Z - 0.3, z);
      tmpColor.lerp(cLateriteDark, seawallFootAO * 0.42);
      const rockMix = smoothstep(0.28, 0.62, slope) * 0.52;
      tmpColor.lerp(cLaterite, rockMix);
    } else if (distTrack < 6.4) {
      // Railway embankment crushed stone & laterite shoulder
      tmpColor.copy(cEmbankment).lerp(cLaterite, 0.28 + n * 0.28);
      // Crevice AO right at embankment toe
      const toeAO = 1.0 - smoothstep(1.8, 4.2, distTrack) * 0.16;
      tmpColor.multiplyScalar(toeAO);
    } else {
      // Lush Konkan tropical hillside with natural reddish-brown laterite cutting faces
      tmpColor.copy(cGrassDeep).lerp(cGrassWarm, clamp(n * 0.72 + nFine * 0.28, 0, 1));
      const lateriteExposure = clamp(
        smoothstep(0.22, 0.52, slope) * 0.88 +
          (Math.abs(x) < 7.8 && z > 7 ? 0.34 : 0) +
          (n > 0.74 ? 0.2 : 0),
        0,
        0.92,
      );
      tmpColor.lerp(cLaterite, lateriteExposure);

      // Subtle baked ambient occlusion darkening near retaining walls & road shoulders
      if (Math.abs(x) > 3.2 && Math.abs(x) < 6.4 && z > 8 && z < 58) {
        tmpColor.multiplyScalar(0.82);
      }
    }

    // Fine micro-variation breaks up large flat ground areas
    tmpColor.multiplyScalar(0.9 + nFine * 0.18);

    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }

  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.01,
    normalMap: textures.lateriteNormal,
    normalScale: new THREE.Vector2(0.75, 0.75),
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);
  disposables.push(terrainGeo, terrainMat);

  // ---------------------------------------------------------------------------
  // 2. DESCENDING KONKAN COASTAL ASPHALT ROAD (Full PBR Albedo + Normal + Roughness)
  // ---------------------------------------------------------------------------
  const roadLenSegs = 68;
  const roadZStart = -14.5;
  const roadZEnd = 62.0;
  const roadWidth = WORLD_CONSTANTS.ROAD_HALF_WIDTH * 2;
  const roadGeo = new THREE.PlaneGeometry(roadWidth, roadZEnd - roadZStart, 6, roadLenSegs);
  roadGeo.rotateX(-Math.PI / 2);

  const roadPos = roadGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < roadPos.count; i++) {
    const rx = roadPos.getX(i);
    const rz = roadPos.getZ(i) + (roadZStart + roadZEnd) * 0.5;
    const crown = (1 - Math.pow(rx / WORLD_CONSTANTS.ROAD_HALF_WIDTH, 2)) * 0.038;
    const ry = getRoadHeightAtZ(rz) + 0.045 + crown;
    roadPos.setXYZ(i, rx, ry, rz);
  }
  roadGeo.computeVertexNormals();

  const roadMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.asphaltMap,
    normalMap: textures.asphaltNormal,
    normalScale: new THREE.Vector2(0.28, 0.28),
    roughnessMap: textures.asphaltRoughness,
    roughness: 0.9,
    metalness: 0.03,
  });
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);
  disposables.push(roadGeo, roadMat);

  // Concrete & Konkan Chira Laterite Stone Masonry materials
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.concreteMap,
    normalMap: textures.concreteNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: textures.concreteRoughness,
    roughness: 0.92,
    metalness: 0.02,
  });
  const lateriteWallMat = new THREE.MeshStandardMaterial({
    color: 0xe6dcd6,
    map: textures.lateriteWallMap,
    normalMap: textures.lateriteWallNormal,
    normalScale: new THREE.Vector2(0.68, 0.68),
    roughnessMap: textures.lateriteWallRoughness,
    roughness: 0.94,
    metalness: 0.02,
  });
  const drainMat = new THREE.MeshStandardMaterial({
    color: 0x3b3835,
    roughness: 0.95,
  });
  disposables.push(concreteMat, lateriteWallMat, drainMat);

  const buildRoadCurbAndWall = (side: -1 | 1) => {
    const dummy = new THREE.Object3D();

    // Beveled concrete road edge curb + recessed dark storm-drain channel
    const curbSegs = 36;
    const curbGeo = new THREE.BoxGeometry(0.28, 0.22, 1.46);
    const curbInst = new THREE.InstancedMesh(curbGeo, concreteMat, curbSegs);
    const gutterGeo = new THREE.BoxGeometry(0.42, 0.08, 1.46);
    const gutterInst = new THREE.InstancedMesh(gutterGeo, drainMat, curbSegs);

    for (let i = 0; i < curbSegs; i++) {
      const z0 = 7.8 + i * 1.42;
      const z1 = z0 + 1.42;
      const y0 = getRoadHeightAtZ(z0);
      const y1 = getRoadHeightAtZ(z1);
      const slopeAngle = Math.atan2(y1 - y0, z1 - z0);
      const midY = (y0 + y1) * 0.5;
      const midZ = (z0 + z1) * 0.5;

      dummy.position.set(side * (WORLD_CONSTANTS.ROAD_HALF_WIDTH + 0.14), midY + 0.08, midZ);
      dummy.rotation.set(-slopeAngle, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      curbInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(side * (WORLD_CONSTANTS.ROAD_HALF_WIDTH + 0.48), midY + 0.01, midZ);
      dummy.updateMatrix();
      gutterInst.setMatrixAt(i, dummy.matrix);
    }
    curbInst.instanceMatrix.needsUpdate = true;
    curbInst.computeBoundingSphere();
    curbInst.receiveShadow = true;
    curbInst.castShadow = true;
    gutterInst.instanceMatrix.needsUpdate = true;
    gutterInst.computeBoundingSphere();
    gutterInst.receiveShadow = true;
    group.add(curbInst, gutterInst);
    disposables.push(curbGeo, gutterGeo);

    // Authentic Konkan Chira Laterite Stone Retaining Wall + Concrete Coping Cap + Stone Pilasters
    const wallPanels = 16;
    const wallH = side === -1 ? 1.55 : 1.15;
    const wallGeo = new THREE.BoxGeometry(0.52, wallH, 2.86);
    const copingGeo = new THREE.BoxGeometry(0.64, 0.12, 2.9);
    const pilasterGeo = new THREE.BoxGeometry(0.66, wallH + 0.18, 0.44);

    const wallInst = new THREE.InstancedMesh(wallGeo, lateriteWallMat, wallPanels);
    const copingInst = new THREE.InstancedMesh(copingGeo, concreteMat, wallPanels);
    const pilasterInst = new THREE.InstancedMesh(pilasterGeo, lateriteWallMat, Math.ceil(wallPanels / 2) + 1);
    let pIdx = 0;

    for (let i = 0; i < wallPanels; i++) {
      const z0 = 10.4 + i * 2.84;
      const z1 = z0 + 2.84;
      const y0 = getRoadHeightAtZ(z0);
      const y1 = getRoadHeightAtZ(z1);
      const slopeAngle = Math.atan2(y1 - y0, z1 - z0);
      const midY = (y0 + y1) * 0.5;
      const midZ = (z0 + z1) * 0.5;
      const xOffset = side === -1 ? -4.58 : 4.58;
      const wallCenterY = midY + wallH * 0.5 - 0.15;

      dummy.position.set(xOffset, wallCenterY, midZ);
      dummy.rotation.set(-slopeAngle, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      wallInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(xOffset, wallCenterY + wallH * 0.5 + 0.05, midZ);
      dummy.updateMatrix();
      copingInst.setMatrixAt(i, dummy.matrix);

      if (i % 2 === 0 && pIdx < pilasterInst.count) {
        dummy.position.set(xOffset, wallCenterY + 0.04, z0);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        pilasterInst.setMatrixAt(pIdx++, dummy.matrix);
      }
    }
    wallInst.instanceMatrix.needsUpdate = true;
    wallInst.computeBoundingSphere();
    wallInst.castShadow = true;
    wallInst.receiveShadow = true;

    copingInst.instanceMatrix.needsUpdate = true;
    copingInst.computeBoundingSphere();
    copingInst.castShadow = true;
    copingInst.receiveShadow = true;

    pilasterInst.count = pIdx;
    pilasterInst.instanceMatrix.needsUpdate = true;
    pilasterInst.computeBoundingSphere();
    pilasterInst.castShadow = true;
    pilasterInst.receiveShadow = true;

    group.add(wallInst, copingInst, pilasterInst);
    disposables.push(wallGeo, copingGeo, pilasterGeo);
  };
  buildRoadCurbAndWall(-1);
  buildRoadCurbAndWall(1);

  // Indian black-and-white roadside concrete guard bollards with domed caps
  const bollardGeo = new THREE.CylinderGeometry(0.105, 0.125, 0.74, 12);
  const bollardCapGeo = new THREE.SphereGeometry(0.105, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5);
  const bollardWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xe2ddd2,
    normalMap: textures.concreteNormal,
    normalScale: new THREE.Vector2(0.4, 0.4),
    roughness: 0.84,
  });
  const bollardBlackBandGeo = new THREE.CylinderGeometry(0.112, 0.116, 0.2, 12);
  const bollardBlackMat = new THREE.MeshStandardMaterial({ color: 0x1e2024, roughness: 0.78 });
  const bollardZList = [12, 18, 24, 30, 36, 42, 48];
  const bollardWhiteInst = new THREE.InstancedMesh(bollardGeo, bollardWhiteMat, bollardZList.length * 2);
  const bollardCapInst = new THREE.InstancedMesh(bollardCapGeo, bollardWhiteMat, bollardZList.length * 2);
  const bollardBandInst = new THREE.InstancedMesh(bollardBlackBandGeo, bollardBlackMat, bollardZList.length * 2);
  const dummy = new THREE.Object3D();
  let bIdx = 0;
  for (const bz of bollardZList) {
    const by = getRoadHeightAtZ(bz);
    for (const side of [-1, 1] as const) {
      dummy.position.set(side * 3.82, by + 0.36, bz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bollardWhiteInst.setMatrixAt(bIdx, dummy.matrix);
      dummy.position.set(side * 3.82, by + 0.73, bz);
      dummy.updateMatrix();
      bollardCapInst.setMatrixAt(bIdx, dummy.matrix);
      dummy.position.set(side * 3.82, by + 0.5, bz);
      dummy.updateMatrix();
      bollardBandInst.setMatrixAt(bIdx, dummy.matrix);
      bIdx++;
    }
  }
  bollardWhiteInst.instanceMatrix.needsUpdate = true;
  bollardWhiteInst.computeBoundingSphere();
  bollardWhiteInst.castShadow = true;
  bollardCapInst.instanceMatrix.needsUpdate = true;
  bollardCapInst.computeBoundingSphere();
  bollardBandInst.instanceMatrix.needsUpdate = true;
  bollardBandInst.computeBoundingSphere();
  group.add(bollardWhiteInst, bollardCapInst, bollardBandInst);
  disposables.push(bollardGeo, bollardCapGeo, bollardWhiteMat, bollardBlackBandGeo, bollardBlackMat);

  // ---------------------------------------------------------------------------
  // 3. COASTAL NH-66 ROAD & WEATHERED KONKAN SEAWALL PARAPET
  // ---------------------------------------------------------------------------
  const nh66Geo = new THREE.PlaneGeometry(WORLD_CONSTANTS.NH66_HALF_WIDTH * 2, 260, 4, 24);
  nh66Geo.rotateX(-Math.PI / 2);
  nh66Geo.rotateY(Math.PI / 2);
  const nh66Mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.nh66AsphaltMap,
    normalMap: textures.asphaltNormal,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: textures.asphaltRoughness,
    roughness: 0.9,
    metalness: 0.04,
  });
  const nh66Mesh = new THREE.Mesh(nh66Geo, nh66Mat);
  nh66Mesh.position.set(0, WORLD_CONSTANTS.NH66_Y + 0.03, WORLD_CONSTANTS.NH66_Z);
  nh66Mesh.receiveShadow = true;
  group.add(nh66Mesh);
  disposables.push(nh66Geo, nh66Mat);

  // Seawall built with properly proportioned concrete textures (separate coping repeat prevents streaking!)
  const seawallMat = concreteMat.clone();
  seawallMat.map = textures.concreteMap.clone();
  seawallMat.map.repeat.set(36, 1);
  seawallMat.map.needsUpdate = true;
  seawallMat.normalMap = textures.concreteNormal.clone();
  seawallMat.normalMap.repeat.set(36, 1);
  seawallMat.normalMap.needsUpdate = true;

  const copingMat = new THREE.MeshStandardMaterial({
    color: 0x9b958c,
    normalMap: textures.concreteNormal,
    normalScale: new THREE.Vector2(0.32, 0.32),
    roughness: 0.9,
  });
  disposables.push(seawallMat, seawallMat.map, seawallMat.normalMap, copingMat);

  const seawallGeo = new THREE.BoxGeometry(240, 2.0, 0.52);
  const seawallMesh = new THREE.Mesh(seawallGeo, seawallMat);
  seawallMesh.position.set(0, 3.65, WORLD_CONSTANTS.SEAWALL_Z);
  seawallMesh.castShadow = true;
  seawallMesh.receiveShadow = true;
  group.add(seawallMesh);

  const copingGeo = new THREE.BoxGeometry(240, 0.14, 0.68);
  const copingMesh = new THREE.Mesh(copingGeo, copingMat);
  copingMesh.position.set(0, 4.7, WORLD_CONSTANTS.SEAWALL_Z);
  copingMesh.receiveShadow = true;
  group.add(copingMesh);

  // Rhythmic concrete seawall expansion pillars along the promenade
  const swPillarGeo = new THREE.BoxGeometry(0.55, 2.25, 0.76);
  const swPillarCount = 29;
  const swPillarInst = new THREE.InstancedMesh(swPillarGeo, concreteMat, swPillarCount);
  for (let i = 0; i < swPillarCount; i++) {
    dummy.position.set(-112 + i * 8, 3.74, WORLD_CONSTANTS.SEAWALL_Z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    swPillarInst.setMatrixAt(i, dummy.matrix);
  }
  swPillarInst.instanceMatrix.needsUpdate = true;
  swPillarInst.computeBoundingSphere();
  swPillarInst.castShadow = true;
  swPillarInst.receiveShadow = true;
  group.add(swPillarInst);
  disposables.push(seawallGeo, copingGeo, swPillarGeo);

  // ---------------------------------------------------------------------------
  // 4. PHOTOREALISTIC ARABIAN SEA SHADER (Multi-Directional Gerstner Swells,
  //    Non-Repeating Capillary Normals, Deep Teal-Blue Water, Crisp Golden Sun Glitter,
  //    Organic Breaking Shoreline Surf & Rock Foam)
  // ---------------------------------------------------------------------------
  const seaGeo = new THREE.PlaneGeometry(1900, 1100, 140, 110);
  seaGeo.rotateX(-Math.PI / 2);

  const seaUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: sunDirection.clone() },
    uSunColor: { value: new THREE.Color('#ffe0a8') },
    uSkyHorizon: { value: new THREE.Color('#d2dce2') },
    uSkySunHorizon: { value: new THREE.Color('#f4d2a6') },
    uSkyZenith: { value: new THREE.Color('#275a94') },
    uDeepWater: { value: new THREE.Color('#062538') },
    uMidWater: { value: new THREE.Color('#0b4259') },
    uShallowWater: { value: new THREE.Color('#196970') },
    uFoamColor: { value: new THREE.Color('#f4f1ea') },
    uFogColor: { value: new THREE.Color('#c7d2da') },
    uFogDensity: { value: 0.00095 },
    uShoreZ: { value: -29.2 },
  };

  const seaMat = new THREE.ShaderMaterial({
    uniforms: seaUniforms,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying vec3 vMacroNormal;
      varying float vCrest;

      // Directional Gerstner coastal swell helper
      vec3 gerstnerWave(vec2 pos, vec2 dir, float steepness, float wavelength, float speed, out vec3 tangent, out vec3 binormal) {
        float k = 6.2831853 / wavelength;
        float f = k * (dot(dir, pos) - speed * uTime);
        float a = steepness / k;
        float cf = cos(f);
        float sf = sin(f);
        tangent = vec3(
          -dir.x * dir.x * steepness * sf,
          dir.x * steepness * cf,
          -dir.x * dir.y * steepness * sf
        );
        binormal = vec3(
          -dir.x * dir.y * steepness * sf,
          dir.y * steepness * cf,
          -dir.y * dir.y * steepness * sf
        );
        return vec3(dir.x * a * cf, a * sf, dir.y * a * cf);
      }

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vec2 p = worldPos.xz;
        // Strict ascending smoothstep bounds (edge0 < edge1) eliminates mid-ocean seam!
        float shoreAtten = 0.28 + 0.72 * (1.0 - smoothstep(-85.0, -24.0, p.y));

        vec3 t1, b1, t2, b2, t3, b3, t4, b4;
        vec3 d = vec3(0.0);
        // 4 primary non-commensurate ocean swells rolling toward the Konkan coast (+Z)
        d += gerstnerWave(p, normalize(vec2(0.18, 0.98)), 0.12 * shoreAtten, 34.0, 4.2, t1, b1);
        d += gerstnerWave(p, normalize(vec2(-0.34, 0.94)), 0.09 * shoreAtten, 21.5, 3.4, t2, b2);
        d += gerstnerWave(p, normalize(vec2(0.58, 0.81)), 0.07 * shoreAtten, 13.8, 2.7, t3, b3);
        d += gerstnerWave(p, normalize(vec2(-0.72, 0.69)), 0.05 * shoreAtten, 8.9, 2.1, t4, b4);

        vec3 T = vec3(1.0, 0.0, 0.0) + t1 + t2 + t3 + t4;
        vec3 B = vec3(0.0, 0.0, 1.0) + b1 + b2 + b3 + b4;
        vMacroNormal = normalize(cross(B, T));
        vCrest = clamp(d.y * 1.45, -1.0, 1.0);

        worldPos.xyz += d;
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyHorizon;
      uniform vec3 uSkySunHorizon;
      uniform vec3 uSkyZenith;
      uniform vec3 uDeepWater;
      uniform vec3 uMidWater;
      uniform vec3 uShallowWater;
      uniform vec3 uFoamColor;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uShoreZ;

      varying vec3 vWorldPos;
      varying vec3 vMacroNormal;
      varying float vCrest;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      // Rotated FBM eliminates directional grid artifacts or tiling
      float waterFbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = rot * p * 2.07 + vec2(2.7, 8.3);
          a *= 0.48;
        }
        return v;
      }

      void main() {
        vec2 p = vWorldPos.xz;
        vec3 viewVec = cameraPosition - vWorldPos;
        float dist = length(viewVec);
        vec3 V = viewVec / max(dist, 0.001);

        // 3 non-commensurate animated wave octaves for photographic water surface normals
        vec2 uvA = p * 0.11 + vec2(0.05 * uTime, -0.22 * uTime);
        vec2 uvB = (mat2(0.86, 0.51, -0.51, 0.86) * p) * 0.29 + vec2(-0.14 * uTime, -0.31 * uTime);
        vec2 uvC = (mat2(0.55, -0.83, 0.83, 0.55) * p) * 0.68 + vec2(0.24 * uTime, -0.44 * uTime);

        float hA = waterFbm(uvA);
        float hB = waterFbm(uvB);
        float hC = noise(uvC);

        float eps = 0.30;
        float nx =
          (waterFbm(uvA + vec2(eps * 0.11, 0.0)) - hA) * 1.15 +
          (waterFbm(uvB + vec2(eps * 0.29, 0.0)) - hB) * 0.78 +
          (noise(uvC + vec2(eps * 0.68, 0.0)) - hC) * 0.36;
        float nz =
          (waterFbm(uvA + vec2(0.0, eps * 0.11)) - hA) * 1.15 +
          (waterFbm(uvB + vec2(0.0, eps * 0.29)) - hB) * 0.78 +
          (noise(uvC + vec2(0.0, eps * 0.68)) - hC) * 0.36;

        // Smooth distance anti-aliasing on micro-capillary ripples (eliminates horizon Moire)
        float detailFade = 1.0 - smoothstep(60.0, 340.0, dist);
        float rippleStrength = mix(0.24, 0.88, detailFade);
        vec3 detailN = normalize(vec3(-nx * rippleStrength, 1.0, -nz * rippleStrength));
        vec3 N = normalize(mix(vMacroNormal, detailN, 0.76));

        // Physically calibrated Schlick Fresnel (water F0 ~ 0.02)
        float ndotv = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = 0.02 + 0.98 * pow(1.0 - ndotv, 4.6);

        // Sky reflection: crisp coastal blue zenith -> clean silver-blue horizon + subtle golden warmth near sun azimuth
        vec3 R = reflect(-V, N);
        float sunAzimuthAlign = pow(clamp(dot(normalize(vec3(R.x, 0.0, R.z)), normalize(vec3(uSunDir.x, 0.0, uSunDir.z))), 0.0, 1.0), 4.0);
        vec3 horizonRefl = mix(uSkyHorizon, uSkySunHorizon, sunAzimuthAlign * 0.78);
        float skyElev = clamp(R.y * 1.85 + 0.04, 0.0, 1.0);
        vec3 skyRefl = mix(horizonRefl, uSkyZenith, pow(skyElev, 0.58));

        // Arabian Sea water body color: deep sapphire offshore -> rich teal mid -> translucent turquoise shallows
        float midMask = smoothstep(-160.0, -55.0, vWorldPos.z);
        float shallowMask = smoothstep(-62.0, uShoreZ, vWorldPos.z);
        vec3 waterBase = mix(uDeepWater, uMidWater, midMask);
        waterBase = mix(waterBase, uShallowWater, shallowMask * 0.85);

        // Subsurface turquoise-emerald glow inside sunlit wave crests
        float sss = pow(clamp(dot(V, -uSunDir + N * 0.52), 0.0, 1.0), 3.2) * (0.28 + shallowMask * 0.72 + max(vCrest, 0.0) * 0.45);
        waterBase += vec3(0.05, 0.24, 0.24) * sss;

        // Combine water refraction with sky Fresnel reflection (preserves deep rich ocean blue!)
        vec3 col = mix(waterBase, skyRefl, clamp(fresnel * 0.82, 0.06, 0.88));

        // Dual-lobe crisp solar sun-glitter path on wave facets
        vec3 H = normalize(uSunDir + V);
        float ndoth = max(dot(N, H), 0.0);
        float warmPath = pow(ndoth, 46.0) * 0.34;
        float crispGlint = pow(ndoth, 340.0) * 3.1;
        col += uSunColor * (warmPath + crispGlint);

        // Multi-band breaking shoreline waves + lacy organic surf foam
        float distShore = vWorldPos.z - uShoreZ;
        float shoreZone = smoothstep(-18.0, 1.5, distShore);
        float breaker1 = sin(vWorldPos.z * 0.92 - uTime * 2.25 + hA * 5.2);
        float breaker2 = sin(vWorldPos.z * 1.75 - uTime * 3.1 + hB * 4.4);
        float surfCrest = smoothstep(0.42, 0.86, breaker1 * 0.62 + breaker2 * 0.38 + hB * 0.55) * shoreZone;
        float lacySwash = smoothstep(-2.6, 0.9, distShore + hA * 2.2 + (hB - 0.5) * 1.4);
        // Subtle distant whitecaps on steeper swells
        float whitecap = smoothstep(0.56, 0.92, vCrest * 0.8 + hB * 0.65) * (1.0 - shoreZone) * 0.28;
        float foam = clamp(surfCrest * 0.78 + lacySwash * 0.92 + whitecap, 0.0, 0.94);

        // Foam subtly picks up warm late-afternoon sunlight on crests
        vec3 foamLit = uFoamColor * mix(vec3(0.92, 0.94, 0.96), vec3(1.0, 0.95, 0.88), 0.5 + 0.5 * max(dot(N, uSunDir), 0.0));
        col = mix(col, foamLit, foam);

        // Natural coastal marine-mist atmospheric blending into the horizon
        float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 0.94));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const seaMesh = new THREE.Mesh(seaGeo, seaMat);
  seaMesh.position.set(0, WORLD_CONSTANTS.SEA_LEVEL, -572);
  group.add(seaMesh);
  disposables.push(seaGeo, seaMat);

  // ---------------------------------------------------------------------------
  // 5. SCULPTED LATERITE SHORELINE BOULDERS & TRADITIONAL KONKAN FISHING BOATS
  // ---------------------------------------------------------------------------
  const rockGeo = new THREE.IcosahedronGeometry(1.0, 3);
  const rockPos = rockGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < rockPos.count; i++) {
    const vx = rockPos.getX(i);
    const vy = rockPos.getY(i);
    const vz = rockPos.getZ(i);
    // Natural water-worn Konkan laterite coastal boulders
    const crag =
      0.86 +
      0.16 * Math.sin(vx * 3.1 + vy * 2.4 + vz * 3.6) +
      0.08 * Math.cos(vy * 6.4 + vx * 4.8) +
      0.04 * Math.sin(vz * 8.2);
    rockPos.setXYZ(i, vx * crag, vy * crag * 0.56, vz * crag);
  }
  rockGeo.computeVertexNormals();

  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x6f4738,
    map: textures.lateriteMap,
    normalMap: textures.lateriteNormal,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughness: 0.86,
    metalness: 0.05,
  });

  const rockCoords: Array<[number, number, number, number]> = [
    [-28, -23.5, 2.3, 0.3],
    [-25, -26.8, 1.6, 1.1],
    [-21, -24.5, 1.4, 2.0],
    [-16, -27.5, 1.2, 0.7],
    [14, -25.8, 1.9, 1.4],
    [19, -23.4, 2.5, 2.6],
    [24, -27.2, 1.7, 0.2],
    [32, -25.0, 2.8, 1.9],
    [-38, -26.0, 3.1, 0.9],
    [-46, -24.5, 2.6, 2.2],
    [42, -24.0, 3.0, 1.2],
    [-9, -29.2, 1.1, 0.5],
    [6, -28.8, 1.3, 1.7],
  ];
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCoords.length);
  const rockColor = new THREE.Color();
  rockCoords.forEach(([rx, rz, rs, rot], idx) => {
    const ry = getGroundHeight(rx, rz);
    dummy.position.set(rx, ry + rs * 0.16, rz);
    dummy.rotation.set(0.08 * Math.sin(rot), rot, 0.06 * Math.cos(rot));
    dummy.scale.set(rs * 1.28, rs * 0.78, rs);
    dummy.updateMatrix();
    rockInst.setMatrixAt(idx, dummy.matrix);
    rockColor.setHSL(0.042 + (idx % 3) * 0.007, 0.3, 0.28 + (idx % 4) * 0.04);
    rockInst.setColorAt(idx, rockColor);
  });
  rockInst.instanceMatrix.needsUpdate = true;
  if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
  rockInst.computeBoundingSphere();
  rockInst.castShadow = true;
  rockInst.receiveShadow = true;
  group.add(rockInst);
  disposables.push(rockGeo, rockMat);

  // Traditional Konkan wooden outrigger fishing boats (Hodi) resting on beach sand
  const buildFishingBoat = (bx: number, bz: number, yaw: number, stripeHex: number) => {
    const boat = new THREE.Group();
    const hullMat = new THREE.MeshStandardMaterial({
      color: 0x35495e,
      normalMap: textures.plasterNormal,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.7,
    });
    const trimMat = new THREE.MeshStandardMaterial({ color: stripeHex, roughness: 0.62 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x73543a, roughness: 0.85 });
    const shadowMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadowMap,
      transparent: true,
      depthWrite: false,
      opacity: 0.5,
    });

    const hullShape = new THREE.Shape();
    hullShape.moveTo(-2.6, 0);
    hullShape.quadraticCurveTo(-1.3, 0.82, 0, 0.88);
    hullShape.quadraticCurveTo(1.3, 0.82, 2.7, 0);
    hullShape.quadraticCurveTo(1.3, -0.82, 0, -0.88);
    hullShape.quadraticCurveTo(-1.3, -0.82, -2.6, 0);

    const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
      depth: 0.58,
      bevelEnabled: true,
      bevelThickness: 0.09,
      bevelSize: 0.07,
      bevelSegments: 3,
    });
    hullGeo.rotateX(Math.PI / 2);
    const hull = new THREE.Mesh(hullGeo, hullMat);
    hull.position.y = 0.58;
    hull.castShadow = true;
    boat.add(hull);

    // Painted gunwale stripe & wooden cross-thwarts
    const trimGeo = new THREE.BoxGeometry(3.85, 0.14, 1.54);
    const trim = new THREE.Mesh(trimGeo, trimMat);
    trim.position.y = 0.6;
    boat.add(trim);

    const seatGeo = new THREE.BoxGeometry(0.28, 0.06, 1.4);
    for (const sx of [-1.25, -0.1, 1.1]) {
      const seat = new THREE.Mesh(seatGeo, woodMat);
      seat.position.set(sx, 0.56, 0);
      boat.add(seat);
    }

    // Authentic Konkan bamboo outrigger float + twin cross-booms
    const boomGeo = new THREE.CylinderGeometry(0.035, 0.035, 1.9, 6);
    boomGeo.rotateX(Math.PI / 2);
    for (const sx of [-0.7, 0.7]) {
      const boom = new THREE.Mesh(boomGeo, woodMat);
      boom.position.set(sx, 0.55, 1.45);
      boat.add(boom);
    }
    const floatGeo = new THREE.CylinderGeometry(0.075, 0.075, 3.2, 8);
    floatGeo.rotateZ(Math.PI / 2);
    const outrigger = new THREE.Mesh(floatGeo, woodMat);
    outrigger.position.set(0, 0.22, 2.35);
    boat.add(outrigger);

    // Rolled terracotta fishing net
    const netGeo = new THREE.SphereGeometry(0.34, 12, 10);
    const netMat = new THREE.MeshStandardMaterial({ color: 0xb46430, roughness: 0.94 });
    const net = new THREE.Mesh(netGeo, netMat);
    net.scale.set(1.35, 0.55, 0.95);
    net.position.set(1.3, 0.66, 0.08);
    boat.add(net);

    // Grounded contact shadow beneath hull
    const cs = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 2.6), shadowMat);
    cs.rotation.x = -Math.PI / 2;
    cs.position.y = 0.04;
    boat.add(cs);

    const by = getGroundHeight(bx, bz);
    boat.position.set(bx, by - 0.05, bz);
    boat.rotation.set(0.08, yaw, -0.05);
    group.add(boat);
    disposables.push(hullGeo, trimGeo, seatGeo, boomGeo, floatGeo, netGeo, hullMat, trimMat, woodMat, netMat, shadowMat);
  };
  buildFishingBoat(-11.5, -24.2, 0.42, 0xd8a33a);
  buildFishingBoat(25.5, -24.2, -0.58, 0xc74434);

  // ---------------------------------------------------------------------------
  // 6. CRAGGY STRATIFIED KONKAN COASTAL HEADLANDS & FORESTED RIDGES + LIGHTHOUSE
  // ---------------------------------------------------------------------------
  const buildHeadland = (
    cx: number,
    cz: number,
    radiusX: number,
    radiusZ: number,
    peakHeight: number,
    seed: number,
  ) => {
    const geo = new THREE.PlaneGeometry(radiusX * 2, radiusZ * 2, 72, 36);
    geo.rotateX(-Math.PI / 2);
    const pa = geo.attributes.position as THREE.BufferAttribute;
    const hColors = new Float32Array(pa.count * 3);
    const cCliff = new THREE.Color('#5a4337');
    const cForestDark = new THREE.Color('#283c2b');
    const cForestMid = new THREE.Color('#3b5134');
    const cShore = new THREE.Color('#7a6c58');
    const hc = new THREE.Color();

    for (let i = 0; i < pa.count; i++) {
      const lx = pa.getX(i);
      const lz = pa.getZ(i);
      const nx = lx / radiusX;
      const nz = lz / radiusZ;
      const radial = Math.sqrt(nx * nx + nz * nz);
      // Terraced Sahyadri-to-Konkan headland profile with broad coastal tableland & sea cliffs
      const plateau = smoothstep(1.0, 0.24, radial);
      const ridge =
        0.78 +
        0.14 * Math.sin(nx * 3.1 + seed) * Math.cos(nz * 2.1 - seed) +
        0.1 * Math.cos(nx * 7.8 + nz * 4.9 + seed * 1.7) +
        0.05 * Math.sin(nx * 15.5 - nz * 10.2 + seed);
      const terrace = Math.floor(plateau * 3.2) * 0.035;
      const h = (plateau + terrace) * peakHeight * ridge - 1.8;
      pa.setY(i, h);

      // Stratified cliff rock at base -> lush coastal forest canopy along upper ridge
      const canopy = smoothstep(2.6, peakHeight * 0.52, h);
      const detail = 0.5 + 0.5 * Math.sin(nx * 24.0 + nz * 19.0 + seed);
      if (h < 2.2) {
        hc.copy(cShore).lerp(cCliff, smoothstep(-0.5, 2.2, h));
      } else {
        hc.copy(cCliff).lerp(cForestDark, canopy);
        hc.lerp(cForestMid, detail * canopy * 0.52);
      }
      hColors[i * 3] = hc.r;
      hColors[i * 3 + 1] = hc.g;
      hColors[i * 3 + 2] = hc.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(hColors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      normalMap: textures.lateriteNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.96,
      metalness: 0.0,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cx, 0, cz);
    group.add(mesh);
    disposables.push(geo, mat);
  };

  // Multi-layered Konkan coastal headlands creating genuine atmospheric depth
  buildHeadland(-235, -255, 215, 96, 26, 1.2);
  buildHeadland(-375, -390, 275, 128, 36, 5.4);
  buildHeadland(155, -335, 138, 58, 17, 2.8);
  buildHeadland(335, -310, 225, 114, 29, 4.1);

  // Classic Konkan white-and-black banded coastal lighthouse with lantern gallery on offshore headland
  const lhGroup = new THREE.Group();
  const lhWhiteMat = new THREE.MeshStandardMaterial({ color: 0xebe6dc, roughness: 0.72 });
  const lhBlackMat = new THREE.MeshStandardMaterial({ color: 0x24282e, roughness: 0.72 });
  const lhTower1 = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.58, 6.2, 14), lhWhiteMat);
  lhTower1.position.y = 3.1;
  const lhBand = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.15, 3.2, 14), lhBlackMat);
  lhBand.position.y = 7.8;
  const lhTop = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.0, 3.0, 14), lhWhiteMat);
  lhTop.position.y = 10.9;
  const lhGallery = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 1.25, 0.45, 14), lhBlackMat);
  lhGallery.position.y = 12.55;
  const lhLamp = new THREE.Mesh(
    new THREE.CylinderGeometry(0.75, 0.75, 1.35, 12),
    new THREE.MeshBasicMaterial({ color: 0xfff0c4 }),
  );
  lhLamp.position.y = 13.4;
  const lhDome = new THREE.Mesh(new THREE.ConeGeometry(1.05, 1.0, 12), lhBlackMat);
  lhDome.position.y = 14.55;
  lhGroup.add(lhTower1, lhBand, lhTop, lhGallery, lhLamp, lhDome);
  lhGroup.position.set(136, 12.2, -328);
  group.add(lhGroup);
  disposables.push(lhWhiteMat, lhBlackMat);

  return {
    group,
    update: (elapsedTime: number) => {
      seaUniforms.uTime.value = elapsedTime;
    },
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
