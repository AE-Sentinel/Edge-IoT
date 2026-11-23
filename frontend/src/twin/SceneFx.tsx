import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import type { EnvTheme } from "./daylight";

/* Sun shadows + GTAO for the whole twin.
 *
 * Lit opaque meshes stay on layer 0: they cast/receive shadows and feed GTAO.
 * Everything else (sky, sea, panorama, sprites/glows, depthTest:false rings,
 * invisible hit targets, lines, points) moves to OVERLAY and is drawn after the
 * AO multiply against the same depth, so overlays are never darkened by AO.
 * The R3F raycaster also tests OVERLAY, so hit targets keep working.
 *
 * Per frame, straight to the canvas (keeps its MSAA and three's own tone
 * mapping): opaque render (+ shadow map), half-res GTAO from its own
 * normal/depth pass, AO multiply, then overlays depth-tested against the
 * opaque depth. Not an MSAA offscreen target: three invalidates its colour
 * after every resolve, so a second render into it loses the first. */

const OVERLAY = 1;
const SHADOW_MAP = 2048;
const SUN_DIST = 1500; // light distance from the orbit target (m)
const FRUSTUM_STEP = 25; // shadow half-size quantum (m) so zooming does not shimmer every frame
const CLASSIFY_EVERY = 30; // frames; GLBs and tags mount late
const SLOW_MS = 40; // average frame time that triggers a fallback step (< 25 fps)
const WARMUP = 90; // frames skipped for shader compilation before measuring
const SAMPLE = 120; // frames averaged per fallback check

const isLit = (m: THREE.Material) =>
  (m as THREE.MeshStandardMaterial).isMeshStandardMaterial ||
  (m as THREE.MeshLambertMaterial).isMeshLambertMaterial ||
  (m as THREE.MeshPhongMaterial).isMeshPhongMaterial;

function isSolid(o: THREE.Object3D): boolean {
  const mesh = o as THREE.Mesh;
  if (!mesh.isMesh || !mesh.material) return false;
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  return mats.every((m) => isLit(m) && !m.transparent && m.depthTest && m.depthWrite && m.visible);
}

const isRenderable = (o: THREE.Object3D) =>
  (o as THREE.Mesh).isMesh || (o as THREE.Sprite).isSprite || (o as THREE.Points).isPoints || (o as THREE.Line).isLine;

export function SceneFx({ env }: { env: EnvTheme }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const raycaster = useThree((s) => s.raycaster);
  const controls = useThree((s) => s.controls) as unknown as OrbitControlsImpl | null;
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);
  const sun = useRef<THREE.DirectionalLight>(null);
  const state = useRef({ ao: true, shadows: true, tick: 0, frame: 0, sum: 0, n: 0 });

  const fx = useMemo(() => {
    const ao = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    const gtao = new GTAOPass(scene, camera, 1, 1);
    gtao.updateGtaoMaterial({ radius: 5, thickness: 6, distanceExponent: 1.5, distanceFallOff: 1, scale: 1.3, samples: 12 });
    gtao.output = GTAOPass.OUTPUT.Denoise; // AO only, copied into `ao` and multiplied onto the canvas
    const multiply = new FullScreenQuad(gtao.blendMaterial);
    gtao.blendMaterial.uniforms.tDiffuse.value = ao.texture;
    return { ao, gtao, multiply };
  }, [scene, camera]);

  useEffect(() => {
    // Canvas `shadows` enables the map at creation; enabling it later would leave already-compiled materials without shadows.
    gl.shadowMap.autoUpdate = false; // rendered once per frame below, not again in the AO/overlay passes
    raycaster.layers.enable(OVERLAY);
    return () => {
      fx.ao.dispose();
      fx.gtao.dispose();
      fx.multiply.dispose();
      gl.shadowMap.autoUpdate = true;
    };
  }, [gl, raycaster, fx]);

  useEffect(() => {
    const v = gl.getDrawingBufferSize(new THREE.Vector2());
    const hw = Math.max(1, Math.floor(v.x / 2));
    const hh = Math.max(1, Math.floor(v.y / 2));
    fx.gtao.setSize(hw, hh);
    fx.ao.setSize(hw, hh);
  }, [gl, fx, size, dpr]);

  const tmp = useMemo(
    () => ({ dir: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), c: new THREE.Vector3(), y: new THREE.Vector3(0, 1, 0) }),
    [],
  );

  useFrame((_, dt) => {
    const s = state.current;
    const light = sun.current;

    // Fallback: AO off first, then shadows, if the average frame stays slow.
    if (dt < 0.5 && ++s.frame > WARMUP && (s.ao || s.shadows)) {
      s.sum += dt * 1000;
      if (++s.n >= SAMPLE) {
        if (s.sum / s.n > SLOW_MS) {
          if (s.ao) s.ao = false;
          else {
            s.shadows = false;
            if (light) light.castShadow = false;
          }
          s.frame = 0; // re-measure after the step
        } else s.frame = -Infinity; // fast enough: stop measuring
        s.sum = 0;
        s.n = 0;
      }
    }

    if (s.tick++ % CLASSIFY_EVERY === 0) {
      scene.traverse((o) => {
        if ((o as THREE.Light).isLight) o.layers.enable(OVERLAY); // lit overlays need the same lights in both passes
        if (!isRenderable(o)) return;
        if (isSolid(o)) {
          o.layers.set(0);
          o.castShadow = o.receiveShadow = true;
        } else o.layers.set(OVERLAY);
      });
    }

    // Shadow frustum follows the orbit target and grows with camera distance.
    if (light && s.shadows) {
      const target = controls?.target ?? tmp.c.set(0, 0, 0);
      const dist = camera.position.distanceTo(target);
      const h = THREE.MathUtils.clamp(Math.ceil((dist * 0.8) / FRUSTUM_STEP) * FRUSTUM_STEP, 50, 800);
      const texel = (2 * h) / SHADOW_MAP;
      tmp.dir.set(...env.sunPos).normalize();
      tmp.right.crossVectors(tmp.y, tmp.dir).normalize();
      tmp.up.crossVectors(tmp.dir, tmp.right);
      // snap the centre to whole shadow texels so panning does not shimmer
      const r = Math.round(target.dot(tmp.right) / texel) * texel;
      const u = Math.round(target.dot(tmp.up) / texel) * texel;
      tmp.c.copy(tmp.right).multiplyScalar(r).addScaledVector(tmp.up, u).addScaledVector(tmp.dir, target.dot(tmp.dir));
      light.target.position.copy(tmp.c);
      light.target.updateMatrixWorld();
      light.position.copy(tmp.c).addScaledVector(tmp.dir, SUN_DIST);
      const cam = light.shadow.camera;
      if (cam.right !== h) {
        cam.left = cam.bottom = -h;
        cam.right = cam.top = h;
        cam.updateProjectionMatrix();
      }
      light.shadow.normalBias = texel * 1.5;
      light.shadow.intensity = 0.25 + 0.75 * env.day; // faint moon shadows at night
    }
    gl.shadowMap.needsUpdate = s.shadows; // drawn once, in the first render below

    camera.layers.set(0);
    gl.setRenderTarget(null);
    gl.render(scene, camera); // also draws the shadow map
    if (s.ao) fx.gtao.render(gl, fx.ao, fx.ao, dt, false); // own targets; Denoise output ignores readBuffer
    gl.setRenderTarget(null);

    const autoClear = gl.autoClear;
    gl.autoClear = false; // keep canvas colour + depth for the AO multiply and the overlays
    if (s.ao) {
      fx.gtao.blendMaterial.uniforms.intensity.value = 0.55 + 0.45 * env.day;
      fx.multiply.render(gl);
    }
    camera.layers.set(OVERLAY);
    const background = scene.background;
    scene.background = null; // a Color background force-clears colour + depth on every render(), even with autoClear off
    gl.render(scene, camera);
    scene.background = background;
    gl.autoClear = autoClear;
    camera.layers.set(0);
  }, 1);

  return (
    <directionalLight
      ref={sun}
      intensity={env.sun}
      color={env.sunColor}
      castShadow
      shadow-mapSize={[SHADOW_MAP, SHADOW_MAP]}
      shadow-bias={-0.0003}
      shadow-camera-near={1}
      shadow-camera-far={SUN_DIST + 1200}
    />
  );
}
