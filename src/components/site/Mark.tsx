/*
 * Vorith mark: the owner's orange mark (public/brand/mark.webp, built by referensi/tools/apply-owner-assets.mjs; bump ?v= when it
 * changes). Plain <img>, not next/image, so small sizes never render blank; not a mask, so the owner's orange stays exact.
 */
const MARK_SRC = "/brand/mark.webp?v=c2d1f95d";

export function MarkGlyph({ size = 22 }: { size?: number }) {
  return <img src={MARK_SRC} alt="" width={size} height={size} style={{ width: size, height: size }} data-testid="brand-mark" aria-hidden="true" />;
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
