# AE-Sentinel Frontend

음향 방출(AE) 기반 계류삭(홋줄) 파단 예측·스냅백 위험구역 실시간 **관제 대시보드**.
부산항 배경의 3D 디지털 트윈 위에서 선박 접안·계류삭 상태·볼라드 매핑·위험반경을
실시간으로 보여주고, 선박/계류삭/볼라드 관리와 이벤트 이력을 제공한다.

화면 디자인 규칙(토큰, 밝은·어두운 화면, 글자 크기, 화면 구성)은 [프론트엔드 디자인 시스템](../docs/docs/architecture/design.md)이 기준입니다.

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
| `/` | 관제 대시보드 — 부산항 디지털 트윈 (`?vessel=` 선택 선박) | 필요 |
| `/stats` | 통계 — 기간·선석별 주의·위험 이벤트 집계, 직전 기간 대비 | 필요 |
| `/report` | 리포트 — 기간 요약 1장, 브라우저 인쇄·PDF 저장 | 필요 |
| `/events` | 이벤트 이력 (필터·상세·확인) | 필요 |
| `/vessels` | 선박 · 계류삭 관리 (CRUD + 접안/출항) | 필요 |
| `/recipients` | SMS 수신자 관리 | 필요 |
| `/settings` | 환경 설정 (위험 판정 대역) | 필요 |
| `/demo` | 공개 시연 — 백엔드/로그인 없이 시뮬레이션 데이터로 트윈 구동 | 공개 |

---

## 화면 갤러리 (와이어프레임)

> 아래 캡처는 실제 렌더링 화면이다. 트윈/상세 화면은 `/demo`(시뮬레이션),
> 관리 화면은 목업 데이터로 캡처했다.
>
> 주: 캡처는 2026-11-24 리디자인(상단바·사이드바·오른쪽 열 구성, SUIT 글꼴, 밝은·어두운 화면) 이전 화면입니다. 새 화면 캡처는 아직 반영하지 않았습니다.

### 인증

| 로그인 |
|---|
| ![로그인](wireframes/screens/01-login.png) |
| Cognito 이메일/비밀번호 + Google 소셜 로그인. |

### 관제 대시보드 — 디지털 트윈

화면 틀은 상단바(로고, 선석 토글, 대시보드·통계·리포트·이벤트 탭, 실시간 연결 상태, 사용 가이드, 화면 테마, 로그아웃), 왼쪽 사이드바(전체 현황, 선박 목록, 관리 메뉴), 본문으로 구성됩니다.

대시보드 본문은 맨 위 KPI 띠(선박 수, 계류삭 정상·주의·위험 수), 왼쪽 3D 트윈 카드, 오른쪽 AI 대응 가이드(트윈과 같은 높이), 트윈 아래 가로 3칸(부산항 해양 실측, 북항 재항 선박, 최근 이벤트)입니다. 첫 조회 전에는 각 자리에 스켈레톤을 표시합니다. 계류삭 목록은 왼쪽 사이드바에서 선택한 선박 아래에 펼쳐지며, 계류삭을 누르면 상세 창이 열립니다. 3D 장면의 낮/밤은 현재 시각을 따르고, 화면 테마(밝은·어두운)는 장면 위 HUD와 패널에만 적용됩니다. 3D 장면 위에는 위험 경보 배너(상단), 범례·조작 힌트(왼쪽 아래), 시계(오른쪽 아래)만 표시합니다.

선택 선박은 주소 `?vessel=<vesselId>`로 공유합니다. 사이드바 선박 목록, 선석 토글, 3D 장면 클릭이 같은 값을 사용하고, 값이 바뀌면 카메라가 해당 선박의 계류삭 시점으로 이동합니다.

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
| 집결지 | 안벽 중앙 x, z -46m 1곳(크레인 뒷다리와 첫 야적 열 사이), 녹색 링은 항상, "집결지" 태그는 위험 반경이 있을 때만 표시(평상시 선박 태그와 겹침 방지) |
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
  components/     # AppLayout, Shell(상단바·사이드바·선석 토글), Panel, RiskStatus, MarinePanel, AssistantChat, CountUp,
                  #   charts(SVG 차트), PeriodFilter, VesselDetail/Form, LineForm,
                  #   BollardDetail/Form, Modal
  features/       # Dashboard, TwinDemo, Statistics, Report, ControlLog(관제일지), VesselsManage,
                  #   EventsHistory, LineDetail, EventDetail, RopeScene
  twin/           # 디지털 트윈: PortScene(3D), Hud, DigitalTwin, layout,
                  #   palette, daylight, demo, port 윈도 피처,
                  #   people(작업자 시뮬레이션), Workers, SceneFx(그림자·AO)
  twin/models/    # 실사화 형상: QuayFixtures, MooringRig, QuaySurface,
                  #   StsCrane, Backdrop, ShipGlb(선박 GLB), ShipMarkings(선명·흘수 표시),
                  #   hullShape(선체 단면), City, SkylinePanorama,
                  #   ContainerStacks(야드 컨테이너), SeaSurface(바다 셰이더)
  twin/overlays/  # ControlOverlay(실데이터 선박·횡풍·선석 띠), ReplayBar(관제일지 재생),
                  #   RealVesselCard(실데이터 선박 접안 등록·볼라드 선택)
  lib/            # api, types, config, amplify, useWebSocket, acoustic,
                  #   theme(밝은·어두운 화면), stats(통계 집계), useAbnormalEvents,
                  #   northPort(북항 관제 보조 훅·규칙·예시 데이터)
scripts/blender/  # ships.py(선박 GLB·굽기 아틀라스 생성), build-ships.sh(생성·meshopt·WebP 변환),
                  #   city_assets.py(파사드·원경 띠)
public/  twin/(하늘·콘크리트·도시 에셋, ships/ 선박 GLB·굽기 아틀라스, credits.html)  wireframes/(screens 캡처)  tests/
```

## 주요 컴포넌트

- **`twin/PortScene.tsx`** — R3F 3D 씬: 안벽·볼라드·선박·계류삭·크레인·컨테이너
  야드·부산항대교, 낮/밤 셰이더, 위험반경·비콘, 클릭 상호작용(선박/볼라드/계류삭).
- **`twin/models/`** — 북항 실사화 형상: 볼라드·방충재(`QuayFixtures`), 계류 연결부·센서 장비
  (`MooringRig`), PBR 안벽 표면(`QuaySurface`), STS 크레인(`StsCrane`), 사장교·산지(`Backdrop`),
  선종별 Blender 생성 선박 GLB와 AO·웨더링 굽기 아틀라스(`ShipGlb`, 생성 스크립트 `scripts/blender/ships.py`),
  선명·IMO·흘수 눈금·만재흘수선 디칼(`ShipMarkings`), 회전 레이더와 야간 항해등,
  CC0 파사드 도시 블록과 밤 창문(`City`), CC BY-SA 사진 원경 띠(`SkylinePanorama`),
  ISO 20·40피트 야드 컨테이너(`ContainerStacks`), 노멀 2층·프레넬 반사·거품 바다 셰이더(`SeaSurface`).
  치수, 에셋 출처, 교체 절차는 [`docs/docs/architecture/twin-photoreal-assets.md`](../docs/docs/architecture/twin-photoreal-assets.md)가 기준입니다.
- **`twin/people.ts`** — 안벽 작업자 배회·위험 반경 대피 시뮬레이션(three/react 의존 없음).
- **`twin/Workers.tsx`** — 작업자 클레이 인형 InstancedMesh 표시와 집결지 마커.
- **`twin/SceneFx.tsx`** — 장면 전체의 태양 그림자(타깃 추종 그림자 범위)와 GTAO 주변광 차폐. 불투명 조명 재질만 그림자·AO에 참여하고, 하늘·바다·글로·위험 반경·클릭 영역은 AO 뒤에 그립니다. 느린 PC에서는 AO, 그림자 순서로 자동으로 끕니다. 기준은 [`twin-photoreal-assets.md`](../docs/docs/architecture/twin-photoreal-assets.md) 9절입니다.
- **`twin/DigitalTwin.tsx`** — 대시보드 구성(KPI 띠 + 3D 트윈 카드 + AI 대응 가이드 + 트윈 아래 가로 3칸), 선택/포커스 카메라(선박 선택 시 안벽
  쪽에서 계류삭을 정면으로 보는 시점), 상세 슬라이드오버 오케스트레이션.
- **`twin/Hud.tsx`** — 3D 장면 위 오버레이(경보 배너·범례·시계)와 대시보드 패널(KPI 띠, AI 대응 가이드, 최근 이벤트)과 계류삭 행(`LineRow`, 사이드바에서 재사용).
- **`components/AssistantChat.tsx`** — "AI 대응 가이드" 패널의 메신저형 대화. 질문은 `POST /v1/assistant/messages`로 보내고, 사고 과정·조회 단계·답변은 WebSocket `assistant.*` 프레임(`lib/assistantBus.ts`가 전달)으로 스트리밍 표시합니다. 시연 모드에서는 예시 대화 1건과 안내를 표시합니다.
- **`components/CountUp.tsx`** — 숫자 변동 460ms 애니메이션(`useCountUp`, `CountUp`). KPI 띠, 해양 실측, 북항 재항 선박 수, 통계 개요에 사용합니다. 기준 문서는 [`docs/docs/operations/ai-assistant.md`](../docs/docs/operations/ai-assistant.md)입니다.
- **`components/MarinePanel.tsx`** — 트윈 아래 "부산항 해양 실측" 패널.
- **`twin/overlays/TerminalLabels.tsx`** — 트윈 부두 구간 이름(신선대부두 등). 구간 계산은 `twin/layout.ts`(`TERMINAL_SECTIONS`)이며, 기준은 [`docs/docs/operations/north-port-control.md`](../docs/docs/operations/north-port-control.md) 7-3·7-4절입니다.
- **`components/Skeleton.tsx`** — 로딩 스켈레톤(`Skel` 블록, `Skeleton` 묶음: rows·tiles·summary·table·cards). `Panel`의 `skeleton` 속성으로 패널별 모양을 지정합니다. 기준은 [`docs/docs/architecture/design.md`](../docs/docs/architecture/design.md) 7-3절입니다. `GET /v1/port/marine`(국립해양조사원 부산 조위관측소)과 도선 풍속 기준(15 m/s) 상태를 표시합니다. 데이터는 `lib/northPort.ts`의 `useMarine`이 5분마다 조회하고, 시연 모드에서는 "예시" 데이터만 사용합니다. 연동 규칙은 [`docs/docs/operations/port-open-data.md`](../docs/docs/operations/port-open-data.md)가 기준입니다.
- **`components/PortCallsPanel.tsx`** — "북항 재항 선박" 요약 카드. 화물선·점검 필요 척수와 점검 필요 선박 최대 3척만 표시합니다.
- **`features/PortCallsPage.tsx`** · **`components/PortCallModal.tsx`** — "입출항" 탭(`/calls`, 필터·정렬·최근 24시간 입출항)과 실데이터 선박 상세 모달. 모달의 "접안 등록 · 계류삭 연결"은 `/?register=<호출부호>`로 등록 카드를 엽니다.
- **`lib/northPort.ts`** — 북항 관제 보조 훅(`useMarine`, `usePortCalls`), 상태 라벨, 횡풍·선석 계산(백엔드 `north_port.py`와 같은 식), 시연 모드 예시 데이터.
- **`twin/overlays/ControlOverlay.tsx`** — 3D 장면 안의 실데이터 선박(최대 6척, "실데이터 · 센서 없음"), 횡풍 노출 강조, 안벽 선석 길이 띠. 실데이터 선박을 누르면 접안 등록 카드가 열리고, 등록 중에는 볼라드 후보·선택 링을 표시합니다.
- **`twin/overlays/RealVesselCard.tsx`** · **`lib/realVesselMooring.ts`** — 실데이터 선박을 관리 선박으로 등록하고 고른 볼라드에 계류삭을 연결합니다(빈 계류삭 연결 또는 센서 미연결 계류삭 생성). 운영은 REST, 시연은 `twin/demo.ts`의 메모리 처리. 절차는 [`docs/docs/operations/north-port-control.md`](../docs/docs/operations/north-port-control.md) 7-2절이 기준입니다.
- **`twin/overlays/ReplayBar.tsx`** — 관제일지 재생(`/?replay=<from>~<to>`): 기록을 한 건씩 넘기며 계류삭 위험 단계와 재항 선박을 그 시각 기준으로 표시.
- **`features/ControlLog.tsx`** — 관제일지 화면(`/log`): 입출항·위험 판정·경보·선박 상태·도선 풍속 기준 변화, 기간·구분 필터, CSV 내보내기. 규칙은 [`docs/docs/operations/north-port-control.md`](../docs/docs/operations/north-port-control.md)가 기준입니다.
- **`components/Shell.tsx`** — 화면 틀(상단바·사이드바·743px 이하 서랍), 선석 토글, 선박 목록, 테마 버튼.
- **`features/Statistics.tsx` · `features/Report.tsx`** — 주의·위험 이벤트 최신 200건(`GET /v1/events?riskLevel=ABNORMAL&limit=200`)을 화면에서 집계. 기간 안 이벤트가 200건을 초과하면 누락 시작 시각을 안내합니다.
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
