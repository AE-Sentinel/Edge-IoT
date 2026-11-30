import json
import sys
import time
import tempfile
import uuid
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from threshold_settings import ThresholdSync, save_settings, read_settings
from remote_thresholds import RemoteThresholds, decode_command, SCHEMA

class RemoteTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.path=Path(self.tmp.name)/'thresholds.json'
        self.original=[{'on':5000,'off':1000}]*2
        save_settings(self.path,self.original)
        self.sync=ThresholdSync(self.path)
        self.frame={'device':{'state':5,'armed':False,'relay':False},'channels':[{'channel':i,'onCount':5000,'offCount':1000} for i in (1,2)]}
        self.sync.observe(self.frame,10)
        self.now=int(time.time()*1000)
        self.c={'schemaVersion':SCHEMA,'deviceId':'factorypulse_gateway_01','requestId':str(uuid.uuid4()),'issuedAtMs':self.now,'expiresAtMs':self.now+15000,'values':[{'on':10000,'off':4000},{'on':20000,'off':8000}]}

    def test_reject_expired_wrong_device_and_arbitrary_commands(self):
        for c in ({**self.c,'expiresAtMs':self.now-1},{**self.c,'deviceId':'other'},
                  {**self.c,'command':'TARE'},{**self.c,'issuedAtMs':self.now+6000,'expiresAtMs':self.now+16000},
                  {**self.c,'values':[{'on':'TARE','off':0}]*2}):
            with self.assertRaises((ValueError,TypeError)):decode_command(json.dumps(c).encode(),self.c['deviceId'],self.now)

    def test_only_save_after_both_device_values_confirmed(self):
        self.sync.request_remote(self.c,10)
        self.assertEqual(read_settings(self.path)['values'],self.original)
        self.frame['channels'][0].update(onCount=10000,offCount=4000)
        self.sync.observe(self.frame,11)
        self.assertEqual(read_settings(self.path)['values'],self.original)
        self.frame['channels'][1].update(onCount=20000,offCount=8000)
        self.sync.observe(self.frame,12)
        self.assertEqual(read_settings(self.path)['values'],self.c['values'])
        self.assertEqual(read_settings(self.path)['revision'],self.c['requestId'])
        self.assertFalse(self.frame['device']['armed'])

    def test_timeout_or_disconnect_discards_unconfirmed_command(self):
        self.sync.request_remote(self.c,10)
        with patch('threshold_settings.time.time',return_value=(self.now+16000)/1000):self.sync.poll(11)
        self.assertIsNone(self.sync.remote)
        self.assertEqual(self.sync.desired['values'],self.original)
        self.sync.request_remote(self.c,11)
        self.sync.reconnect()
        self.sync.poll(12)
        self.assertIsNone(self.sync.remote)
        self.assertEqual(read_settings(self.path)['values'],self.original)

    def test_retained_duplicates_and_wrong_topics_are_ignored(self):
        r=RemoteThresholds(self.c['deviceId']);p=json.dumps(self.c).encode()
        r.callback(r.topic,p,retain=True);r.callback('other',p)
        self.assertTrue(r.messages.empty())
        r.callback(r.topic,p);r.callback(r.topic,p)
        with patch.object(self.sync,'request_remote') as apply:
            r.drain(self.sync,10)
            self.assertEqual(apply.call_count,1)

if __name__=='__main__':unittest.main()
