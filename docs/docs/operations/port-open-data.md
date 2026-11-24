# 부산항 공개 데이터 연동

> **요약** (기준일 2026-11-24)
>
> - 대시보드 3D 트윈 아래의 "부산항 해양 실측" 패널은 국립해양조사원 부산 조위관측소(`DT_0005`)의 실측 조위, 바람, 유속, 수온과 다음 고조·저조를 표시합니다.
> - 백엔드 `GET /v1/port/marine`이 공공데이터포털 API 2종을 호출하고 Lambda 컨테이너 메모리에 5분간 캐시합니다.
> - 인증키는 SSM SecureString `/ae-sentinel/data-go-kr-service-key`에만 보관합니다.
> - 홋줄 장력과 센서 값은 시연 데이터입니다. 실데이터에는 화면에 출처를 함께 표시합니다.
>
> **운영 확인**: 2026-11-24 01:32 REST Lambda 직접 호출로 HTTP 200, 조위 5cm(하강), 서남서풍 5.1m/s, 다음 고조 07:54 129cm를 확인했습니다.
>
> **다음 작업**: 2단계 AIS 선박 위치(aisstream.io) 수신 범위 테스트, 3단계 선박입출항 현황 연동

## 1. 연동 단계

| 단계 | 데이터 | 출처 | 상태 |
|---|---|---|---|
| 1 | 조위, 풍향·풍속, 최대순간풍속, 기온, 기압, 수온, 유향·유속, 다음 고조·저조 | 국립해양조사원(공공데이터포털) | 백엔드·프론트엔드 운영 배포 완료(2026-11-24, Amplify Job 6) |
| 2 | 선박 실시간 위치(AIS) | aisstream.io | 보류(2026-11-24 테스트: 부산 북항 수신 0척) |
| 3 | 북항 재항 화물선, 최근 입출항 | 해양수산부 선박운항정보(Port-MIS 입출항 신고) | 백엔드·카드 구현 완료, 운영 배포 전. 3D 트윈 배치 진행 예정 |

부산항 선석 배정 현황은 공개 API를 찾지 못했습니다. 공공데이터포털에는 울산항과 인천항 자료만 있습니다. 선석 배정은 내부 접안 API(`/v1/vessels/{vesselId}/berthing`)로 관리합니다.

## 2. 1단계 사용 API

| 항목 | 조위관측소 최신 관측데이터 | 조석예보(고, 저조) |
|---|---|---|
| 공공데이터포털 ID | [15155508](https://www.data.go.kr/data/15155508/openapi.do) | [15156018](https://www.data.go.kr/data/15156018/openapi.do) |
| 엔드포인트 | `https://apis.data.go.kr/1192136/dtRecent/GetDTRecentApiService` | `https://apis.data.go.kr/1192136/tideFcstHghLw/GetTideFcstHghLwApiService` |
| 요청 파라미터 | `obsCode=DT_0005`, `reqDate=yyyyMMdd`, `min=10`, `numOfRows=300`, `type=json` | `obsCode=DT_0005`, `reqDate=yyyyMMdd`, `type=json` |
| 사용 필드 | `obsrvnDt`, `bscTdlvHgt`(cm), `wspd`, `wndrct`, `maxMmntWspd`, `artmp`, `atmpr`, `wtem`, `crsp`, `crdir` | `predcDt`, `predcTdlvVl`(cm), `extrSe`(1 오전 고조, 2 오전 저조, 3 오후 고조, 4 오후 저조) |
| 개발 계정 한도 | 일 10,000건 | 일 10,000건 |

관측소 코드 `DT_0005`는 2026-11-24 실제 호출로 "부산"(위도 35.09638, 경도 129.03527)임을 확인했습니다. 관측소를 바꾸려면 REST 함수 환경 변수 `KHOA_STATION`을 수정하십시오.

2026-11-24 실제 응답에서 확인한 형식은 아래와 같습니다. 단위 테스트에 같은 형식을 고정했습니다.

| 항목 | 실제 형식 |
|---|---|
| 응답 구조 | 최상위 `header`·`body`(바깥 `response` 없음) |
| 시각 | `2026-11-24 01:23`(초 없음, KST) |
| 정렬 | 최신 값이 먼저 옴 |
| `extrSe` | 문자열(`"1"`~`"4"`) |
| 부산 관측소 유향·유속 | `null`(미관측) |
| `min=60` | 코드 10 `INVALID_REQUEST_PARAMETER_ERROR` 발생. 백엔드는 `min=10` 사용 |

## 3. 처리 규칙

| 항목 | 규칙 |
|---|---|
| 최신 관측값 | 오늘 관측 목록에서 현재 시각 이전의 가장 늦은 값. 자정 직후 목록이 비면 전날 목록 사용 |
| 조위 추세 | 30분 이상 이전의 마지막 값과 비교해 +2cm 초과 상승, -2cm 미만 하강, 그 사이 정체 |
| 다음 고조·저조 | 오늘 예보에서 현재 이후 첫 극치. 없으면 다음 날 예보 사용 |
| 결측 값 | 숫자로 변환되지 않는 값(`-`, 빈 값)은 `null`로 반환하고 화면에는 "—"로 표시 |
| 캐시 | Lambda 컨테이너 메모리 5분. 화면도 5분마다 다시 조회 |
| 상류 실패 | 직전 값이 있으면 `stale: true`로 반환하고 화면에 "최신 조회 실패로 직전 값 표시"를 표시. 직전 값이 없으면 503 `MARINE_UNAVAILABLE` |
| 시연 모드(`/demo`) | 조회하지 않음. 패널에 안내 문구만 표시 |

코드 위치는 `backend/application-api/src/clients/khoa_client.py`, `backend/application-api/src/services/marine_service.py`, `frontend/src/components/MarinePanel.tsx`입니다. 단위 테스트는 `backend/application-api/tests/test_marine_context.py`입니다.

## 4. 인증키 등록 절차

1. [공공데이터포털](https://www.data.go.kr)에 로그인하고 2절의 API 2종에 각각 활용신청을 하십시오. 개발 계정은 보통 자동 승인됩니다.
2. 마이페이지의 "일반 인증키(Decoding)" 값을 복사하십시오. 코드가 키를 URL 인코딩하므로 Encoding 키를 넣으면 이중 인코딩으로 인증 오류(코드 30)가 발생합니다.
3. 아래 명령으로 SSM SecureString을 만드십시오. 키 값은 git, 문서, 채팅에 남기지 마십시오.

```bash
aws ssm put-parameter --profile ae-sentinel-v2 --region ap-northeast-2 \
  --name /ae-sentinel/data-go-kr-service-key --type SecureString --overwrite \
  --value '<Decoding 키>'
```

4. 스택을 재배포하십시오. 절차는 [AWS Application 스택 가이드](aws-application-account-guide.md) 6절을 따르고, `AlertEmail` 파라미터를 반드시 함께 전달하십시오.
5. 키를 교체한 경우 REST 함수가 키를 컨테이너당 1회만 읽으므로, 새 키는 새 컨테이너부터 적용됩니다. 즉시 적용하려면 함수 환경 변수를 바꾸지 말고 재배포하십시오.

## 5. 확인 방법

```bash
# 로그인 토큰으로 호출 (Cognito ID 토큰)
curl -s -H "Authorization: Bearer $ID_TOKEN" "$API_BASE/v1/port/marine" | jq '{station, observedAt, tideCm, tideTrend, windSpeedMs, nextTide, stale}'
```

| 응답 | 의미와 조치 |
|---|---|
| 200, `stale: false` | 정상 |
| 200, `stale: true` | 상류 호출 실패 후 직전 값 반환. CloudWatch 로그의 `marine context fetch failed` 원인 확인 |
| 503 `MARINE_UNAVAILABLE` | 인증키 미등록·오류 또는 공공데이터포털 장애. 로그에 `resultCode=30`이면 Decoding 키 여부 확인, `22`면 일일 한도 초과 |

## 6. 2단계 AIS 수신 범위 테스트

aisstream.io는 베타 서비스이고 부산 북항 수신 범위가 확인되지 않았습니다. 연동 구현 전에 아래 절차로 10분간 수신 선박 수를 측정하십시오.

1. [aisstream.io](https://aisstream.io)에 GitHub 계정으로 가입하고 API 키를 발급하십시오.
2. 키를 파일에 저장하십시오. 키를 명령줄 인자나 채팅에 넣지 마십시오.

```bash
mkdir -p ~/.config/ae-sentinel && chmod 700 ~/.config/ae-sentinel
pbpaste > ~/.config/ae-sentinel/aisstream.key && chmod 600 ~/.config/ae-sentinel/aisstream.key
```

3. 저장소 루트에서 `node scripts/dev/ais-coverage-probe.mjs 10`을 실행하십시오. Node 22 이상이 필요합니다.
4. 결과의 선박 수와 메시지 수로 진행 여부를 판단하십시오. 범위는 위도 35.03~35.13, 경도 129.02~129.14(북항 선석, 내항, 외항 묘박지)입니다.

| 10분 결과 | 판단 |
|---|---|
| 선박 10척 이상, 이동 선박 포함 | 연동 진행 |
| 선박 1~9척 | 연동하되 화면에 수신 범위 한계 표시 |
| 0척 또는 연결 종료 | 연동 보류, 다른 AIS 출처 검토 |

### 6-1. 테스트 결과 (2026-11-24)

| 테스트 | 결과 |
|---|---|
| 부산 북항 범위 10분 | 구독 확인 메시지 1건, 선박 위치 0건 |
| 부산 북항 범위 1분 | 구독 확인 메시지 1건, 선박 위치 0건 |
| 전 세계 범위 15초 | 메시지 145건, 선박 130척(이동 24척). 대부분 유럽 해역 |

키와 스트림은 정상입니다. aisstream은 자원봉사 수신기 기반이라 부산 북항 수신기가 없는 것으로 판단하고, 연동을 보류합니다. 대안은 유료 AIS API 또는 자체 AIS 수신기입니다.

## 7. 3단계 북항 재항 화물선

**7-1. 해양수산부 선박운항정보의 입출항 신고를 조회해 북항 화물 부두에 머무는 화물선을 표시합니다.** 대시보드 3D 트윈 아래 "북항 재항 선박" 요약 카드와 상단 "입출항" 탭(`/calls`)이 이 데이터를 표시합니다. 센서 계류삭 데이터와는 섞지 않습니다.

| 항목 | 값 |
|---|---|
| 공공데이터포털 ID | [15006353](https://www.data.go.kr/data/15006353/openapi.do) |
| 엔드포인트 | `https://apis.data.go.kr/1192000/VsslEtrynd5/Info5`(XML만 응답) |
| 요청 | `prtAgCd=020`(부산), `sde`·`ede`=`yyyyMMdd`, `deGb=I`(입항일 기준), `numOfRows=50`(최대) |
| 인증키 | 1단계와 같은 SSM `/ae-sentinel/data-go-kr-service-key`. 활용신청만 추가 |
| 백엔드 | `GET /v1/port/calls`, `clients/port_mis_client.py`, `services/port_call_service.py`, 테스트 `tests/test_port_calls.py` |
| 프론트엔드 | `components/PortCallsPanel.tsx`(요약), `features/PortCallsPage.tsx`(입출항 탭), `components/PortCallModal.tsx`(선박 모달), `lib/northPort.ts` `usePortCalls`(10분마다 조회) |

| 처리 규칙 | 값 |
|---|---|
| 조회 기간 | 오늘 포함 최근 14일 입항 신고(2026-11-24 장기 계류 판정을 위해 7일에서 확대) |
| 북항 부두 | 계선시설명에 신선대, 감만(신감만 포함), 자성대, 우암, 중앙부두, 양곡, 북항이 들어 있음. 감천, 남항, 다대포, 신항이 들어 있으면 제외 |
| 화물선 | 선박종류명에 컨테이너, 산물, 벌크, 유조, 석유, 화학, 가스, 화물, 자동차 등이 들어 있음. 부선, 예선, 어선, 작업, 급유, 급수, 통선, 관공, 여객 제외 |
| 재항 판정 | 최종 입항 신고가 있고 입항 시각이 현재 이전이며, 출항 신고가 없거나 출항 시각이 미래 |
| 최근 입출항 | 최근 24시간 입항·출항 최대 20건 |
| 페이지 조회 | 1쪽에서 전체 건수 확인 후 나머지를 3개씩 동시 조회. 쪽마다 1회 재시도, 최대 40쪽(2,000건) |
| 캐시·장애 | Lambda 메모리 10분 → 저장본(설정 테이블 `snapshot:port-calls`, gzip JSON, 30분 이내) → Port-MIS 직접 조회 순서. 실패 시 직전 값을 `stale: true`로 반환, 직전 값이 없으면 503 `PORT_CALLS_UNAVAILABLE` |
| 저장본 | 예약 Lambda `PortMooringSyncFunction`이 10분마다 직접 조회해 저장하고, REST 직접 조회 결과도 저장함. 저장본 덕분에 새 Lambda 컨테이너도 Port-MIS 약 28페이지(10~13초)를 다시 조회하지 않음(`services/snapshot_store.py`) |
| 화면 대기 | 저장본이 없거나 오래돼 직접 조회하면, 2초 뒤부터 스켈레톤 위에 "Port-MIS 입출항 신고 14일치 조회 중 · 보통 10~15초 · N초 경과"를 표시. 한 화면에서 받은 값은 다른 화면(대시보드 → 입출항 탭)이 먼저 표시하고 뒤에서 새로 고침 |

**7-2. 2026-11-24 실제 조회 결과는 신고 661건 중 북항 재항 화물선 20척이었습니다.** 조회 시간은 5.4초였습니다. 동시 조회를 6개로 했을 때는 상류 시간 초과가 발생해 3개로 축소했습니다. 부두별로는 감만 10척, 신선대 5척, 신감만 3척, 5부두(양곡) 2척이었습니다.

**7-3. 2026-11-24 조회 기간을 14일로 확대한 뒤 실제 조회는 신고 1,398건, 11.6초였습니다.** 재항 선박마다 계류 시간(`hoursInPort`), 장기 계류(`longStay`), 추정 길이·폭, 부두 제원, 선석 길이 적합성(`berthCheck`), 횡풍 노출(`exposure`)을 함께 반환합니다. 규칙과 근거는 [부산 북항 관제 보조 기능](north-port-control.md)이 기준입니다.
