#!/usr/bin/env node
// aisstream.io coverage probe for Busan North Port (step 2 go/no-go check).
// Usage: node scripts/dev/ais-coverage-probe.mjs [minutes=10]
//        AIS_BOX=world node scripts/dev/ais-coverage-probe.mjs 0.25   (stream sanity check, whole globe for 15 s)
// Key: first line of $AISSTREAM_KEY_FILE (default ~/.config/ae-sentinel/aisstream.key),
// read from a file so it never lands in shell history or chat. Requires Node >= 22 (global WebSocket).
import { readFileSync } from "node:fs";
import { homedir } from "node:os";

const minutes = Number(process.argv[2] ?? 10);
const keyFile = process.env.AISSTREAM_KEY_FILE ?? `${homedir()}/.config/ae-sentinel/aisstream.key`;
const key = readFileSync(keyFile, "utf8").split("\n")[0].trim();
// North Port berths + inner harbour + outer anchorage approach (lat, lon corners).
const BOX = process.env.AIS_BOX === "world" ? [[-90, -180], [90, 180]] : [[35.03, 129.02], [35.13, 129.14]];

const ships = new Map(); // MMSI -> { name, lat, lon, sog, last, n }
let messages = 0;
const ws = new WebSocket("wss://stream.aisstream.io/v0/stream");
ws.onopen = () =>
  ws.send(JSON.stringify({ APIKey: key, BoundingBoxes: [BOX], FilterMessageTypes: ["PositionReport", "ShipStaticData"] }));
ws.onerror = (e) => console.error("websocket error:", e.message ?? e.type);
ws.onclose = (e) => console.error(`closed (code ${e.code}${e.reason ? `, ${e.reason}` : ""})`);
ws.onmessage = async (ev) => {
  const text = typeof ev.data === "string" ? ev.data : await ev.data.text();
  const m = JSON.parse(text);
  // Anything without MetaData (e.g. an invalid-key notice) is a server message, not a vessel.
  if (!m.MetaData) return console.error("server message:", text.slice(0, 300));
  messages++;
  const meta = m.MetaData;
  const s = ships.get(meta.MMSI) ?? { n: 0 };
  s.name = (meta.ShipName ?? s.name ?? "").trim();
  s.lat = meta.latitude;
  s.lon = meta.longitude;
  s.sog = m.Message?.PositionReport?.Sog ?? s.sog;
  s.last = meta.time_utc;
  s.n++;
  ships.set(meta.MMSI, s);
};

setTimeout(() => {
  ws.close();
  const list = [...ships.entries()].sort((a, b) => b[1].n - a[1].n);
  const moving = list.filter(([, s]) => (s.sog ?? 0) >= 0.5).length;
  console.log(`\n${minutes} min, box ${JSON.stringify(BOX)}: ${messages} messages, ${list.length} vessels (${moving} moving >= 0.5 kn)`);
  for (const [mmsi, s] of list.slice(0, 30))
    console.log(`${mmsi}\t${s.name || "-"}\t${s.lat?.toFixed(4)},${s.lon?.toFixed(4)}\tSOG ${s.sog ?? "-"}\tmsgs ${s.n}\tlast ${s.last}`);
}, minutes * 60_000);
