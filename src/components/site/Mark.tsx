/*
 * Vorith mark (placeholder until the owner's logo lands; referensi/tools/apply-owner-assets.mjs swaps in an <img>): a pixel "V"
 * whose right arm is the signal orange, drawn on a 5×5 grid like the reference's pixel logo.
 */
const CELLS: [number, number, boolean][] = [
  [0, 0, false], [0, 1, false], [1, 2, false], [1, 3, false], [2, 4, true],
  [4, 0, true], [4, 1, true], [3, 2, true], [3, 3, true],
];

export function MarkGlyph({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 5 5" aria-hidden="true" shapeRendering="crispEdges">
      {CELLS.map(([x, y, o]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={o ? "var(--orange)" : "var(--ink)"} />
      ))}
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="logo">
      <MarkGlyph />
      <span>
        Vorith<span className="sl">/review</span>
      </span>
    </span>
  );
}
