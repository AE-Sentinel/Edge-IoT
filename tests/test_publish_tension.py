"""Run: python3 -m unittest discover -s edge-iot/tests"""
from __future__ import annotations

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from publish_tension import Clock, build_payload, crc16, parse_frame  # noqa: E402


def make(body: str) -> str:
    return f"{body}*{crc16(body.encode()):04X}"


class TensionGatewayTest(unittest.TestCase):
    def test_crc_matches_ccitt_false_check_value(self) -> None:
        self.assertEqual(crc16(b"123456789"), 0x29B1)

    def test_parses_firmware_frame(self) -> None:
        frame = parse_frame(make("AE2,12,6100,4,1,1,4,6200,5000,1000,3,80,5000,1000") + "\r\n")
        self.assertEqual(frame["device"], {"seq": 12, "uptimeMs": 6100, "state": 4, "armed": True, "relay": True})
        self.assertEqual(frame["channels"][0], {"channel": 1, "state": 4, "change": 6200, "onCount": 5000, "offCount": 1000})
        self.assertEqual(frame["channels"][1]["change"], 80)

    def test_notice_lines_are_skipped(self) -> None:
        for text in ("#READY: S1 and S2 baseline set", "S1 ready=1 zeroed=1 raw=1 | armed=1 alarm=0", ""):
            self.assertIsNone(parse_frame(text))

    def test_corrupted_frames_raise(self) -> None:
        good = make("AE2,1,100,3,1,0,3,10,5000,1000,3,10,5000,1000")
        for bad in (
            good.replace(",10,", ",11,", 1),  # CRC mismatch
            good.split("*")[0],  # no CRC
            make("AE2,1,100,3,1,0,3,10,5000,1000,3,10,5000"),  # 13 fields
            make("AE2,1,100,9,1,0,3,10,5000,1000,3,10,5000,1000"),  # state out of range
            make("AE2,1,100,3,2,0,3,10,5000,1000,3,10,5000,1000"),  # armed not 0/1
        ):
            with self.assertRaises(ValueError, msg=bad):
                parse_frame(bad)

    def test_payload_maps_sensors_to_lines(self) -> None:
        frame = parse_frame(make("AE2,1,100,3,1,0,3,-1,5000,1000,3,10,5000,1000"))
        p = build_payload(frame, client_id="gw", transport="HC06", lines=("L1", "L2"), observed_ms=1_764_464_400_123)
        self.assertEqual(p["observedAt"], "2025-11-30T01:00:00.123Z")
        self.assertEqual([c["lineId"] for c in p["channels"]], ["L1", "L2"])
        self.assertEqual(p["channels"][0]["change"], -1)
        lost = build_payload(None, client_id="gw", transport="USB", lines=("L1", "L2"), observed_ms=1)
        self.assertEqual(lost["link"], "LOST")
        self.assertNotIn("device", lost)
        self.assertEqual(lost["channels"], [{"channel": 1, "lineId": "L1"}, {"channel": 2, "lineId": "L2"}])

    def test_clock_is_strictly_increasing(self) -> None:
        clock = Clock()
        stamps = [clock.now_ms() for _ in range(50)]
        self.assertEqual(stamps, sorted(set(stamps)))


if __name__ == "__main__":
    unittest.main()
