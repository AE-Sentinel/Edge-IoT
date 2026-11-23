import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { D, hullWidth, X_TRANSOM } from "./hullShape";

/* Painted hull markings in the ship GLB's reference frame. Ribbons follow the exact hull surface
 * (hullShape.ts), so the per-vessel name / IMO and the generic draft, load-line and bulb marks sit
 * on the plating. */
const PAINT = "#f1f1ea";

/** Ribbon over x0..x1, y0..y1 on one side, 7 cm off the plating; u reads left to right from that side. */
function ribbon(side: 1 | -1, x0: number, x1: number, y0: number, y1: number, nx = 16, ny = 4) {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      const x = x0 + ((x1 - x0) * i) / nx;
      const y = y0 + ((y1 - y0) * j) / ny;
      pos.push(x, y, side * (hullWidth(x, y) + 0.07));
      uv.push(side === 1 ? i / nx : 1 - i / nx, j / ny);
    }
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      idx.push(a, a + 1, a + nx + 2, a, a + nx + 2, a + nx + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function canvas(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const el = document.createElement("canvas");
  el.width = w;
  el.height = h;
  const c = el.getContext("2d")!;
  c.fillStyle = PAINT;
  c.strokeStyle = PAINT;
  draw(c);
  const t = new THREE.CanvasTexture(el);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const FONT = '"Arial Black", "Helvetica Neue", Arial, sans-serif';

/** One line of hull lettering; returns the texture and its width / height ratio. */
function lettering(text: string) {
  const h = 128;
  const probe = document.createElement("canvas").getContext("2d")!;
  probe.font = `900 ${h * 0.78}px ${FONT}`;
  const w = Math.min(2048, Math.ceil(probe.measureText(text).width + h * 0.3));
  const tex = canvas(w, h, (c) => {
    c.font = `900 ${h * 0.78}px ${FONT}`;
    c.textBaseline = "middle";
    c.fillText(text, h * 0.15, h * 0.53);
  });
  return { tex, aspect: w / h };
}

/** Metric draft marks for y = -0.5..5.5 m (draft 6 m at the waterline); digits about twice real size. */
function draftMarks() {
  const ppm = 85; // canvas px per metre (vertical)
  return canvas(128, 512, (c) => {
    const yPx = (y: number) => 512 - (y + 0.5) * ppm;
    for (let dm = 40; dm <= 115; dm += 2) {
      const m = dm / 10;
      const y = m - 6;
      if (dm % 10 === 0) {
        c.font = `900 ${0.36 * ppm}px ${FONT}`;
        c.fillText(`${m}M`, 8, yPx(y));
      } else {
        c.font = `700 ${0.18 * ppm}px ${FONT}`;
        c.fillText(String(dm % 10), 8, yPx(y));
      }
    }
  });
}

/** Load-line (Plimsoll) mark with the deck line above; ladder drawn on the bow side. */
function plimsoll(ladderRight: boolean) {
  const ppm = 128; // 4 m x 6.5 m -> 512 x 832
  return canvas(512, 832, (c) => {
    const X = (m: number) => (ladderRight ? m : 4 - m) * ppm;
    const Y = (m: number) => 832 - m * ppm; // m above the ribbon bottom (y = D - 6.5)
    const ring = { x: 1.4, y: 6.5 - 0.3 - 4.2 };
    c.lineWidth = 0.05 * ppm;
    c.fillRect(Math.min(X(1.1), X(1.7)), Y(6.5 - 0.3) - 0.025 * ppm, 0.6 * ppm, 0.05 * ppm); // deck line
    c.beginPath();
    c.arc(X(ring.x), Y(ring.y), 0.3 * ppm, 0, Math.PI * 2);
    c.stroke();
    c.fillRect(Math.min(X(ring.x - 0.45), X(ring.x + 0.45)), Y(ring.y) - 0.025 * ppm, 0.9 * ppm, 0.05 * ppm);
    const lx = ring.x + 1.0;
    c.fillRect(Math.min(X(lx), X(lx + 0.05)), Y(ring.y + 0.9), 0.05 * ppm, 1.6 * ppm); // ladder upright
    c.font = `700 ${0.2 * ppm}px ${FONT}`;
    c.textBaseline = "middle";
    ["TF", "F", "T", "S", "W", "WNA"].forEach((label, i) => {
      const y = ring.y + 0.75 - i * 0.28;
      const x0 = Math.min(X(lx), X(lx + 0.5));
      c.fillRect(x0, Y(y) - 0.025 * ppm, 0.5 * ppm, 0.05 * ppm);
      c.textAlign = ladderRight ? "left" : "right";
      c.fillText(label, X(lx + (ladderRight ? 0.6 : 0.6)), Y(y));
    });
  });
}

/** Bulbous-bow and bow-thruster symbols (bulb mark aft of the thruster mark on both sides). */
function bowSymbols(bowRight: boolean) {
  const ppm = 128; // 5 m x 2.2 m
  return canvas(640, 282, (c) => {
    const X = (m: number) => (bowRight ? m : 5 - m) * ppm;
    c.lineWidth = 0.09 * ppm;
    // thruster: circle with an X, nearer the bow
    const tx = X(3.9);
    c.beginPath();
    c.arc(tx, 141, 0.8 * ppm, 0, Math.PI * 2);
    c.stroke();
    for (const s of [1, -1]) {
      c.beginPath();
      c.moveTo(tx - 0.55 * ppm, 141 - s * 0.55 * ppm);
      c.lineTo(tx + 0.55 * ppm, 141 + s * 0.55 * ppm);
      c.stroke();
    }
    // bulb: half disc facing the bow on a horizontal stem
    const bx = X(1.6);
    const dir = bowRight ? 1 : -1;
    c.beginPath();
    c.arc(bx, 141, 0.7 * ppm, -Math.PI / 2, Math.PI / 2, !bowRight);
    c.closePath();
    c.fill();
    c.fillRect(Math.min(bx, bx - dir * 1.3 * ppm), 141 - 0.06 * ppm, 1.3 * ppm, 0.12 * ppm);
  });
}

let shared: { draft: THREE.Texture; plim: [THREE.Texture, THREE.Texture]; bow: [THREE.Texture, THREE.Texture] } | null = null;
const sharedTextures = () =>
  (shared ??= { draft: draftMarks(), plim: [plimsoll(false), plimsoll(true)], bow: [bowSymbols(false), bowSymbols(true)] });

interface Decal {
  geo: THREE.BufferGeometry;
  tex: THREE.Texture;
}

function buildDecals(name: string, imo: string | null | undefined): { decals: Decal[]; own: THREE.Texture[] } {
  const s = sharedTextures();
  const decals: Decal[] = [];
  const own: THREE.Texture[] = [];
  const label = lettering(name.toUpperCase());
  own.push(label.tex);
  for (const side of [1, -1] as const) {
    const sideIdx = side === 1 ? 1 : 0;
    // name on the bow, just under the deck edge, aft of the anchor pockets
    let h = 2.6;
    let len = h * label.aspect;
    if (len > 30) {
      h *= 30 / len;
      len = 30;
    }
    const xc = Math.min(66, 84 - len / 2);
    decals.push({ geo: ribbon(side, xc - len / 2, xc + len / 2, D - 0.9 - h, D - 0.9, 24), tex: label.tex });
    // draft marks: forward, amidships, aft
    for (const x0 of [92.0, -0.6, -91.2]) decals.push({ geo: ribbon(side, x0, x0 + 1.2, -0.5, 5.5, 3, 12), tex: s.draft });
    decals.push({ geo: ribbon(side, 1.5, 5.5, D - 6.5, D, 8, 6), tex: s.plim[sideIdx] });
    decals.push({ geo: ribbon(side, 82.0, 87.0, 1.4, 3.6, 10, 4), tex: s.bow[sideIdx] });
  }
  // stern: name, IMO number below (no port of registry: not in the vessel record)
  const stern = (tex: THREE.Texture, aspect: number, h: number, yTop: number) => {
    const w = Math.min(h * aspect, 2 * hullWidth(X_TRANSOM, yTop - h) - 1.5);
    const g = new THREE.PlaneGeometry(w, (w / aspect) * 1);
    g.rotateY(-Math.PI / 2); // face aft (-x), text reads from port to starboard for a viewer astern
    g.translate(X_TRANSOM - 0.06, yTop - w / aspect / 2, 0);
    decals.push({ geo: g, tex });
  };
  stern(label.tex, label.aspect, 2.0, D - 0.4);
  if (imo) {
    const num = lettering(`IMO ${imo}`);
    own.push(num.tex);
    stern(num.tex, num.aspect, 0.9, D - 3.0);
  }
  return { decals, own };
}

/** Hull lettering and marks; place inside the ship's reference-scaled group. */
export function ShipMarkings({ name, imo }: { name: string; imo?: string | null }) {
  const { decals, own } = useMemo(() => buildDecals(name, imo), [name, imo]);
  const mats = useMemo(
    () =>
      decals.map(
        (d) =>
          new THREE.MeshStandardMaterial({
            map: d.tex,
            transparent: true,
            alphaTest: 0.35,
            roughness: 0.75,
            side: THREE.DoubleSide,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -4,
          }),
      ),
    [decals],
  );
  useEffect(
    () => () => {
      decals.forEach((d) => d.geo.dispose());
      mats.forEach((m) => m.dispose());
      own.forEach((t) => t.dispose());
    },
    [decals, mats, own],
  );
  return (
    <group>
      {decals.map((d, i) => (
        <mesh key={i} geometry={d.geo} material={mats[i]} receiveShadow />
      ))}
    </group>
  );
}
