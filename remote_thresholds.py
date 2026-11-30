"""Only fresh threshold commands from the exact device MQTT topic are accepted."""
import json
import queue
import time
import uuid

from threshold_settings import validate

SCHEMA = "tension.thresholds.command.v1"


def decode_command(payload, client_id, now_ms):
    if len(payload) > 2048:
        raise ValueError("역치 명령이 너무 큽니다")
    c = json.loads(payload)
    fields = {"schemaVersion", "deviceId", "requestId", "issuedAtMs", "expiresAtMs", "values"}
    if not isinstance(c, dict) or set(c) != fields or c["schemaVersion"] != SCHEMA or c["deviceId"] != client_id:
        raise ValueError("허용되지 않은 역치 명령 형식/장치입니다")
    if not isinstance(c["requestId"], str) or str(uuid.UUID(c["requestId"])) != c["requestId"]:
        raise ValueError("잘못된 요청 ID")
    start, end = c["issuedAtMs"], c["expiresAtMs"]
    if type(start) is not int or type(end) is not int or not (0 < end - start <= 15000):
        raise ValueError("잘못된 명령 유효기간")
    if now_ms > end or start > now_ms + 5000:
        raise ValueError("만료되었거나 시각이 맞지 않는 명령")
    c["values"] = validate(c["values"])
    return c


class RemoteThresholds:
    def __init__(self, client_id):
        self.client_id = client_id
        self.topic = f"aesentinel/{client_id}/tension/config/set"
        self.messages = queue.Queue(maxsize=16)
        self.seen = set()
        self.latest_issued = -1

    def callback(self, topic, payload, retain=False, **kwargs):
        if topic != self.topic or retain or len(payload) > 2048:
            return
        try:
            self.messages.put_nowait(bytes(payload))
        except queue.Full:
            print("[원격 역치] 대기열이 가득 차 요청을 버렸습니다")

    def drain(self, sync, now):
        for _ in range(16):
            try:
                payload = self.messages.get_nowait()
            except queue.Empty:
                return
            try:
                c = decode_command(payload, self.client_id, int(time.time() * 1000))
                if c["requestId"] in self.seen or c["issuedAtMs"] < self.latest_issued:
                    continue
                sync.request_remote(c, now)
                self.latest_issued = c["issuedAtMs"]
                if len(self.seen) >= 256:
                    self.seen.clear()
                self.seen.add(c["requestId"])
            except (ValueError, TypeError, KeyError) as exc:
                print(f"[원격 역치] 요청 거부: {exc}")
