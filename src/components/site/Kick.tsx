/** Section kicker in the reference's pattern: "// 01 — LABEL" on the left, "[ NOTE ]" on the right, a hairline that draws in. */
export function Kick({ n, label, right }: { n?: string; label: string; right?: string }) {
  return (
    <div className="kick" data-kickline="">
      <span className="l">
        {`// ${n ? `${n} — ` : ""}${label}`}
      </span>
      {right ? <span className="r">[ {right} ]</span> : null}
    </div>
  );
}

export function Tag({ kind, children }: { kind: "proto" | "concept" | "sample" | "live"; children?: React.ReactNode }) {
  const text = children ?? { proto: "Prototype", concept: "Concept", sample: "Sample data", live: "Live" }[kind];
  return <span className={`tagk ${kind}`}>{text}</span>;
}

export function PageHead({ n, kicker, right, title, lead, children }: { n?: string; kicker: string; right?: string; title: React.ReactNode; lead?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <section className="phead">
      <div className="wrap">
        <Kick n={n} label={kicker} right={right} />
        <h1 className="h2" data-reveal="">
          {title}
        </h1>
        {lead ? (
          <p className="lead" data-reveal="" style={{ ["--delay" as string]: "80ms" }}>
            {lead}
          </p>
        ) : null}
        {children}
      </div>
    </section>
  );
}
