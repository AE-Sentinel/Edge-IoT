# AE-Sentinel 작업 규칙

이 문서는 `_aipbl` 워크스페이스에서 작업하는 AI 에이전트(Kiro CLI, Claude Code)의 공통 규칙입니다.

## 도구 역할 분담

| 작업 | 담당 도구 |
|---|---|
| AWS 리소스 조회·생성·변경·삭제, 배포 실행, 콘솔 설정 | Kiro CLI (`kiro-cli`) |
| 기능 구현, 코드 수정, 테스트, 문서 갱신 | Claude Code |

- Claude Code는 기능 구현 결과에 배포에 필요한 명령과 설정 변경 사항을 함께 기록하십시오.
- Kiro는 배포 후 리소스 ID·엔드포인트가 바뀌면 관련 설정 파일(`samconfig.toml`, `frontend/.env`)과 문서를 갱신하도록 Claude Code 작업으로 넘기십시오.

## AWS 환경

| 항목 | 값 |
|---|---|
| 계정 | `814663755627` (2026-11-16 복원) |
| 리전 | `ap-northeast-2` |
| AWS CLI 프로필 | `ae-sentinel-v2` |
| SAM 스택 | `ae-sentinel-app` (`backend/infra/application-account/`) |

- 기존 프로필 `ae-sentinel`은 이전 계정 `727847798739`를 가리킵니다. 배포에 사용하지 마십시오.
- 리소스 ID와 복원 이력은 `docs/docs/reports/account-restore-2026-11-16.md`가 기준입니다.

## AWS 작업 주의 사항

- `sam deploy`에는 `AlertEmail` 파라미터를 반드시 함께 전달하십시오. 누락하면 파라미터가 기본값(`""`)으로 바뀌어 SNS 이메일 구독이 삭제됩니다. 주소는 개인정보이므로 `samconfig.toml`에 기록하지 말고 명령줄로 전달하십시오.
- 이전 계정 `727847798739`에는 SageMaker endpoint, Bedrock KB, S3 Vectors, Amplify, Cognito, CloudFormation 스택 `ae-sentinel-app`이 남아 있습니다. 삭제는 사용자 결정 전까지 실행하지 마십시오.
- 복원 백업 폴더 `/Users/mac/Desktop/Coding/_aipbl-restore-backup-20261116/`에는 운영 데이터와 IoT 개인키가 있습니다. 저장소에 복사하거나 커밋하지 마십시오.
- 회원가입 허용 이메일은 SSM 파라미터 `/ae-sentinel/signup-allowed-emails`에서만 관리하십시오. 이메일을 git에 기록하지 마십시오.
- `ml/infra/ml-account/*-job.json`은 2026-07-13 학습 기록이라 이전 계정 ID를 포함합니다. 재학습에 사용하기 전에 계정 ID와 S3 경로를 새 계정 값으로 바꾸십시오.

## 질문 규칙

- 요구사항의 해석이나 결과가 둘 이상으로 갈리면 구현 전에 질문하십시오.
- 질문은 선택지와 권장안을 함께 제시하는 질문 도구(propose-question)로 하십시오. Claude Code에서는 `AskUserQuestion` 도구가 해당합니다.
- 임의로 결정한 뒤 완료 보고에서 알리는 방식은 금지입니다.

## 다중 에이전트 규칙

- 서로 독립적인 기능이 2개 이상이면 기능별로 에이전트를 배치해 병렬로 진행하십시오.
- 동시에 배치하는 에이전트는 최대 4개입니다.
- 배치 전에 기능 분할과 에이전트 수를 사용자에게 확인받으십시오.
- 에이전트마다 별도 worktree·브랜치를 사용하십시오. 브랜치 이름은 `<type>/<작업 내용>` 형식이며 AI 도구 이름을 넣지 마십시오.
- 공유 자원(AWS 배포, 개발 서버, 로컬 서버)과 머지는 주 작업자가 맡으십시오.

## 문서 갱신

- 기능 구현과 같은 작업에서 관련 문서를 갱신하십시오. 문서 원본 위치는 `docs/docs/`입니다.
- AWS 리소스 구성이 바뀌면 `docs/docs/operations/aws-application-account-guide.md`를 갱신하십시오.
- 저장소 구조와 분리 레포 동기화 규칙은 `README.md`와 `docs/docs/contracts/repository-split-strategy.md`가 기준입니다.
