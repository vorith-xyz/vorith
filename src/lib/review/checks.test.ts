import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CHECKS } from "./diff";

test("the published check list matches the warnings the code can raise", () => {
  const src = readFileSync(new URL("./diff.ts", import.meta.url), "utf8").split("export const CHECKS")[0];
  const raised = [...new Set([...src.matchAll(/w\.push\(\{ id: "([a-z]+)", severity: "([a-z]+)"/g)].map((m) => `${m[1]}:${m[2]}`))].sort();
  assert.deepEqual(CHECKS.map((c) => `${c.id}:${c.severity}`).sort(), raised);
});
