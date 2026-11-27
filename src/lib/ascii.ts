/*
 * ASCII renders for the hero figure and the card / row thumbnails (the reference's signature look): a lit sphere with a tilted
 * ring, drawn with a character ramp. Pure, so the server can render frame 0 (visible without JS) and the browser animates.
 * Cells marked ORANGE are returned as "\u0001" + char so the caller can colour them.
 */

const RAMP = " .:-=+*#%@";

export function sphereFrame(t: number, cols = 72, rows = 36): string[] {
  const out: string[] = [];
  const aspect = 0.5; // a monospace cell is about twice as tall as wide
  const r = 0.6;
  const tilt = -0.32;
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);
  const L = [-0.55, -0.45, 0.7];
  const ll = Math.hypot(L[0], L[1], L[2]);
  for (let j = 0; j < rows; j++) {
    let line = "";
    for (let i = 0; i < cols; i++) {
      const x = ((i + 0.5) / cols) * 2 - 1;
      // a cell is about twice as tall as wide, so cols x rows = 2:1 covers a square: both axes map to [-1, 1]
      const y = (((j + 0.5) / rows) * 2 - 1) * (aspect * 2) * (cols / rows / 2);
      // ring: ellipse around the sphere, rotated by `tilt`
      const rx = x * ct + y * st;
      const ry = -x * st + y * ct;
      const ringR = Math.hypot(rx / 0.98, ry / 0.2);
      const onRing = Math.abs(ringR - 1) < 0.05;
      const inSphere = x * x + y * y < r * r;
      const front = ry > 0;
      let ch = " ";
      if (inSphere) {
        const z = Math.sqrt(r * r - x * x - y * y);
        const n = [x / r, y / r, z / r];
        let b = (n[0] * L[0] + n[1] * L[1] + n[2] * L[2]) / ll;
        // bands that drift with longitude: the "rotation"
        const lon = Math.atan2(n[0], n[2]) + t * 0.6;
        const lat = Math.asin(Math.max(-1, Math.min(1, n[1])));
        b += 0.18 * Math.sin(lon * 5 + lat * 2) + 0.1 * Math.sin(lat * 9);
        const k = Math.max(0, Math.min(RAMP.length - 1, Math.round(((b + 0.35) / 1.35) * (RAMP.length - 1))));
        ch = RAMP[k];
        if (k === 0) ch = ".";
      }
      if (onRing && (front || !inSphere)) {
        const a = Math.atan2(ry / 0.2, rx / 0.98);
        const lit = Math.sin(a * 3 - t * 1.4);
        ch = lit > 0.86 ? "\u0001#" : lit > 0.2 ? "=" : ":";
      } else if (!inSphere && ch === " ") {
        // sparse star field, fixed per cell
        const h = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453;
        const f = h - Math.floor(h);
        if (f > 0.985) ch = Math.sin(t * 2 + i) > 0.6 ? ":" : ".";
      }
      line += ch;
    }
    out.push(line);
  }
  return out;
}

/** HTML for a frame: orange cells wrapped in <span class="o">. Characters are from a fixed set, so no escaping is needed. */
export function frameHtml(lines: string[]): string {
  return lines.map((l) => l.replace(/\u0001(.)/g, '<span class="o">$1</span>')).join("\n");
}

/** Plain text for a frame (orange markers dropped). */
export const frameText = (lines: string[]) => lines.map((l) => l.replace(/\u0001/g, "")).join("\n");

/** Small fixed glyphs for list thumbnails and cards: a field of characters shaped by a mask function. */
export function glyphArt(seed: number, cols = 44, rows = 14, shape: "wave" | "grid" | "blob" | "diag" | "rings" = "blob"): string {
  const lines: string[] = [];
  for (let j = 0; j < rows; j++) {
    let l = "";
    for (let i = 0; i < cols; i++) {
      const x = (i / cols) * 2 - 1;
      const y = (j / rows) * 2 - 1;
      let v = 0;
      if (shape === "wave") v = Math.sin(x * 6 + seed) * 0.5 + 0.5 - Math.abs(y - Math.sin(x * 3 + seed) * 0.5);
      else if (shape === "grid") v = (i % 6 < 3) !== (j % 4 < 2) ? 0.9 : 0.2;
      else if (shape === "diag") v = ((i + j * 2 + seed) % 9) / 9;
      else if (shape === "rings") v = Math.cos(Math.hypot(x * 1.6, y) * 9 - seed) * 0.5 + 0.4 - Math.hypot(x, y) * 0.3;
      else v = 1 - Math.hypot(x * 1.2, y * 1.05) * 1.3 + 0.25 * Math.sin(x * 7 + y * 5 + seed);
      const h = Math.sin((i + seed) * 12.9898 + j * 78.233) * 43758.5453;
      v += ((h - Math.floor(h)) - 0.5) * 0.25;
      const k = Math.max(0, Math.min(RAMP.length - 1, Math.floor(v * RAMP.length)));
      l += RAMP[k];
    }
    lines.push(l);
  }
  return lines.join("\n");
}
