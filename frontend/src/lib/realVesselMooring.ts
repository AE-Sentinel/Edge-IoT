import type { LineStatus, MooringOps, PortCallVessel, Vessel } from "./types";

/** 백엔드 MAX_LINES_PER_BOLLARD와 같은 값(볼라드 1개당 계류삭 2개, 부두 안전 기준). */
export const MAX_LINES_PER_BOLLARD = 2;

const norm = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim().toUpperCase();

/** 실데이터 선박에 해당하는 관리 선박(출항 전): 호출부호 우선, 없으면 선박명으로 판정.
 *  Port-MIS 자동 계류(source=PORT_MIS)로 등록된 선박도 포함. */
export function registeredVessel(port: PortCallVessel, vessels: Vessel[]): Vessel | undefined {
  return vessels.find(
    (v) =>
      v.status !== "DEPARTED" &&
      ((!!v.callSign && norm(v.callSign) === norm(port.callSign)) || norm(v.name) === norm(port.name)),
  );
}

/** 표시 이름: Port-MIS 자동 계류삭(pml-<호출부호>-NN)은 "계류삭 NN"(short면 "#NN"), 나머지는 lineId 그대로. */
export function lineName(lineId: string, short = false): string {
  const n = /^pml-[A-Z0-9]+-(\d+)$/.exec(lineId)?.[1];
  return n ? (short ? `#${n}` : `계류삭 ${n}`) : lineId;
}

export const isRegistered = (port: PortCallVessel, vessels: Vessel[]) => !!registeredVessel(port, vessels);

export interface BollardCandidate {
  bollardId: string;
  label: string;
  siteId: string;
  berthId: string;
  used: number;
  /** 아직 선박에 연결되지 않은 기존 계류삭(있으면 새로 만들지 않고 연결). */
  freeLineId: string | null;
  distanceM: number;
  near: boolean;
}

/** 선박 위치 기준 연결 가능한 볼라드(빈 계류삭이 있거나 정원 미만), 가까운 순. */
export function bollardCandidates(
  posts: { x: number; label: string; bollardId: string | null }[],
  bollards: { bollardId: string; siteId: string; berthId: string }[],
  lines: LineStatus[],
  shipX: number,
  shipLength: number,
  spacingM: number,
): BollardCandidate[] {
  const out: BollardCandidate[] = [];
  for (const p of posts) {
    const b = p.bollardId ? bollards.find((x) => x.bollardId === p.bollardId) : undefined;
    if (!b) continue;
    const on = lines.filter((l) => l.bollardId === b.bollardId);
    const free = on.find((l) => !l.vesselId) ?? null;
    if (!free && on.length >= MAX_LINES_PER_BOLLARD) continue;
    const d = Math.abs(p.x - shipX);
    out.push({
      bollardId: b.bollardId, label: p.label, siteId: b.siteId, berthId: b.berthId, used: on.length,
      freeLineId: free?.lineId ?? null, distanceM: Math.round(d), near: d <= shipLength / 2 + spacingM,
    });
  }
  return out.sort((a, b) => a.distanceM - b.distanceM);
}

export interface RegisterForm {
  name: string;
  vesselType: string;
  lengthOverallM: number | null;
  berthId: string;
}

export interface MoorResult {
  vessel: Vessel | null;
  /** 볼라드별 결과. 실패는 사유(한국어)를 함께 반환. */
  steps: { bollardId: string; label: string; ok: boolean; how: "attached" | "created"; error?: string }[];
  error?: string;
}

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** 실데이터 선박을 관리 선박으로 등록한 뒤 고른 볼라드에 계류삭을 연결함.
 *  빈 계류삭이 있는 볼라드는 그 계류삭을 연결하고, 없으면 센서 미연결(PENDING) 계류삭을 새로 만듦.
 *  볼라드 단위로 순서대로 처리하며, 실패해도 나머지를 계속 진행하고 결과에 사유를 남김. */
export async function registerAndMoor(
  ops: MooringOps,
  port: PortCallVessel,
  form: RegisterForm,
  picks: BollardCandidate[],
): Promise<MoorResult> {
  let vessel: Vessel;
  try {
    vessel = await ops.createVessel({
      name: form.name.trim(),
      vesselType: form.vesselType.trim() || undefined,
      lengthOverallM: form.lengthOverallM ?? undefined,
      berthId: form.berthId.trim(),
      siteId: picks[0]?.siteId ?? "busan",
      status: "BERTHED",
      callSign: port.callSign,
      nationality: port.nationality,
      grossTonnage: port.grossTonnage ?? undefined,
      portCallArrivedAt: port.arrivedAt ?? undefined,
    });
  } catch (e) {
    return { vessel: null, steps: [], error: `선박 등록 실패: ${msg(e)}` };
  }
  const steps: MoorResult["steps"] = [];
  for (const p of picks) {
    const how = p.freeLineId ? "attached" : "created";
    try {
      if (p.freeLineId) await ops.attachLine(p.freeLineId, vessel.vesselId);
      else await ops.createLine({ siteId: p.siteId, berthId: p.berthId, bollardId: p.bollardId, vesselId: vessel.vesselId });
      steps.push({ bollardId: p.bollardId, label: p.label, ok: true, how });
    } catch (e) {
      steps.push({ bollardId: p.bollardId, label: p.label, ok: false, how, error: msg(e) });
    }
  }
  return { vessel, steps };
}
