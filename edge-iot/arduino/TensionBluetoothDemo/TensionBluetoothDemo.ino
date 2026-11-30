#include <Arduino.h>
#include <SoftwareSerial.h>
#include <stdio.h>
#include <util/atomic.h>
#include <ctype.h>
#include <stdlib.h>
#include <string.h>

// Two independent SEN0160/HX711 modules, one Uno, one LOW-trigger relay.
// Module 1: DOUT D3, SCK D4. Module 2: DOUT D5, SCK D6. Relay IN D7.
// ADC changes only: these numbers are NOT grams or newtons.
int32_t onCounts[2]  = {5000, 5000}; // Sensor 1, sensor 2: ON thresholds.
int32_t offCounts[2] = {1000, 1000}; // Sensor 1, sensor 2: OFF thresholds.
constexpr uint8_t RELAY_PIN = 7;
constexpr bool RELAY_ACTIVE_LOW = true;
constexpr uint8_t FILTER_SIZE = 4, ZERO_SAMPLES = 32;
constexpr uint32_t TIMEOUT_MS = 1000, TEST_MS = 2000;

struct Channel {
  uint8_t dt, sck;
  int32_t raw = 0, baseline = 0, delta = 0, change = 0;
  int32_t samples[FILTER_SIZE] = {}, sum = 0, zeroSum = 0;
  uint8_t count = 0, index = 0, zeroCount = 0;
  uint32_t lastMs = 0;
  bool received = false, bad = false, zeroed = false, hot = false;
  Channel(uint8_t dataPin, uint8_t clockPin) : dt(dataPin), sck(clockPin) {}
};
Channel channels[2] = {Channel(3, 4), Channel(5, 6)};
// HC-06: TX D11 through 1k/2k divider. Receive disabled; commands use USB.
SoftwareSerial bluetooth(10, 11);
char txFrame[160];
uint8_t txLength = 0, txOffset = 0;
uint32_t txMicros = 0, frameSeq = 0, lastFrame = 0;
uint8_t lastStateKey = 255;
bool faultLatched = false;
bool usbCsvMode = false; // USB: readable Korean by default; CSV enables AE2 frames.
bool armed = false, alarmOn = false, manualTest = false;
bool autoZeroPending = true, zeroing = false;
uint32_t zeroStart = 0, testStart = 0, lastPrint = 0;
char command[48];
uint8_t commandLength = 0;
bool commandOverflow = false;

// Explicit declarations keep the sketch compatible with Arduino preprocessing.
bool ready(const Channel &c, uint32_t now);
void resetFilter(Channel &c);
bool readHx(Channel &c, int32_t &value);
void sample(Channel &c, uint32_t now);
uint8_t overallState(uint32_t now);
uint8_t channelState(uint8_t i, uint32_t now);

void setAlarm(bool on) {
  alarmOn = on;
  digitalWrite(RELAY_PIN, (on == RELAY_ACTIVE_LOW) ? LOW : HIGH);
  digitalWrite(LED_BUILTIN, on ? HIGH : LOW);
}

bool ready(const Channel &c, uint32_t now) {
  return c.received && !c.bad && c.count == FILTER_SIZE && now - c.lastMs < TIMEOUT_MS;
}

bool bothReady(uint32_t now) { return ready(channels[0], now) && ready(channels[1], now); }
bool bothZeroed() { return channels[0].zeroed && channels[1].zeroed; }

void disarm() {
  armed = false; manualTest = false; autoZeroPending = false; zeroing = false;
  channels[0].hot = channels[1].hot = false;
  setAlarm(false);
}

void resetFilter(Channel &c) { c.count = 0; c.index = 0; c.sum = 0; }

bool readHx(Channel &c, int32_t &value) {
  if (digitalRead(c.dt) != LOW) return false;
  uint32_t bits = 0;
  bool released;
  ATOMIC_BLOCK(ATOMIC_RESTORESTATE) {
    for (uint8_t i = 0; i < 24; ++i) {
      digitalWrite(c.sck, HIGH); delayMicroseconds(1);
      bits = (bits << 1) | (digitalRead(c.dt) == HIGH ? 1UL : 0UL);
      digitalWrite(c.sck, LOW); delayMicroseconds(1);
    }
    digitalWrite(c.sck, HIGH); delayMicroseconds(1);
    digitalWrite(c.sck, LOW); delayMicroseconds(1);
    released = digitalRead(c.dt) == HIGH;
  }
  value = static_cast<int32_t>(bits) - ((bits & 0x800000UL) ? 0x1000000L : 0L);
  c.bad = !released || value == -8388608L || value == 8388607L;
  return true;
}

void sample(Channel &c, uint32_t now) {
  int32_t value;
  if (!readHx(c, value)) return;
  if (c.bad) { resetFilter(c); return; }
  c.raw = value; c.received = true; c.lastMs = now;
  if (c.count == FILTER_SIZE) c.sum -= c.samples[c.index];
  else ++c.count;
  c.samples[c.index] = value; c.sum += value;
  c.index = (c.index + 1) % FILTER_SIZE;
  if (zeroing && !c.zeroed) {
    c.zeroSum += value;
    if (++c.zeroCount == ZERO_SAMPLES) {
      c.baseline = c.zeroSum / ZERO_SAMPLES; c.zeroed = true;
    }
  }
  if (c.zeroed && c.count == FILTER_SIZE) {
    c.delta = c.sum / FILTER_SIZE - c.baseline;
    c.change = c.delta >= 0 ? c.delta : -c.delta;
  }
}

void startZero(uint32_t now) {
  if (!bothReady(now)) { Serial.println(F("#ERR both sensors must be ready; check D3/D4 and D5/D6")); return; }
  disarm(); faultLatched = false;
  for (uint8_t i = 0; i < 2; ++i) {
    channels[i].zeroed = false; channels[i].zeroCount = 0; channels[i].zeroSum = 0;
  }
  zeroing = true; zeroStart = now;
  Serial.println(F("#ZERO: release BOTH ropes for about 3.2 seconds"));
}

void printHelp() {
  Serial.println(F("# 표시값: 영점 대비 변화량(ADC count). g/N 단위가 아닙니다."));
  Serial.println(F("# TARE: 영점 | DISARM: 경광등 끄기 | ARM: 감시 재개 | TEST: 2초 시험"));
  Serial.println(F("# TH1 5000 1000 / TH2 5000 1000: 각 센서 켜짐/꺼짐 기준 변경"));
  Serial.println(F("# STATUS: 상태/기준 확인 | RAW: 상세 진단 | HUMAN: 쉬운 표시 | CSV: USB 관제 전송"));
  Serial.println(F("# 블루투스는 표시 모드와 관계없이 AE2 데이터를 계속 전송합니다."));
}

void printStateLabel(uint8_t state) {
  switch (state) {
    case 0: Serial.print(F("센서 대기")); break;
    case 1: Serial.print(F("영점 설정 중")); break;
    case 2: Serial.print(F("감시 중지")); break;
    case 3: Serial.print(F("기준 미만")); break;
    case 4: Serial.print(F("경고")); break;
    case 5: Serial.print(F("센서 오류")); break;
    case 6: Serial.print(F("경광등 시험")); break;
  }
}

void printStatus(uint32_t now) {
  for (uint8_t i = 0; i < 2; ++i) {
    const Channel &c = channels[i];
    Serial.print(F("센서 ")); Serial.print(i + 1); Serial.print(F(": "));
    if (c.zeroed && ready(c, now) && !zeroing) Serial.print(c.change);
    else Serial.print(F("--"));
    Serial.print(F(" [")); printStateLabel(channelState(i, now)); Serial.print(F("] | "));
  }
  Serial.print(F("경광등: "));
  Serial.print(alarmOn ? F("켜짐 (ON)") : F("꺼짐 (OFF)"));
  if (faultLatched && !manualTest) Serial.print(F(" | 오류 복구 후 TARE 필요"));
  Serial.println(F(""));
}

void printThresholds() {
  for (uint8_t i = 0; i < 2; ++i) {
    Serial.print(F("# 센서 ")); Serial.print(i + 1);
    Serial.print(F(" 기준: ")); Serial.print(onCounts[i]); Serial.print(F(" 이상 켜짐 / "));
    Serial.print(offCounts[i]); Serial.println(F(" 이하 꺼짐"));
  }
}

void printRawStatus(uint32_t now) {
  for (uint8_t i = 0; i < 2; ++i) {
    Channel &c = channels[i];
    Serial.print(F("S")); Serial.print(i+1);
    Serial.print(F(" ready=")); Serial.print(ready(c, now));
    Serial.print(F(" zeroed=")); Serial.print(c.zeroed);
    Serial.print(F(" raw=")); Serial.print(c.raw);
    Serial.print(F(" base=")); Serial.print(c.baseline);
    Serial.print(F(" change="));
    if (c.zeroed && ready(c, now)) Serial.print(c.change); else Serial.print(F("NA"));
    Serial.print(F(" on=")); Serial.print(onCounts[i]);
    Serial.print(F(" off=")); Serial.print(offCounts[i]);
    Serial.print(F(" triggered=")); Serial.print(c.hot);
    Serial.print(F(" | "));
  }
  Serial.print(F("armed=")); Serial.print(armed);
  Serial.print(F(" alarm=")); Serial.println(alarmOn);
}

void setThreshold(uint8_t index, char *args) {
  char *end;
  const long on = strtol(args, &end, 10);
  if (end == args) { Serial.println(F("#ERR use TH1/TH2 ON OFF")); return; }
  while (*end == ' ' || *end == '\t') ++end;
  char *offStart = end;
  const long off = strtol(offStart, &end, 10);
  while (*end == ' ' || *end == '\t') ++end;
  if (end == offStart || *end || on < 100 || on > 1000000L || off < 0 || off >= on) {
    Serial.println(F("#ERR require 100 <= ON <= 1000000 and 0 <= OFF < ON")); return;
  }
  onCounts[index] = on; offCounts[index] = off;
  Serial.print(F("#OK threshold updated for S")); Serial.println(index+1);
}

void processCommand(char *line, uint32_t now) {
  while (*line == ' ' || *line == '\t') ++line;
  size_t n = strlen(line);
  while (n && (line[n-1] == ' ' || line[n-1] == '\t')) line[--n] = '\0';
  if (!n) return;
  if (!strcmp(line, "DISARM") || !strcmp(line, "STOP")) {
    disarm(); Serial.println(F("#OK DISARM: relay OFF"));
  } else if (!strcmp(line, "HELP")) printHelp();
  else if (!strcmp(line, "STATUS")) { printStatus(now); printThresholds(); }
  else if (!strcmp(line, "RAW")) printRawStatus(now);
  else if (!strcmp(line, "CSV")) {
    usbCsvMode = true; lastStateKey = 255;
    Serial.println(F("# USB: AE2 CSV mode; send HUMAN for readable status"));
  } else if (!strcmp(line, "HUMAN")) {
    usbCsvMode = false; lastStateKey = 255;
    Serial.println(F("# USB: 센서 값과 경광등 상태를 쉽게 표시합니다."));
  }
  else if (!strcmp(line, "TARE")) startZero(now);
  else if (!strncmp(line, "TH1 ", 4)) setThreshold(0, line+4);
  else if (!strncmp(line, "TH2 ", 4)) setThreshold(1, line+4);
  else if (!strcmp(line, "TEST")) {
    disarm(); manualTest = true; testStart = now; setAlarm(true);
    Serial.println(F("#TEST relay ON for 2 seconds; then TARE or ARM to resume"));
  } else if (!strcmp(line, "ARM")) {
    if (!bothReady(now) || !bothZeroed() || zeroing || manualTest)
      Serial.println(F("#ERR both sensors must be ready and zeroed; use TARE"));
    else if (channels[0].change > offCounts[0] || channels[1].change > offCounts[1])
      Serial.println(F("#ERR release BOTH ropes before ARM"));
    else { armed = true; channels[0].hot = channels[1].hot = false; setAlarm(false); Serial.println(F("#OK ARM")); }
  } else Serial.println(F("#ERR unknown command; send HELP"));
}

void readCommands(uint32_t now) {
  for (uint8_t i = 0; i < 24 && Serial.available(); ++i) {
    const int c = Serial.read();
    if (c == '\r' || c == '\n') {
      if (commandOverflow) Serial.println(F("#ERR command too long or non-ASCII"));
      else if (commandLength) { command[commandLength] = '\0'; processCommand(command, now); }
      commandLength = 0; commandOverflow = false;
    } else if (!commandOverflow) {
      if (commandLength >= sizeof(command)-1 || (c != '\t' && (c < 32 || c > 126))) commandOverflow = true;
      else command[commandLength++] = static_cast<char>(toupper(c));
    }
  }
}


// AE2 state codes: 0 WAIT, 1 ZEROING, 2 DISARMED, 3 NORMAL,
//                 4 DANGER, 5 FAULT, 6 TEST. Never report missing data as NORMAL.
uint8_t overallState(uint32_t now) {
  if (manualTest) return 6;
  if (faultLatched) return 5;
  if (zeroing) return 1;
  if (autoZeroPending) return 0;
  if (!armed) return 2;
  if (!bothReady(now) || !bothZeroed()) return 5;
  return alarmOn ? 4 : 3;
}

uint8_t channelState(uint8_t i, uint32_t now) {
  const Channel &c = channels[i];
  if (manualTest) return 6;
  if (!ready(c, now)) return autoZeroPending ? 0 : 5;
  if (zeroing) return 1;
  if (!armed || !c.zeroed) return 2;
  return c.hot ? 4 : 3;
}

uint16_t crc16(const char *p, size_t n) {
  uint16_t crc = 0xFFFF;
  while (n--) {
    crc ^= static_cast<uint16_t>(static_cast<uint8_t>(*p++)) << 8;
    for (uint8_t b = 0; b < 8; ++b)
      crc = (crc & 0x8000) ? (crc << 1) ^ 0x1021 : crc << 1;
  }
  return crc;
}

void queueFrame(uint32_t now) {
  if (txOffset < txLength) return;
  const uint8_t state = overallState(now);
  const uint8_t s1 = channelState(0, now), s2 = channelState(1, now);
  // Encode both channel danger flags so changing from S1 to S2 sends a new frame.
  const uint8_t key = state * 4 + (s1 == 4 ? 1 : 0) + (s2 == 4 ? 2 : 0);
  if (now - lastFrame < 500 && key == lastStateKey) return;
  const int32_t c1 = channels[0].zeroed && ready(channels[0], now) ? channels[0].change : -1;
  const int32_t c2 = channels[1].zeroed && ready(channels[1], now) ? channels[1].change : -1;
  int n = snprintf(txFrame, sizeof(txFrame),
    "AE2,%lu,%lu,%u,%u,%u,%u,%ld,%ld,%ld,%u,%ld,%ld,%ld",
    static_cast<unsigned long>(frameSeq++), static_cast<unsigned long>(now),
    static_cast<unsigned>(state), static_cast<unsigned>(armed), static_cast<unsigned>(alarmOn),
    static_cast<unsigned>(s1), static_cast<long>(c1), static_cast<long>(onCounts[0]), static_cast<long>(offCounts[0]),
    static_cast<unsigned>(s2), static_cast<long>(c2), static_cast<long>(onCounts[1]), static_cast<long>(offCounts[1]));
  if (n < 0 || n + 7 >= static_cast<int>(sizeof(txFrame))) return;
  const uint16_t crc = crc16(txFrame, n);
  n += snprintf(txFrame + n, sizeof(txFrame) - n, "*%04X\n", static_cast<unsigned>(crc));
  txLength = static_cast<uint8_t>(n); txOffset = 0;
  lastFrame = now; lastStateKey = key;
  if (usbCsvMode) Serial.print(txFrame); // USB gateway: send CSV after opening port.
  else printStatus(now); // Bluetooth always transmits the unchanged AE2 frame.
}

void pumpBluetooth() {
  // One character per pass; max ~1 ms blocking at 9600 baud, never whole lines.
  const uint32_t now = micros();
  if (txOffset < txLength && now - txMicros >= 2000) {
    bluetooth.write(static_cast<uint8_t>(txFrame[txOffset++]));
    txMicros = micros();
  }
}

void setup() {
  digitalWrite(RELAY_PIN, RELAY_ACTIVE_LOW ? HIGH : LOW); pinMode(RELAY_PIN, OUTPUT);
  pinMode(LED_BUILTIN, OUTPUT); setAlarm(false);
  for (uint8_t i = 0; i < 2; ++i) {
    digitalWrite(channels[i].sck, LOW); pinMode(channels[i].sck, OUTPUT);
    pinMode(channels[i].dt, INPUT_PULLUP);
  }
  Serial.begin(115200);
  bluetooth.begin(9600);
  bluetooth.stopListening(); // Send-only: no RX interrupt can stretch HX711 clocks.
  Serial.println(F("# 두 로프를 모두 놓고 4~5초 기다리세요. 자동으로 영점을 설정합니다."));
  Serial.println(F("# 경광등 표시는 릴레이 출력 명령입니다."));
  printHelp();
  printThresholds();
}

void loop() {
  const uint32_t now = millis();
  for (uint8_t i = 0; i < 2; ++i) {
    if (channels[i].received && now - channels[i].lastMs >= TIMEOUT_MS) resetFilter(channels[i]);
    sample(channels[i], now);
  }
  if (autoZeroPending && bothReady(now)) startZero(now);
  if ((zeroing && (!bothReady(now) || now - zeroStart >= 7000)) || (armed && !bothReady(now))) {
    faultLatched = true;
    disarm(); channels[0].zeroed = channels[1].zeroed = false;
    Serial.println(F("#FAULT: sensor invalid; relay OFF, auto disarmed. Fix wiring, then TARE."));
  }
  if (zeroing && bothZeroed()) {
    zeroing = false; armed = true;
    Serial.println(F("#READY: S1 and S2 baseline set; automatic alarm enabled"));
  }
  if (manualTest && now - testStart >= TEST_MS) {
    manualTest = false; setAlarm(false); Serial.println(F("#TEST finished: relay OFF"));
  }
  if (armed && bothReady(now) && bothZeroed()) {
    for (uint8_t i = 0; i < 2; ++i) {
      if (!channels[i].hot && channels[i].change >= onCounts[i]) channels[i].hot = true;
      else if (channels[i].hot && channels[i].change <= offCounts[i]) channels[i].hot = false;
    }
    setAlarm(channels[0].hot || channels[1].hot);
  }
  readCommands(now);
  queueFrame(now);
  pumpBluetooth();
}
