import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

export type QualityLevel = 'low' | 'medium' | 'high';

export interface SkyAndLightingRig {
  sunDirection: THREE.Vector3;
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  fillLight: THREE.DirectionalLight;
  sky: Sky;
  sunDisc: THREE.Mesh;
  update: (elapsedTime: number) => void;
  applyQuality: (quality: QualityLevel, isSoftwareGl: boolean) => void;
  dispose: () => void;
}

/**
 * Photographic Konkan coastal late-afternoon / golden-hour lighting rig:
 * - Clean Preetham atmospheric Sky dome calibrated for realistic azure zenith & soft golden horizon
 *   (deliberately avoids any artificial orange color wash)
 * - Subtle high-altitude coastal cumulus/cirrus cloud shader dome catching sunlit golden rims
 * - PMREM image-based environment lighting for accurate Fresnel reflections on steel rails,
 *   WAP-7 clearcoat paint, coach windows, and convex traffic mirror
 * - Crisp pale-gold directional key sunlight paired with cool coastal sky fill so shadows retain
 *   natural blue-grey atmospheric depth
 */
export function createSkyAndLighting(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean,
): SkyAndLightingRig {
  const sky = new Sky();
  sky.scale.setScalar(2200);
  scene.add(sky);

  const skyUniforms = sky.material.uniforms;
  skyUniforms['turbidity'].value = 4.2;
  skyUniforms['rayleigh'].value = 1.85;
  skyUniforms['mieCoefficient'].value = 0.0026;
  skyUniforms['mieDirectionalG'].value = 0.85;

  // Late-afternoon golden-hour sun over the Arabian Sea (-Z, azimuth -158° slightly right of center)
  const elevationDeg = 9.4;
  const azimuthDeg = -158;
  const phi = THREE.MathUtils.degToRad(90 - elevationDeg);
  const theta = THREE.MathUtils.degToRad(azimuthDeg);

  const sunDirection = new THREE.Vector3().setFromSphericalCoords(1, phi, theta).normalize();
  skyUniforms['sunPosition'].value.copy(sunDirection);

  // Subtle volumetric-look procedural coastal cloud dome (soft cumulus wisps over the Arabian Sea)
  const cloudUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: sunDirection.clone() },
  };
  const cloudGeo = new THREE.SphereGeometry(1500, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.52);
  const cloudMat = new THREE.ShaderMaterial({
    uniforms: cloudUniforms,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      varying vec3 vDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.52;
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 5; i++) {
          v += a * noise(p);
          p = rot * p * 2.05 + vec2(3.1, 1.7);
          a *= 0.48;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vDir);
        if (d.y < 0.02) discard;

        // Project onto curved sky plane so clouds flatten perspectivally toward the horizon
        vec2 p = d.xz / (d.y + 0.24) * 1.45;
        vec2 drift = vec2(uTime * 0.0045, uTime * 0.002);
        float c1 = fbm(p + drift);
        float c2 = fbm(p * 2.1 - drift * 1.3 + vec2(c1 * 0.8));
        float density = smoothstep(0.47, 0.78, c1 * 0.72 + c2 * 0.38);

        // Fade clouds smoothly near the horizon and very high zenith
        float horizonFade = smoothstep(0.03, 0.22, d.y);
        float alpha = density * horizonFade * 0.72;
        if (alpha < 0.01) discard;

        // Sun-rim warm silver-gold lighting vs cool blue-slate cloud shadow base
        float sunAlign = max(dot(d, uSunDir), 0.0);
        float silverLining = pow(sunAlign, 6.0) * 0.65 + pow(sunAlign, 2.0) * 0.28;
        vec3 cloudShadow = vec3(0.60, 0.67, 0.76);
        vec3 cloudLit = vec3(0.99, 0.94, 0.86);
        vec3 sunRim = vec3(1.0, 0.83, 0.60);

        float litFactor = clamp((1.0 - c2 * 0.65) + silverLining * 0.5, 0.0, 1.0);
        vec3 col = mix(cloudShadow, cloudLit, litFactor);
        col += sunRim * silverLining * (1.0 - density * 0.45) * 0.45;

        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const cloudDome = new THREE.Mesh(cloudGeo, cloudMat);
  scene.add(cloudDome);

  // Subtle physical solar glare halo (restrained size & soft falloff — zero blown-out white disk)
  const sunDiscCanvas = document.createElement('canvas');
  sunDiscCanvas.width = 256;
  sunDiscCanvas.height = 256;
  const sctx = sunDiscCanvas.getContext('2d')!;
  const sg = sctx.createRadialGradient(128, 128, 2, 128, 128, 124);
  sg.addColorStop(0, 'rgba(255, 246, 224, 0.96)');
  sg.addColorStop(0.12, 'rgba(255, 224, 168, 0.62)');
  sg.addColorStop(0.38, 'rgba(255, 192, 125, 0.16)');
  sg.addColorStop(1, 'rgba(245, 175, 115, 0)');
  sctx.fillStyle = sg;
  sctx.fillRect(0, 0, 256, 256);

  const sunDiscTex = new THREE.CanvasTexture(sunDiscCanvas);
  sunDiscTex.colorSpace = THREE.SRGBColorSpace;
  const sunDiscMat = new THREE.MeshBasicMaterial({
    map: sunDiscTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const sunDiscGeo = new THREE.PlaneGeometry(54, 54);
  const sunDisc = new THREE.Mesh(sunDiscGeo, sunDiscMat);
  sunDisc.position.copy(sunDirection).multiplyScalar(980);
  sunDisc.lookAt(0, 10, 0);
  scene.add(sunDisc);

  // Generate physically based PMREM environment lighting from the sky + ocean/earth bounce
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileEquirectangularShader();
  const envScene = new THREE.Scene();
  const envSky = new Sky();
  envSky.scale.setScalar(200);
  envSky.material.uniforms['turbidity'].value = 4.2;
  envSky.material.uniforms['rayleigh'].value = 1.85;
  envSky.material.uniforms['mieCoefficient'].value = 0.0026;
  envSky.material.uniforms['mieDirectionalG'].value = 0.85;
  envSky.material.uniforms['sunPosition'].value.copy(sunDirection);
  envScene.add(envSky);

  const groundBounce = new THREE.Mesh(
    new THREE.SphereGeometry(180, 16, 12, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
    new THREE.MeshBasicMaterial({ color: 0x3b494e, side: THREE.BackSide }),
  );
  envScene.add(groundBounce);
  const envRT = pmremGenerator.fromScene(envScene, 0.035);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.85;
  envSky.geometry.dispose();
  envSky.material.dispose();
  groundBounce.geometry.dispose();
  (groundBounce.material as THREE.Material).dispose();
  pmremGenerator.dispose();

  // Natural sunlit coastal marine mist (cool-neutral horizon perspective, NOT brown/orange soup)
  scene.fog = new THREE.FogExp2(0xc7d2da, 0.00095);

  // Crisp photographic golden-hour directional sunlight (pale warm gold, natural color fidelity)
  const sunLight = new THREE.DirectionalLight(0xffe1b4, 2.55);
  sunLight.position.copy(sunDirection).multiplyScalar(145);
  sunLight.position.y = Math.max(sunLight.position.y, 26);
  sunLight.target.position.set(0, 4, 8);
  scene.add(sunLight);
  scene.add(sunLight.target);

  sunLight.castShadow = !isSoftwareGl;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 280;
  const shadowExtent = 62;
  sunLight.shadow.camera.left = -shadowExtent;
  sunLight.shadow.camera.right = shadowExtent;
  sunLight.shadow.camera.top = shadowExtent;
  sunLight.shadow.camera.bottom = -shadowExtent;
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.022;

  // Cool coastal azure sky dome bounce paired with natural warm-neutral earth bounce
  const hemiLight = new THREE.HemisphereLight(0x88b8ea, 0x4f493e, 0.92);
  hemiLight.position.set(0, 65, 0);
  scene.add(hemiLight);

  // Soft cool-blue atmospheric skylight fill from inland hemisphere so shadowed sides stay legible & natural
  const fillLight = new THREE.DirectionalLight(0xa8c8eb, 0.56);
  fillLight.position.set(36, 30, 72);
  scene.add(fillLight);

  const applyQuality = (quality: QualityLevel, software: boolean) => {
    if (software) {
      sunLight.castShadow = false;
      return;
    }
    if (quality === 'low') {
      sunLight.castShadow = false;
    } else if (quality === 'medium') {
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.set(1024, 1024);
      sunLight.shadow.map?.dispose();
      sunLight.shadow.map = null;
    } else {
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.set(2048, 2048);
      sunLight.shadow.map?.dispose();
      sunLight.shadow.map = null;
    }
  };

  return {
    sunDirection,
    sunLight,
    hemiLight,
    fillLight,
    sky,
    sunDisc,
    update: (elapsedTime: number) => {
      cloudUniforms.uTime.value = elapsedTime;
    },
    applyQuality,
    dispose: () => {
      sky.geometry.dispose();
      sky.material.dispose();
      cloudGeo.dispose();
      cloudMat.dispose();
      sunDiscGeo.dispose();
      sunDiscMat.dispose();
      sunDiscTex.dispose();
      envRT.dispose();
    },
  };
}
