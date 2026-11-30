# AE-Sentinel Edge / IoT

ESP32 피에조 센서, 로컬 publisher, IoT 계정 인프라의 책임 경계다.

## 반드시 지킬 계약

- 센서는 볼라드가 아니라 **각 계류삭의 선박 측 연결 고리(아이·스플라이스 인근)**에 한 대씩 부착한다.
- AWS IoT Thing 이름을 `sensorId`와 `source.deviceId`로 동일하게 사용한다.
- 원시 topic은 `aesentinel/{sensorId}/piezo`다.
- payload에는 `lineId`·사이트·선석을 넣지 않는다. Backend가 현재 센서 배정으로 결정한다.
- 위험도는 센서가 계산하지 않는다. 펌웨어는 실제 `freqHz`와 환경값만 전송한다.

IoT 발행 형식은 [IoT → Lambda 전달 규격](../docs/docs/contracts/iot-to-lambda-quick-contract.md),
팀 간 전체 흐름은 [협업 인터페이스 계약](https://github.com/AWS-PBL-6/docs/blob/main/docs/contracts/team-collaboration-interfaces.md),
현장 등록·검증 절차는 [센서 운영 가이드](https://github.com/AWS-PBL-6/docs/blob/main/docs/operations/sensor-event-piezo-guide.md),
기계 검증 스키마는 [IoT JSON Schema](https://github.com/AWS-PBL-6/docs/blob/main/packages/contracts/schemas/iot/piezo-frequency-event.v2.json)를 따른다.

## 장력센서 게이트웨이(시연 예외)

- `publish_tension.py`는 Arduino 로드셀 2채널 AE2 프레임을 HC-06 또는 USB로 받아 `aesentinel/{clientId}/tension`으로 발행한다.
- 아두이노 1대가 센서 2개를 보내므로 실행 인자 `--s1-line`, `--s2-line`으로 계류삭 ID를 지정한다. 위 `lineId` 금지 계약의 예외다.
- 값은 ADC count 변화량이며 Hz, N으로 변환하지 않는다. 실행 방법과 화면 표시 규칙은 [장력센서 2채널 실시간 연동 가이드](https://github.com/AWS-PBL-6/docs/blob/main/docs/operations/tension-sensor-live-guide.md)를 따른다.
- 테스트: 이 저장소 루트에서 `python3 -m unittest discover -s tests`

## 디렉토리

- `esp32-firmware/`: 센서 샘플링·특징 추출·MQTT 발행 펌웨어
- `publisher-simulator/`: 하드웨어 없이 동일 계약으로 발행하는 시뮬레이터
- `infra/`: IoT Thing·Rule·권한 인프라(추가 시 IaC로 관리)
