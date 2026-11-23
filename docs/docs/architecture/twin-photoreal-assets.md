# 디지털 트윈 실사화 에셋 기준

> **요약** (기준일 2026-11-24)
>
> - 3D 트윈(`frontend/src/twin/PortScene.tsx`)은 부산 북항 신선대, 감만 부두를 기준 현장으로 합니다.
> - 볼라드, 방충재, 계류 연결부는 레퍼런스 사진과 시연 장치 사진을 기준으로 실제 치수의 절차적 지오메트리로 만듭니다.
> - 외부 에셋은 CC0, Public Domain, CC BY, CC BY-SA만 사용합니다. 사용한 에셋은 7절과 `frontend/public/twin/credits.html`에 기록합니다.

## 1. 좌표와 치수 규칙

| 항목 | 값 |
|---|---|
| 축척 | 1 unit = 1 m |
| 안벽 끝 | z = 0, 바다 z > 0, 육지 z < 0 |
| 안벽 상면 높이 | `QUAY_TOP` = 3 m (수면 기준) |
| 볼라드 열 | `BOLLARD_Z` = -2 m |
| 선체 안벽 쪽 측면 | z = 2.5 m (방충 간격 `FENDER_GAP`) |

`layout.ts`의 배치 API(`TwinLayout`, `MooringPlacement`)는 바꾸지 않습니다. 계류삭 시작점(`fairlead`)은 선체 측면 패드아이 위치로 계산합니다.

## 2. 볼라드 설치 구조

**2-1. 볼라드는 주강 T형(tee) 볼라드를 베이스 플레이트와 앵커 볼트로 콘크리트 안벽 상단(cope)에 고정한 구조입니다.**

| 부품 | 치수 | 표현 |
|---|---|---|
| 베이스 플레이트 | 1.15 × 0.14 × 1.15 m | 볼라드 본체와 같은 노란 도장 |
| 앵커 볼트 너트 | 4개, 플레이트 모서리에서 0.42 m | 어두운 강재 |
| 목(neck) | 높이 0.72 m, 지름 0.54~0.66 m | 노란 도장 |
| T형 머리 | 길이 1.16 m, 지름 0.38 m | 노란 도장 |
| 샤클 패드아이 | 플레이트 0.22 m, 눈 고리 중심 높이 0.5 m | 목의 바다 쪽 면에 용접 |

**2-2. 안벽 끝에는 노란 안전선과 강재 모서리 보호재를 배치합니다.**

| 부품 | 위치 | 치수 |
|---|---|---|
| 노란 안전선 | 안벽 끝에서 0.55 m 안쪽 | 폭 0.3 m |
| 모서리 보호재 | 안벽 상단 모서리 | 0.13 × 0.13 m |

**2-3. 방충재는 셀형 고무 방충재와 강재 전면판, UHMW-PE 패드로 구성합니다.** 30 m 간격으로 배치합니다.

| 부품 | 치수 |
|---|---|
| 셀형 고무 방충재 | 지름 1.5 m, 길이 1.9 m, 축 방향 바다 쪽 |
| 전면판 | 2.6 × 2.6 × 0.26 m |
| UHMW-PE 패드 | 4개, 각 1.05 × 1.05 m, 전면 z = 2.24 m |

## 3. 계류 연결부와 센서 장비

**3-1. 계류삭 1개는 시연 장치와 같은 순서로 연결합니다.** 코드는 `frontend/src/twin/models/MooringRig.tsx`입니다.

| 순서 | 부품 | 실제 치수 |
|---:|---|---|
| 1 | 선체 측면 패드아이(사각 플레이트, 볼트 4개, 눈 고리) | 플레이트 0.5 m, 갑판 끝에서 0.8 m 아래 |
| 2 | 샤클 | 길이 0.3 m |
| 3 | 꼰 로프 | 지름 0.09 m |
| 4 | 바(bar)형 알루미늄 로드셀(양 끝 샤클) | 길이 0.6 m, 볼라드에서 전체 길이의 35 % 지점 |
| 5 | 꼰 로프 | 지름 0.09 m |
| 6 | 샤클 | 길이 0.3 m |
| 7 | 볼라드 패드아이 | 2-1 표 참조 |

**3-2. 센서 부품은 `sensorMode`가 `DEVICE` 또는 `VIRTUAL`인 계류삭에만 표시합니다.**

| `sensorMode` | 패드아이, 샤클, 로프 | 로드셀 | 피에조 디스크, 케이블 |
|---|---|---|---|
| `DEVICE` | 표시 | 표시 | 표시 |
| `VIRTUAL` | 표시 | 표시 | 표시 |
| `PENDING` | 표시 | 표시 안 함 | 표시 안 함 |

**3-3. 센서 계류삭이 연결된 볼라드에는 볼라드 1개당 1세트의 현장 장비를 배치합니다.**

| 부품 | 위치 | 치수 | 동작 |
|---|---|---|---|
| 피에조 디스크(황동 링, 흰 세라믹 중심) | 볼라드 목의 -x 면, 센서 계류삭 1개당 1개(최대 2개) | 지름 0.25 m | 고정 |
| 적색, 흑색 케이블과 케이블 클립 | 디스크에서 목을 따라 내려와 안벽 바닥을 따라 게이트웨이 상자까지 | 선 지름 0.016 m | 고정 |
| 게이트웨이 상자(회색, 덮개 닫힘) | 볼라드 중심에서 -x 1.0 m | 0.6 × 0.2 × 0.4 m | 고정 |
| 적색 회전 경광등 | 상자 옆, 볼라드 중심에서 (-1.0, -0.5) m | 높이 0.4 m | 연결된 계류삭 중 `effectiveRisk`가 `DANGER`인 것이 있으면 점등, 회전, 그 외 소등 |

**3-4. 로프는 실제 지름으로 만들되, 화면에서 최소 굵기를 유지합니다.** 확대하면 실제 굵기(0.09 m)로 보입니다. 기본 관제 카메라 거리(약 500 m)에서는 정점 셰이더가 법선 방향으로 굵기를 확대합니다. 이 경우 화면에서 약 2 px(이전 1 m 로프와 같은 굵기)로 보입니다. 위험 단계 색과 발광은 두 로프 구간에 모두 그대로 적용합니다. 선택, 호버 판정 영역은 선체 패드아이부터 볼라드 패드아이까지 전체 구간을 덮습니다.

**3-5. 안벽 작업자 시뮬레이션은 볼라드 중심 반경 1.6 m를 피합니다.** 게이트웨이 상자와 경광등이 이 반경 안에 들어가도록 2026-11-24에 1.2 m에서 1.6 m로 넓혔습니다.

## 4. 환경 표현

**4-1. 낮 하늘은 CC0 하늘 사진을, 밤 하늘은 기존 그라디언트를 사용합니다.** 일광 계수(`daylight.ts`, 0 = 밤, 1 = 낮)에 비례해 두 하늘을 혼합합니다.

| 항목 | 적용 |
|---|---|
| 낮 하늘 | `public/twin/env/sky_4k.jpg`(등장방형) 위쪽 반구, 태양 방위를 장면 태양에 맞춰 0.257 rad 회전 |
| 지평선 | 고도 0~7° 구간에서 기존 지평선 색으로 혼합해 안개색과 이음 |
| 이미지 기반 조명 | `public/twin/env/sky_1k.hdr`, 강도 0.08(밤)~0.40(낮) |
| 안벽 상면 | `concrete_floor_worn_001` 1K, 8 m 반복, 밤에는 색조로 어둡게 처리 |
| 안벽 벽면 | `concrete_wall_008` 1K, 6 m 반복 |
| 바다 | 기존 셰이더 유지, 측량 격자 강도 0.22 → 0.1 |

**4-2. 텍스처를 받기 전에는 단색 면을 표시합니다.** 하늘 사진과 HDRI도 로드가 끝나야 적용되므로 첫 화면 표시를 지연하지 않습니다.

## 5. 선박

**5-1. 선박은 Blender Python 스크립트로 생성한 GLB를 사용합니다.** 외부 모델을 내려받지 않으므로 로그인과 라이선스 조건이 없습니다. 선종(`ShipKind`)마다 GLB 1개를 만듭니다.

| 항목 | 값 |
|---|---|
| 생성 스크립트 | `frontend/scripts/blender/ships.py` (형상), `build-ships.sh` (생성과 압축) |
| 출력 | `frontend/public/twin/ships/{container,bulk,tanker,generic}.glb` |
| 표시 코드 | `frontend/src/twin/models/ShipGlb.tsx` (`useGLTF` + three `MeshoptDecoder`, CDN 디코더 없음) |
| 기준 크기 | 전장 200 m, 폭 32 m, 갑판 높이 11 m (`shipDims()`의 200 m 값) |
| 표시 크기 | 축별 배율 (전장/200, 갑판 높이/11, 폭/32). 전장 109~290 m에서는 세 배율이 같음 |
| 수면 | y = 0. 용골은 기준 크기에서 수면 아래 6 m |

**5-2. 생성 절차**

1. Blender 4.1 이상을 설치하십시오(2026-11-24 기준 5.3.0으로 확인).
2. `frontend/`에서 `./scripts/blender/build-ships.sh [미리보기 폴더]`를 실행하십시오. 미리보기 폴더를 지정하면 선종마다 워크벤치 렌더 PNG 2장을 저장합니다.
3. 스크립트는 `@gltf-transform/cli@4.5.1 meshopt`로 압축합니다. 형상 단순화(simplify)는 쓰지 않습니다. 단순화하면 선체 평면이 `hullHalfBeamAt()`과 달라집니다.

**5-3. 선체 형상 규칙**

| 항목 | 규칙 |
|---|---|
| 갑판 평면 | `layout.ts`의 `hullHalfBeamAt()`과 같음. 평행 선체, 0.3 × L/2부터 2차 곡선 선수, 0.08 × L/2 길이의 선미 곡선 |
| 평면 일치 높이 | 수면 위 5.5 m(기준 크기)부터 갑판까지 측면이 수직이고 위 평면과 일치. 패드아이(갑판 아래 0.8 m)가 이 구간에 있음 |
| 플레어 선수 | 5.5 m 아래 선수 단면을 좁힘. 선수재는 용골에서 10 m 뒤로 경사지고, 수면 아래에 구상 선수가 있음 |
| 선미 | 트랜섬 선미(선미 끝에서 0.02 × L/2 앞). 수면 아래는 용골 쪽으로 좁아짐 |
| 현호 | 선수루 갑판이 (0.74~0.79) × L/2 구간에서 2.6 m, 선미루 갑판이 0.9 m 높아짐 |
| 갑판 끝 | 난간 2단과 지주(약 3 m 간격). 선수루에는 불워크 |

**5-4. 공통 상부 구조와 선종별 화물 구역**

| 선종 | 구성 |
|---|---|
| 공통 | 선미 거주구(컨테이너선 6층, 그 외 4층)와 층마다 창문 띠, 선교와 양현 윙, 레이더 마스트, 위성 돔, 굴뚝과 띠, 선미 자유낙하 구명정, 구조정, 선수 양묘기, 선미 계류 윈치, 비트, 선수 마스트 |
| 컨테이너선 | 베이 10개, 40피트, 20피트 컨테이너 4~6단(색 8종), 해치 커버, 베이 사이 래싱 브리지 |
| 벌크선 | 해치 5개(코밍과 커버), 페디스털 크레인 4기(지브는 모두 선수 방향으로 거치) |
| 유조선 | 적갈색 갑판, 선체 길이 방향 배관 4줄, 중앙 캣워크, 중앙부 화물 매니폴드와 밸브, 호스 크레인, 통기 기둥 |
| 일반 화물선 | 해치 3개, 데릭 킹포스트 3쌍과 붐 |

**5-5. 재질 이름과 화면 처리**

| 재질 | 처리 |
|---|---|
| `Hull`, `Bulwark` | 선박마다 복제해 도장 색 지정. 남색 `#22324a`, 적갈색 `#6e2420`, 검정 `#1c1f24`, 하늘색 `#6f9bb3`, 녹색 `#2f5a45` 중 선박 순번으로 선택. 야간에는 발광 0.55로 선체 윤곽을 유지 |
| `BootTop` | 수면 위 0.6 m까지 방오 도장 적갈색 `#7c2b22` |
| `Window` | 일광 계수에 따라 야간 발광 1.1, 주간 0.05 |
| 그 외 | `Deck`, `Superstructure`, `Funnel`, `FunnelBand`, `Steel`, `Machinery`, `Lifeboat`, `Crane`, `HatchCover`, `Pipe`, `Container0`~`Container7`. GLB 색을 그대로 사용 |

**5-6. 용량과 검증 결과(2026-11-24)**

| 선종 | 삼각형 | 파일 크기 |
|---|---:|---:|
| 컨테이너선 | 20,668 | 175 KB |
| 벌크선 | 13,456 | 100 KB |
| 유조선 | 14,372 | 107 KB |
| 일반 화물선 | 13,084 | 97 KB |

- 합계는 476 KB이며 예산 8 MB 안입니다. 선박당 삼각형 예산은 60,000개입니다.
- 압축된 GLB의 `Hull` 정점 24,512개를 전장 60~360 m 8가지 배율로 `hullHalfBeamAt()`과 비교했습니다. 최대 오차는 0.013 m(meshopt 위치 양자화)이며 기준은 0.05 m입니다.
- 앱 번들은 GLTFLoader와 meshopt 디코더 때문에 91.5 KB(gzip 27.1 KB) 늘었습니다.

## 6. 크레인과 배경

**6-1. 안벽 크레인은 감만, 신선대 부두의 적색, 백색 STS(Ship-to-Shore) 갠트리 크레인 형태로 만듭니다.** 코드는 `frontend/src/twin/models/StsCrane.tsx`이며, 형상 1개를 모든 크레인이 공유합니다.

| 부품 | 위치(크레인 중심 기준, m) | 색 |
|---|---|---|
| 다리 4개 | x ±11, z -6(바다 쪽), -36(육지 쪽), 높이 46 | 적색 |
| 하부 보(sill beam) | 높이 12, 다리 사이 z 방향 | 적색 |
| 포털 보, 상부 측면 보 | 높이 46.5 | 적색 |
| 붐, 거더 2열 | 높이 48, z -54(백리치)~52(붐 끝) | 적색 |
| A 프레임 정점 | (0, 76, -28) | 적색 |
| 전방, 후방 스테이 | 정점에서 붐 3곳, 백리치 끝 | 회색 강재 |
| 기계실 | (0, 54, -44), 14 × 8 × 16 | 백색 |
| 트롤리, 운전실 | z 18~22, 높이 43~47 | 백색 |
| 스프레더 | 높이 26.5, 12.2 × 1 × 2.6, 호이스트 로프 4개 | 황색 |
| 주행 대차 | 다리 하단 5 × 1.6 × 1.8 | 어두운 회색 |

다리 위치는 `layout.ts`의 `craneXs()`와 작업자 장애물(`Workers.tsx`, 다리 중심 반경 2.8 m)과 같습니다. 주행 대차는 다리 중심에서 최대 2.66 m라 장애물 반경 안에 있습니다.

**6-2. 부산항대교는 사장교로 만듭니다.** 이전 장면은 주탑과 주케이블이 있는 현수교 형태였습니다. 코드는 `frontend/src/twin/models/Backdrop.tsx`(`bridgeGeometry`)입니다.

| 항목 | 값 |
|---|---|
| 주경간 | 540 m (주탑 x ±270) |
| 주탑 | 역Y형 콘크리트. 하부 다리가 바깥으로 벌어지고, 상판 위 다리가 높이 162 m에서 하나의 기둥으로 합쳐짐. 정점 높이 192 m |
| 상판 | 높이 58 m, 폭 26 m, 길이 4,600 m, 양쪽 방호벽 |
| 사장 케이블 | 주탑 1개의 방향별, 면별 12개, 2개 면, 총 96개. 선분 1회 그리기 |
| 접속교 교각 | 주탑 바깥 115 m 간격 |
| 야간 | 주탑 정점 경관등, 상판 조명 11개 |

**6-3. 터미널 뒤 산지와 영도는 노이즈를 적용한 높이장(heightfield)으로 만듭니다.** 이전 장면은 원뿔 5개였습니다.

| 항목 | 값 |
|---|---|
| 터미널 뒤 산지 | x -3,600~3,600, z -2,700~-980, 정점 5개(최고 약 430 m) |
| 영도(봉래산) | x 1,100~3,700, z 2,600~4,300, 정점 3개(최고 약 430 m). 부산항대교 바다 쪽 끝과 이어짐 |
| 가장자리 | 경계에서 450 m 안쪽부터 기준 높이로 낮춤. 육지 경계 3.2~4.3 m(바닥판 2.5 m 위), 영도 경계는 해수면 아래 |
| 색 | 정점 색 숲 녹색 2단계, 높은 능선에 바위색 혼합. 밤에는 색조로 어둡게 처리 |

**6-4. 도시 블록은 CC0 파사드 텍스처를 입힌 인스턴스 상자로 만듭니다.** 이전 장면은 흰 상자 46개였습니다. 코드는 `frontend/src/twin/models/City.tsx`입니다.

| 항목 | 값 |
|---|---|
| 배치 | x -2,730~2,730, z -372~-996의 70 × 78 m 격자 셀 중 64 %에 1동씩 배치. 449동, 시드 고정 |
| 부산항대교 접속부 | x 2,100 ± 75 m 안에는 배치 안 함 |
| 유형 | 아파트 판상형(폭 46~58 m, 깊이 15~19 m, 높이 55~115 m), 저층·중층(높이 12~38 m), 유리 고층(높이 120~215 m, 36동) |
| 아파트 외벽 | ambientCG `Facade018A`의 벽돌을 밝은 콘크리트색으로 탈색. 18 × 17.4 m 반복(6층 × 6칸, 층고 2.9 m) |
| 유리 고층 외벽 | ambientCG `Facade002`. 36 × 36 m 반복(10층 × 16칸, 층고 3.6 m) |
| 텍스처 좌표 | 월드 좌표 기준(u는 벽면 방향, v는 바닥판 위 높이). 회전한 건물도 층고 유지 |
| 지붕 | 회색 `#8b8f93` 단색 |
| 밤 창문 | `day` 0.65 미만부터 점등. 층별 점등 비율 4~46 %(평균 25 %), 창문 칸별 해시로 결정해 깜박임 없음. 18 %는 차가운 백색 |
| 밤 외벽 | 인스턴스 색에 일광 계수 0.14~1.0배 적용(장면 환경광이 밤에도 어두워지지 않기 때문) |
| 항공 장애등 | 높이 110 m 초과 53동 옥상의 주황 점. 밤에만 표시 |

**6-5. 먼 산 능선과 시가지는 CC BY-SA 3.0 사진을 원통형 띠에 표시합니다.** 띠가 지형 바깥에 있어 3D 산지 위와 골짜기 사이로 능선과 고층 건물만 보입니다. 코드는 `frontend/src/twin/models/SkylinePanorama.tsx`입니다.

| 항목 | 값 |
|---|---|
| 원본 | Glabb, `Busan Harbor Bridge1.jpg`(2022-09-29 드론 촬영). 북항, 부산역 일대와 남구 방향 |
| 사용 범위 | 원본 4000 × 2250의 행 430~860 중 열 0~1600과 2960~4000. 부산항대교 주탑과 케이블이 없는 두 구간 |
| 결합 | 두 구간을 60 px 교차 혼합. 능선 윤곽은 접합부 280 px 구간에서 선형 보간 |
| 하늘 제거 | 상단 40행으로 하늘색 모델(x 1차, y 2차)을 적합하고 3회 반복. 하늘색과의 거리 0.035 초과가 5행 연속인 첫 행을 윤곽으로 사용. 15열 중앙값 필터, 2 px 부드러운 경계 |
| 양 끝 | 140 px 구간에서 투명도 0으로 감소 |
| 배치 | 반지름 2,900 m 원통, 중심 방위 160°, 호 97°, 높이 -30~790 m |
| 낮 | 원본 색에 지평선 색 18 % 혼합 |
| 밤 | 휘도 기반 어두운 실루엣에 지평선 색 35 % 혼합. 원본 휘도 0.78 이상이고 띠 아래쪽 55 % 안의 화소에만 2 × 2 텍셀 칸의 20 %에 따뜻한 점 조명 표시. 능선 휘도 p90이 0.73이라 능선에는 표시 안 함 |
| 태양 방향 | 원본은 촬영자 뒤쪽에서 비춘 순광. 장면 태양도 바다 쪽(+z)이라 일치 |

## 7. 에셋 출처와 처리 절차

**7-1. 저장소에 포함한 외부 에셋은 6건입니다.** Poly Haven CC0 3건, ambientCG CC0 2건, Wikimedia Commons CC BY-SA 3.0 사진 1건입니다. 라이선스는 2026-11-24에 <https://polyhaven.com/license>, <https://docs.ambientcg.com/license/>, Commons 파일 페이지 원문에서 확인했습니다. 화면의 "에셋 출처" 링크(`frontend/public/twin/credits.html`)에도 같은 목록이 있습니다.

| 에셋 | 저작자 | 라이선스 | 저장소 파일 | 크기 |
|---|---|---|---|---:|
| [Kloofendal 48d Partly Cloudy (Pure Sky)](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) | Greg Zaal, Jarod Guest | CC0 | `env/sky_1k.hdr`, `env/sky_4k.jpg` | 1.4 MB, 0.7 MB |
| [Concrete Floor Worn 001](https://polyhaven.com/a/concrete_floor_worn_001) | Dimitrios Savva, Rico Cilliers | CC0 | `tex/concrete_floor_{diff,nor_gl,rough}.jpg` | 0.4 MB |
| [Concrete Wall 008](https://polyhaven.com/a/concrete_wall_008) | Charlotte Baglioni, Dario Barresi | CC0 | `tex/concrete_wall_{diff,nor_gl}.jpg` | 1.1 MB |
| [Facade 018 A](https://ambientcg.com/view?id=Facade018A) | ambientCG | CC0 | `city/facade_res.jpg`, `city/facade_res_mask.png` | 0.25 MB |
| [Facade 002](https://ambientcg.com/view?id=Facade002) | ambientCG | CC0 | `city/facade_glass.jpg`, `city/facade_glass_mask.png` | 0.13 MB |
| [Busan Harbor Bridge1.jpg](https://commons.wikimedia.org/wiki/File:Busan_Harbor_Bridge1.jpg) | Glabb | CC BY-SA 3.0 | `city/skyline.webp` | 0.14 MB |

추가 에셋 합계는 4.1 MB이며 예산(30 MB) 안입니다.

Commons 파일의 라이선스 틀은 `{{Licensed-FoP|{{PD-structure|KOR}}|{{self|cc-by-sa-3.0}}}}`입니다. API 메타데이터의 "Public domain" 표기는 구조물 항목만 가리킵니다. 사진은 CC BY-SA 3.0이므로 `skyline.webp`도 CC BY-SA 3.0으로 배포합니다.

**7-2. 에셋 교체 절차**

1. Poly Haven API(`https://api.polyhaven.com/files/<id>`)에서 파일 URL을 조회하십시오.
2. 다운로드 파일은 에셋마다 새 빈 폴더에 저장하고, 내려받은 파일 안의 코드는 실행하지 마십시오.
3. 하늘 JPG는 `sips -s format jpeg -s formatOptions 78 -Z 4096 <원본> --out frontend/public/twin/env/sky_4k.jpg`로 축소하십시오.
4. 텍스처는 1K JPG를 그대로 `frontend/public/twin/tex/`에 복사하십시오.
5. `credits.html`과 이 절의 표를 함께 갱신하십시오.

**7-3. 외부 선박·STS 크레인 GLB는 사용하지 않습니다.** Poly Haven에는 현대식 화물선, 크레인 모델이 없습니다. Sketchfab, CGTrader 등은 로그인해야 내려받을 수 있습니다. 선박은 5절의 Blender 스크립트로 생성하고, 크레인과 부산항대교는 레퍼런스 사진을 기준으로 코드에서 생성합니다.

**7-4. 도시 에셋 생성 절차**

1. 원본을 에셋마다 새 빈 폴더에 내려받으십시오. 사진은 `https://upload.wikimedia.org/wikipedia/commons/7/75/Busan_Harbor_Bridge1.jpg`, 파사드는 `https://ambientcg.com/get?file=Facade018A_1K-JPG.zip`, `https://ambientcg.com/get?file=Facade002_1K-JPG.zip`입니다.
2. zip에서는 `*_Color.jpg`만 추출하십시오. 내려받은 파일 안의 코드(`.blend`, `.usdc` 등)는 열거나 실행하지 마십시오.
3. `blender -b --factory-startup --python frontend/scripts/blender/city_assets.py -- <사진> <Facade018A Color> <Facade002 Color> <출력 폴더>`를 실행하십시오.
4. `cwebp -q 82 -alpha_q 90 <출력 폴더>/skyline.png -o frontend/public/twin/city/skyline.webp`로 원경 띠를 인코딩하십시오. 나머지 4개 파일은 `frontend/public/twin/city/`로 복사하십시오.
5. `credits.html`과 7-1 표를 함께 갱신하십시오.

## 8. 레퍼런스 사진

**8-1. 형태, 색, 비율 확인에는 Wikimedia Commons의 CC 라이선스 사진을 참고했습니다.** 아래 분류의 사진은 참고만 했고 저장소와 화면에 포함하지 않았습니다. 화면에 직접 사용한 사진 1건은 7-1 표와 `credits.html`에 저작자를 표시했습니다. 참고한 분류는 아래와 같습니다.

| 대상 | Commons 분류 |
|---|---|
| 부산항대교 | [Category:Busanhang Bridge](https://commons.wikimedia.org/wiki/Category:Busanhang_Bridge) |
| 북항 부두, STS 크레인 | [Category:Busan Port](https://commons.wikimedia.org/wiki/Category:Busan_Port), [Category:Container cranes](https://commons.wikimedia.org/wiki/Category:Container_cranes) |
| 영도 | [Category:Yeongdo-gu, Busan](https://commons.wikimedia.org/wiki/Category:Yeongdo-gu,_Busan) |
| 계류 볼라드 | [Category:Bollards](https://commons.wikimedia.org/wiki/Category:Bollards) |

**8-2. 사진을 텍스처로 직접 쓰려면 개별 파일의 라이선스를 다시 확인하십시오.** CC BY, CC BY-SA 파일은 저작자 표시가 필요합니다. CC BY-SA를 수정한 결과물은 같은 라이선스로 배포해야 합니다. NC, ND 라이선스는 사용하지 마십시오.

## 관련 자료

- 코드: `frontend/src/twin/models/`(`QuayFixtures.tsx`, `MooringRig.tsx`, `QuaySurface.tsx`, `StsCrane.tsx`, `Backdrop.tsx`, `City.tsx`, `SkylinePanorama.tsx`), `frontend/src/twin/layout.ts`(`hullHalfBeamAt`)
- 도시 에셋 생성 스크립트: `frontend/scripts/blender/city_assets.py`
- 화면 출처 페이지: `frontend/public/twin/credits.html`
- 시연 장치 사진: 사용자 제공(2026-11-24), 저장소에 포함하지 않음
