/*
 * The footer's giant pixel wordmark (the reference's signature): blocky 6×7 letters drawn cell by cell, with three outline
 * echoes of each letter's contour stepping down and right. Under motion the cells assemble in a diagonal wave when the footer
 * scrolls in (CSS, see .pixword in globals.css); without JS or with reduced motion it is simply there.
 */

const FONT: Record<string, string[]> = {
  V: ["XX..XX", "XX..XX", "XX..XX", "XX..XX", ".XXXX.", ".XXXX.", "..XX.."],
  O: [".XXXX.", "XX..XX", "XX..XX", "XX..XX", "XX..XX", "XX..XX", ".XXXX."],
  R: ["XXXXX.", "XX..XX", "XX..XX", "XXXXX.", "XX.XX.", "XX..XX", "XX..XX"],
  I: ["XXXXXX", "..XX..", "..XX..", "..XX..", "..XX..", "..XX..", "XXXXXX"],
  T: ["XXXXXX", "XXXXXX", "..XX..", "..XX..", "..XX..", "..XX..", "..XX.."],
  H: ["XX..XX", "XX..XX", "XX..XX", "XXXXXX", "XX..XX", "XX..XX", "XX..XX"],
};

const C = 20; // cell size in SVG units
const GAP = 1.5; // letter gap in cells
const ECHOES = [5, 10, 15];

export function PixelWord({ word = "VORITH" }: { word?: string }) {
  const letters = word.split("").filter((ch) => FONT[ch]);
  const cells: { x: number; y: number; d: number }[] = [];
  const edges: string[] = [];
  let ox = 0;
  for (const ch of letters) {
    const g = FONT[ch];
    const on = (x: number, y: number) => y >= 0 && y < 7 && x >= 0 && x < 6 && g[y][x] === "X";
    for (let y = 0; y < 7; y++)
      for (let x = 0; x < 6; x++) {
        if (!on(x, y)) continue;
        const X = (ox + x) * C;
        const Y = y * C;
        cells.push({ x: X, y: Y, d: (ox + x) * 9 + y * 22 });
        if (!on(x, y - 1)) edges.push(`M${X} ${Y}h${C}`);
        if (!on(x, y + 1)) edges.push(`M${X} ${Y + C}h${C}`);
        if (!on(x - 1, y)) edges.push(`M${X} ${Y}v${C}`);
        if (!on(x + 1, y)) edges.push(`M${X + C} ${Y}v${C}`);
      }
    ox += 6 + GAP;
  }
  const w = (ox - GAP) * C + ECHOES[ECHOES.length - 1] + 2;
  const h = 7 * C + ECHOES[ECHOES.length - 1] + 2;
  const path = edges.join("");
  return (
    <svg className="pixword" viewBox={`-1 -1 ${w} ${h}`} role="img" aria-label={word} data-pixword="" shapeRendering="crispEdges">
      {ECHOES.slice()
        .reverse()
        .map((d) => (
          <path key={d} className="ol" d={path} transform={`translate(${d} ${d})`} />
        ))}
      {cells.map((c) => (
        <rect key={`${c.x}-${c.y}`} className="px" x={c.x} y={c.y} width={C + 0.4} height={C + 0.4} style={{ ["--d" as string]: `${c.d}ms` }} />
      ))}
    </svg>
  );
}
