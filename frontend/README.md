# AE-Sentinel Frontend

음향 방출(AE) 기반 계류삭(홋줄) 파단 예측·스냅백 위험구역 실시간 **관제 대시보드**.
부산항 배경의 3D 디지털 트윈 위에서 선박 접안·계류삭 상태·볼라드 매핑·위험반경을
실시간으로 보여주고, 선박/계류삭/볼라드 관리와 이벤트 이력을 제공한다.

## 기술 스택

| 영역 | 사용 기술 |
|---|---|
| 프레임워크 | React 18 + TypeScript + Vite |
| 3D 트윈 | three.js · @react-three/fiber · @react-three/drei (커스텀 셰이더 하늘/바다) |
| 라우팅 | react-router-dom v6 |
| 인증 | AWS Amplify (Amazon Cognito · Google 소셜 로그인) |
| 실시간 | WebSocket (`ws-risk-message.v1`) — 위험도 갱신 실시간 반영 |
| 아이콘 | lucide-react |

## 화면 구성 (라우트)

| 경로 | 화면 | 인증 |
|---|---|---|
| `/login` | 로그인 (Cognito · Google) | 공개 |
| `/` | 관제 대시보드 — 부산항 디지털 트윈 | 필요 |
| `/vessels` | 선박 · 계류삭 관리 (CRUD + 접안/출항) | 필요 |
| `/events` | 이벤트 이력 (필터·상세·확인) | 필요 |
| `/demo` | 공개 시연 — 백엔드/로그인 없이 시뮬레이션 데이터로 트윈 구동 | 공개 |

---

## 화면 갤러리 (와이어프레임)

> 아래 캡처는 실제 렌더링 화면이다. 트윈/상세 화면은 `/demo`(시뮬레이션),
> 관리 화면은 목업 데이터로 캡처했다.

### 인증

| 로그인 |
|---|
| ![로그인](wireframes/screens/01-login.png) |
| Cognito 이메일/비밀번호 + Google 소셜 로그인. |

### 관제 대시보드 — 디지털 트윈

현재 시각에 따라 낮/밤이 자동 전환된다. 계류삭 색상(위험 빨강 · 주의 노랑 · 정상
녹색), 볼라드 매핑, 위험 시 스냅백 위험반경과 상단 경보 배너, 반투명 글래스 HUD
(좌상단 관제 리스트 · 우상단 KPI · 우하단 시계 · 좌하단 범례·조작 힌트).

| 낮 (day) | 밤 (night) |
|---|---|
| ![트윈 낮](wireframes/screens/02-twin-day.png) | ![트윈 밤](wireframes/screens/03-twin-night.png) |

| 위험 상태 — 경보 배너 + 스냅백 위험반경 |
|---|
| ![트윈 위험](wireframes/screens/04-twin-danger.png) |

### 안벽 작업자 배회·위험 반경 대피

안벽에는 작업자 60명이 실제 크기(키 약 1.62m)의 클레이 인형으로 표시됩니다. 인형 모양과 걷기 동작은 `_maestro` 재실자 인형과 같습니다. 기본 카메라 거리에서는 몇 픽셀로 보이므로, 볼라드나 선박을 선택해 확대하면 식별할 수 있습니다.

| 항목 | 규칙 |
|---|---|
| 배회 범위 | 안벽 끝에서 육지 쪽 z -1.5 ~ -48m 띠, 각자 배정된 볼라드 x ± 35m |
| 배정 볼라드 | 계류삭이 연결된 볼라드 중 무작위 1개, 연결된 볼라드가 없으면 전체 볼라드 |
| 회피 대상 | 볼라드(반경 1.6m, 게이트웨이 상자와 경광등 포함), 크레인 다리(반경 2.8m), 활성 위험 반경 |
| 보행 | 속도 0.68~1.18m/s, 한 번에 2~25m 이동 후 2.5~9.5초 정지 |
| 대피 기준 | 위험(DANGER) 계류삭이 연결된 볼라드의 스냅백 반경, 주의 단계는 대피 안 함 |
| 대피 반경 | `snapbackRadius()` 값(`radiusMeters`, 기본 30m, 10~80m 범위)으로 화면 링과 같은 값 |
| 대피 동작 | 반경 안 인원만 3.5m/s로 집결지까지 직선 이동, 반경 밖 인원은 반경을 지나는 경로 재계획 |
| 집결지 | 안벽 중앙 x, z -46m 1곳(크레인 뒷다리와 첫 야적 열 사이), 녹색 링과 "집결지" 태그로 표시 |
| 집결지가 반경 안일 때 | 해당 반경 중심에서 집결지 방향으로 반경 + 5m 지점 사용 |
| 경보 해제 후 | 모든 위험 반경이 사라지면 집결지 인원이 배정 볼라드 근처로 복귀 |

대피 경로는 집결지까지의 직선입니다. 반경 반대편에 있던 인원은 볼라드 근처를 지나며, 반경을 벗어나는 데 최대 2r/3.5초가 걸립니다(r 28m 기준 16초). 시뮬레이션 코드는 `twin/people.ts`, 표시 코드는 `twin/Workers.tsx`입니다.

### 상세 슬라이드오버 (3D 트윈에서 클릭)

| 계류삭 상세 (LineDetail) | 선박 상세 (VesselDetail) |
|---|---|
| ![계류삭 상세](wireframes/screens/05-line-detail.png) | ![선박 상세](wireframes/screens/06-vessel-detail.png) |
| 실시간 상태 + 3D 홋줄 + **AE 이벤트 분석** + 스냅백. DEVICE는 실 이벤트가 없으면 수신 대기, VIRTUAL만 합성값을 표시. | 선박 제원(IMO·선종·LOA·선석·위치) + 계류삭별 센서와 현재 연결 볼라드 목록. |

| 볼라드 상세 (BollardDetail) |
|---|
| ![볼라드 상세](wireframes/screens/07-bollard-detail.png) |
| 안벽 연결 위치 정보 + 연결 계류삭(최대 2). 센서 온보딩은 각 계류삭 상세에서 수행. |

### 관리 (CRUD)

| 선박 · 계류삭 관리 | 선박 추가 폼 |
|---|---|
| ![선박 관리](wireframes/screens/08-vessels-manage.png) | ![선박 폼](wireframes/screens/09-vessel-form.png) |
| 선박을 펼치면 계류삭별 피에조 센서 선택·볼라드 연결·위험도 관리, 접안/출항 처리. | 선박 제원 입력 모달. 계류삭·볼라드 폼도 동일 패턴. |

| 이벤트 이력 |
|---|
| ![이벤트 이력](wireframes/screens/10-events-history.png) |
| 라인·위험도 필터, 이벤트별 위험도·점수·확인(Ack) 상태, 상세(ML 분석) 진입. |

---

## 디렉토리 구조

```text
src/
  auth/           # AuthProvider, RequireAuth, Login (Cognito/Amplify)
  components/     # AppLayout, TopNav, VesselDetail/Form, LineForm,
                  #   BollardDetail/Form, Modal
  features/       # Dashboard, TwinDemo, VesselsManage, EventsHistory,
                  #   LineDetail, EventDetail, RopeScene
  twin/           # 디지털 트윈: PortScene(3D), Hud, DigitalTwin, layout,
                  #   palette, daylight, demo, port 윈도 피처,
                  #   people(작업자 시뮬레이션), Workers
  twin/models/    # 실사화 형상: QuayFixtures, MooringRig, QuaySurface,
                  #   StsCrane, Backdrop
  lib/            # api, types, config, amplify, useWebSocket, acoustic
public/  twin/(CC0 하늘·콘크리트 에셋, credits.html)  wireframes/(screens 캡처)  tests/
```

## 주요 컴포넌트

- **`twin/PortScene.tsx`** — R3F 3D 씬: 안벽·볼라드·선박·계류삭·크레인·컨테이너
  야드·부산항대교, 낮/밤 셰이더, 위험반경·비콘, 클릭 상호작용(선박/볼라드/계류삭).
- **`twin/models/`** — 북항 실사화 형상: 볼라드·방충재(`QuayFixtures`), 계류 연결부·센서 장비
  (`MooringRig`), PBR 안벽 표면(`QuaySurface`), STS 크레인(`StsCrane`), 사장교·산지(`Backdrop`).
  치수, 에셋 출처, 교체 절차는 [`docs/docs/architecture/twin-photoreal-assets.md`](../docs/docs/architecture/twin-photoreal-assets.md)가 기준입니다.
- **`twin/people.ts`** — 안벽 작업자 배회·위험 반경 대피 시뮬레이션(three/react 의존 없음).
- **`twin/Workers.tsx`** — 작업자 클레이 인형 InstancedMesh 표시와 집결지 마커.
- **`twin/DigitalTwin.tsx`** — 씬 + HUD 조합, 선택/포커스 카메라(선박 선택 시 안벽
  쪽에서 계류삭을 정면으로 보는 시점), 상세 슬라이드오버 오케스트레이션.
- **`twin/Hud.tsx`** — 반투명 관제 HUD(선박·계류삭 리스트, KPI, 경보 배너, 범례).
- **`features/LineDetail.tsx`** — 계류삭 실시간 상세 + AE 이벤트 특징량(v2) 표시.
- **`components/BollardDetail.tsx`** — 볼라드 위치 정보 + 연결된 계류삭 관리.
- **`features/LineDetail.tsx`** — 계류삭별 피에조 센서 목록 조회·클릭 연동 + 실시간 상세.
- **`components/AppLayout.tsx`** — REST 초기 로드(lines·vessels·bollards·summary)
  + WebSocket 구독으로 위험도·피에조 값·센서 온라인 상태를 실시간 갱신하고,
  재연결 시 REST로 누락 상태를 보정.

## 데이터 흐름

```text
IoT(피에조 값) → Backend(추론·저장) ──REST──▶ AppLayout 초기/재연결 동기화
                                  └─WebSocket─▶ 값·위험도·온라인 상태 즉시 반영
사용자 클릭(선박/볼라드/계류삭) → 상세 슬라이드오버(REST getEvent 등)
```

## 실행

```bash
npm install
npm run dev       # 개발 서버 (http://localhost:5173)
npm run build     # 타입체크 + 프로덕션 번들
npm run preview   # 번들 미리보기
```

- 공개 시연: `http://localhost:5173/demo` (백엔드·로그인 불필요).
  낮/밤 고정 파라미터: `/demo?tod=13`(낮) · `?tod=23`(밤).
- 환경 변수(`.env`): `VITE_API_BASE`, `VITE_WS_URL`, `VITE_USER_POOL_ID`,
  `VITE_USER_POOL_CLIENT_ID`, `VITE_COGNITO_DOMAIN`, `VITE_AWS_REGION`,
  `VITE_ENABLE_GOOGLE`. (`.env.example` 참조)

## 계약 기준

- docs canonical source: `../docs` (`AWS-PBL-6/docs`)
- 이벤트/추론/실시간 계약: `../docs/packages/contracts/schemas/`
  (`iot/ae-feature-event.v2.json`, `ml/inference-request.v2.json`,
  `websocket/ws-risk-message.v1.json`)
