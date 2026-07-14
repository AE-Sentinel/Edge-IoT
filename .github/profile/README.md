<div align="center">

# AE-Sentinel

### 음향 방출(Acoustic Emission) 기반 계류삭 파단 예측 · 스냅백 위험구역 실시간 관제 시스템

저가형 진동(AE) 센서와 AWS 서버리스 AI 파이프라인으로, 항만·조선소의 계류삭(홋줄)이
**완전히 끊어지기 전** 내부 섬유 파괴 신호를 조기 탐지하고, 파단 시 예상되는
**스냅백(snap-back) 위험구역**을 실시간으로 산출·전파합니다.

<br/>

![AWS](https://img.shields.io/badge/AWS-Serverless-232F3E?logo=amazonaws&logoColor=white)
![SageMaker](https://img.shields.io/badge/Amazon-SageMaker-FF9900?logo=amazonaws&logoColor=white)
![Bedrock](https://img.shields.io/badge/Amazon-Bedrock-4B2E83?logo=amazonaws&logoColor=white)
![IoT Core](https://img.shields.io/badge/AWS-IoT%20Core-1A73E8?logo=amazonaws&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Python](https://img.shields.io/badge/Python-Lambda-3776AB?logo=python&logoColor=white)
![ESP32](https://img.shields.io/badge/ESP32-Edge-E7352C?logo=espressif&logoColor=white)

**Team 늙은 동아줄** · 부산대학교 클라우드 AI PBL

</div>

---

## 왜 만드나요

항만·조선소 안벽에서 대형 선박을 고정하는 계류삭은 상시 큰 장력을 받습니다. 노후·마모로
줄이 순간적으로 끊어지면 저장된 탄성에너지가 반동(스냅백)으로 방출되어 주변 작업자를
타격하는 중대재해로 이어집니다. 실제로 **2026년 6월 전남 영암 HD현대삼호 조선소에서
계류 로프 파단으로 작업자가 사망하는 사고**가 있었습니다.

스냅백은 약 0.1초 만에 발생해 회피할 시간이 없고, CCTV 비전 AI는 "끊어지는 순간"만 잡을 수
있어 예방 수단이 되기 어렵습니다. AE-Sentinel은 **장비(계류삭) 자체의 파괴 임박**을 직접
관측 대상으로 삼아 "사후 감지"에서 **"사전 예측"**으로 패러다임을 바꿉니다.

> **계류삭 중심 센서 모델:** 피에조 센서는 **각 계류삭의 선박 측 연결 고리**에 부착되며, 관제
> 대시보드는 실제 지도 위에 선박을 마커로 표시하고 클릭 시 선박 제원과 계류삭 위험을
> 함께 보여줍니다.

---

## 시스템 아키텍처

```mermaid
flowchart LR
    S["압전 피에조 센서<br/>계류삭 아이·스플라이스 인근"] --> E["ESP32<br/>FFT · 특징 추출"]
    E -->|MQTT / TLS| IOT["AWS IoT Core"]
    IOT --> L["Lambda<br/>수집 · 검증"]
    L --> SM["SageMaker<br/>NORMAL / CAUTION / DANGER"]
    SM --> P["Lambda 물리엔진<br/>스냅백 반경 계산"]
    P --> BR["Amazon Bedrock<br/>현장 경보문 생성"]
    L --> DB[("DynamoDB")]
    P --> SNS["Amazon SNS<br/>대피 알림"]
    L -->|REST · WebSocket| UI["React 대시보드<br/>지도 · 3D 홋줄 · 위험구역"]
    BR --> UI
```

수집(Edge) → 분석(Inference) → 전파(관제)의 3-계층 모듈형 구조로, 각 계층을 독립적으로
개발·검증·확장할 수 있습니다.

---

## 저장소 구성

이 조직은 배포 단위와 팀 책임 경계에 따라 멀티 레포로 구성됩니다.

| 저장소 | 설명 | 주요 기술 |
| --- | --- | --- |
| [**Frontend**](https://github.com/AWS-PBL-6/Frontend) | 관제 대시보드 — 지도 기반 선박·위험 시각화, 3D 홋줄 상태, CRUD | React · TypeScript · Vite · Amplify(Cognito) · Leaflet · three.js |
| [**Backend**](https://github.com/AWS-PBL-6/Backend) | 서버리스 API — 수집·추론 오케스트레이션, 실시간 push, CRUD | Python · Lambda · API Gateway(REST+WebSocket) · DynamoDB · Cognito · SNS · SAM |
| [**Edge-IoT**](https://github.com/AWS-PBL-6/Edge-IoT) | 엣지 디바이스 & 시뮬레이터 — 센서 샘플링, 특징 추출, MQTT 전송 | ESP32 · Arduino/C++ · 압전 센서 · MQTT · AWS IoT Core |
| [**ML**](https://github.com/AWS-PBL-6/ML) | AE 손상 분류 모델 학습·서빙, 스냅백 물리식, 경보 프롬프트 | Amazon SageMaker · Amazon Bedrock · Python |
| [**docs**](https://github.com/AWS-PBL-6/docs) | 공통 문서 · 인터페이스 계약(단일 소스 오브 트루스) | Architecture · OpenAPI · JSON Schema |

> 인터페이스 변경(위험도 enum, payload 필드, REST/WebSocket 응답 구조)은 먼저 **docs**에서
> 합의한 뒤 각 구현 저장소에 반영합니다.

---

## 핵심 기능

- **상시 관측** — 계류삭 라인별 상태를 정상 · 주의 · 위험 3단계로 실시간 표시
- **파단 임박 조기 경보** — AE 이상 주파수 패턴을 AI로 분류해 완전 파단 이전 통지
- **스냅백 위험구역 산출** — 선박 제원·장력 기반 예상 반경(데드존) 계산·시각화
- **현장 즉시 전파** — Amazon SNS로 주변 작업자 전원에게 대피 알림
- **통합 관제 대시보드** — 실제 지도 위 선박 마커 + 계류삭 위험 + 3D 파단 시각화

---

## 팀

| 이름 | 역할 | 담당 |
| --- | --- | --- |
| **김세엽** | Edge / IoT | ESP32 펌웨어, 압전 진동 센서 연동, MQTT, IoT Core |
| **서강재** | ML / AI | SageMaker 학습·배포, 스냅백 물리 엔진, Bedrock 오케스트레이션 |
| **김태훈** | Full-stack / 관제 | React 대시보드, Backend API, DynamoDB·Cognito·SNS, 엔드투엔드 통합 |

---

<div align="center">

**PoC 안내** — 본 프로젝트는 부산대학교 클라우드 AI PBL 2주 과제로 진행된 개념 검증(PoC)입니다.
학습 데이터는 [Kaggle Acoustic Emission Dataset](https://www.kaggle.com/datasets/ziya07/acoustic-emission-dataset)을
대리(proxy) 데이터로 활용하며, 현장 적용 시 계류삭 실데이터 수집·전이학습이 필요합니다.

</div>
