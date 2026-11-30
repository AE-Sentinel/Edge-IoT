"""USB 역치 설정 저장 및 아두이노 프레임으로 적용 확인. 영점/감시 상태는 변경하지 않음."""
from __future__ import annotations

import json
import time
import uuid
from pathlib import Path

HERE = Path(__file__).resolve().parent
DEFAULT_FILE = HERE / "thresholds.json"


def send_usb_command(ser, command):
    # Uno의 SoftwareSerial 송신/HX711 읽기는 잠시 인터럽트를 막는다.
    # 115200bps 명령을 한 번에 쓰면 RX 버퍼가 넘칠 수 있어 글자를 띄워 보낸다.
    for byte in command:
        if ser.write(bytes([byte])) != 1:
            raise OSError("USB 명령 일부가 전송되지 않았습니다")
        time.sleep(0.004)


def validate(values):
    if not isinstance(values, list) or len(values) != 2:
        raise ValueError("센서 1·2의 역치가 모두 필요합니다")
    result = []
    for i, pair in enumerate(values, 1):
        if not isinstance(pair, dict):
            raise ValueError(f"센서 {i} 설정 형식 오류")
        on, off = pair.get("on"), pair.get("off")
        if type(on) is not int or type(off) is not int or not (100 <= on <= 1000000 and 0 <= off < on):
            raise ValueError(f"센서 {i}: 켜짐 100~1000000, 꺼짐 0 이상이며 켜짐보다 작아야 합니다")
        result.append({"on": on, "off": off})
    return result


def atomic_json(path, data):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(path.name + "." + uuid.uuid4().hex + ".tmp")
    try:
        temp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)


def read_settings(path):
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    if not isinstance(data, dict) or data.get("version") != 1 or not isinstance(data.get("revision"), str):
        raise ValueError("역치 설정 파일 형식 오류")
    return {"version": 1, "revision": data["revision"], "values": validate(data.get("values"))}


def save_settings(path, values, *, revision=None):
    data = {"version": 1, "revision": revision or uuid.uuid4().hex, "values": validate(values)}
    atomic_json(path, data)
    return data


def status_path(path):
    return Path(path).with_name(Path(path).stem + "_status.json")


class ThresholdSync:
    """설정 파일을 읽고 TH1/TH2만 전송. 실제 AE2 프레임으로 적용을 확인한다."""

    def __init__(self, path):
        self.path = Path(path)
        self.desired = None
        self.frame = None
        self.last_frame = -1e30
        self.next_poll = 0.0
        self.next_send = [0.0, 0.0]
        self.confirmed_revision = None
        self.last_error = None
        self.remote = None

    def request_remote(self, command, now):
        if self.frame is None or now - self.last_frame >= 3.0:
            raise ValueError("USB 수신이 끊겨 원격 역치를 적용하지 않습니다")
        self.remote = command
        self.desired = {"version": 1, "revision": command["requestId"], "values": validate(command["values"])}
        self.next_send = [0.0, 0.0]
        self.confirmed_revision = None
        print(f"[원격 역치] 요청 수신: {command['requestId']} (실제 적용 후 저장)")

    def reconnect(self):
        self.remote = None
        self.next_poll = 0.0
        self.desired = None
        self.frame = None
        self.last_frame = -1e30
        self.next_send = [0.0, 0.0]
        self.confirmed_revision = None
        self.offline()

    def offline(self):
        self._status(False)

    def _status(self, online):
        channels = self.frame["channels"] if self.frame else []
        actual = [{"on": c["onCount"], "off": c["offCount"]} for c in channels]
        matched = bool(online and self.desired and actual == self.desired["values"])
        atomic_json(status_path(self.path), {
            "updatedAt": time.time(), "online": online, "applied": matched,
            "revision": self.desired["revision"] if self.desired else None,
            "actual": actual, "device": self.frame["device"] if self.frame else None,
            "channels": channels,
        })
        if matched and self.confirmed_revision != self.desired["revision"]:
            self.confirmed_revision = self.desired["revision"]
            print("[역치] 아두이노 적용 확인: " + " / ".join(
                f"센서 {i}: 켜짐 {v['on']} · 꺼짐 {v['off']}" for i, v in enumerate(actual, 1)))

    def observe(self, frame, now):
        self.frame, self.last_frame = frame, now
        if self.remote:
            actual = [{"on": c["onCount"], "off": c["offCount"]} for c in frame["channels"]]
            if time.time() * 1000 <= self.remote["expiresAtMs"] and actual == self.remote["values"]:
                self.desired = save_settings(self.path, actual, revision=self.remote["requestId"])
                self.remote = None
        self._status(True)

    def poll(self, now):
        if self.remote:
            if time.time() * 1000 <= self.remote["expiresAtMs"]:
                return
            print("[원격 역치] 적용 확인 기한 만료. 이전 저장값으로 복귀합니다.")
            self.remote = None
            self.next_poll = 0.0
        if now < self.next_poll:
            return
        self.next_poll = now + 0.5
        try:
            desired = read_settings(self.path) if self.path.exists() else None
            self.last_error = None
        except (OSError, ValueError) as exc:
            desired = None
            message = str(exc)
            if message != self.last_error:
                print(f"[역치 오류] 저장된 설정을 적용하지 않습니다: {message}")
            self.last_error = message
        if desired != self.desired:
            self.desired = desired
            self.next_send = [0.0, 0.0]
            self.confirmed_revision = None

    def tick(self, ser, now):
        self.poll(now)
        if self.frame is None or now - self.last_frame >= 3.0:
            return
        if self.desired is None:
            return
        for i, (desired, actual) in enumerate(zip(self.desired["values"], self.frame["channels"])):
            if desired == {"on": actual["onCount"], "off": actual["offCount"]} or now < self.next_send[i]:
                continue
            command = f"TH{i+1} {desired['on']} {desired['off']}\n"
            send_usb_command(ser, command.encode("ascii"))
            self.next_send[i] = now + 2.0
            print(f"[역치] 적용 요청: {command.strip()} (아두이노 응답 대기)")

    def remember_command(self, command):
        parts = command.decode("ascii").split()
        if parts[0] not in ("TH1", "TH2"):
            return
        self.remote = None
        # 최신 파일을 먼저 읽어 다른 센서의 설정을 보존한다.
        if self.path.exists():
            values = read_settings(self.path)["values"]
        elif self.frame is not None:
            values = [{"on": c["onCount"], "off": c["offCount"]} for c in self.frame["channels"]]
        else:
            raise ValueError("첫 센서 데이터 수신 후 역치를 변경해 주세요")
        values[int(parts[0][-1])-1] = {"on": int(parts[1]), "off": int(parts[2])}
        save_settings(self.path, values)
        self.next_poll = 0.0


def edit_settings(path=DEFAULT_FILE):
    path = Path(path)
    print("AE-Sentinel · 센서별 역치 설정\n")
    print("켜짐: 이 값 이상이면 경고 / 꺼짐: 이 값 이하로 내려오면 해제")
    print("두 값 사이에서는 이전 경고 상태 유지. 단위는 ADC count이며 kg/N이 아닙니다.")
    print("USB 게이트웨이를 켜 둔 채 실행할 수 있습니다. 영점과 감시 상태는 바꾸지 않습니다.\n")
    current = [{"on": 5000, "off": 1000}, {"on": 5000, "off": 1000}]
    if path.exists():
        current = read_settings(path)["values"]
    else:
        try:
            status = json.loads(status_path(path).read_text(encoding="utf-8"))
            if status.get("online") and 0 <= time.time() - status["updatedAt"] < 3:
                current = validate(status["actual"])
        except (OSError, ValueError, KeyError):
            pass
    chosen = []
    for i, old in enumerate(current, 1):
        while True:
            try:
                on = int(input(f"센서 {i} 경고 켜짐 값 [Enter={old['on']}]: ").strip() or old["on"])
                off = int(input(f"센서 {i} 경고 꺼짐 값 [Enter={old['off']}]: ").strip() or old["off"])
                validate([{"on": on, "off": off}] * 2)
                chosen.append({"on": on, "off": off})
                break
            except ValueError as exc:
                print(f"입력 오류: {exc}\n다시 입력해 주세요.")
    saved = save_settings(path, chosen)
    print("\n저장 완료. USB 게이트웨이를 통해 적용 여부를 확인합니다…")
    deadline = time.monotonic() + 8
    while time.monotonic() < deadline:
        try:
            status = json.loads(status_path(path).read_text(encoding="utf-8"))
            if (status.get("online") and status.get("applied") and status.get("revision") == saved["revision"]
                    and status.get("actual") == chosen and 0 <= time.time() - status["updatedAt"] < 3):
                print("아두이노 적용 확인 완료. 운영 사이트에도 이 역치가 전송됩니다.")
                if status.get("device", {}).get("state") == 5:
                    print("현재 센서 오류 상태입니다. 역치 변경만으로 감시가 재개되지는 않습니다.")
                return
        except (OSError, ValueError, KeyError):
            pass
        time.sleep(0.25)
    print("파일 저장 완료 / 아두이노 적용은 아직 확인되지 않았습니다.")
    print("최신 USB_실행.cmd를 실행하면 저장한 설정을 적용합니다. USB 연결을 확인해 주세요.")


if __name__ == "__main__":
    try:
        edit_settings()
    except (KeyboardInterrupt, EOFError):
        print("\n설정 입력 취소")
    except Exception as exc:
        print(f"[오류] {exc}")
        raise SystemExit(1)
