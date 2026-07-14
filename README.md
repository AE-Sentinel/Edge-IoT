# AE-Sentinel Meta Workspace

이 저장소는 AE-Sentinel 프로젝트의 **로컬 통합 작업공간**이다.

## 역할

- 아키텍처 초안 작성
- 공통 인터페이스 설계
- 여러 분리 저장소를 한 번에 바라보는 작업 공간
- repo split/export 기준 유지

이 저장소는 특정 서비스의 canonical source of truth 가 아니다.  
실제 기준 저장소는 아래 분리 원격 저장소들이다.

## Canonical Repositories

| 역할 | 원격 저장소 | 기준 디렉토리 |
| --- | --- | --- |
| Frontend | `AWS-PBL-6/Frontend` | `frontend` |
| Backend | `AWS-PBL-6/Backend` | `backend` |
| Edge / IoT | `AWS-PBL-6/Edge-IoT` | `edge-iot` |
| ML / AI | `AWS-PBL-6/ML` | `ml` |
| Docs / Contracts | `AWS-PBL-6/docs` | `docs` |

## Workspace Rules

- 기능 구현은 각 분리 repo 기준으로 진행한다.
- 계약 변경은 먼저 `docs` repo에서 합의한다.
- 이 workspace 는 로컬 meta repo 로 유지하며 `origin` 은 연결하지 않는다.
- split export 절차는 `scripts/dev/export_split_repo.sh` 와 `docs/docs/contracts/repository-split-strategy.md` 를 따른다.

## Key Documents

- `docs/docs/architecture/ae_sentinel_recommended_architecture.md`
- `docs/docs/contracts/team-collaboration-interfaces.md`
- `docs/docs/contracts/aws-system-repository-and-interface-contract.md`
- `docs/docs/contracts/repository-split-strategy.md`
- `docs/docs/contracts/contracts-change-process.md`
- `docs/packages/contracts/README.md`
