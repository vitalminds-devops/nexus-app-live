// Deterministic, offline checks for the permanent UI policy (docs/design/DESIGN-SYSTEM.md § 12).
// Pure functions over a { path: source } map so the fixtures in ui-governance.test.mjs need no files.
// These are guard rails, not proof of compliance: see "Known gaps" in the design system. No network, no dependencies.
import { readFileSync, readdirSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const UI = "src/components/ui/";
const SOURCE = /\.(tsx?|jsx?|mjs|css|scss)$/;
const TEST_FILE = /\.(spec|test)\.[tj]sx?$/;

// Competing UI kits. Everything else new must still be listed in approvedDependencies.
const FORBIDDEN_LIBRARIES = [
  /^@mui\//, /^@emotion\//, /^antd$/, /^@ant-design\//, /^@chakra-ui\//, /^@mantine\//, /^@headlessui\//, /^@heroui\//,
  /^@nextui-org\//, /^react-bootstrap$/, /^bootstrap$/, /^primereact$/, /^@ariakit\//, /^react-aria/, /^@react-aria\//,
  /^react-select$/, /^@blueprintjs\//, /^@fluentui\//, /^reactstrap$/, /^semantic-ui-react$/, /^daisyui$/, /^flowbite/,
  /^@tremor\//, /^rsuite$/, /^styled-components$/,
];
// Direct imports of the primitive libraries belong in the generated files only.
const PRIMITIVE_LIBRARIES = /^(radix-ui|@radix-ui\/.+|@base-ui\/react(\/.*)?)$/;
const PRIMITIVE_NAMES = [
  "Alert", "AlertDialog", "Avatar", "Badge", "Button", "Card", "Checkbox", "Combobox", "Dialog", "DropdownMenu", "Empty",
  "Field", "Input", "InputGroup", "Label", "NativeSelect", "RadioGroup", "Select", "Separator", "Sheet", "Sidebar",
  "Skeleton", "Switch", "Table", "Tabs", "Textarea", "Tooltip",
];
const kebab = (name) => name.replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase();
const PALETTE = "red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone";
const PALETTE_CLASS = new RegExp(`(?<![\\w-])(?:[\\w-]+:)*(?:bg|text|border|ring|fill|stroke|from|to|via|outline|divide|shadow|decoration|accent|caret)-(?:${PALETTE})-\\d{2,3}(?![\\w-])`, "g");
const ARBITRARY_COLOR = /(?<![\w-])(?:[\w-]+:)*(?:bg|text|border|ring|fill|stroke|from|to|via|outline|shadow)-\[(?:#|rgb|hsl|oklch|oklab|color-mix)[^\]]*\]/g;
const COLOR_LITERAL = /(?<![\w&/#-])(?<!(?:href|to)=["'])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])|(?<![\w-])(?:rgba?|hsla?|oklch|oklab|lab|lch)\(/g;
const ALLOWED_INPUT_TYPES = new Set(["hidden", "file"]);

/**
 * Blank comments so a colour in prose is ignored; newlines stay so line numbers stay correct.
 * `keepQuoted` keeps a `//` that may sit in a string, for checks where extra text can only add findings.
 * Checks that read text as evidence of compliance use the strict form, so a kept comment never satisfies them.
 */
export function stripComments(source, keepQuoted = true) {
  const blank = (m) => m.replace(/[^\n]/g, " ");
  return source.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/(^|\s)(\/\/.*)$/gm, (all, pre, c, offset, text) => {
    const before = text.slice(text.lastIndexOf("\n", offset) + 1, offset + pre.length);
    // shortcut: quote parity on the line, not a tokenizer; it can only over-report in the keepQuoted form.
    const open = (q) => before.split(q).length % 2 === 0;
    return keepQuoted && (open('"') || open("'") || open("`")) ? all : pre + " ".repeat(c.length);
  });
}

const lineOf = (text, index) => text.slice(0, index).split("\n").length;

function scan(file, text, rule, regex, message, out) {
  for (const m of text.matchAll(regex)) out.push({ rule, file, line: lineOf(text, m.index), message: `${message}: ${m[0]}` });
}

function checkProvenance(files, out) {
  const manifest = JSON.parse(files["components.provenance.json"] ?? "{}");
  const registered = new Set(Object.keys(manifest.components ?? {}));
  const present = new Set(Object.keys(files).filter((f) => f.startsWith(UI) && f.endsWith(".tsx")).map((f) => basename(f, ".tsx")));
  for (const f of Object.keys(files)) if (f.startsWith(UI) && !f.endsWith(".tsx")) out.push({ rule: "provenance-coverage", file: f, line: 1, message: `${UI} holds only generated .tsx primitives` });
  for (const name of present) if (!registered.has(name)) out.push({ rule: "provenance-coverage", file: `${UI}${name}.tsx`, line: 1, message: "primitive has no entry in components.provenance.json; generate it with the pinned shadcn CLI and record it, never hash the file as-is" });
  for (const name of registered) if (!present.has(name)) out.push({ rule: "provenance-coverage", file: "components.provenance.json", line: 1, message: `manifest entry ${name} has no file in ${UI}` });
  for (const [name, entry] of Object.entries(manifest.components ?? {})) {
    for (const key of ["source", "registrySha256", "generatedSha256"]) {
      if (!entry[key]) out.push({ rule: "provenance-coverage", file: "components.provenance.json", line: 1, message: `${name} is missing ${key}` });
    }
  }
}

function checkDependencies(files, config, out) {
  const pkg = JSON.parse(files["package.json"] ?? "{}");
  const approved = new Set(config.approvedDependencies);
  for (const name of Object.keys(pkg.devDependencies ?? {})) {
    if (FORBIDDEN_LIBRARIES.some((p) => p.test(name))) out.push({ rule: "forbidden-library", file: "package.json", line: 1, message: `${name} is a competing UI kit` });
  }
  for (const name of Object.keys(pkg.dependencies ?? {})) {
    if (FORBIDDEN_LIBRARIES.some((p) => p.test(name))) out.push({ rule: "forbidden-library", file: "package.json", line: 1, message: `${name} is a competing UI kit` });
    else if (!approved.has(name)) out.push({ rule: "unapproved-dependency", file: "package.json", line: 1, message: `${name} is not in ui-governance.json approvedDependencies; a new runtime dependency needs owner approval` });
  }
}

function checkSource(files, out) {
  for (const [file, raw] of Object.entries(files)) {
    if (!file.startsWith("src/") || !SOURCE.test(file) || TEST_FILE.test(file)) continue;
    const text = stripComments(raw);
    const strict = stripComments(raw, false);
    const inUi = file.startsWith(UI);
    const isCss = /\.s?css$/.test(file);
    for (const m of text.matchAll(/\b(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) {
      const spec = m[1];
      const line = lineOf(text, m.index);
      if (FORBIDDEN_LIBRARIES.some((p) => p.test(spec))) out.push({ rule: "forbidden-library", file, line, message: `import of ${spec}, a competing UI kit` });
      else if (!inUi && PRIMITIVE_LIBRARIES.test(spec)) out.push({ rule: "primitive-import", file, line, message: `${spec} is imported directly; use the generated component in ${UI}` });
    }
    if (inUi || file.endsWith("globals.css")) continue;
    scan(file, text, "color-literal", COLOR_LITERAL, "hard-coded colour; use a token from globals.css or the tenant brand value", out);
    if (isCss) continue;
    scan(file, text, "palette-class", PALETTE_CLASS, "Tailwind palette colour; use a semantic token", out);
    scan(file, text, "palette-class", ARBITRARY_COLOR, "arbitrary colour class; use a semantic token", out);
    scan(file, text, "raw-control", /<(?:select|textarea|dialog)\b/g, "native control; compose the official shadcn component", out);
    for (const m of strict.matchAll(/<input\b[\s\S]*?\/>/g)) {
      const type = m[0].match(/\btype=(?:"([^"]+)"|\{?["'`]([^"'`]+)["'`]\}?)/);
      const value = type?.[1] ?? type?.[2];
      if (!ALLOWED_INPUT_TYPES.has(value)) out.push({ rule: "raw-control", file, line: lineOf(strict, m.index), message: `native <input type=${value ?? "?"}>; only hidden and file mechanics are allowed, otherwise use Input` });
    }
    const family = (name) => `${UI}${kebab(name)}`;
    const base = basename(file).replace(/\.[^.]+$/, "");
    if (PRIMITIVE_NAMES.some((n) => kebab(n) === base)) out.push({ rule: "duplicate-primitive", file, line: 1, message: `${base} duplicates an official primitive name outside ${UI}` });
    for (const m of text.matchAll(/export\s+(?:default\s+)?(?:function|const|class)\s+([A-Z]\w*)/g)) {
      if (PRIMITIVE_NAMES.includes(m[1]) && !strict.includes(`@/${family(m[1]).replace("src/", "")}`)) out.push({ rule: "duplicate-primitive", file, line: lineOf(text, m.index), message: `${m[1]} is exported without composing ${family(m[1])}` });
    }
  }
}

/** Exceptions are file- and rule-scoped with a count cap. A missing field, stale entry or excess occurrence fails. */
function applyExceptions(violations, config, files) {
  const out = [];
  const used = new Map();
  const exceptions = config.exceptions ?? [];
  exceptions.forEach((e, i) => {
    for (const key of ["rule", "file", "max", "reason", "approval"]) if (e[key] === undefined || e[key] === "") out.push({ rule: "exception-record", file: "ui-governance.json", line: 1, message: `exception ${i} lacks ${key}` });
    if (!Number.isInteger(e.max) || e.max < 0) out.push({ rule: "exception-record", file: "ui-governance.json", line: 1, message: `exception ${i} max must be a whole number` });
    if (/[*?]/.test(e.file ?? "")) out.push({ rule: "exception-record", file: "ui-governance.json", line: 1, message: `exception ${i} must name one file, not a pattern` });
    if (!(e.file in files)) out.push({ rule: "exception-record", file: "ui-governance.json", line: 1, message: `exception ${i} names ${e.file}, which does not exist` });
  });
  for (const v of violations) {
    const idx = exceptions.findIndex((e) => e.rule === v.rule && e.file === v.file);
    if (idx < 0) { out.push(v); continue; }
    const n = (used.get(idx) ?? 0) + 1;
    used.set(idx, n);
    if (n > exceptions[idx].max) out.push({ ...v, message: `${v.message} (exceeds the ${exceptions[idx].max} approved)` });
  }
  exceptions.forEach((e, i) => {
    if (!used.has(i)) out.push({ rule: "exception-record", file: "ui-governance.json", line: 1, message: `exception ${i} (${e.rule} in ${e.file}) matches nothing; delete it` });
  });
  return out;
}

/** files: paths relative to apps/web. */
export function check(files, config) {
  const violations = [];
  checkProvenance(files, violations);
  checkDependencies(files, config, violations);
  checkSource(files, violations);
  return applyExceptions(violations, config, files);
}

function walk(dir, root, files) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, root, files);
    else if (SOURCE.test(entry.name)) files[relative(root, full).replaceAll("\\", "/")] = readFileSync(full, "utf8");
  }
}

export function loadWeb(root) {
  const files = {};
  walk(join(root, "src"), root, files);
  for (const name of ["package.json", "components.provenance.json"]) files[name] = readFileSync(join(root, name), "utf8");
  return files;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL("../../apps/web/", import.meta.url));
  const config = JSON.parse(readFileSync(join(root, "ui-governance.json"), "utf8"));
  const files = loadWeb(root);
  const violations = check(files, config);
  for (const v of violations) console.error(`${v.file}:${v.line} [${v.rule}] ${v.message}`);
  const approved = (config.exceptions ?? []).length;
  console.log(`ui-governance: ${Object.keys(files).length} files, ${violations.length} violation(s), ${approved} recorded exception(s)`);
  process.exit(violations.length ? 1 : 0);
}
