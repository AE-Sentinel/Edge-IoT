import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mixRaw, SEA_RAW, SKY_RAW } from "../daylight";
import type { TwinLayout } from "../layout";

/* Harbour water without a reflection pass: swell in the vertex shader, two scrolling tiles of one
 * generated wave normal map, Schlick Fresnel against the scene sky (same gradient and CC0 photo as
 * PortScene SkyDome), a skyline term so low landward reflections show the dark city instead of sky,
 * sun glint scaled by the day factor, and foam along the quay wall and around berthed hulls.
 * Output stays raw (no tone mapping), like the sky dome, so the SEA_RAW / SKY_RAW palette holds. */

const MAX_HULLS = 32; // berthed + Port-MIS context ships; extras get no foam
const SKY_URL = `${import.meta.env.BASE_URL}twin/env/sky_4k.jpg`;
// direction to the Sun sprite in PortScene (1300, 2400, 1400)
const SUN_DIR = new THREE.Vector3(1300, 2400, 1400).normalize();

const SEA_VERT = /* glsl */ `
uniform float uTime;
varying vec3 vWorld;
varying float vWave;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  // swell in world xz so a wider plane keeps the same pattern
  float x = wp.x, y = -wp.z;
  float w = sin(x * 0.020 + uTime * 0.9);
  w += sin(y * 0.028 - uTime * 0.7) * 0.8;
  w += sin((x + y) * 0.011 + uTime * 0.5) * 1.2;
  w += sin((x * 0.5 - y) * 0.03 + uTime * 1.3) * 0.4;
  vWave = w * 0.5;
  wp.y += vWave * 0.9;
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const SEA_FRAG = /* glsl */ `
#define MAX_HULLS ${MAX_HULLS}
uniform float uTime;
uniform vec3 uDeep;
uniform vec3 uCrest;
uniform vec3 uFade;
uniform vec3 uHorizon;
uniform vec3 uZenith;
uniform float uGlow;
uniform sampler2D uSky;
uniform float uPhoto;
uniform vec3 uLand;
uniform vec3 uLamp;
uniform vec3 uFoam;
uniform vec3 uSunDir;
uniform float uGlint;
uniform sampler2D uWaves;
uniform vec4 uHulls[MAX_HULLS];
uniform int uHullCount;
uniform float uHullZMax;
uniform vec2 uQuayX;
varying vec3 vWorld;
varying float vWave;

// SkyDome colour for direction d (upper hemisphere)
vec3 skyColor(vec3 d) {
  float h = d.y;
  vec3 col = mix(uHorizon, uZenith, smoothstep(0.0, 0.45, h));
  if (uPhoto > 0.0) {
    vec2 uv = vec2((atan(d.z, d.x) - 0.257) * 0.15915494 + 0.5, asin(clamp(h, -1.0, 1.0)) * 0.31830989 + 0.5);
    // fixed LOD: no derivative seam at the atan wrap, and wave-roughened reflections are blurry anyway
    vec3 photo = textureLod(uSky, uv, 1.0).rgb;
    col = mix(col, mix(uHorizon, photo, smoothstep(0.0, 0.12, h)), uPhoto);
  }
  col += vec3(0.10, 0.06, 0.025) * (1.0 - smoothstep(0.0, 0.14, h)) * smoothstep(0.0, 0.5, -d.z) * uGlow;
  return col;
}

// waterline half-breadth / half-beam of the ship GLBs (hullShape.ts hullWidth at y = 0), u = dx / half-length
float waterline(float u) {
  if (u > 0.3) {
    float s = (u - 0.3) / 0.652;
    return max(1.0 - s * s, 0.0);
  }
  return 1.0 - 0.47 * (1.0 - smoothstep(-0.96, -0.6, u));
}

// approximate distance (m) outside a hull's waterline; bow at +x, stem at 0.952, transom at -0.98 half-lengths
float hullDist(vec2 p, vec4 hull) {
  vec2 d = p - hull.xy;
  float side = abs(d.y) - hull.w * waterline(clamp(d.x / hull.z, -1.0, 1.0));
  return max(side, max(d.x - 0.952 * hull.z, -0.98 * hull.z - d.x));
}

void main() {
  vec2 p = vWorld.xz;
  vec3 toCam = cameraPosition - vWorld;
  float dist = length(toCam);
  vec3 V = toCam / dist;

  // two tiles of the wave map: 61 m swell-chop and 17 m ripples rotated 37 deg, scrolling apart
  mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
  vec4 a = texture2D(uWaves, p / 61.0 + uTime * vec2(0.011, 0.004));
  vec4 b = texture2D(uWaves, (rot * p) / 17.0 + uTime * vec2(-0.02, 0.031));
  vec3 na = a.xyz * 2.0 - 1.0;
  vec3 nb = b.xyz * 2.0 - 1.0;
  vec2 slope = na.xy / max(na.z, 0.2) * 0.24 + (nb.xy / max(nb.z, 0.2) * rot) * 0.16;
  slope *= mix(1.0, 0.45, smoothstep(150.0, 2200.0, dist)); // calmer far field, fewer sparkle artefacts
  slope *= mix(0.55, 1.35, texture2D(uWaves, p / 530.0 + uTime * 0.002).w); // gust patches hide the tile repeat
  vec3 N = normalize(vec3(slope.x, 1.0, slope.y));

  vec3 col = mix(uDeep, uCrest, smoothstep(-1.6, 1.8, vWave));

  // Fresnel sky reflection (Schlick, F0 = 0.02)
  float F = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  vec3 R = reflect(-V, N);
  R.y = abs(R.y);
  // height of the reflected ray 400 m past the quay line: below ~50 m it meets cranes, city and hills
  float reach = R.y * (max(vWorld.z, 0.0) / max(-R.z, 1e-3) + 400.0 / max(length(R.xz), 1e-3));
  float land = smoothstep(0.0, 0.1, -R.z) * (1.0 - smoothstep(30.0, 80.0, reach));
  vec3 refl = mix(skyColor(R), uLand, land);
  col = mix(col, refl, F);

  // sun glint: sharp sparkle + broad sheen, zero at night through uGlint
  vec3 Hs = normalize(uSunDir + V);
  float nh = max(dot(N, Hs), 0.0);
  float fs = 0.02 + 0.98 * pow(1.0 - max(dot(Hs, V), 0.0), 5.0);
  col += vec3(1.0, 0.95, 0.85) * uGlint * fs * (pow(nh, 1200.0) * 60.0 + pow(nh, 90.0) * 4.0);

  // yard lighting on the water along the quay (uLamp is black by day)
  float wz = max(vWorld.z, 0.0);
  float onQuay = smoothstep(uQuayX.x - 60.0, uQuayX.x, vWorld.x) * (1.0 - smoothstep(uQuayX.y, uQuayX.y + 60.0, vWorld.x));
  col += uLamp * exp(-wz / 45.0) * onQuay * (0.3 + a.w * b.w * 1.6);

  // foam: lapping band at the quay wall (z = 0) and a ring at each hull waterline, broken up by wave height
  float c = texture2D(uWaves, p / 4.3 + uTime * vec2(0.05, -0.03)).w;
  float shore = 1.0 - smoothstep(0.0, 4.0 + 1.5 * sin(uTime * 0.8 + vWorld.x * 0.05), wz);
  float hull = 0.0;
  if (vWorld.z < uHullZMax) {
    for (int i = 0; i < MAX_HULLS; i++) {
      if (i >= uHullCount) break;
      hull = max(hull, 1.0 - smoothstep(-0.5, 4.0, hullDist(p, uHulls[i])));
    }
  }
  // dense within ~1.5 m of the wall / waterline, patchy out to ~3 m, with a fine lace of holes
  float prox = max(shore, hull);
  float lace = texture2D(uWaves, (rot * p) / 1.9 - uTime * vec2(0.02, 0.04)).w;
  float foam = smoothstep(0.25, 0.8, prox * (0.4 + 0.5 * c + 0.3 * a.w)) * smoothstep(0.3, 0.7, lace + 0.25 * prox);
  col = mix(col, uFoam, foam * 0.85);

  // faint survey grid, the "digital twin" read (80 m cells)
  vec2 g = abs(fract(p / 80.0) - 0.5);
  col += vec3(0.05, 0.14, 0.18) * smoothstep(0.482, 0.5, max(g.x, g.y)) * 0.1;

  col = mix(col, uFade, smoothstep(600.0, 3200.0, dist));
  gl_FragColor = vec4(col, 1.0);
}`;

/** Tileable wave map: rgb = normal (slope RMS 0.5), a = height 0..1. Integer wave numbers make the tile seamless. */
function waveTexture(): THREE.DataTexture {
  const N = 256;
  let s = 7;
  const r = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const waves = Array.from({ length: 40 }, () => {
    const k = 2 + r() * 26;
    const a = (r() - 0.5) * 2.8; // within ±80 deg of the wind (+x)
    const kx = Math.round(Math.cos(a) * k);
    const ky = Math.round(Math.sin(a) * k);
    return { kx, ky, amp: Math.max(1, Math.hypot(kx, ky)) ** -1.6, ph: r() * Math.PI * 2 };
  }).filter((w) => w.kx || w.ky);
  const h = new Float32Array(N * N);
  const gx = new Float32Array(N * N);
  const gy = new Float32Array(N * N);
  const [cx, sx, cy, sy] = [0, 0, 0, 0].map(() => new Float32Array(N));
  for (const w of waves) {
    // per-axis cos/sin tables + angle addition: ~8 ms instead of ~65 ms of per-texel trig
    for (let j = 0; j < N; j++) {
      const ax = (2 * Math.PI * w.kx * j) / N + w.ph;
      const ay = (2 * Math.PI * w.ky * j) / N;
      [cx[j], sx[j], cy[j], sy[j]] = [Math.cos(ax), Math.sin(ax), Math.cos(ay), Math.sin(ay)];
    }
    for (let y = 0, i = 0; y < N; y++)
      for (let x = 0; x < N; x++, i++) {
        const c = w.amp * (cx[x] * cy[y] - sx[x] * sy[y]);
        h[i] += w.amp * (sx[x] * cy[y] + cx[x] * sy[y]);
        gx[i] += c * w.kx;
        gy[i] += c * w.ky;
      }
  }
  let lo = Infinity;
  let hi = -Infinity;
  let sum = 0;
  for (let i = 0; i < N * N; i++) {
    lo = Math.min(lo, h[i]);
    hi = Math.max(hi, h[i]);
    sum += gx[i] * gx[i] + gy[i] * gy[i];
  }
  const k = 0.5 / Math.sqrt(sum / (N * N));
  const data = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    const nx = -gx[i] * k;
    const ny = -gy[i] * k;
    const len = Math.hypot(nx, ny, 1);
    data.set([((nx / len) * 0.5 + 0.5) * 255, ((ny / len) * 0.5 + 0.5) * 255, ((1 / len) * 0.5 + 0.5) * 255, ((h[i] - lo) / (hi - lo)) * 255], i * 4);
  }
  const t = new THREE.DataTexture(data, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** 512 × 256 copy of the sky photo with mipmaps for reflections (the dome's 4K copy has none). */
function useSmallSky(): THREE.Texture | null {
  const [tex, setTex] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    let t: THREE.Texture | null = null;
    const img = new Image();
    img.crossOrigin = "anonymous"; // as three's loaders do; an untainted canvas is required for the upload
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = 512;
      c.height = 256;
      const g = c.getContext("2d")!;
      g.imageSmoothingQuality = "high";
      g.drawImage(img, 0, 0, c.width, c.height);
      t = new THREE.CanvasTexture(c);
      t.wrapS = THREE.RepeatWrapping;
      setTex(t);
    };
    img.src = SKY_URL;
    return () => {
      img.onload = null;
      t?.dispose();
    };
  }, []);
  return tex;
}

export function SeaSurface({
  day,
  layout,
}: {
  day: number;
  layout: Pick<TwinLayout, "ships" | "contextShips" | "quayXMin" | "quayXMax">;
}) {
  const mat = useRef<THREE.ShaderMaterial>(null);
  const sky = useSmallSky();
  const waves = useMemo(waveTexture, []);
  useEffect(() => () => waves.dispose(), [waves]);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color() },
      uCrest: { value: new THREE.Color() },
      uFade: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uZenith: { value: new THREE.Color() },
      uGlow: { value: 1 },
      uSky: { value: null as THREE.Texture | null },
      uPhoto: { value: 0 },
      uLand: { value: new THREE.Color() },
      uLamp: { value: new THREE.Color() },
      uFoam: { value: new THREE.Color() },
      uSunDir: { value: SUN_DIR },
      uGlint: { value: 0 },
      uWaves: { value: waves },
      uHulls: { value: Array.from({ length: MAX_HULLS }, () => new THREE.Vector4()) },
      uHullCount: { value: 0 },
      uHullZMax: { value: 0 },
      uQuayX: { value: new THREE.Vector2() },
    }),
    [waves],
  );

  useEffect(() => {
    const u = uniforms;
    u.uDeep.value.copy(mixRaw(SEA_RAW.deep.n, SEA_RAW.deep.d, day));
    u.uCrest.value.copy(mixRaw(SEA_RAW.crest.n, SEA_RAW.crest.d, day));
    u.uFade.value.copy(mixRaw(SEA_RAW.fade.n, SEA_RAW.fade.d, day));
    u.uHorizon.value.copy(mixRaw(SKY_RAW.horizon.n, SKY_RAW.horizon.d, day));
    u.uZenith.value.copy(mixRaw(SKY_RAW.zenith.n, SKY_RAW.zenith.d, day));
    u.uGlow.value = 1 - day;
    u.uSky.value = sky;
    u.uPhoto.value = sky ? day : 0;
    // reflected land: hazy hills and city by day, near-black blue at night (uLamp adds the warm light)
    u.uLand.value.copy(mixRaw([0.035, 0.05, 0.07], [0.3, 0.34, 0.36], day));
    u.uLamp.value.setRGB(0.11, 0.075, 0.04).multiplyScalar(1 - day);
    u.uFoam.value.copy(mixRaw([0.3, 0.31, 0.32], [0.88, 0.91, 0.93], day));
    u.uGlint.value = day;
  }, [day, sky, uniforms]);

  useEffect(() => {
    const hulls = [...layout.ships, ...layout.contextShips].slice(0, MAX_HULLS);
    hulls.forEach((s, i) => uniforms.uHulls.value[i].set(s.x, s.z, s.length / 2, s.beam / 2));
    uniforms.uHullCount.value = hulls.length;
    uniforms.uHullZMax.value = Math.max(0, ...hulls.map((s) => s.z + s.beam / 2)) + 4;
    uniforms.uQuayX.value.set(layout.quayXMin - 80, layout.quayXMax + 80); // quay slab ends (PortScene Quay width)
  }, [layout.ships, layout.contextShips, layout.quayXMin, layout.quayXMax, uniforms]);

  useFrame((state) => {
    if (mat.current) mat.current.uniforms.uTime.value = state.clock.elapsedTime;
  });

  // 14 km wide so a 7 km quay keeps open water in front; edges sit past the 3.2 km fade
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 1600]}>
      <planeGeometry args={[14000, 5600, 260, 110]} />
      <shaderMaterial ref={mat} uniforms={uniforms} vertexShader={SEA_VERT} fragmentShader={SEA_FRAG} />
    </mesh>
  );
}
