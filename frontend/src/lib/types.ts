export type RiskLevel = "NORMAL" | "CAUTION" | "DANGER";
export type EventWorkflowStatus =
  | "NEW"
  | "ACKNOWLEDGED"
  | "IN_PROGRESS"
  | "RESOLVED"
  | "FALSE_POSITIVE";

export interface Point { x: number; y: number; }
export interface SnapbackZone { radiusMeters: number; polygon: Point[]; }
export interface LineLayout { anchorX: number; anchorY: number; headingDeg: number; }

export interface LineStatus {
  lineId: string;
  siteId: string;
  berthId: string;
  riskLevel: RiskLevel;
  riskScore: number;
  updatedAt: string;
  layout: LineLayout;
  lastEventId?: string | null;
  snapbackZone?: SnapbackZone | null;
  deviceOnline: boolean;
  lastSeenAt?: string | null;
  lastMeasurementAt?: string | null;
  statusMeasurementAt?: string | null; // measurement time of the reading that set riskLevel
  sensorMode: SensorMode;
  sensorId?: string | null; // AWS IoT Thing attached to this line's eye/splice
  sensorBoundAt?: string | null;
  bollardId?: string | null; // current quay attachment point
  vesselId?: string | null; // transient: vessel moored on this line right now
}

/** Operator-tunable frequency severity bands (backend settings API). */
export interface PiezoBandSettings {
  minActiveHz: number;
  normalMaxHz: number;
  cautionMaxHz: number;
  updatedAt?: string | null;
}

/** One-time sensor onboarding state of a mooring line:
 *  PENDING(미연동) → DEVICE(피에조 실센서). VIRTUAL is retained for legacy demos. */
export type SensorMode = "PENDING" | "DEVICE" | "VIRTUAL";

/** Fixed quay-side mooring attachment point. Sensors belong to LineStatus. */
export interface Bollard {
  bollardId: string;
  siteId: string;
  berthId: string;
  positionM: number;
  label?: string | null;
  twinSlot?: number | null; // bound digital-twin post number (1-based)
  source?: string | null; // "PORT_MIS": created by the Port-MIS mooring sync
  createdAt: string;
  updatedAt: string;
}

export type SensorConnectivityStatus = "CONNECTED" | "DISCONNECTED" | "UNKNOWN";

/** Assignable physical hardware discovered from the AWS IoT Core registry. */
export interface PiezoSensor {
  sensorId: string;
  thingName: string;
  displayName: string;
  sensorKind: "PIEZO";
  source: "AWS_IOT_CORE";
  registrationStatus: "REGISTERED";
  connectivityStatus: SensorConnectivityStatus;
  lastConnectedAt?: string | null;
  lastSeenAt?: string | null;
  siteId?: string | null;
  berthId?: string | null;
  assignedLineId?: string | null;
  assignedBollardId?: string | null;
  assignedBollardLabel?: string | null;
  assignedVesselId?: string | null;
  assignedBerthId?: string | null;
  available: boolean;
}

export type VesselStatus = "BERTHED" | "APPROACHING" | "DEPARTED";

export interface Vessel {
  vesselId: string;
  name: string;
  siteId: string;
  berthId: string;
  imo?: string | null;
  vesselType?: string | null;
  lengthOverallM?: number | null;
  lat?: number | null;
  lon?: number | null;
  status: VesselStatus;
  createdAt: string;
  updatedAt: string;
  /** Port-MIS 실데이터 선박에서 등록한 경우의 원본 참조(호출부호·국적·총톤수·입항 일시). */
  callSign?: string | null;
  nationality?: string | null;
  grossTonnage?: number | null;
  portCallArrivedAt?: string | null;
  /** "PORT_MIS": Port-MIS 재항 선박 자동 계류(센서 없는 계류삭 세트). */
  source?: string | null;
  /** Port-MIS 출항 신고가 확인됐지만 관제사의 출항 처리가 필요한 경우 그 출항 시각. */
  portMisDepartedAt?: string | null;
}

export interface ClassProbabilities { NORMAL: number; CAUTION: number; DANGER: number; }

export interface GuidanceContent {
  riskLevel: RiskLevel;
  headline: string;
  situation: string;
  immediateActions: string[];
  followupActions: string[];
  citations: string[];
  confidence: "HIGH" | "MEDIUM" | "LOW";
}

export interface ResponseGuidance {
  schemaVersion: "1.0.0";
  type: "response.guidance.generated";
  traceId: string;
  eventId: string;
  generatedAt: string;
  lineId: string;
  vesselId?: string | null;
  siteId: string;
  riskLevel: RiskLevel;
  riskScore: number;
  source: "KB";
  alertDispatched: boolean;
  guidance: GuidanceContent;
}

export interface EventRecord {
  eventId: string;
  traceId: string;
  lineId: string;
  siteId: string;
  berthId: string;
  riskLevel: RiskLevel;
  riskScore: number;
  classProbabilities: ClassProbabilities;
  modelVersion: string;
  occurredAt: string;
  createdAt: string;
  features: Record<string, number | string>;
  context: Record<string, unknown>;
  snapbackZone?: SnapbackZone | null;
  alertMessage?: string | null;
  responseGuidance?: ResponseGuidance | null;
  acknowledged: boolean;
  acknowledgedAt?: string | null;
  workflowStatus: EventWorkflowStatus;
  workflowUpdatedAt?: string | null;
  workflowNote?: string | null;
  handledBy?: string | null;
}

export interface AlertRecord {
  alertId: string;
  eventId: string;
  lineId: string;
  riskLevel: RiskLevel;
  message: string;
  channel: string;
  sentAt: string;
  traceId: string;
  messageId?: string | null;
  smsRecipientCount?: number;
}

export interface TestAlertResult {
  event: EventRecord;
  alert: AlertRecord | null;
}

export interface SmsRecipient {
  recipientId: string;
  name: string;
  phoneNumber: string;
  siteId?: string | null;
  berthId?: string | null;
  role?: string | null;
  enabled: boolean;
  smsOptIn: boolean;
  notes?: string | null;
  lastNotifiedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

/** GET /v1/port/marine: 국립해양조사원 부산 조위관측소 실측(서버 5분 캐시). 결측 항목은 null. */
export interface MarineContext {
  source: "KHOA";
  station: { code: string; name: string | null; lat: number | null; lon: number | null };
  observedAt: string;
  tideCm: number | null;
  tideTrend: "RISING" | "FALLING" | "STEADY" | null;
  windSpeedMs: number | null;
  windDirDeg: number | null;
  gustMs: number | null;
  airTempC: number | null;
  pressureHpa: number | null;
  waterTempC: number | null;
  currentSpeedMs: number | null;
  currentDirDeg: number | null;
  nextTide: { type: "HIGH" | "LOW"; at: string; levelCm: number | null } | null;
  /** 부산항도선사회 도선중단 기준(풍속 15 m/s) 대비 상태. 시정·UKC는 데이터 없음. */
  pilotage: Pilotage;
  pilotageEvents: { at: string; from: PilotageStatus; to: PilotageStatus; windMs: number | null; gustMs: number | null }[];
  fetchedAt: string;
  stale: boolean;
}

export type PilotageStatus = "NORMAL" | "APPROACHING" | "EXCEEDED" | "UNKNOWN";
export interface Pilotage {
  limitMs: number;
  warnMs: number;
  status: PilotageStatus;
}
export interface Exposure {
  beamMs: number;
  beamFraction: number;
  offBerth: boolean;
  high: boolean;
}
export type BerthCheckStatus = "PASS" | "MARGINAL" | "FAIL" | "UNKNOWN";
export interface BerthCheck {
  status: BerthCheckStatus;
  requiredM: number | null;
  berthM: number | null;
}
export interface Terminal {
  key: string;
  name: string;
  quayM: number;
  berths: number;
  berthM: number;
  seawardDeg: number;
}

/** GET /v1/port/calls: 해양수산부 Port-MIS 입출항 신고 기반 북항 화물선(서버 10분 캐시). */
export interface PortCallVessel {
  callSign: string;
  name: string;
  nationality: string;
  type: string;
  kind: "container" | "bulk" | "tanker" | "generic";
  grossTonnage: number | null;
  berth: string;
  arrivedAt: string | null;
  departureEta: string | null;
  loaEstimateM: number | null;
  beamEstimateM: number | null;
  terminal: { name: string; berthM: number; seawardDeg: number } | null;
  berthCheck: BerthCheck;
  /** 재항 선박에만 있음 */
  hoursInPort?: number;
  longStay?: boolean;
  exposure?: Exposure | null;
  event?: "ARRIVAL" | "DEPARTURE";
  at?: string;
}
export interface PortCalls {
  source: "MOF_PORT_MIS";
  portAuthority: { code: string; name: string };
  window: { from: string; to: string };
  inPort: PortCallVessel[];
  recent: PortCallVessel[];
  reportsScanned: number;
  truncated: boolean;
  fetchedAt: string;
  stale: boolean;
  wind: { windSpeedMs: number | null; gustMs: number | null; windDirDeg: number | null; observedAt: string; pilotage: Pilotage } | null;
  terminals: Terminal[];
  defaultTerminal: string;
  /** 시연 모드 예시 데이터 표시 */
  sample?: boolean;
}

export type PortLogKind = "PORT_ARRIVAL" | "PORT_DEPARTURE" | "RISK_EVENT" | "ALERT" | "VESSEL_STATUS" | "WIND_THRESHOLD";
export interface PortLogEntry {
  at: string;
  kind: PortLogKind;
  source: "PORT_MIS" | "SENSOR" | "ALERT" | "MANAGED" | "KHOA";
  title: string;
  detail: string;
  vesselName?: string;
  callSign?: string;
  berth?: string;
  shipKind?: PortCallVessel["kind"];
  grossTonnage?: number | null;
  lineId?: string;
  riskLevel?: RiskLevel;
  riskScore?: number;
  eventId?: string;
  status?: PilotageStatus;
}
export interface PortLog {
  from: string;
  to: string;
  entries: PortLogEntry[];
  truncated: boolean;
  unavailable: string[];
  generatedAt: string;
}

export interface DashboardSummary {
  totalLines: number;
  riskCounts: Record<RiskLevel, number>;
  activeDangerEvents: number;
  totalEvents: number;
  totalAlerts: number;
  totalSmsRecipients?: number;
  totalVessels?: number;
  totalBollards?: number;
  generatedAt: string;
  recentEvents: EventRecord[];
}

/** Latest physical reading delivered over the dashboard WebSocket. */
export interface LiveSensorReading {
  lineId: string;
  eventId: string;
  occurredAt: string;
  receivedAt: string;
  sensorKind: "PIEZO";
  sensorId?: string | null;
  freqHz: number;
  loadRatio?: number | null;
}

/** Result of the berthing workflow (POST /v1/vessels/{id}/berthing). */
export interface BerthingResult {
  vessel: Vessel;
  attachedLineIds: string[];
}

/** Result of the departure workflow (POST /v1/vessels/{id}/departure). */
export interface DepartureResult {
  vessel: Vessel;
  releasedLineIds: string[];
}

/** ws-risk-message.v1 */
export type WsType =
  | "line.status.updated"
  | "sensor.reading.received"
  | "risk.caution.detected"
  | "risk.danger.detected"
  | "snapback.zone.updated"
  | "alert.sent"
  | "device.offline";

export interface WsMessage {
  type: WsType;
  version: string;
  traceId: string;
  sentAt: string;
  data: {
    lineId: string;
    riskLevel: RiskLevel;
    riskScore: number;
    /** Newly persisted event that produced this risk snapshot. */
    lastEventId?: string;
    occurredAt?: string;
    snapbackZone?: SnapbackZone | null;
    alertMessage?: string;
    responseGuidance?: ResponseGuidance | null;
    smsRecipientCount?: number;
    deviceOnline?: boolean;
    lastSeenAt?: string;
    /** Whether this event still owns the line's latest status snapshot. */
    statusCurrent?: boolean;
    measurement?: {
      sensorKind: "PIEZO";
      eventId: string;
      sensorId?: string;
      freqHz: number;
      loadRatio?: number;
    };
  };
}

export type RealtimeConnectionState =
  | "disabled"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "offline";

/** Shared live state provided by the authed layout via router Outlet context. */
export interface LiveData {
  lines: LineStatus[];
  vessels: Vessel[];
  bollards: Bollard[];
  summary: DashboardSummary | null;
  loaded: boolean;
  error: string | null;
  reload: () => void;
  realtimeState: RealtimeConnectionState;
  lastRealtimeAt: string | null;
  liveReadings: Record<string, LiveSensorReading>;
  /** 최근 주의·위험 경보의 AI 대응 가이드(대시보드 오른쪽 열 맨 위). */
  guidance?: GuidanceSnapshot | null;
  /** 시연 모드의 메모리 쓰기 작업. 없으면 운영 REST API를 사용함. */
  mooring?: MooringOps;
}

/** 실데이터 선박 접안 등록에 쓰는 쓰기 작업(운영: REST, 시연: 메모리 상태). */
export interface MooringOps {
  createVessel(body: {
    name: string; siteId: string; berthId: string; status: VesselStatus; vesselType?: string; lengthOverallM?: number;
    callSign?: string; nationality?: string; grossTonnage?: number; portCallArrivedAt?: string;
  }): Promise<Vessel>;
  attachLine(lineId: string, vesselId: string): Promise<unknown>;
  createLine(body: { siteId: string; berthId: string; bollardId: string; vesselId: string }): Promise<unknown>;
}

export interface GuidanceSnapshot {
  eventId?: string | null;
  lineId: string;
  riskLevel: RiskLevel;
  riskScore: number;
  at: string;
  guidance?: GuidanceContent | null;
  message?: string | null;
}

/** WebSocket frames streamed by the AI assistant for one question (`requestId`).
 *  Order: start → (thinking | progress | delta)* → done | error. See docs/docs/operations/ai-assistant.md. */
interface AssistantFrameBase {
  requestId: string;
  conversationId: string;
  sentAt: string;
}
export type AssistantFrame =
  | (AssistantFrameBase & { type: "assistant.start" })
  | (AssistantFrameBase & { type: "assistant.progress"; tool: string; label: string })
  | (AssistantFrameBase & { type: "assistant.thinking"; text: string })
  | (AssistantFrameBase & { type: "assistant.delta"; text: string })
  | (AssistantFrameBase & { type: "assistant.done"; answer: string; stopReason: string | null; notice: string | null })
  | (AssistantFrameBase & { type: "assistant.error"; code: string; message: string });
