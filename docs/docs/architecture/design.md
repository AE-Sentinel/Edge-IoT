# AE-Sentinel 프론트엔드 디자인 시스템

> 분류: 현행 아키텍처 · UI/UX
>
> **요약** (기준일 2026-11-24)
>
> - 사용자 제공 레퍼런스(부록 A, 보라 `#7132f5` 계열)의 토큰과 스타일만 적용합니다. 레퍼런스 브랜드 이름·로고·전용 폰트는 화면에 쓰지 않습니다.
> - 글꼴은 SUIT Variable 1종입니다. 본문 16px, 가장 작은 글자 14px로 40대 관제 이용자를 기준으로 합니다.
> - 밝은 화면과 어두운 화면을 상단바 버튼으로 전환합니다. 첫 표시는 저장값을 쓰고, 저장값이 없으면 OS 설정을 따릅니다.
> - 화면 구성은 `_maestro` 프론트엔드 대시보드(상단바·왼쪽 사이드바·오른쪽 패널 열)를 따릅니다.
> - 통계(`/stats`)와 리포트(`/report`) 화면을 추가했습니다. 두 화면은 주의·위험 이벤트 최신 200건을 화면에서 집계합니다.
>
> 이전 레퍼런스(Apple 계열 원문)는 2026-11-24에 현재 문서로 교체했습니다. 이전 원문은 git 이력에서 확인할 수 있습니다.

## 1. 적용 규칙

| 항목 | 적용 |
|---|---|
| 우선순위 | 시각 디자인은 이 문서가 기준. 코드 원본은 `frontend/src/styles.css` 맨 위 토큰 |
| 브랜드 요소 | 레퍼런스의 토큰·스타일만 참고. 레퍼런스 브랜드 이름, 로고, 일러스트는 화면에 사용 금지 |
| 글꼴 | SUIT Variable 1종(`index.html`에서 jsDelivr CSS 로드). 레퍼런스의 전용 폰트 2종은 라이선스 폰트라 미사용 |
| 숫자 | 표·눈금·시각처럼 세로 정렬이 필요한 숫자는 `font-variant-numeric: tabular-nums`, 큰 단독 숫자는 기본 비례 숫자 |
| 주 색상 | `--primary` `#7132f5`는 화면당 주 버튼 1개와 현재 선택 상태에만 사용. 상태 색·차트 시리즈로 재사용 금지 |
| 버튼 | 라운드 12px, 필 모양 금지. 주 버튼 높이 44px 이상, 보조 버튼은 회색 배경 `rgba(148,151,169,0.08)` |
| 아이콘 | lucide-react 1종만 사용, 이모지 금지 |
| 위험 단계 색 | 정상 녹색·주의 황색·위험 적색 계열 유지. 테마별 대비만 조정. 3D 장면 색(`SCENE_RISK`)은 별도 |
| 상태 표시 | 색 + 아이콘 + 글자. `components/RiskStatus.tsx`가 정상(원형 체크)·주의(삼각형)·위험(팔각형)·관제 대기(일시정지) 아이콘을 표시 |

## 2. 운영자 화면 기준

**이용자는 하루 종일 관제 화면을 보는 40대 운영자이며, 이 기준으로 글자 크기와 대비를 정합니다(2026-11-24 사용자 지시).**

| 항목 | 기준 |
|---|---|
| 글자 크기 | 본문 16px, 보조 문구·범례·표 머리·3D 장면 라벨 14px 이상, 핵심 수치 34px, 리포트 대표 수치 48px |
| 행간 | 본문 1.5배. 한 줄 제목·버튼·칩 제외 |
| 대비 | 본문 4.5:1 이상, 큰 글자·아이콘·차트 마크 3:1 이상 |
| 누름 영역 | 버튼·탭·목록 행 44px 이상, 표 안 소형 버튼 36px |
| 눈부심 | 페이지 바탕 `--page`는 옅은 회색, 카드만 흰색. 어두운 화면 글자는 순백 대신 `#e6e6e3` |
| 움직임 | 위험 경보 펄스, AI 답변 대기 점 3개, 진행 중 회전 아이콘만 반복. 숫자 변동은 값이 바뀔 때 460ms 1회(감속 곡선, 첫 표시는 그대로). OS의 동작 줄이기 설정이 켜져 있으면 모든 애니메이션을 1회 1ms로 축소하고 숫자는 즉시 교체 |
| 테마 | 상단바 버튼으로 전환, `localStorage` 키 `ae-theme`. 첫 표시는 `index.html` 인라인 스크립트가 본문 렌더 전에 `data-theme` 지정 |
| 3D 장면 | 장면의 낮·밤은 실제 시각(`?tod=` 고정 가능)을 따름. 화면 테마는 장면 위 HUD와 패널에만 적용 |

## 3. 색 토큰

| 토큰 | 밝은 화면 | 어두운 화면 | 용도 |
|---|---|---|---|
| `--page` | `#f4f4f7` | `#0e0f13` | 페이지 바탕 |
| `--canvas` | `#ffffff` | `#17181d` | 카드·입력·상단바·사이드바 |
| `--surface-soft` / `--surface-strong` | `#f7f7fa` / `#eeeef3` | `#1d1f25` / `#25272f` | 목록 행·눌림·트랙 |
| `--hairline` | `#dedee5` | `#2f313b` | 1px 구분선 |
| `--ink` | `#101114` | `#e6e6e3` | 본문·제목 |
| `--body` | `#30323f` | `#cfd0d8` | 설명 문장 |
| `--muted` | `#5f6278` | `#a3a6b8` | 보조 문구·기준 시각 |
| `--primary` | `#7132f5` | `#7132f5` | 주 버튼 채움·선택 표시 |
| `--primary-dark` / `--primary-deep` | `#5741d8` / `#5b1ecf` | 같음 | 주 버튼 hover / 누름 |
| `--primary-subtle` | `rgba(133,91,251,0.16)` | `rgba(133,91,251,0.22)` | 선택 배경 |
| `--link` | `#7132f5` | `#e6e6e3` + 밑줄 | 글자 링크 |
| `--normal` | `#11784a` | `#4cc98a` | 정상 |
| `--caution` | `#9a5b00` | `#f0a63a` | 주의 |
| `--danger` | `#c4262e` | `#ff7070` | 위험 |
| `--chart-caution` / `--chart-danger` | `#c27d00` / `#9e1c2c` | `#c4862a` / `#b8323a` | 차트 마크 전용(9절) |
| `--shadow` | `rgba(0,0,0,0.03) 0 4px 24px` | `rgba(0,0,0,0.35) 0 4px 24px` | 카드 그림자 |

어두운 화면에서 보라 `#855bfb`는 카드 대비 4.12:1로 본문 기준에 미달합니다. 따라서 어두운 화면의 링크는 글자색과 밑줄로 표시하고, 보라색은 버튼 채움(흰 글자 6.04:1)과 선택 테두리에만 사용합니다.

## 4. 테마별 대비

WCAG 2.x 계산값입니다. 계산 스크립트는 이 문서 작성 때 실행했으며 저장소에는 포함하지 않았습니다.

| 조합 | 밝은 화면 카드 | 밝은 화면 바탕 | 어두운 화면 카드 | 어두운 화면 바탕 |
|---|---:|---:|---:|---:|
| 본문 `ink` | 18.88 | 17.20 | 14.17 | 15.32 |
| 설명 `body` | 12.70 | 11.57 | 11.54 | 12.47 |
| 보조 `muted` | 5.99 | 5.46 | 7.35 | 7.94 |
| 정상 `normal` | 5.51 | 5.02 | 8.46 | 9.15 |
| 주의 `caution` | 5.43 | 4.94 | 8.63 | 9.32 |
| 위험 `danger` | 5.73 | 5.22 | 6.59 | 7.12 |
| 보라 `primary`(글자) | 6.04 | 5.50 | 4.12(글자 미사용) | 4.46(글자 미사용) |
| 흰 글자 / `primary` 버튼 | 6.04 | 6.04 | 6.04 | 6.04 |

## 5. 글자 체계

| 역할 | 크기 | 굵기 | 행간 | 자간 |
|---|---|---|---|---|
| 리포트 대표 수치 | 48px | 700 | 1.17 | -1px |
| 페이지 제목(`.page-head h2`)·리포트 제목 | 28px | 700 | 1.29 | -0.5px |
| KPI 수치(`.kval`) | 34px | 700 | 1.2 | -0.5px |
| 패널·카드 제목 | 20px | 700 | 1.3 | 기본 |
| 메뉴·탭·사이드바 항목 | 17px | 600~700 | 1.3 | 기본 |
| 본문·버튼·입력 | 16px | 400~600 | 1.5 | 기본 |
| 보조 문구·범례·표 머리·3D 라벨 | 14px | 400~700 | 1.4~1.5 | 기본 |

## 6. 컴포넌트 규칙

| 컴포넌트 | 클래스 | 규칙 |
|---|---|---|
| 주 버튼 | `.btn.btn-accent` | 보라 채움, 흰 글자, 라운드 12px, 높이 44px. 화면당 1개 |
| 보조 버튼 | `.btn.btn-ghost` | 회색 배경 + 1px 구분선, 글자 ink |
| 흰 버튼 | `.btn.btn-neutral` | 카드 배경 + 옅은 그림자 |
| 소형 버튼 | `.btn-sm` | 높이 36px, 14px, 표·패널 안 보조 동작 |
| 비활성 | `:disabled` | 같은 색의 옅은 톤 대신 회색 배경 `--surface-strong` + `--muted` 글자 |
| 상태 배지 | `.badge--{NORMAL,CAUTION,DANGER}` | 상태 색 10~12% 배경 + 상태 색 글자, 라운드 6px |
| 카드 | `.card` | 카드 배경, 1px 구분선, 라운드 16px, 그림자 `--shadow` |
| 패널 | `components/Panel.tsx` | 제목 + 기준 시각 + 보조 동작, 로딩은 콘텐츠 배치를 따른 스켈레톤(7-3절), 빈 상태 문구 |
| 입력 | `.input`, `.input-light`, `.select` | 높이 44~48px, 16px, 라운드 12px, 초점은 2px 보라 외곽선 |
| 초점 | `:focus-visible` | 2px `--focus` 외곽선, 간격 2px |

## 7. 화면 구성(`_maestro` 대응)

| `_maestro` 구성 | AE-Sentinel 구성 | 코드 |
|---|---|---|
| 상단바: 로고 | AES 클레이 로고 `public/aes-logo.svg`(높이 30px, 743px 이하 26px, 로그인 52px). 글자 대체 텍스트 "AE-Sentinel" | `components/Shell.tsx` `Shell`, `auth/Login.tsx` |
| 브라우저 탭 아이콘 | 같은 로고를 정사각형 viewBox 가운데에 둔 `public/favicon.svg` | `index.html` |
| 강조 표현 | 왼쪽 막대·한쪽만 둥근 모서리(반달형) 사용 금지. 선택은 회색 배경과 보라 글자, 경고 카드는 균일한 1px 테두리(2026-11-24 사용자 결정) | `styles.css` |
| 상단바: 메뉴 버튼 | 743px 이하에서만 표시, 사이드바 서랍 열기·닫기 | `components/Shell.tsx` `Shell` |
| 건물 토글(상태·현재 전력 목록) | 선석 토글(선박명·선석·위험 단계·계류삭 수 목록, 항목 2줄 48px). 센서 관제 선박 먼저, Port-MIS 자동 계류 선박은 뒤. 목록은 최대 420px(화면 높이 - 96px 이하)에서 스크롤하고, 열 때 현재 선박을 보이는 위치로 이동(2026-11-24 사용자 요청). 선택하면 해당 선박으로 이동 | `BerthToggle` |
| 운영·전력 분석·시뮬레이션 탭 | 대시보드·통계·리포트·이벤트 탭 | `MainTabs` |
| 오른쪽 도구(테마·로그아웃) | 실시간 연결 상태, 사용 가이드, 테마, 로그아웃 | `RealtimeStatus`, `GuideButton`, `ThemeButton`, `UserButton` |
| 사이드바: 전체 현황 | 전체 현황(선박 선택 해제) | `SideNav` |
| 사이드바: 층 목록(위층이 위) | 선박 목록(접안 → 접근 순, 이름·선석·위험 단계·계류삭 수). 센서 관제 선박 아래에 "Port-MIS 재항 N척 · 센서 없음" 묶음. "전체 현황"과 관리 메뉴는 고정, 선박 목록만 스크롤(2026-11-24 사용자 요청). 트윈에서 고른 선박은 목록에서 보이는 위치로 이동 | `SideNav` |
| 사이드바 아래: 기업 정보·기업 관리 | 관리 메뉴: 선박·계류삭, SMS 수신자, 환경 설정 | `AppLayout` |
| KPI 4칸 | KPI 띠: 선박(척), 계류삭 정상·주의·위험(개) | `twin/Hud.tsx` `KpiBand` |
| 왼쪽 열: 3D 트윈 + 도구 줄 | 3D 트윈 카드 + 도구 줄(테스트 경보, 볼라드 추가) | `twin/DigitalTwin.tsx` |
| 오른쪽 열: AI 운영 도우미 | AI 대응 가이드: 최근 주의·위험 경보 요약(상단 고정) + 메신저형 대화. 높이는 3D 트윈 카드와 같고 대화 영역이 남는 높이를 채움. 경보 요약은 카드 본문의 42%까지만 차지하고 넘치면 요약만 스크롤함. 추천 질문·입력창 높이는 고정 | `GuidancePanel`, `AssistantChat` |
| 트윈 아래 가로 3칸 | 부산항 해양 실측, 북항 재항 선박, 최근 이벤트. 칸 최소 너비 280px, 좁으면 줄바꿈(2026-11-24 사용자 결정) | `.dash-row` |
| 이상 감지·추천 패널 | 최근 이벤트 5건. 계류삭은 사이드바 선택 선박 아래에 위험 순서로 펼침(별도 카드 없음, 2026-11-24 사용자 결정) | `RecentEventsPanel`, `SideNav` + `LineRow` |
| 선택 선박 묶음 | 선택한 선박 항목 전체(선박 정보, "이 선박의 계류삭 N개" 제목, 들여쓴 계류삭 행, "선박 상세 보기")를 보라 테두리 하나로 감쌈. 계류삭 행은 카드 모양을 쓰지 않아 선박과 구분됨(2026-11-24 사용자 요청) | `SideNav` |
| 북항 재항 선박 | 대시보드 카드는 한 줄 요약(화물선·점검 필요 척수, 24시간 입출항)과 점검 필요 선박 최대 3척만 표시. 전체 목록은 상단 "입출항" 탭(`/calls`), 상세는 선박 모달(2026-11-24 사용자 결정) | `PortCallsPanel`, `PortCallsPage`, `PortCallModal` |
| 743px 이하 메뉴 서랍 | 같음 | `.side.open` |

| 너비 | 배치 |
|---|---|
| 1280px 이상 | KPI 4칸, [3D 트윈 2 : AI 대응 가이드 1], 아래 가로 3칸 |
| 1279px 이하 | KPI 2칸, 3D 트윈 아래로 AI 대응 가이드 이동(대화 영역 최대 440px). 상단바 도구는 아이콘만 표시 |
| 1023px 이하 | 관리 표·이벤트 행을 한 열로 쌓음, 탭 아이콘 숨김 |
| 743px 이하 | 사이드바 서랍, 탭은 상단바 아래 한 줄, 3D 범례 숨김 |

선택 선박은 주소 `?vessel=<vesselId>`로 공유합니다. 사이드바, 선석 토글, 3D 장면 클릭, 계류삭 패널이 같은 값을 사용합니다. 공개 시연 `/demo`도 같은 화면 틀을 사용하며, 탭과 관리 메뉴 대신 "시연 모드" 표시와 테마 버튼만 배치합니다.

AI 대응 가이드는 두 경로로 갱신합니다. 30초 주기 REST 동기화에서는 최신 이벤트 100건 중 가장 최근 주의·위험 이벤트의 `responseGuidance`를 사용합니다. 실시간 경로에서는 `risk.caution.detected`·`risk.danger.detected` WebSocket 메시지를 사용하며, 더 최근 값이 우선입니다.

### 7-1. AI 대응 가이드 대화(메신저형)

| 요소 | 규칙 |
|---|---|
| 메시지 | 질문은 오른쪽 말풍선(`--primary-subtle` 배경), AI 답변은 왼쪽 아이콘 + 말풍선 없는 본문. 각 메시지에 시각(HH:mm) |
| 사고 과정 | AI 답변 위의 접이식 블록. 진행 중에는 펼쳐서 사고 문장과 조회 단계(진행 중 회전 아이콘, 완료 체크)를 표시하고, 완료되면 "N단계 · 조회 항목" 한 줄로 접음. 다시 펼칠 수 있음 |
| 대기 표시 | 첫 프레임 전에는 점 3개. 사고·단계·답변이 오면 사라짐 |
| 입력 | 카드 맨 아래 입력창 + 보내기 버튼. Enter 전송, Shift+Enter 줄바꿈, 한글 조합 중 Enter는 전송하지 않음. 추천 질문 칩은 입력창 바로 위 가로 스크롤 |
| 스크롤 | 대화 영역 높이 최대 440px. 읽는 위치가 맨 아래에서 80px 이내일 때만 새 답변을 따라감. 질문을 보내면 맨 아래로 이동 |
| 시연 모드 | "예시" 표시가 붙은 고정 대화 1건(사고 과정 포함)을 보여 주고 입력은 비활성 |

배치 참고는 uibowl AI 분류의 뤼튼 메인 채팅(말풍선 배치, 하단 입력)과 매니패스트 채팅창(작업 화면 옆 좁은 대화창)입니다. 색, 문구, 로고는 가져오지 않았습니다.

### 7-2. 숫자 변동

KPI 띠, 해양 실측 값, 북항 재항 선박 수, 통계 개요 KPI는 값이 바뀔 때 이전 값에서 새 값까지 460ms 동안 감속하며 바뀝니다(`components/CountUp.tsx`, `_maestro`의 `useCountUp` 이식). 첫 표시는 값을 그대로 보여 레이아웃이 흔들리지 않습니다. 소수 자릿수는 표시 형식을 따르고, 0으로 줄어드는 중에 "-0"이 나오지 않게 처리합니다. 표·목록 행의 숫자는 움직이지 않습니다.

### 7-3. 로딩 스켈레톤

첫 조회 전에는 스피너 대신 실제 콘텐츠 자리에 회색 블록을 표시합니다(`components/Skeleton.tsx`, 넉터 앱 `Skeleton` 이식). 블록은 opacity만 1과 0.35 사이에서 700ms씩 바뀌며, 시스템의 동작 줄이기 설정이 켜져 있으면 정지합니다. 블록은 스크린리더에서 숨기고 "불러오는 중" 문구 하나만 읽힙니다.

| 위치 | 스켈레톤 모양 |
|---|---|
| KPI 띠 | 칸마다 값 블록 + 보조 문구 줄 |
| 사이드바 선박 목록 | 선박 카드 3개(빈 목록 안내 대신) |
| 3D 트윈 | 트윈 영역 전체 블록 |
| 부산항 해양 실측 | 출처 줄, 도선 기준 줄, 값 칸 6개 |
| 북항 재항 선박 | 요약 줄, 출처 줄, 선박 행 3개 |
| 관제일지·입출항 표 | 머리 줄 + 표 행 |
| 그 밖의 패널 | 목록 행 3개 |
| 통계·리포트 재조회 | 기존 화면 전체가 같은 주기로 깜빡임(`.is-loading`), 조작 막음 |
| 오래 걸리는 조회 | 2초가 지나면 스켈레톤 위에 조회 대상·보통 소요 시간·경과 초 표시(`slowNote`). 경과 초는 스크린리더에서 숨김. 입출항 탭, 북항 재항 선박 카드, 관제일지에 적용 |

## 8. 통계·리포트

| 항목 | 통계 `/stats` | 리포트 `/report` |
|---|---|---|
| 필터(한 줄) | 기간(오늘·7일·30일·직접 선택) + 선석 + 기간 표기 | 같음(인쇄 시 숨김) |
| 상단 | 개요 카드: 전체 이벤트, 위험, 주의, 평균 조치 소요 시간. 각 값에 직전 같은 길이 기간 대비 증감 | 제목, 기간, 발행 시각, 위험·주의 대표 수치 2개(직전 기간 대비) |
| 추이 | 대표 값 + 주의·위험 누적 막대(1일 이하 기간은 시간별, 그 외 일별) | 같은 차트 |
| 하단 | 위험 단계 분포(가로 막대, 조치 완료·미조치·오탐 건수), 이벤트 상위 5(선석·계류삭) | 주요 이벤트 10건(위험 우선, 점수·최신 순), 조치 현황(상태별 건수, 평균 조치 소요 시간) |
| 출력 | 화면 | 브라우저 인쇄·PDF 저장. 인쇄 시 상단바·사이드바·필터를 숨기고 밝은 화면 색으로 출력 |

| 데이터 규칙 | 내용 |
|---|---|
| 원본 | `GET /v1/events?riskLevel=ABNORMAL&limit=200`(주의·위험 최신 200건) |
| 상한 | 이벤트 API는 기간 조회가 없고 `limit` 최대 200. 받은 건수가 200건이고 가장 오래된 이벤트가 기간 시작보다 늦으면 "이전 이벤트는 포함되지 않음" 안내 표시 |
| 기준 시각 | `occurredAt`(측정 시각), 브라우저 현지 시각 |
| 평균 조치 소요 시간 | `workflowStatus = RESOLVED` 이벤트의 `workflowUpdatedAt - occurredAt` 평균. 완료 건이 없으면 "–" |
| 정상 측정 | 집계 제외(이벤트 목록과 같은 기준) |
| 직접 선택 | 시작일 0시 ~ 종료일 24시, 날짜를 역순으로 입력해도 정렬 |

집계 함수는 `frontend/src/lib/stats.ts`이고, 조회 훅은 `frontend/src/lib/useAbnormalEvents.ts`입니다. 2026-11-24 작업에서 기간 계산, 직전 기간, 선석 필터, 요약, 시간·일 구간, 상위 5, 상한 안내를 검증하는 assert 21개를 Node로 실행했고 모두 통과했습니다. 검증 스크립트는 저장소에 포함하지 않았습니다.

## 9. 차트

차트는 의존성 없이 SVG로 그립니다(`frontend/src/components/charts.tsx`).

| 항목 | 규칙 |
|---|---|
| 형태 | 구간별 주의·위험 누적 세로 막대, 항목별 가로 막대 |
| 막대 | 두께 24px 이하, 데이터 끝 4px 둥근 모서리, 기준선 쪽 직각, 누적 구간 사이 2px 바탕색 간격 |
| 축·눈금선 | 1px 실선, 눈금은 1·2·5 배수, 눈금 글자 14px |
| 범례 | 시리즈 2개라 항상 표시. 글자는 텍스트 토큰, 색은 옆 사각형으로만 표시 |
| hover·초점 | 막대 구간 전체가 hover·키보드 초점 대상, 툴팁에 구간·위험·주의 건수 |
| 표 보기 | 차트 아래 "표로 보기"에서 모든 값 확인 |
| 빈 기간 | 축을 0으로 그리고 "이 기간에 주의·위험 이벤트가 없습니다" 표시 |

차트 마크 색은 상태 색(`--caution`·`--danger`)과 별도 토큰입니다. 글자용 주의·위험 색은 색각 이상 시뮬레이션에서 서로 구분되지 않았습니다(밝은 화면 deutan ΔE 1.9). 그래서 dataviz 검사기(`validate_palette.js`)로 아래 값을 골랐습니다.

| 테마 | 주의 | 위험 | 바탕 | 검사 결과 |
|---|---|---|---|---|
| 밝은 화면 | `#c27d00` | `#9e1c2c` | `#ffffff` | 6개 항목 통과(deutan ΔE 19.8, 정상 시각 ΔE 23.0, 바탕 대비 3:1 이상) |
| 어두운 화면 | `#c4862a` | `#b8323a` | `#17181d` | 6개 항목 통과(deutan ΔE 14.7, 정상 시각 ΔE 19.4, 바탕 대비 3:1 이상) |

## 10. 참고 화면(uibowl)

통계·리포트·KPI 배치는 uibowl MCP로 조회한 실제 서비스 화면을 배치 참고용으로만 사용했습니다. 색, 문구, 로고, 일러스트는 가져오지 않았습니다.

| 참고 화면 | 반영 내용 |
|---|---|
| 사방넷 대시보드 | 상단 KPI 띠(큰 숫자 + 단위) |
| 클로브 AI 경영 실적 대시보드 | 리포트 카드(제목·기간 → 대표 수치 2개 → 범례 있는 막대 차트) |
| 아치캘린더 시간 분석 | 옅은 회색 바탕 위 흰 카드, 상단 필터 줄 |
| 메일침프 청중 분석 | 개요 카드의 KPI 4칸과 직전 기간 대비 증감 |
| 당근 비즈니스 통계 | 기간 필터 + 명시적 기간 표기, 차트 위 대표 값, 빈 기간도 축 표시 |
| 뤼튼 메인 채팅 (AI) | 대화창 말풍선 배치, 하단 고정 입력창 |
| 매니패스트 채팅창 (AI) | 작업 화면 옆 좁은 대화창 구성 |

## 부록 A. 사용자 제공 레퍼런스 원문(2026-11-24)

아래는 사용자가 제공한 레퍼런스 원문입니다. 토큰과 스타일만 참고하며, 원문의 브랜드 이름·전용 글꼴 지정은 1절 적용 규칙이 우선입니다.

```text
# Design System Inspired by Kraken

## 1. Visual Theme & Atmosphere
Kraken's website is a clean, trustworthy crypto exchange that uses purple as its commanding brand color.
The design operates on white backgrounds with Kraken Purple (#7132f5, #5741d8, #5b1ecf) creating a
distinctive, professional crypto identity. The proprietary Kraken-Brand font handles display headings
with bold (700) weight and negative tracking, while Kraken-Product (with IBM Plex Sans fallback) serves
as the UI workhorse.

Key Characteristics:
- Kraken Purple (#7132f5) as primary brand with darker variants (#5741d8, #5b1ecf)
- Kraken-Brand (display) + Kraken-Product (UI) dual font system
- Near-black (#101114) text with cool blue-gray neutral scale
- 12px radius buttons (rounded but not pill)
- Subtle shadows (rgba(0,0,0,0.03) 0px 4px 24px) — whisper-level
- Green accent (#149e61) for positive/success states

## 2. Color Palette & Roles
Primary: Kraken Purple #7132f5 (CTA, brand accent, links) · Purple Dark #5741d8 (button borders,
outlined variants) · Purple Deep #5b1ecf · Purple Subtle rgba(133,91,251,0.16) · Near Black #101114
Neutral: Cool Gray #686b82 (borders at 24% opacity) · Silver Blue #9497a9 (secondary text) ·
White #ffffff · Border Gray #dedee5
Semantic: Green #149e61 (success at 16% opacity for badges) · Green Dark #026b3f (badge text)

## 3. Typography Rules
Display: Kraken-Brand, fallbacks IBM Plex Sans, Helvetica, Arial
UI / Body: Kraken-Product, fallbacks Helvetica Neue, Helvetica, Arial
Display Hero 48px/700/1.17/-1px · Section Heading 36px/700/1.22/-0.5px · Sub-heading 28px/700/1.29/-0.5px
Feature Title 22px/600/1.20 · Body 16px/400/1.38 · Body Medium 16px/500/1.38 · Button 16px/500–600/1.38
Caption 14px/400–700/1.43–1.71 · Small 12px/400–500/1.33 · Micro 7px/500/1.00 uppercase

## 4. Component Stylings
Primary Purple: bg #7132f5, text #ffffff, padding 13px 16px, radius 12px
Purple Outlined: bg #ffffff, text #5741d8, border 1px solid #5741d8, radius 12px
Purple Subtle: bg rgba(133,91,251,0.16), text #7132f5, padding 8px, radius 12px
White Button: bg #ffffff, text #101114, radius 10px, shadow rgba(0,0,0,0.03) 0px 4px 24px
Secondary Gray: bg rgba(148,151,169,0.08), text #101114, radius 12px
Badges: Success rgba(20,158,97,0.16) bg, #026b3f text, 6px radius ·
Neutral rgba(104,107,130,0.12) bg, #484b5e text, 8px radius

## 5. Layout Principles
Spacing: 1, 2, 3, 4, 5, 6, 8, 10, 12, 13, 15, 16, 20, 24, 25px
Border Radius: 3, 6, 8, 10, 12, 16, 9999px, 50%

## 6. Depth & Elevation
Subtle: rgba(0,0,0,0.03) 0px 4px 24px · Micro: rgba(16,24,40,0.04) 0px 1px 4px

## 7. Do's and Don'ts
Do: Kraken Purple (#7132f5) for CTAs and links · 12px radius on all buttons ·
Kraken-Brand for headings, Kraken-Product for body
Don't: pill buttons (12px is the max radius for buttons) · other purples outside the defined scale

## 8. Responsive Behavior
Breakpoints: 375px, 425px, 640px, 768px, 1024px, 1280px, 1536px
```

원문과 다르게 적용한 항목은 다음과 같습니다.

| 원문 | 적용 | 이유 |
|---|---|---|
| Small 12px, Micro 7px | 최소 14px | 40대 관제 이용자 기준(사용자 지시) |
| Kraken-Brand·Kraken-Product 글꼴 | SUIT Variable | 라이선스 글꼴, 숫자 가독성(사용자 지시) |
| 보라를 링크에도 사용 | 어두운 화면 링크는 글자색 + 밑줄 | 어두운 화면 보라 글자 대비 4.12:1 |
| Purple Outlined 보조 버튼 | 회색 보조 버튼 | 보라는 화면당 주 버튼 1개와 선택 상태 전용 |
| 흰 배경 단일 테마 | 밝은·어두운 화면 | 사용자 지시(시스템 설정과 낮·밤 전환) |
