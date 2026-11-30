"""AE2 장력 프레임(HC-06·USB) → AWS IoT `aesentinel/{clientId}/tension` 게이트웨이.

Arduino `TensionBluetoothDemo.ino`가 보내는 CSV 프레임을 검증한 뒤 센서 1·2를
실행 인자로 지정한 계류삭 ID에 매핑해 `tension.frame.v1`으로 발행한다.
값은 영점 대비 ADC count 변화량이며 Hz·N으로 변환하지 않는다.

예시:
  python publish_tension.py --port /dev/cu.HC-06 --transport hc06 \
      --s1-line <계류삭ID> --s2-line <계류삭ID>
  python publish_tension.py --port COM5 --transport usb --s1-line A --s2-line B --dry-run
"""
from __future__ import annotations

import argparse
import contextlib
import json
import queue
import sys
import threading
import time
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from threshold_settings import ThresholdSync, send_usb_command
from remote_thresholds import RemoteThresholds
# 실행 도우미가 이 폴더에 설치한 패키지 사용. AWS 인증 정보는 포함하지 않는다.
if (HERE / "libs").is_dir():
    sys.path.insert(0, str(HERE / "libs"))
BAUD = {"hc06": 9600, "usb": 115200}
TRANSPORT = {"hc06": "HC06", "usb": "USB"}
DEFAULT_ENDPOINT = "a1jo5mo5y43cwq-ats.iot.ap-northeast-2.amazonaws.com"
DEFAULT_CLIENT_ID = "factorypulse_gateway_01"


def crc16(data: bytes) -> int:
    """CRC-16/CCITT-FALSE (init 0xFFFF, poly 0x1021), same as the firmware."""
    crc = 0xFFFF
    for byte in data:
        crc ^= byte << 8
        for _ in range(8):
            crc = ((crc << 1) ^ 0x1021) if crc & 0x8000 else (crc << 1)
            crc &= 0xFFFF
    return crc


def parse_frame(line: str) -> dict | None:
    """AE2 프레임을 해석한다. 안내 줄(`#...`, STATUS 응답)은 None, 손상 프레임은 ValueError."""
    line = line.strip()
    if not line.startswith("AE2,"):
        return None
    body, sep, crc = line.rpartition("*")
    if not sep or len(crc) != 4:
        raise ValueError("CRC 누락")
    if int(crc, 16) != crc16(body.encode("ascii")):
        raise ValueError("CRC 불일치")
    parts = body.split(",")
    if len(parts) != 14:
        raise ValueError(f"필드 수 {len(parts)}개 (14개 필요)")
    seq, uptime, state, armed, relay, *rest = (int(x) for x in parts[1:])
    for value in (state, rest[0], rest[4]):
        if not 0 <= value <= 6:
            raise ValueError(f"상태 코드 범위 초과: {value}")
    if armed not in (0, 1) or relay not in (0, 1):
        raise ValueError("armed/relay는 0 또는 1")
    channels = []
    for number, (s, change, on, off) in ((1, rest[0:4]), (2, rest[4:8])):
        channels.append({"channel": number, "state": s, "change": change, "onCount": on, "offCount": off})
    return {
        "device": {"seq": seq, "uptimeMs": uptime, "state": state, "armed": bool(armed), "relay": bool(relay)},
        "channels": channels,
    }


def iso_ms(epoch_ms: int) -> str:
    dt = datetime.fromtimestamp(epoch_ms / 1000, tz=timezone.utc)
    return dt.strftime("%Y-%m-%dT%H:%M:%S.") + f"{epoch_ms % 1000:03d}Z"


def build_payload(frame: dict | None, *, client_id: str, transport: str, lines: tuple[str, str], observed_ms: int) -> dict:
    """frame=None이면 아두이노 수신 끊김(link=LOST) 프레임을 만든다."""
    payload = {
        "schemaVersion": "tension.frame.v1",
        "source": {"deviceId": client_id, "transport": transport},
        "link": "OK" if frame else "LOST",
        "observedAt": iso_ms(observed_ms),
        "channels": [
            {**(frame["channels"][i] if frame else {"channel": i + 1}), "lineId": lines[i]} for i in range(2)
        ],
    }
    if frame:
        payload["device"] = frame["device"]
    return payload


class Clock:
    """게이트웨이 수신 시각(ms). 백엔드가 이 값으로 중복·역순을 판정하므로 단조 증가를 보장한다."""

    def __init__(self) -> None:
        self.last = 0

    def now_ms(self) -> int:
        self.last = max(int(time.time() * 1000), self.last + 1)
        return self.last


def connect_mqtt(args, remote=None):
    from awscrt import mqtt
    from awsiot import mqtt_connection_builder

    def resumed(connection, return_code, session_present, **_):
        print("[MQTT] 재연결")
        if remote is not None and not session_present:
            def checked(future):
                try:
                    result = future.result()
                    if any(qos is None for _, qos in result.get("topics", [])):
                        raise RuntimeError("역치 구독이 거부되었습니다")
                    print("[원격 역치] 구독 복구 완료")
                except Exception as exc:
                    print(f"[원격 역치] 구독 복구 실패: {exc}")
            future, _ = connection.resubscribe_existing_topics()
            future.add_done_callback(checked)

    conn = mqtt_connection_builder.mtls_from_path(
        endpoint=args.endpoint,
        cert_filepath=str(args.cert),
        pri_key_filepath=str(args.key),
        ca_filepath=str(args.ca),
        client_id=args.client_id,
        clean_session=True,
        keep_alive_secs=30,
        on_connection_interrupted=lambda connection, error, **_: print(f"[MQTT] 연결 끊김: {error}"),
        on_connection_resumed=resumed,
    )
    print(f"[MQTT] {args.endpoint} 연결 중 (clientId={args.client_id})")
    conn.connect().result()
    print("[MQTT] 연결 완료")
    if remote is not None:
        future, _ = conn.subscribe(topic=remote.topic, qos=mqtt.QoS.AT_LEAST_ONCE, callback=remote.callback)
        try:
            result = future.result(timeout=10)
            if result.get("qos") is None:
                raise RuntimeError("역치 명령 구독이 거부되었습니다")
            print("[원격 역치] 운영 화면의 설정 요청 수신 준비 완료")
        except Exception:
            conn.disconnect().result(timeout=10)
            raise
    topic = f"aesentinel/{args.client_id}/tension"

    def publish(payload: dict) -> None:
        # 결과를 기다리지 않음: 연결이 끊겨도 시리얼 수신과 LOST 판정은 계속된다.
        conn.publish(topic=topic, payload=json.dumps(payload), qos=mqtt.QoS.AT_LEAST_ONCE)

    return publish, conn


def open_serial(port: str, baud: int):
    import serial

    ser = serial.Serial(port, baud, timeout=0.2, write_timeout=1.0)
    print(f"[시리얼] {port} {baud}bps 열림")
    return ser


class UsbCsvMode:
    """Uno 부팅 후 CSV 전환. 유효 프레임 수신이 멈추면 전환 명령 재시도.

    출력 형식만 변경하며 TARE/ARM/TEST나 임계값 변경 명령은 보내지 않는다.
    HC-06 경로에서는 호출하지 않는다.
    """

    def __init__(self, opened_at: float) -> None:
        self.next_attempt = opened_at + 1.5
        self.last_frame: float | None = None

    def received(self, now: float) -> None:
        self.last_frame = now

    def tick(self, ser, now: float) -> None:
        if now < self.next_attempt or (self.last_frame is not None and now - self.last_frame < 3.0):
            return
        send_usb_command(ser, b"CSV\n")
        self.next_attempt = now + 1.0
        print("[USB] CSV 전송 형식 요청 (센서 기준값은 변경하지 않음)")


STATE_LABELS = ("센서 대기", "영점 설정 중", "감시 중지", "감시 중", "경고", "센서 오류", "경광등 시험")


def readable_status(frame: dict) -> str:
    fields = []
    for ch in frame["channels"]:
        value = "--" if ch["change"] < 0 else str(ch["change"])
        fields.append(f"센서 {ch['channel']}: {value} [{STATE_LABELS[ch['state']]}]")
    fields.append("경광등 명령: " + ("켜짐 (ON)" if frame["device"]["relay"] else "꺼짐 (OFF)"))
    if frame["device"]["state"] == 5:
        fields.append("센서 오류로 감시 중지 — 연결 확인 후 기본 장력을 고정하고 TARE 필요")
    return " | ".join(fields)


def operator_command(text: str) -> bytes:
    """USB로 보낼 수동 명령만 허용. 자동 재영점이나 자동 경보 재개는 하지 않는다."""
    parts = text.strip().upper().split()
    if len(parts) == 1 and parts[0] in {"TARE", "RAW", "STATUS", "ARM", "DISARM", "STOP", "TEST", "HELP"}:
        return (parts[0] + "\n").encode("ascii")
    if len(parts) == 3 and parts[0] in {"TH1", "TH2"}:
        try:
            on, off = int(parts[1]), int(parts[2])
        except ValueError:
            raise ValueError("기준값은 정수로 입력하세요") from None
        if 100 <= on <= 1000000 and 0 <= off < on:
            return f"{parts[0]} {on} {off}\n".encode("ascii")
    raise ValueError("TARE / RAW / STATUS / ARM / DISARM / TEST / TH1 ON OFF / TH2 ON OFF 사용")


def read_console(commands) -> None:
    for line in sys.stdin:
        if line.strip():
            commands.put(line)


class TeeStream:
    def __init__(self, terminal, logfile):
        self.terminal, self.logfile = terminal, logfile

    def write(self, value):
        self.logfile.write(value)
        self.logfile.flush()
        return self.terminal.write(value)

    def flush(self):
        self.terminal.flush()
        self.logfile.flush()

    def __getattr__(self, name):
        return getattr(self.terminal, name)


def run_with_logging(args) -> None:
    if args.log_file is None:
        run(args)
        return
    args.log_file.parent.mkdir(parents=True, exist_ok=True)
    with args.log_file.open("a", encoding="utf-8", buffering=1) as logfile:
        with contextlib.redirect_stdout(TeeStream(sys.stdout, logfile)), contextlib.redirect_stderr(TeeStream(sys.stderr, logfile)):
            print(f"\n[시작] {datetime.now().astimezone().isoformat()} | {args.port} | {args.transport}")
            run(args)


def run(args) -> None:
    lines = (args.s1_line, args.s2_line)
    transport = TRANSPORT[args.transport]
    thresholds = ThresholdSync(args.thresholds_file) if args.thresholds_file else None
    remote = RemoteThresholds(args.client_id) if args.remote_thresholds else None
    if thresholds is not None:
        thresholds.offline()
        print(f"[역치 설정] {args.thresholds_file} — 역치_설정.cmd에서 센서별 숫자 입력")
    if args.dry_run:
        publish, conn = (lambda p: print(json.dumps(p, ensure_ascii=False))), None
    else:
        publish, conn = connect_mqtt(args, remote)
    clock = Clock()
    commands = queue.Queue()
    if args.interactive:
        print("[조작] TARE=현재 기본 장력을 기준으로 재영점 / RAW=센서 상세 진단 / DISARM=경보 중지")
        print("[조작] TH1 켜짐 꺼짐 / TH2 켜짐 꺼짐: 센서별 역치 변경" + (" 및 저장" if thresholds else ""))
        print("[조작] 영점을 잡을 때에는 평소 기본 장력을 유지하고 줄을 움직이지 마세요.")
        threading.Thread(target=read_console, args=(commands,), daemon=True).start()
    ser = None
    usb_mode = None
    buffer = b""
    last_valid = last_lost = time.monotonic()
    try:
        while True:
            now = time.monotonic()
            if ser is None:
                try:
                    ser = open_serial(args.port, BAUD[args.transport])
                    buffer = b""
                    if thresholds is not None:
                        thresholds.reconnect()
                    usb_mode = UsbCsvMode(time.monotonic()) if args.transport == "usb" else None
                except Exception as exc:  # noqa: BLE001 - 포트 미존재, 사용 중 모두 재시도
                    print(f"[시리얼] 열기 실패, 2초 후 재시도: {exc}")
                    time.sleep(2)
            else:
                try:
                    if remote is not None:
                        remote.drain(thresholds, time.monotonic())
                    while not commands.empty():
                        command_text = commands.get_nowait()
                        try:
                            command_bytes = operator_command(command_text)
                            if thresholds is not None:
                                thresholds.remember_command(command_bytes)
                        except (ValueError, OSError) as exc:
                            print(f"[명령 오류] {exc}")
                            continue
                        send_usb_command(ser, command_bytes)
                        print(f"[USB 명령] {command_bytes.decode().strip()}")
                    if usb_mode is not None:
                        usb_mode.tick(ser, time.monotonic())
                    if thresholds is not None:
                        thresholds.tick(ser, time.monotonic())
                    buffer += ser.read(ser.in_waiting or 1)
                except Exception as exc:  # noqa: BLE001 - 블루투스 해제 시 SerialException/OSError
                    print(f"[시리얼] 수신 오류, 포트 재연결: {exc}")
                    ser.close()
                    ser = None
                    buffer = b""
                    usb_mode = None
                    if thresholds is not None:
                        thresholds.reconnect()
                if len(buffer) > 4096:
                    buffer = buffer[-512:]  # 줄바꿈 없는 잡음이 쌓이지 않게 함
                while b"\n" in buffer:
                    raw, buffer = buffer.split(b"\n", 1)
                    text = raw.decode("utf-8", errors="replace").strip()
                    try:
                        frame = parse_frame(text)
                    except ValueError as exc:
                        print(f"[프레임] 폐기({exc}): {text}")
                        continue
                    if frame is None:
                        if text:
                            print(f"[장치] {text}")
                        continue
                    publish(build_payload(frame, client_id=args.client_id, transport=transport, lines=lines, observed_ms=clock.now_ms()))
                    last_valid = time.monotonic()
                    if usb_mode is not None:
                        usb_mode.received(last_valid)
                    if thresholds is not None:
                        thresholds.observe(frame, last_valid)
                    print(readable_status(frame))
                    if args.verbose:
                        print(f"[발행] {text}")
            now = time.monotonic()
            if now - last_valid >= args.lost_after and now - last_lost >= args.lost_after:
                print(f"[시리얼] {args.lost_after:.0f}초 이상 유효 프레임 없음 → 수신 끊김 발행")
                publish(build_payload(None, client_id=args.client_id, transport=transport, lines=lines, observed_ms=clock.now_ms()))
                last_lost = now
                if thresholds is not None:
                    thresholds.offline()
    except KeyboardInterrupt:
        print("사용자 종료")
    finally:
        if thresholds is not None:
            thresholds.offline()
        if ser is not None:
            ser.close()
        if conn is not None:
            conn.disconnect().result()


def parse_args(argv=None):
    p = argparse.ArgumentParser(description="AE2 장력센서 2채널 → AWS IoT 게이트웨이")
    p.add_argument("--port", required=True, help="HC-06 또는 Arduino USB 시리얼 포트 (예: COM5, /dev/cu.HC-06)")
    p.add_argument("--transport", choices=BAUD, default="hc06", help="hc06=9600bps, usb=115200bps")
    p.add_argument("--s1-line", required=True, help="센서 1을 매핑할 계류삭 ID")
    p.add_argument("--s2-line", required=True, help="센서 2를 매핑할 계류삭 ID")
    p.add_argument("--lost-after", type=float, default=3.0, help="이 시간(초) 동안 유효 프레임이 없으면 수신 끊김 발행")
    p.add_argument("--endpoint", default=DEFAULT_ENDPOINT)
    p.add_argument("--client-id", default=DEFAULT_CLIENT_ID, help="MQTT clientId. 토픽과 source.deviceId에 사용")
    p.add_argument("--cert", type=Path, default=HERE / "certs" / "device.pem.crt")
    p.add_argument("--key", type=Path, default=HERE / "certs" / "private.pem.key")
    p.add_argument("--ca", type=Path, default=HERE / "certs" / "AmazonRootCA1.pem")
    p.add_argument("--dry-run", action="store_true", help="AWS로 보내지 않고 발행 내용을 출력")
    p.add_argument("--verbose", action="store_true", help="발행한 원본 프레임 출력")
    p.add_argument("--interactive", action="store_true", help="USB 실행 창에서 TARE/RAW/TH1/TH2 등 수동 명령 입력")
    p.add_argument("--log-file", type=Path, help="진단 출력을 저장할 파일")
    p.add_argument("--thresholds-file", type=Path, help="센서별 역치 저장 파일. USB에서 변경 감지·재연결 시 자동 적용")
    p.add_argument("--remote-thresholds", action="store_true", help="운영 웹 화면의 역치 변경 명령을 AWS IoT에서 수신")
    args = p.parse_args(argv)
    if args.interactive and args.transport != "usb":
        p.error("수동 명령 입력은 USB 연결에서만 지원합니다")
    if args.thresholds_file and args.transport != "usb":
        p.error("역치 설정 전송은 USB 연결에서만 지원합니다")
    if args.remote_thresholds and (args.transport != "usb" or not args.thresholds_file or args.dry_run):
        p.error("원격 역치는 USB 실제 전송 및 --thresholds-file과 함께 사용합니다")
    if args.s1_line.strip() == args.s2_line.strip():
        p.error("--s1-line과 --s2-line은 서로 다른 계류삭이어야 합니다")
    return args


if __name__ == "__main__":
    run_with_logging(parse_args(sys.argv[1:]))
