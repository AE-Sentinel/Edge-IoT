# USB 장력센서 역치 설정

운영 사이트 → REST → AWS IoT → 이 게이트웨이 → Arduino TH1/TH2 → 실제 AE2 수신값 순으로 동작한다.

Windows에서는 `USB_실행.cmd` 실행 후 2(AWS 실제 전송), 실제 Uno 포트, Enter 순으로 진행한다. 실행 창을 켜 둔 채 관제 사이트의 `역치 실시간 설정`을 사용한다. 기기 인증서는 각자 `certs/`에 준비하며 Git에 올리지 않는다. `.cmd`는 CRLF 줄바꿈을 유지한다.

```sh
python -m pip install -r requirements.txt
python publish_tension.py --port COM10 --transport usb --s1-line TENSION-S1 --s2-line TENSION-S2 --interactive --thresholds-file thresholds.json --remote-thresholds
python -m unittest discover -s tests -p 'test_*threshold*.py' -v
```

처음에는 `thresholds.example.json`을 `thresholds.json`으로 복사할 수 있다. 예시 값은 2026-11-30 시연 노트북에 적용된 값(센서 1 켜짐 5000/해제 1000, 센서 2 켜짐 40000/해제 10000)이며 로드셀 고정 상태가 바뀌면 다시 조정해야 한다. 실제 설정 파일·로그·개인키는 제외했다. 역치 변경은 자동 영점 설정이나 센서 오류 해제를 수행하지 않는다. 시작 시 기본 장력을 유지하고 4~5초 동안 줄을 움직이지 않는다.

[공통 운영 문서](https://github.com/AWS-PBL-6/docs/blob/feat/live-tension-thresholds/docs/operations/tension-threshold-controls.md)
