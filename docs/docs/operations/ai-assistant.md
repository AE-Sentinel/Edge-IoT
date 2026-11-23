# AI 대응 가이드 대화

> **요약** (기준일 2026-11-24)
>
> - 대시보드 오른쪽 열(3D 트윈과 같은 높이)의 "AI 대응 가이드"는 최근 주의·위험 경보 요약을 위에 고정하고, 그 아래에서 관제사가 질문하는 대화형 패널입니다.
> - 모델은 Amazon Bedrock의 Claude Opus 4.6(global 추론 프로파일 `global.anthropic.claude-opus-4-6-v1`)입니다. 모델은 읽기 전용 도구로 계류삭, 이벤트, 선박, 해양 실측, 매뉴얼을 조회해 답합니다.
> - 2026-11-24 기준으로 이 계정의 Claude 4.7 이상 호출 한도가 0이라 Opus 4.6을 선택했습니다(사용자 결정). 실제 호출로 도구 사용, 스트리밍, 한국어 답변을 확인했습니다.
> - 2026-11-24 운영 배포 후 Assistant Lambda를 직접 호출해 확인했습니다. 도구 `get_lines`·`get_marine_conditions`를 사용했고 `end_turn`으로 끝났으며, 감사 로그(`sub`=`deploy-verify`)가 저장되었습니다.
> - 질문은 Cognito 인증 REST로 받고, 답변은 WebSocket으로 글자 단위 스트리밍합니다. 모든 질문과 답변은 감사 로그로 90일 보관합니다.
> - 2026-11-24 현재 이 계정은 Anthropic 모델 사용 약관에 동의하지 않은 상태라, 모델 호출이 403으로 거부됩니다. 배포 전에 6절 1단계를 완료하십시오.
>
> **다음 작업**: 모델 약관 동의, 스택 배포, 로그인 화면에서 실제 질문 확인

## 1. 구성

| 단계 | 구성 요소 | 처리 |
|---|---|---|
| 1 | 브라우저 WebSocket | 연결 직후 `{"action":"whoami"}` 전송, `{"type":"ws.hello","connectionId":...}` 수신 |
| 2 | `POST /v1/assistant/messages` (REST, Cognito JWT) | 입력 검증, 대화 소유자·질문 수 확인, 사용자 잠금, Assistant Lambda 비동기 호출 |
| 3 | `ae-sentinel-app-assistant` Lambda | 대화 이력 조회, Claude 스트리밍 호출, 도구 실행, WebSocket 프레임 전송, 감사 로그 기록, 잠금 해제 |
| 4 | 브라우저 `AssistantChat` | `requestId`로 프레임을 묶어 진행 상태와 답변을 표시 |

API Gateway REST(HTTP API)는 응답 제한이 30초라, 도구를 여러 번 호출하는 답변을 담을 수 없습니다. 그래서 REST는 접수만 하고(201), 답변은 WebSocket으로 보냅니다.

WebSocket `$connect`에는 인증이 없습니다. 모델 호출은 Cognito JWT 권한 부여기가 검증한 REST 요청에서만 시작되며, 사용자 식별자는 토큰의 `sub` 클레임입니다. 클라이언트가 보낸 대화 이력은 사용하지 않습니다. 이력은 감사 로그에서 읽기 때문에 조작할 수 없습니다.

## 2. 요청과 프레임

**요청** `POST /v1/assistant/messages`

| 필드 | 형식 |
|---|---|
| `conversationId` | 8~64자 `[A-Za-z0-9-]`. 브라우저가 대화마다 생성 |
| `requestId` | 8~64자 `[A-Za-z0-9-]`. 질문마다 생성. 프레임 연결 키 |
| `connectionId` | `whoami`로 받은 WebSocket 연결 ID |
| `message` | 1~1,000자 |

| 오류 | HTTP | 의미 |
|---|---|---|
| `UNAUTHORIZED` | 401 | JWT 클레임에 `sub` 없음 |
| `VALIDATION_ERROR` | 400 | 형식 오류 |
| `ASSISTANT_FORBIDDEN` | 403 | 다른 사용자의 대화 |
| `ASSISTANT_BUSY` | 409 | 같은 사용자의 이전 답변 생성 중 |
| `ASSISTANT_TURN_LIMIT` | 429 | 대화당 20개 질문 초과 |
| `ASSISTANT_UNAVAILABLE` | 503 | Assistant Lambda 미설정 |

**WebSocket 프레임** (공통 필드 `type`, `requestId`, `conversationId`, `sentAt`)

| `type` | 추가 필드 | 의미 |
|---|---|---|
| `assistant.start` | 없음 | 답변 생성 시작 |
| `assistant.thinking` | `text` | 모델의 요약된 사고 과정 조각. 48자 단위 또는 사고 블록이 끝날 때 전송. 2026-11-24 추가 |
| `assistant.progress` | `tool`, `label` | 도구 실행 중(예: "계류삭 상태 조회 중") |
| `assistant.delta` | `text` | 답변 조각(약 48자 단위) |
| `assistant.done` | `answer`, `stopReason`, `notice` | 완료. `answer`가 최종 전문 |
| `assistant.error` | `code`, `message` | 실패 |

프레임 순서는 `start → (thinking | progress | delta)* → done | error`입니다. `thinking`을 모르는 이전 화면은 이 프레임을 무시하므로 하위 호환됩니다.

**사고 과정 처리**: Opus 4.6은 adaptive thinking의 요약 사고를 스트리밍합니다. 2026-11-24 실제 호출에서는 도구 호출 전과 답변 작성 전에 각각 짧은 사고 블록 1개가 왔습니다(예: "두 가지를 동시에 조회하겠습니다.", "간결하게 정리."). 시스템 프롬프트로 한국어 사고를 요청합니다. SDK는 `thinking` 이벤트마다 원본 `content_block_delta` 이벤트도 함께 보내므로, 원본 이벤트는 블록 종료로 보지 않습니다. 화면은 사고 조각을 도구 단계 사이마다 문단으로 나눠 표시하고, 답변이 끝나면 "2단계 · 부산항 해양 실측, 스냅백 위험 반경 조회" 한 줄로 접습니다.

**사고 과정은 감사 로그에 저장하지 않습니다.** 사고 요약은 모델 내부 계획 문장이라 운영 판단의 근거가 되지 않습니다. 근거는 감사 로그의 `tools`(조회 도구·입력·결과 요약)와 `answer`로 남습니다. 사고 문장은 한 질문에 수십 자 수준으로 짧지만, 저장하면 관제사가 보지 않은 내부 문장이 기록으로 남아 사후 확인 시 혼동을 줍니다.

브라우저는 프레임이 120초 동안 오지 않으면 오류로 표시합니다. 답변 중 WebSocket이 다시 연결되면 연결 ID가 바뀌어 남은 프레임을 받지 못하기 때문입니다. 이 경우 다시 질문하십시오.

## 3. 도구 (읽기 전용)

| 도구 | 데이터 |
|---|---|
| `get_lines` | 계류삭 상태(위험 단계, 점수, 감시 여부, 센서, 선박, 볼라드, 갱신 시각). 선박·계류삭 ID로 필터 |
| `get_danger_zones` | 위험 단계 계류삭의 스냅백 위험 반경(10~80m, 대시보드 링과 같은 규칙) |
| `get_recent_events` | 최근 이벤트 최대 20건(주의·위험 필터) |
| `get_event` | 이벤트 상세(위험 반경, 즉시 조치, 클래스 확률, 모델 버전) |
| `get_vessels` | 선박 상태, 선석, 전장 |
| `get_marine_conditions` | 부산 조위관측소 실측과 다음 고조·저조([부산항 공개 데이터 연동](port-open-data.md)) |
| `search_manual` | Bedrock 지식베이스(`KnowledgeBaseId`) 매뉴얼 구절 4건 |

모든 도구는 strict 스키마를 사용합니다. 조치자(`handledBy`) 같은 개인 정보는 모델에 전달하지 않습니다. 이벤트 확인, 조치 상태 변경 같은 쓰기 도구는 없습니다.

## 4. 모델 설정과 한도

| 항목 | 값 |
|---|---|
| 클라이언트 | Anthropic Python SDK 1.17.0 `AnthropicBedrock`(bedrock-runtime InvokeModel). 레이어 `ae-sentinel-app-anthropic-sdk`로 Assistant Lambda에만 포함. 2.x는 API 버전 2026-10-21을 보내며 Bedrock은 이 버전을 Claude 4.7 이상에서만 받으므로 1.x로 고정 |
| 모델 | `global.anthropic.claude-opus-4-6-v1`(환경 변수 `ASSISTANT_MODEL_ID`) |
| 거절 대체 모델 | 사용 안 함. 거절(`refusal`)로 끝나면 안내 문구를 표시함 |
| 추론 강도 | `thinking: {"type": "adaptive"}`(Opus 4.6은 명시 필요), `output_config.effort = "medium"` |
| 최대 출력 | 4,096 토큰 |
| 도구 호출 | 질문당 최대 6회. 초과 시 `stopReason: tool_limit` 안내 |
| 대화 길이 | 대화당 질문 20개 |
| 동시 답변 | 사용자당 1건. 잠금은 180초 뒤 자동 만료(Lambda 제한 시간 150초) |
| 프롬프트 캐싱 | 시스템 프롬프트와 도구 목록에 캐시 지점 지정 |

Bedrock Mantle 클라이언트(`AnthropicBedrockMantle`)는 2026-11-24 서울 리전에서 이 모델 ID에 404를 반환했습니다. 그래서 bedrock-runtime 경로를 사용합니다.

SDK 기본값인 fallback-credit 베타 헤더는 Bedrock에서 검증하지 못해 끄고(`betas=[]`) 사용합니다. 이 경우에도 대체 모델 재시도는 동작합니다.

도구 입력은 수십 바이트라 `eager_input_streaming`은 사용하지 않습니다.

**데이터 처리 위치**: global 추론 프로파일을 사용하므로 질문과 도구 조회 결과(계류삭, 이벤트, 해양 실측)가 서울 밖 리전에서 처리될 수 있습니다. 2026-11-24 사용자가 허용했습니다. 개인정보(이메일, 전화번호)는 도구 결과에 포함하지 않습니다.

**계정 한도 (2026-11-24 Service Quotas)**: Claude Opus 4.6 global 분당 300만 토큰, Sonnet 4.6 600만, Haiku 4.5 500만입니다. Opus 4.7·4.8과 5.x 계열은 0입니다(AWS 기본값은 Opus 5.5 global 3,000만). 상위 모델로 바꾸려면 Service Quotas 상향 요청 후 SDK를 2.x로 올리십시오.

## 5. 감사 로그

테이블 `ae-sentinel-app-assistant`(키 `pk`/`sk`, TTL 속성 `ttl`)에 질문마다 1건을 저장합니다. 같은 테이블이 대화 이력과 사용자 잠금(`pk=lock#<sub>`)도 보관합니다.

| 필드 | 내용 |
|---|---|
| `pk` / `sk` | `conv#<conversationId>` / `<기록 시각>#<requestId>` |
| `sub` | Cognito 사용자 식별자. 이메일은 저장하지 않음 |
| `question`, `answer` | 질문 원문, 최종 답변 |
| `tools` | 도구 이름, 입력(JSON 문자열), 결과 요약 |
| `model`, `usage`, `stopReason` | 응답 모델, 토큰 사용량(입력·출력·캐시 읽기·캐시 쓰기), 종료 사유. 실패 시 `stopReason: error`와 `error` 예외 이름 |
| `ttl` | 기록 후 90일 |

## 6. 배포 절차 (주 작업자)

1. **모델 약관 동의**: Claude Opus 4.6 약관은 2026-11-24 CLI로 동의했습니다(사용자 승인). Opus 5.5·5도 동의했지만 한도가 0이라 사용하지 않습니다. 상태는 아래 명령으로 확인합니다.

```bash
aws bedrock get-foundation-model-availability --profile ae-sentinel-v2 --region ap-northeast-2 \
  --model-id anthropic.claude-opus-4-6-v1 --query agreementAvailability.status   # AVAILABLE 이어야 함
```

2. **스택 배포**: `backend/infra/application-account`에서 [AWS Application 스택 가이드](aws-application-account-guide.md) 6절의 방법으로 `sam build`와 `sam deploy`를 실행하십시오. `AlertEmail` 파라미터를 반드시 함께 전달하십시오. 새 리소스는 다음과 같습니다.
   - `AnthropicSdkLayer`, `AssistantTable`, `AssistantFunction`, WebSocket 경로 `whoami`
   - REST 함수 권한(`AssistantTable` 읽기·쓰기, `AssistantFunction` 호출)
   - WebSocket 함수의 연결 응답 권한

3. **프론트엔드 배포**: 백엔드 배포 후 Amplify 수동 배포를 진행하십시오. 순서가 바뀌면 질문이 404로 실패합니다.

## 7. 확인 방법

| 확인 | 방법 | 기대 결과 |
|---|---|---|
| 연결 ID | 브라우저 개발자 도구 WebSocket 메시지 | `ws.hello` 수신 |
| 질문 접수 | 대시보드에서 추천 질문 선택 | REST 201, 진행 상태 표시 후 답변 스트리밍 |
| 모델 호출 | `sam logs --stack-name ae-sentinel-app --name AssistantFunction --profile ae-sentinel-v2` | `assistant answer failed` 없음 |
| 감사 로그 | DynamoDB `ae-sentinel-app-assistant`에서 `pk = conv#<id>` 조회 | `stopReason: end_turn`, `usage` 기록 |
| 단위 테스트 | `cd backend/application-api && PYTHONPATH=src python3 -m unittest discover -s tests` | 60개 통과 |

로그에 `is not available for this account`가 보이면 1단계 약관 동의가 적용되지 않은 것입니다. `on-demand throughput isn't supported`가 보이면 서울 직접 호출이 지원되지 않는 것입니다. 이 경우 4절의 데이터 처리 위치를 결정한 뒤 `ASSISTANT_MODEL_ID`를 추론 프로파일로 바꾸십시오.

## 8. 비용 추정

질문 1건은 보통 2~3회 모델 호출(도구 실행 포함)로 끝납니다. 입력은 약 1만~2만 토큰, 출력은 약 500~1,000 토큰입니다.

2026-11-24 실제 호출(해양 실측 질문 1건)은 입력 6,052~6,208 토큰, 출력 249~264 토큰이었고 6.6~17.6초가 걸렸습니다. Anthropic 직접 API 단가(Opus 4.6 입력 $5, 출력 $25 / 100만 토큰)로 계산하면 질문당 약 $0.04입니다. 시스템 프롬프트와 도구 정의가 최소 캐시 길이보다 짧아 캐시 적중은 0이었습니다. Bedrock 단가는 별도이므로 [Bedrock 요금표](https://aws.amazon.com/bedrock/pricing/)로 다시 확인하십시오. 캐시 읽기를 적용하면 해당 입력 비용이 약 90% 감소합니다.
