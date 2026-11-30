"""Windows용 USB 게이트웨이 실행 도우미. 인증서 없이 수신 확인 가능."""
from __future__ import annotations

import importlib
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
LIBS = HERE / "libs"
sys.path.insert(0, str(LIBS))


def dependencies(mode: str) -> None:
    modules = ["serial"] if mode == "1" else ["serial", "awsiot", "awscrt.mqtt"]
    try:
        for name in modules:
            importlib.import_module(name)
        return
    except ImportError:
        print("필요한 패키지를 이 폴더의 libs에 설치합니다. 인터넷 연결이 필요합니다.")
    command = [sys.executable, "-m", "pip", "install", "--disable-pip-version-check", "--target", str(LIBS), "--upgrade"]
    command += ["pyserial==3.5"] if mode == "1" else ["-r", str(HERE / "requirements.txt")]
    subprocess.run(command, check=True)
    importlib.invalidate_caches()


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if sys.version_info < (3, 11):
        raise RuntimeError("Python 3.11 이상으로 실행해 주세요.")
    print("AE-Sentinel · USB 장력센서 → 기존 운영 사이트")
    print("1: USB 수신 확인만 (인증서 불필요, AWS 전송 안 함)")
    print("2: AWS 실제 전송 (기기 인증서 필요)")
    if "--list" in sys.argv:
        mode = "1"
    else:
        mode = input("실행 방식 [Enter=1]: ").strip() or "1"
    if mode not in ("1", "2"):
        raise ValueError("1 또는 2를 입력해 주세요.")
    dependencies(mode)
    from serial.tools import list_ports
    ports = sorted(list_ports.comports(), key=lambda p: p.device)
    print("\n현재 시리얼 포트:")
    for port in ports:
        print(f"  {port.device}: {port.description}")
    if not ports:
        print("  없음 — 아두이노를 데이터 전송 가능한 USB 케이블로 연결해 주세요.")
    if "--list" in sys.argv:
        return
    print("USB 연결한 Arduino의 포트를 선택하세요. Bluetooth 포트는 이 도우미에서 사용하지 않습니다.")
    selected = input("Arduino USB 포트 (예: COM10): ").strip().upper()
    if selected not in {p.device.upper() for p in ports}:
        raise ValueError("현재 목록에 없는 포트입니다. USB 연결 후 다시 실행해 주세요.")
    from threshold_settings import DEFAULT_FILE, edit_settings, read_settings
    print("\n센서별 역치는 역치_설정.cmd에서도 언제든 변경할 수 있습니다.")
    if DEFAULT_FILE.exists():
        for i, value in enumerate(read_settings(DEFAULT_FILE)["values"], 1):
            print(f"  센서 {i}: 켜짐 {value['on']} / 꺼짐 {value['off']}")
    if input("지금 역치를 설정하려면 Y, 기존 설정으로 진행하려면 Enter: ").strip().lower() == "y":
        edit_settings()
    argv = ["--port", selected, "--transport", "usb", "--s1-line", "TENSION-S1", "--s2-line", "TENSION-S2", "--interactive", "--log-file", str(HERE / "logs" / "tension-gateway.log"), "--thresholds-file", str(DEFAULT_FILE)]
    if mode == "1":
        argv.append("--dry-run")
    else:
        cert_dir = HERE / "certs"
        argv.append("--remote-thresholds")
        filenames = {"--cert": "device.pem.crt", "--key": "private.pem.key", "--ca": "AmazonRootCA1.pem"}
        if not all((cert_dir / name).is_file() for name in filenames.values()):
            value = input("기존 certs 폴더 전체 경로 (인증서가 없으면 Enter로 종료): ").strip().strip('"')
            if not value:
                print("실제 전송을 시작하지 않았습니다. 1번 USB 수신 확인은 인증서 없이 가능합니다.")
                return
            cert_dir = Path(value)
        missing = [name for name in filenames.values() if not (cert_dir / name).is_file()]
        if missing:
            raise FileNotFoundError("인증서 폴더에서 찾지 못한 파일: " + ", ".join(missing))
        for flag, filename in filenames.items():
            argv.extend([flag, str(cert_dir / filename)])
        print("기존 publish_sensor.py 및 같은 AWS clientId를 쓰는 게이트웨이는 종료해 주세요.")
    print("\n시리얼 모니터를 닫고 두 로프를 평소 기본 장력이 걸린 상태로 고정하세요.")
    print("USB 포트를 열면 Uno가 재시작할 수 있습니다. 저장된 역치는 첫 데이터 수신 후 다시 적용됩니다.")
    print("시작 후 4~5초간 줄을 움직이지 마세요. 기본 장력에서 추가로 변한 양을 감시합니다.")
    print("영점 재설정: 이 창에서 TARE 입력 후 Enter / 진단: RAW / 종료: Ctrl+C")
    input("준비되면 Enter: ")
    import publish_tension
    publish_tension.run_with_logging(publish_tension.parse_args(argv))


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\n사용자 종료")
    except Exception as exc:
        print(f"\n[오류] {exc}")
        sys.exit(1)
