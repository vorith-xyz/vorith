import Link from "next/link";

export default function NotFound() {
  return (
    <section className="sec">
      <div className="wrap">
        <p className="kick-solo">{"// 404 — Not here"}</p>
        <h1 className="h1 mt-6">
          No draft at
          <br />
          this address<span className="caret" aria-hidden="true" />
        </h1>
        <Link href="/" className="btn btn-or mt-10">
          Back home
        </Link>
      </div>
    </section>
  );
}
