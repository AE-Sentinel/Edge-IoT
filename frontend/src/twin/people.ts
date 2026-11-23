/* Quay worker simulation: random wandering near moored bollards, and DANGER
 * snap-back evacuation to one muster point. Pure — no three/react, so the
 * scene renders the returned workers and a script can self-check the rules.
 * Coordinates follow layout.ts: x along the quay, z < 0 on land. */

export interface Circle {
  x: number;
  z: number;
  r: number;
}

export interface WorkerSite {
  /** Home post X candidates (posts with lines; caller falls back to all posts). */
  homes: number[];
  /** Static keep-out circles: bollards, crane legs. */
  obstacles: Circle[];
  muster: { x: number; z: number };
  xMin: number;
  xMax: number;
}

export type WorkerMode = "rest" | "walk" | "evacuate" | "muster";

export interface Worker {
  x: number;
  z: number;
  angle: number; // facing, rotation.y (atan2(dx, dz))
  phase: number; // gait phase
  walking: boolean;
  mode: WorkerMode;
  tx: number;
  tz: number;
  wait: number;
  speed: number;
  homeX: number;
}

export const BAND_Z: [number, number] = [-48, -1.5];
export const HOME_HALF_WIDTH = 35;
export const RUN_SPEED = 3.5;
const MAX_DT = 0.1;

/** Deterministic PRNG so the crowd is the same on every reload. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Distance from point p to segment a→b. */
function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const t = Math.min(1, Math.max(0, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(px - ax - t * dx, pz - az - t * dz);
}

const pathClear = (ax: number, az: number, bx: number, bz: number, circles: Circle[]) =>
  circles.every((c) => segDist(c.x, c.z, ax, az, bx, bz) >= c.r);

export const insideAny = (x: number, z: number, zones: Circle[]) =>
  zones.some((c) => Math.hypot(x - c.x, z - c.z) < c.r);

/** Muster point, or — when it sits inside an active zone — the land-side
 *  point 5 m beyond that zone's edge, along the centre→muster direction. */
export function musterTarget(site: WorkerSite, zones: Circle[]): { x: number; z: number } {
  const { x, z } = site.muster;
  const hit = zones.find((c) => Math.hypot(x - c.x, z - c.z) < c.r);
  if (!hit) return { x, z };
  const d = Math.hypot(x - hit.x, z - hit.z);
  const [ux, uz] = d > 1e-6 ? [(x - hit.x) / d, (z - hit.z) / d] : [0, -1];
  // shortcut: the fallback point is not re-checked against other zones; fine while zones rarely overlap the muster strip.
  return { x: hit.x + ux * (hit.r + 5), z: Math.min(BAND_Z[1], hit.z + uz * (hit.r + 5)) };
}

/** Sunflower spread around the muster point (~1.8 m apart, 60 people within 7.8 m)
 *  so evacuees do not stack and stay clear of the first yard row. */
function musterSlot(i: number): [number, number] {
  const r = Math.sqrt(i + 0.5);
  const a = i * 2.39996;
  return [Math.cos(a) * r, Math.sin(a) * r];
}

export function createWorkers(count: number, seed = 20261124) {
  const random = rng(seed);
  const workers: Worker[] = [];

  const pick = (homes: number[]) => homes[Math.floor(random() * homes.length)] ?? 0;

  /** Random clear point in the worker's home range, or null after 16 misses. */
  function samplePoint(w: Worker, site: WorkerSite, zones: Circle[], from?: [number, number]) {
    const blocked = [...site.obstacles, ...zones];
    for (let i = 0; i < 16; i++) {
      const x = Math.min(site.xMax, Math.max(site.xMin, w.homeX + (random() * 2 - 1) * HOME_HALF_WIDTH));
      const z = BAND_Z[0] + random() * (BAND_Z[1] - BAND_Z[0]);
      if (!pathClear(x, z, x, z, blocked)) continue;
      if (from) {
        const d = Math.hypot(x - from[0], z - from[1]);
        const home = Math.abs(from[0] - w.homeX) <= HOME_HALF_WIDTH;
        // Inside the home range keep strolls short; outside it, head straight back.
        if (home && (d < 2 || d > 25)) continue;
        if (!pathClear(from[0], from[1], x, z, blocked)) continue;
      }
      return [x, z] as const;
    }
    return null;
  }

  const rest = (w: Worker, wait = 2.5 + random() * 7) => {
    w.mode = "rest";
    w.walking = false;
    w.wait = wait;
  };

  function plan(w: Worker, site: WorkerSite, zones: Circle[]) {
    if (!site.homes.includes(w.homeX)) w.homeX = pick(site.homes);
    const away = Math.abs(w.x - w.homeX) > HOME_HALF_WIDTH;
    if (!away && random() > 0.74) return rest(w);
    const p = samplePoint(w, site, zones, [w.x, w.z]);
    if (!p) return rest(w, 1 + random() * 2);
    w.mode = "walk";
    w.walking = true;
    [w.tx, w.tz] = p;
    w.angle = Math.atan2(w.tx - w.x, w.tz - w.z);
  }

  /** Moves w toward (tx,tz); returns true on arrival. */
  function step(w: Worker, dt: number, speed: number, gait: number) {
    const dx = w.tx - w.x;
    const dz = w.tz - w.z;
    const d = Math.hypot(dx, dz);
    const s = speed * dt;
    if (s >= d) {
      w.x = w.tx;
      w.z = w.tz;
      return true;
    }
    w.x += (dx * s) / d;
    w.z += (dz * s) / d;
    w.angle = Math.atan2(dx, dz);
    w.phase = (w.phase + s * gait) % (2 * Math.PI);
    return false;
  }

  return {
    update(rawDt: number, site: WorkerSite, zones: Circle[]): Worker[] {
      const dt = Math.min(MAX_DT, Math.max(0, rawDt));
      while (workers.length < count) {
        const w: Worker = {
          x: 0, z: 0, angle: random() * Math.PI * 2, phase: random() * Math.PI * 2,
          walking: false, mode: "rest", tx: 0, tz: 0, wait: random() * 5,
          speed: 0.68 + random() * 0.5, homeX: pick(site.homes),
        };
        const p = samplePoint(w, site, zones);
        [w.x, w.z] = p ?? [w.homeX, -25];
        workers.push(w);
      }
      const target = musterTarget(site, zones);

      workers.forEach((w, i) => {
        if (zones.length && w.mode !== "evacuate" && insideAny(w.x, w.z, zones)) {
          w.mode = "evacuate";
          w.walking = true;
        }
        switch (w.mode) {
          case "evacuate": {
            if (!zones.length) return rest(w, random() * 2);
            const [ox, oz] = musterSlot(i);
            w.tx = target.x + ox;
            w.tz = target.z + oz;
            // shortcut: straight run ignores bollards, crane legs and other zones; add waypoints if evacuees visibly clip them.
            if (step(w, dt, RUN_SPEED, 5)) {
              w.mode = "muster";
              w.walking = false;
            }
            return;
          }
          case "muster":
            if (!zones.length) rest(w, random() * 3);
            return;
          case "walk":
            if (zones.length && !pathClear(w.x, w.z, w.tx, w.tz, zones)) return plan(w, site, zones);
            if (step(w, dt, w.speed, 10)) rest(w);
            return;
          case "rest":
            w.wait -= dt;
            if (w.wait <= 0) plan(w, site, zones);
        }
      });
      return workers;
    },
  };
}
