import { CatmullRomCurve3, Vector3 } from "three";
import type { Bollard, LineStatus, PortCallVessel, Vessel } from "../lib/types";

/* World scale: 1 unit = 1 metre. Waterline at y=0. The quay runs along the
 * X axis with its edge at z=0; the sea occupies z>0, the yard/city z<0. */
export const QUAY_TOP = 3; // quay deck height above the waterline
export const QUAY_DEPTH = 260; // quay apron depth (edge → yard)
// Wide enough that each ship's bollard cluster spans its hull — keeps the
// anti-overlap pass from dragging hulls away from their own bollards.
export const BOLLARD_SPACING = 30; // metres between quay posts with no ship (North Port posts ~20–30 m apart)
const SHIP_SPAN = 1.1; // a ship's posts spread over 1.1 × LOA: head/stern lines lead just past the ends
const SHIP_GAP = 30; // quay between a ship's post span and the next post or span (m)
export const BOLLARD_Z = -2; // bollard row, 2 m in from the quay edge
const FENDER_GAP = 2.5; // hull stand-off from the quay wall
const QUAY_MARGIN = 140; // quay extends past the outermost ship
const SECTION_GAP = 240; // open quay between two terminal sections (m)

/** 북항 부두 구간(안벽 왼쪽 → 오른쪽). 계선시설명 키워드로 판정하며, 키워드가 없는 관리 선석은 신선대로 봄. */
export const TERMINAL_SECTIONS = [
  { key: "신선대", name: "신선대부두" },
  { key: "감만", name: "감만부두" },
  { key: "신감만", name: "신감만부두" },
  { key: "자성대", name: "자성대부두" },
  { key: "양곡", name: "양곡부두" },
  { key: "기타", name: "북항 기타 부두" },
] as const;
const DEFAULT_SECTION = "신선대";

export function terminalKeyOf(berth?: string | null): string {
  const name = berth ?? "";
  // 괄호 앞 시설명 먼저: "감만부두 2선석(신선대감만터미널)"은 감만, "5부두 52선석(양곡부두)"은 전체에서 양곡
  for (const part of [name.split("(")[0], name])
    for (const k of ["신감만", "신선대", "감만", "자성대", "양곡"]) if (part.includes(k)) return k; // 신감만 before 감만
  return /우암|중앙부두|북항/.test(name) ? "기타" : DEFAULT_SECTION;
}

export interface QuaySection {
  key: string;
  name: string;
  xMin: number;
  xMax: number;
}

export type ShipKind = "container" | "bulk" | "tanker" | "generic";

export interface ShipDims {
  length: number;
  beam: number;
  deckY: number; // main-deck height above waterline
  kind: ShipKind;
}

export interface BollardSpot {
  id: string;
  x: number;
  label: string;
  bollardId: string | null; // real managed bollard id (null for derived fallback)
  section?: string; // terminal section key
}

export interface ShipPlacement extends ShipDims {
  vessel: Vessel;
  x: number; // hull centre
  z: number;
}

export interface MooringPlacement {
  lineId: string;
  vesselId: string;
  fairlead: [number, number, number];
  bollard: BollardSpot;
}

export interface ApproachPlan extends ShipDims {
  vessel: Vessel;
  curve: CatmullRomCurve3;
  pathLen: number;
  speed: number; // m/s
  route: [number, number, number][]; // sampled polyline for the route guide
  holdX: number;
  holdZ: number;
}

export interface TwinLayout {
  quayXMin: number;
  quayXMax: number;
  bollards: BollardSpot[];
  ships: ShipPlacement[];
  moorings: MooringPlacement[];
  approaches: ApproachPlan[];
  /** lineId → bollard id, for HUD "계류삭 ↔ 볼라드" mapping labels. */
  bollardByLine: Record<string, string>;
  /** Port-MIS 실데이터 재항 선박(센서 없음): 관리 선박 바깥쪽 선석에 배치. */
  contextShips: ContextPlacement[];
  /** 자리가 없어 트윈에 표시하지 않은 실데이터 선박 수(카드에는 모두 표시). */
  contextHidden: number;
  /** 부두 구간(신선대·감만 등)별 안벽 범위. 구간 이름 표시용. */
  sections: QuaySection[];
  /** 실제 볼라드가 없는 자리에 30 m 간격으로 그리는 고정 볼라드 x(기록 없음, 선택 불가). */
  fillerXs: number[];
}

export interface ContextPlacement extends ShipDims {
  port: PortCallVessel;
  x: number;
  z: number;
}

/** 트윈에 함께 놓는 실데이터 선박 최대 수: 화면에서 관리 선박이 묻히지 않게 제한. */
export const MAX_CONTEXT_SHIPS = 6;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Snap-back ring radius (m) — one rule for the drawn ring and worker evacuation. */
export const snapbackRadius = (line: Pick<LineStatus, "snapbackZone">) =>
  clamp(line.snapbackZone?.radiusMeters ?? 30, 10, 80);

/** Quay crane X positions — shared by the crane models and worker obstacle avoidance. */
export function craneXs(quayXMin: number, quayXMax: number): number[] {
  const width = quayXMax - quayXMin + 160;
  const n = Math.max(2, Math.min(12, Math.floor(width / 240)));
  return Array.from({ length: n }, (_, i) => quayXMin + 90 + ((width - 180) / Math.max(1, n - 1)) * i);
}

function shipKind(vesselType?: string | null): ShipKind {
  const t = (vesselType ?? "").toLowerCase();
  if (/container|컨테이너/.test(t)) return "container";
  if (/bulk|벌크|광석|곡물|시멘트/.test(t)) return "bulk";
  if (/tank|유조|lng|lpg|케미컬|chemical/.test(t)) return "tanker";
  return "generic";
}

/** Half-beam (m) of the hull plan at `dx` from midship at and above 0.5·deckY — the
 *  plan the Blender ship GLBs are built on (`scripts/blender/ships.py` `half_beam`):
 *  flat side, quadratic bow from 0.3·L/2, stern round over 0.08·L/2. Every term is
 *  proportional to L or B so the plan survives the GLB's per-axis runtime scaling. */
export function hullHalfBeamAt(dx: number, length: number, beam: number): number {
  const hl = length / 2;
  const hb = beam / 2;
  const sr = hl * 0.08; // stern round length
  if (dx >= hl * 0.3) {
    // bow curve (0.3hl,-hb) → ctrl (0.78hl,-0.9hb) → (hl,0); x(t) increases monotonically
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 30; i++) {
      const t = (lo + hi) / 2;
      if (hl * (0.3 + 0.96 * t - 0.26 * t * t) < dx) lo = t;
      else hi = t;
    }
    const t = lo;
    return (1 - t) * (1 - t) * hb + 2 * (1 - t) * t * 0.9 * hb;
  }
  if (dx <= -hl + sr) {
    // stern round (-hl,0) → ctrl (-hl,-0.9hb) → (-hl+sr,-hb): x(t) = -hl + sr·t²
    const t = Math.sqrt(clamp((dx + hl) / sr, 0, 1));
    return 2 * (1 - t) * t * 0.9 * hb + t * t * hb;
  }
  return hb;
}

export function shipDims(v: Vessel): ShipDims {
  const length = clamp(v.lengthOverallM ?? 170, 60, 360);
  const beam = clamp(length * 0.16, 11, 48);
  const deckY = clamp(length * 0.055, 6, 16);
  return { length, beam, deckY, kind: shipKind(v.vesselType) };
}

/** Deterministic full-port layout: berth slots, the bollard grid, each
 *  mooring line's fairlead→bollard mapping and approach routes. Pure —
 *  geometry only; live risk is looked up per lineId at render time. */
export function computeTwinLayout(
  vessels: Vessel[],
  lines: LineStatus[],
  realBollards: Bollard[] = [],
  portVessels: PortCallVessel[] = [],
): TwinLayout {
  const berthed = vessels
    .filter((v) => v.status === "BERTHED")
    .sort((a, b) =>
      `${a.berthId}|${a.name}|${a.vesselId}`.localeCompare(`${b.berthId}|${b.name}|${b.vesselId}`),
    );
  const approaching = vessels
    .filter((v) => v.status === "APPROACHING")
    .sort((a, b) => a.vesselId.localeCompare(b.vesselId));

  // moored lines grouped per vessel
  const linesByVessel = new Map<string, LineStatus[]>();
  for (const l of lines) {
    if (!l.vesselId) continue;
    const arr = linesByVessel.get(l.vesselId) ?? [];
    arr.push(l);
    linesByVessel.set(l.vesselId, arr);
  }

  // ── ships first, one run per terminal section in berth-number order: 30 m of
  //    quay between post spans, 240 m between sections. A ship's own bollards
  //    spread over SHIP_SPAN × LOA around its hull, so every rope leads to its own
  //    berth whatever the bollard records say. Bollards no berthed ship uses
  //    follow 30 m apart at the end of their section (``twinSlot`` orders them);
  //    with no real bollards at all, 16 placeholder posts do. ──────────────────
  type Post = { id: string; label: string; bollardId: string | null };
  const byBerth = (a: string, b: string) => a.localeCompare(b, "ko", { numeric: true });
  const quayOrder = (a: Bollard, b: Bollard) =>
    byBerth(a.berthId, b.berthId) || a.positionM - b.positionM || a.bollardId.localeCompare(b.bollardId);
  const bollardById = new Map(realBollards.map((b) => [b.bollardId, b]));
  const ownerOf = new Map<string, string>(); // bollardId → first berthed vessel using it
  for (const v of berthed)
    for (const l of linesByVessel.get(v.vesselId) ?? [])
      if (l.bollardId && bollardById.has(l.bollardId) && !ownerOf.has(l.bollardId)) ownerOf.set(l.bollardId, v.vesselId);
  const ownPosts = new Map<string, Bollard[]>(); // vesselId → its bollards in quay order
  for (const [bid, vid] of ownerOf) ownPosts.set(vid, [...(ownPosts.get(vid) ?? []), bollardById.get(bid)!]);
  for (const list of ownPosts.values()) list.sort(quayOrder);
  const asPost = (b: Bollard): Post => ({ id: b.bollardId, label: b.label || b.bollardId, bollardId: b.bollardId });
  const free: { post: Post; section: string }[] = realBollards.length
    ? realBollards
        .filter((b) => !ownerOf.has(b.bollardId))
        .sort((a, b) => (a.twinSlot ?? Infinity) - (b.twinSlot ?? Infinity) || quayOrder(a, b))
        .map((b) => ({ post: asPost(b), section: terminalKeyOf(b.berthId) }))
    : Array.from({ length: 16 }, (_, i) => {
        const id = `B-${String(i + 1).padStart(2, "0")}`;
        return { post: { id, label: id, bollardId: null }, section: DEFAULT_SECTION };
      });

  const bollards: BollardSpot[] = [];
  const ships: ShipPlacement[] = [];
  let cursor = 0;
  let started = false;
  const next = (gap: number) => {
    const at = started ? cursor + gap : cursor;
    started = true;
    return at;
  };
  for (const sec of TERMINAL_SECTIONS) {
    const secShips = berthed
      .filter((v) => terminalKeyOf(v.berthId) === sec.key)
      .sort((a, b) => byBerth(a.berthId, b.berthId) || a.name.localeCompare(b.name) || a.vesselId.localeCompare(b.vesselId));
    const secFree = free.filter((f) => f.section === sec.key);
    if (!secShips.length && !secFree.length) continue;
    let gap = SECTION_GAP;
    for (const v of secShips) {
      const d = shipDims(v);
      const w = SHIP_SPAN * d.length;
      const start = next(gap);
      gap = SHIP_GAP;
      const posts = ownPosts.get(v.vesselId) ?? [];
      posts.forEach((b, j) =>
        bollards.push({ ...asPost(b), section: sec.key, x: posts.length === 1 ? start + w / 2 : start + (w * j) / (posts.length - 1) }),
      );
      ships.push({ vessel: v, ...d, x: start + w / 2, z: FENDER_GAP + d.beam / 2 });
      cursor = start + w;
    }
    for (const f of secFree) {
      const x = next(gap);
      gap = BOLLARD_SPACING;
      bollards.push({ ...f.post, section: sec.key, x });
      cursor = x;
    }
  }
  const postByBollardId = new Map<string, BollardSpot>();
  for (const p of bollards) if (p.bollardId) postByBollardId.set(p.bollardId, p);

  // ── recentre on x = 0 so the default camera frames the monitored fleet: ships
  //    with a bound sensor (else the non-Port-MIS fleet), within the section that
  //    holds most of them; else the default section, else everything ──────────
  const hullExt = (ss: ShipPlacement[]) => ss.flatMap((s) => [s.x - s.length / 2, s.x + s.length / 2]);
  const sensored = ships.filter((s) => (linesByVessel.get(s.vessel.vesselId) ?? []).some((l) => l.sensorMode !== "PENDING"));
  const pool = sensored.length ? sensored : ships.filter((s) => s.vessel.source !== "PORT_MIS");
  const count = (key: string) => pool.filter((s) => terminalKeyOf(s.vessel.berthId) === key).length;
  const best = TERMINAL_SECTIONS.reduce((a, b) => (count(b.key) > count(a.key) ? b : a)).key;
  const focus = pool.filter((s) => terminalKeyOf(s.vessel.berthId) === best);
  const home = ships.filter((s) => terminalKeyOf(s.vessel.berthId) === DEFAULT_SECTION);
  const ext = focus.length
    ? hullExt(focus)
    : home.length
      ? hullExt(home)
      : [...bollards.map((b) => b.x), ...hullExt(ships)];
  const mid = ext.length ? (Math.min(...ext) + Math.max(...ext)) / 2 : 0;
  for (const b of bollards) b.x -= mid;
  for (const s of ships) s.x -= mid;
  const HULL_GAP = 26; // clear water kept around Port-MIS context hulls (m)

  // ── mooring ropes: fan along the hull to each line's bollard post ───────
  // HUD/scene labels prefer the post label (B-01) over the raw bollard id.
  const moorings: MooringPlacement[] = [];
  const bollardByLine: Record<string, string> = {};
  for (const l of lines) {
    if (!l.bollardId) continue;
    bollardByLine[l.lineId] = postByBollardId.get(l.bollardId)?.label ?? l.bollardId;
  }
  for (const ship of ships) {
    // Order fairleads by each line's bollard position so ropes never cross.
    const postX = (l: LineStatus) =>
      (l.bollardId ? postByBollardId.get(l.bollardId)?.x : undefined) ?? 0;
    const vlines = (linesByVessel.get(ship.vessel.vesselId) ?? []).sort(
      (a, b) => postX(a) - postX(b) || a.lineId.localeCompare(b.lineId),
    );
    const n = vlines.length;
    const reach = ship.length / 2 + SHIP_SPAN * ship.length * 0.05 + SHIP_GAP + BOLLARD_SPACING;
    vlines.forEach((line, i) => {
      const post = line.bollardId ? postByBollardId.get(line.bollardId) : undefined;
      if (!post) return; // line's bollard not on the quay → no rope drawn
      // a bollard another, distant ship holds (inconsistent records) would draw a km-long rope: skip it
      if (Math.abs(post.x - ship.x) > reach) return;
      const f = n === 1 ? 0.5 : i / (n - 1); // fan fraction stern→bow
      const fx = ship.x + (f - 0.5) * ship.length * 0.92;
      moorings.push({
        lineId: line.lineId,
        vesselId: ship.vessel.vesselId,
        // hull-side padeye eye, 0.8 m below the deck edge, 0.16 m off the plating
        fairlead: [fx, ship.deckY - 0.8, ship.z - hullHalfBeamAt(fx - ship.x, ship.length, ship.beam) - 0.16],
        bollard: post,
      });
    });
  }

  // ── quay slab spans all posts and hulls ─────────────────────────────────
  // ── real Port-MIS ships: beyond the managed fleet, alternating right/left, never between managed hulls ──
  const picked = [...portVessels]
    .sort((a, b) => Number(!!b.longStay) - Number(!!a.longStay) || (b.arrivedAt ?? "").localeCompare(a.arrivedAt ?? ""))
    .slice(0, MAX_CONTEXT_SHIPS);
  const edges = ships.length
    ? [Math.max(...ships.map((s) => s.x + s.length / 2)), Math.min(...ships.map((s) => s.x - s.length / 2))]
    : [-HULL_GAP / 2, HULL_GAP / 2];
  const contextShips: ContextPlacement[] = picked.map((port, i) => {
    const length = clamp(port.loaEstimateM ?? 150, 60, 360);
    const beam = clamp(length * 0.16, 11, 48);
    const right = i % 2 === 0;
    const x = right ? edges[0] + HULL_GAP + length / 2 : edges[1] - HULL_GAP - length / 2;
    edges[right ? 0 : 1] = right ? x + length / 2 : x - length / 2;
    return { port, x, z: FENDER_GAP + beam / 2, length, beam, deckY: clamp(length * 0.055, 6, 16), kind: port.kind };
  });

  const spanX = [
    ...bollards.map((b) => b.x),
    ...ships.flatMap((s) => [s.x - s.length / 2, s.x + s.length / 2]),
    ...contextShips.flatMap((s) => [s.x - s.length / 2, s.x + s.length / 2]),
    -210,
    210,
  ];
  const quayXMin = Math.floor((Math.min(...spanX) - QUAY_MARGIN) / BOLLARD_SPACING) * BOLLARD_SPACING;
  const quayXMax = Math.ceil((Math.max(...spanX) + QUAY_MARGIN) / BOLLARD_SPACING) * BOLLARD_SPACING;

  // ── fixed bollards along the whole quay every 30 m (drawn only, no records),
  //    skipped next to a real post so the row reads continuous ────────────────
  const realXs = bollards.map((b) => b.x);
  const fillerXs: number[] = [];
  for (let x = quayXMin; x <= quayXMax; x += BOLLARD_SPACING)
    if (!realXs.some((r) => Math.abs(r - x) < BOLLARD_SPACING / 2)) fillerXs.push(x);

  // ── approach routes for inbound vessels ─────────────────────────────────
  const approaches: ApproachPlan[] = approaching.map((v, i) => {
    const d = shipDims(v);
    const holdX = (i - (approaching.length - 1) / 2) * 280;
    const holdZ = 320 + i * 110;
    const side = i % 2 === 0 ? 1 : -1;
    const spawn = new Vector3(holdX + side * 1700, 0, 1250 + i * 180);
    const mid1 = new Vector3(holdX + side * 950, 0, 940 + i * 120);
    const mid2 = new Vector3(holdX + side * 260, 0, 560 + i * 60);
    const hold = new Vector3(holdX, 0, holdZ);
    const curve = new CatmullRomCurve3([spawn, mid1, mid2, hold], false, "catmullrom", 0.4);
    const pathLen = curve.getLength();
    const route = curve.getPoints(90).map((p) => [p.x, 0.8, p.z] as [number, number, number]);
    return { vessel: v, ...d, curve, pathLen, speed: 9, route, holdX, holdZ };
  });

  const sections: QuaySection[] = TERMINAL_SECTIONS.flatMap((sec) => {
    const xs = [
      ...bollards.filter((b) => b.section === sec.key).map((b) => b.x),
      ...hullExt(ships.filter((s) => terminalKeyOf(s.vessel.berthId) === sec.key)),
    ];
    return xs.length ? [{ key: sec.key, name: sec.name, xMin: Math.min(...xs), xMax: Math.max(...xs) }] : [];
  });

  return {
    quayXMin, quayXMax, bollards, ships, moorings, approaches, bollardByLine,
    contextShips, contextHidden: portVessels.length - contextShips.length, sections, fillerXs,
  };
}

export interface ApproachState {
  x: number;
  z: number;
  rotY: number;
  arrived: boolean;
  etaSec: number;
  distM: number;
}

/** Position/heading of an approaching vessel `tSec` seconds after mount.
 *  Pure function of time so the 3D scene and the HUD (ETA) stay in sync. */
export function approachState(plan: ApproachPlan, tSec: number): ApproachState {
  const s = tSec * plan.speed;
  if (s >= plan.pathLen) {
    // arrived: gentle loiter around the holding point
    const a = (tSec - plan.pathLen / plan.speed) * 0.045;
    const tan = plan.curve.getTangentAt(1);
    return {
      x: plan.holdX + Math.cos(a) * 10,
      z: plan.holdZ + Math.sin(a * 0.8) * 7,
      rotY: Math.atan2(-tan.z, tan.x) + Math.sin(a) * 0.12,
      arrived: true,
      etaSec: 0,
      distM: 0,
    };
  }
  const u = clamp(s / plan.pathLen, 0, 1);
  const p = plan.curve.getPointAt(u);
  const tan = plan.curve.getTangentAt(u);
  return {
    x: p.x,
    z: p.z,
    rotY: Math.atan2(-tan.z, tan.x),
    arrived: false,
    etaSec: (plan.pathLen - s) / plan.speed,
    distM: plan.pathLen - s,
  };
}
