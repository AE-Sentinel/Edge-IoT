import contextlib
import copy
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT
sys.path.insert(0, str(OUT))
from threshold_settings import ThresholdSync, read_settings, save_settings, status_path, validate
import publish_tension as gateway


def frame(s1=(5000, 1000), s2=(5000, 1000), state=3):
    return {'device': {'state': state, 'armed': state == 3, 'relay': False},
            'channels': [{'channel': i, 'state': state, 'change': 50,
                          'onCount': v[0], 'offCount': v[1]}
                         for i, v in enumerate((s1, s2), 1)]}


class Port:
    def __init__(self): self.raw = b''
    def write(self, data): self.raw += data; return len(data)
    @property
    def writes(self): return self.raw.splitlines(keepends=True)


class ThresholdTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = Path(self.tmp.name) / 'thresholds.json'
        self.port = Port()
        self.sync = ThresholdSync(self.path)
        self.values = [{'on': 10000, 'off': 4000}, {'on': 30000, 'off': 10000}]
        self.output = io.StringIO()
        self.cm = contextlib.redirect_stdout(self.output)
        self.cm.__enter__()
        self.addCleanup(self.cm.__exit__, None, None, None)

    def status(self): return json.loads(status_path(self.path).read_text(encoding='utf-8'))

    def test_bounds_and_saved_file_survives_invalid_inputs(self):
        saved = save_settings(self.path, self.values)
        for value in (None, [], [{'on': True, 'off': 0}] * 2,
                      [{'on': 5000.0, 'off': 10}] * 2,
                      [{'on': 99, 'off': 0}] * 2,
                      [{'on': 5000, 'off': 5000}] * 2,
                      [{'on': 5000, 'off': -1}] * 2,
                      [{'on': 1000001, 'off': 0}] * 2):
            with self.assertRaises(ValueError): save_settings(self.path, value)
        self.assertEqual(read_settings(self.path), saved)
        self.assertEqual(list(self.path.parent.glob('*.tmp')), [])

    def test_send_only_after_valid_frame_and_ack_after_both_apply(self):
        saved = save_settings(self.path, self.values)
        self.sync.tick(self.port, 0)
        self.assertEqual(self.port.writes, [])
        self.sync.observe(frame(), 1)
        self.sync.tick(self.port, 1)
        self.assertEqual(self.port.writes, [b'TH1 10000 4000\n', b'TH2 30000 10000\n'])
        self.assertFalse(self.status()['applied'])
        self.sync.observe(frame(s1=(10000, 4000)), 1.2)
        self.assertFalse(self.status()['applied'])
        self.sync.observe(frame(s1=(10000, 4000), s2=(30000, 10000)), 1.4)
        self.assertTrue(self.status()['applied'])
        self.assertEqual(self.status()['revision'], saved['revision'])
        self.sync.tick(self.port, 1.5)
        self.assertEqual(len(self.port.writes), 2)

    def test_retry_and_reconnect_restore_saved_settings_without_tare_or_arm(self):
        save_settings(self.path, self.values)
        self.sync.observe(frame(state=5), 0)
        self.sync.tick(self.port, 0)
        self.sync.tick(self.port, 1)
        self.assertEqual(len(self.port.writes), 2)
        self.sync.observe(frame(state=5), 2.1)
        self.sync.tick(self.port, 2.1)
        self.assertEqual(len(self.port.writes), 4)
        self.sync.reconnect()
        self.assertFalse(self.status()['online'])
        self.sync.tick(self.port, 3)
        self.assertEqual(len(self.port.writes), 4)
        self.sync.observe(frame(state=5), 4)
        self.sync.tick(self.port, 4)
        self.assertEqual(len(self.port.writes), 6)
        self.assertTrue(all(x.startswith((b'TH1 ', b'TH2 ')) for x in self.port.writes))

    def test_live_edit_one_channel_keeps_other_unchanged(self):
        save_settings(self.path, [{'on': 5000, 'off': 1000}, {'on': 5000, 'off': 1000}])
        self.sync.observe(frame(), 0)
        self.sync.tick(self.port, 0)
        self.assertEqual(self.port.writes, [])
        save_settings(self.path, [{'on': 5000, 'off': 1000}, {'on': 30000, 'off': 10000}])
        self.sync.tick(self.port, 0.6)
        self.assertEqual(self.port.writes, [b'TH2 30000 10000\n'])

    def test_missing_or_corrupt_settings_do_not_change_device(self):
        self.sync.observe(frame(), 0)
        self.sync.tick(self.port, 0)
        self.path.write_text('{bad json', encoding='utf-8')
        self.sync.tick(self.port, 1)
        self.sync.observe(frame(), 1)
        self.assertFalse(self.status()['applied'])
        self.assertEqual(self.port.writes, [])

    def test_no_commands_using_stale_sensor_frame(self):
        save_settings(self.path, self.values)
        self.sync.observe(frame(), 0)
        self.sync.tick(self.port, 3)
        self.assertEqual(self.port.writes, [])

    def test_manual_threshold_is_saved_and_preserves_other_channel(self):
        self.sync.observe(frame(s2=(7000, 2000)), 0)
        self.sync.remember_command(b'TH1 10000 4000\n')
        self.assertEqual(read_settings(self.path)['values'],
                         [{'on': 10000, 'off': 4000}, {'on': 7000, 'off': 2000}])
        save_settings(self.path, self.values)
        self.sync.remember_command(b'TH1 12000 4000\n')
        self.assertEqual(read_settings(self.path)['values'][1], self.values[1])
        before = self.path.read_text()
        self.sync.remember_command(b'RAW\n')
        self.assertEqual(before, self.path.read_text())

    def test_hc06_setting_transmission_not_allowed(self):
        with contextlib.redirect_stderr(io.StringIO()), self.assertRaises(SystemExit):
            gateway.parse_args(['--port', 'MOCK', '--transport', 'hc06',
                                '--s1-line', 'S1', '--s2-line', 'S2', '--thresholds-file', str(self.path)])


if __name__ == '__main__': unittest.main(verbosity=2)
