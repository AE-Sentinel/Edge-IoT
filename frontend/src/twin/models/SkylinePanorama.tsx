import { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { mixRaw, SKY_RAW } from "../daylight";

/* Far Busan skyline: CC BY-SA 3.0 photo (Glabb, "Busan Harbor Bridge1.jpg"), two
 * cable-free crops with the sky keyed out (scripts/blender/city_assets.py), on a
 * cylinder band beyond the terrain so only ridges and towers show above the 3D hills. */

const R = 2900; // beyond the hill terrain (z −2700) on the land side, inside the 4200 m sky dome
const H = 820; // band height: 430 px at 1.9 m/px, ridges top out near 600 m
const Y0 = -30; // bottom below the slab so the band never floats
const ARC = (97 * Math.PI) / 180; // 2580 px at the same m/px horizontally
const CENTER = (160 * Math.PI) / 180; // land side, slightly toward +x (default camera heading)

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

// Raw (un-managed) colour like the sky dome. Day: photo with light horizon haze.
// Night: dark silhouette plus sparse warm lights on bright built-up pixels in the lower band.
const FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uDay;
uniform vec3 uHaze;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec2 uv = vec2(1.0 - vUv.x, vUv.y); // seen from inside the cylinder
  vec4 t = texture2D(uMap, uv);
  if (t.a < 0.01) discard;
  float lum = dot(t.rgb, vec3(0.299, 0.587, 0.114));
  vec3 dayC = mix(t.rgb, uHaze, 0.18);
  vec3 nightC = mix(lum * vec3(0.05, 0.06, 0.09), uHaze, 0.35);
  vec3 col = mix(nightC, dayC, uDay);
  vec2 g = uv * vec2(1290.0, 215.0);
  float on = step(hash(floor(g)), 0.2) * step(0.78, lum) * step(uv.y, 0.55); // ridges stay dark (lum p90 0.73)
  col += vec3(1.0, 0.72, 0.42) * on * smoothstep(0.5, 0.1, length(fract(g) - 0.5)) * (1.0 - uDay);
  gl_FragColor = vec4(col, t.a);
}`;

export function SkylinePanorama({ day }: { day: number }) {
  const [tex, setTex] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    let t: THREE.Texture | null = null;
    new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}twin/city/skyline.webp`, (x) => {
      x.anisotropy = 4;
      t = x;
      setTex(x);
    });
    return () => t?.dispose();
  }, []);
  const uniforms = useMemo(
    () => ({ uMap: { value: null as THREE.Texture | null }, uDay: { value: 0 }, uHaze: { value: new THREE.Color() } }),
    [],
  );
  useEffect(() => {
    uniforms.uMap.value = tex;
    uniforms.uDay.value = day;
    uniforms.uHaze.value.copy(mixRaw(SKY_RAW.horizon.n, SKY_RAW.horizon.d, day));
  }, [tex, day, uniforms]);

  if (!tex) return null;
  return (
    <mesh position={[0, Y0 + H / 2, 0]}>
      <cylinderGeometry args={[R, R, H, 96, 1, true, CENTER - ARC / 2, ARC]} />
      <shaderMaterial
        uniforms={uniforms}
        vertexShader={VERT}
        fragmentShader={FRAG}
        transparent
        depthWrite={false}
        side={THREE.BackSide}
      />
    </mesh>
  );
}
