import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { check, loadWeb, stripComments } from "./ui-governance.mjs";

const web = new URL("../../apps/web/", import.meta.url);
const GOOD_MANIFEST = JSON.stringify({ components: { button: { source: "s", registrySha256: "a", generatedSha256: "b" } } });
const config = (extra = {}) => ({ approvedDependencies: ["react", "next"], exceptions: [], ...extra });
const repo = (extra = {}) => ({
  "package.json": JSON.stringify({ dependencies: { react: "1", next: "1" } }),
  "components.provenance.json": GOOD_MANIFEST,
  "src/components/ui/button.tsx": "export function Button() {}",
  ...extra,
});
const rules = (files, cfg = config()) => check(files, cfg).map((v) => v.rule);
const approval = "owner";

test("the real repository passes with its recorded exceptions", () => {
  const violations = check(loadWeb(fileURLToPath(web)), JSON.parse(readFileSync(new URL("ui-governance.json", web), "utf8")));
  assert.deepEqual(violations, []);
});

// Positive fixtures: legitimate code must stay clean.
test("accepts layout HTML, hidden inputs, file mechanics, tokens, tenant brand values and composed Field", () => {
  const files = repo({
    "src/app/page.tsx": `import { Button } from "@/components/ui/button";
export default function Page() {
  return (
    <main id="main-content"><nav><a href="#main-content">Skip</a></nav>
      <input type="hidden" name="x" value="1" />
      <input ref={ref} type="file" className="sr-only" onChange={() => {}} />
      <div className="bg-primary text-destructive border-border bg-white text-white" style={{ backgroundColor: tenant.primaryColor }} />
      <section className="bg-[var(--brand)] w-[calc(100%-1rem)]"><Button>Go</Button></section>
    </main>
  );
}`,
    "src/components/customer-form.tsx": `import { Field as FormField } from "@/components/ui/field";
export function Field() { return <FormField /> }`,
    "src/lib/colors.ts": `// Not a literal: #ffffff and rgb(0 0 0) only appear in this comment.
/* bg-red-500 too */ export const x = 1;`,
    "src/lib/anchors.tsx": `<a href="#add">a</a><Link to='#face' />`,
    "src/lib/colors.spec.ts": `const c = "#ff0000"; rgba(1, 2, 3)`,
    "src/app/globals.css": ":root { --background: #fff; }",
  });
  assert.deepEqual(rules(files), []);
});

test("accepts an exception that matches exactly what it covers", () => {
  const files = repo({ "src/a.tsx": `const c = "#123456"; const d = "#abcdef";` });
  const exceptions = [{ rule: "color-literal", file: "src/a.tsx", max: 2, reason: "canvas", approval }];
  assert.deepEqual(rules(files, config({ exceptions })), []);
});

// Negative fixtures: each must fail with its own rule.
const negatives = {
  "an unregistered primitive": [repo({ "src/components/ui/card.tsx": "export {}" }), "provenance-coverage"],
  "a manifest entry without a file": [repo({ "components.provenance.json": JSON.stringify({ components: { button: { source: "s", registrySha256: "a", generatedSha256: "b" }, ghost: { source: "s", registrySha256: "a", generatedSha256: "b" } } }) }), "provenance-coverage"],
  "a manifest entry without a hash": [repo({ "components.provenance.json": JSON.stringify({ components: { button: { source: "s", registrySha256: "a" } } }) }), "provenance-coverage"],
  "an unapproved dependency": [repo({ "package.json": JSON.stringify({ dependencies: { react: "1", lodash: "1" } }) }), "unapproved-dependency"],
  "a competing UI kit dependency": [repo({ "package.json": JSON.stringify({ dependencies: { "@mui/material": "1" } }) }), "forbidden-library"],
  "a competing UI kit import": [repo({ "src/a.tsx": `import { Button } from "@chakra-ui/react";` }), "forbidden-library"],
  "a direct Radix import outside ui": [repo({ "src/a.tsx": `import { Dialog } from "radix-ui";` }), "primitive-import"],
  "a direct Base UI import outside ui": [repo({ "src/a.tsx": `import { Menu } from "@base-ui/react/menu";` }), "primitive-import"],
  "a competing UI kit in devDependencies": [repo({ "package.json": JSON.stringify({ dependencies: { react: "1", next: "1" }, devDependencies: { antd: "1" } }) }), "forbidden-library"],
  "a colour after // inside a string": [repo({ "src/a.tsx": `const s = "a//b"; const c = "#ff0000";` }), "color-literal"],
  "a colour in a .jsx file": [repo({ "src/a.jsx": `const c = "#ff0000";` }), "color-literal"],
  "a colour in a .scss file": [repo({ "src/a.scss": ".x { color: #fff; }" }), "color-literal"],
  "a hex colour": [repo({ "src/a.tsx": `const c = "#ff0000";` }), "color-literal"],
  "an rgb colour": [repo({ "src/a.tsx": "ctx.fillStyle = `rgb(0 0 0)`;" }), "color-literal"],
  "a colour in CSS": [repo({ "src/a.css": ".x { color: #fff; }" }), "color-literal"],
  "a palette class": [repo({ "src/a.tsx": `<p className="hover:bg-red-500" />` }), "palette-class"],
  "an arbitrary colour class": [repo({ "src/a.tsx": `<p className="text-[#123456]" />` }), "palette-class"],
  "a native select": [repo({ "src/a.tsx": `<select><option /></select>` }), "raw-control"],
  "a native textarea": [repo({ "src/a.tsx": `<textarea />` }), "raw-control"],
  "a native text input": [repo({ "src/a.tsx": `<input type="text" onChange={() => {}} />` }), "raw-control"],
  "a native input without a type": [repo({ "src/a.tsx": `<input value="x" />` }), "raw-control"],
  "a native checkbox": [repo({ "src/a.tsx": `<input\n  type="checkbox"\n/>` }), "raw-control"],
  "a primitive-named file outside ui": [repo({ "src/components/button.tsx": "export {}" }), "duplicate-primitive"],
  "a replacement primitive declaration": [repo({ "src/components/x.tsx": `export function Dialog() { return <div role="dialog" /> }` }), "duplicate-primitive"],
};
for (const [name, [files, rule]] of Object.entries(negatives)) {
  test(`rejects ${name}`, () => assert.ok(rules(files).includes(rule), `expected ${rule}, got ${rules(files)}`));
}

test("rejects a violation beyond the approved count", () => {
  const files = repo({ "src/a.tsx": `const c = "#123456"; const d = "#abcdef";` });
  const exceptions = [{ rule: "color-literal", file: "src/a.tsx", max: 1, reason: "canvas", approval }];
  assert.deepEqual(rules(files, config({ exceptions })), ["color-literal"]);
});

test("rejects an exception for another rule or file", () => {
  const files = repo({ "src/a.tsx": `const c = "#123456";`, "src/b.tsx": "export {}" });
  for (const e of [{ rule: "palette-class", file: "src/a.tsx" }, { rule: "color-literal", file: "src/b.tsx" }]) {
    assert.ok(rules(files, config({ exceptions: [{ ...e, max: 5, reason: "r", approval }] })).includes("color-literal"));
  }
});

test("rejects stale, incomplete and wildcard exceptions", () => {
  const files = repo({ "src/a.tsx": "export {}" });
  const stale = { rule: "color-literal", file: "src/a.tsx", max: 1, reason: "r", approval };
  assert.deepEqual(rules(files, config({ exceptions: [stale] })), ["exception-record"]);
  assert.ok(rules(files, config({ exceptions: [{ ...stale, approval: "" }] })).includes("exception-record"));
  assert.ok(rules(files, config({ exceptions: [{ ...stale, reason: undefined }] })).includes("exception-record"));
  assert.ok(rules(files, config({ exceptions: [{ ...stale, file: "src/*.tsx" }] })).includes("exception-record"));
  assert.ok(rules(files, config({ exceptions: [{ ...stale, file: "src/gone.tsx" }] })).includes("exception-record"));
});

test("reports the line of a violation and ignores comments without shifting lines", () => {
  const source = "/* #fff\nrgb(0) */\n// #000000\nconst a = 1;\nconst c = \"#ff00ff\";";
  assert.equal(stripComments(source).split("\n").length, source.split("\n").length);
  const [v] = check(repo({ "src/a.tsx": source }), config());
  assert.equal(v.line, 5);
});

test("F07-04: a colour after a quoted // is still found, while a real trailing comment is ignored", () => {
  assert.deepEqual(rules(repo({ "src/a.tsx": `const s = " //"; const c = "#ff0000";` })), ["color-literal"]);
  assert.deepEqual(rules(repo({ "src/a.tsx": "const t = `a //`; const c = `#00ff00`;" })), ["color-literal"]);
  assert.deepEqual(rules(repo({ "src/a.tsx": `const s = "x"; // was #ff0000` })), []);
});

test("F07-04: the primitive directory holds only generated .tsx files", () => {
  for (const name of ["rogue.ts", "rogue.jsx", "rogue.css"]) {
    assert.ok(rules(repo({ [`src/components/ui/${name}`]: "export const Rogue = 1" })).includes("provenance-coverage"), name);
  }
});

test("F07-04: an exception cap must be a whole number", () => {
  const files = repo({ "src/a.tsx": `const a = "#111111"; const b = "#222222";` });
  for (const max of ["many", "2", 1.5, -1, null]) {
    assert.ok(rules(files, config({ exceptions: [{ rule: "color-literal", file: "src/a.tsx", max, reason: "r", approval }] })).includes("exception-record"), String(max));
  }
});

test("F07-04 review: a kept comment is never evidence of compliance", () => {
  assert.deepEqual(rules(repo({ "src/a.tsx": `<input placeholder="it's" // was type="hidden"\n  type="text" />` })), ["raw-control"]);
  assert.deepEqual(rules(repo({ "src/a.tsx": `const s = "it's"; // see @/components/ui/button\nexport function Button() {}` })), ["duplicate-primitive"]);
});
