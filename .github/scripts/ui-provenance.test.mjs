import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const web = new URL("../../apps/web/", import.meta.url);
const read = (path) => readFileSync(new URL(path, web), "utf8");
const manifest = JSON.parse(read("components.provenance.json"));

function normalizedHash(source) {
  return createHash("sha256").update(source.replace(/\r\n/g, "\n").replace(/\n+$/, "")).digest("hex");
}

function verifyComponent(name, source, expectedHash) {
  assert.equal(
    normalizedHash(source),
    expectedHash,
    `${name} differs from the recorded shadcn CLI output. Restore it or review and record its upstream update.`,
  );
}

test("registry style and shadcn CLI version match the generated manifest", () => {
  assert.equal(JSON.parse(read("components.json")).style, manifest.style);
  assert.equal(JSON.parse(read("package.json")).dependencies.shadcn, manifest.cliVersion);
  assert.ok(Object.keys(manifest.components).length > 0);
});

for (const [name, { generatedSha256 }] of Object.entries(manifest.components)) {
  test(`Radix Nova ${name} matches generated source`, () => {
    verifyComponent(name, read(`src/components/ui/${name}.tsx`), generatedSha256);
  });
}

test("accepts CRLF and optional trailing newlines in generated source", () => {
  const expected = normalizedHash('return (\n  <button className="bg-primary" />\n)');
  verifyComponent("fixture", 'return (\r\n  <button className="bg-primary" />\r\n)\r\n', expected);
});

test("rejects a style change in generated source", () => {
  const expected = normalizedHash('<button className="bg-primary" />');
  assert.throws(
    () => verifyComponent("fixture", '<button className="bg-destructive" />', expected),
    /differs from the recorded shadcn CLI output/,
  );
});
