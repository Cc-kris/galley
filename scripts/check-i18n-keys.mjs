#!/usr/bin/env node
/**
 * TASK-023 — copy / i18n gate.
 *
 *   C1  every `copy.a.b` member chain and every `t("a.b")` / `copy("a.b")`
 *       call must resolve to a key declared in the copy source of truth.
 *   C2  no hardcoded CJK string literal in product code (tests and the locale
 *       files themselves are exempt; commented-out text never counted).
 *   C3  en.ts must declare exactly the same key set as zh.ts.
 *
 * Deviation from the task card, documented in docs/v1.4/style-audit.md §3:
 * the card points at `gui/src/lib/i18n.tsx`, but here that file is only a
 * re-export shim; the source of truth is the nested object in
 * `gui/src/i18n/locales/zh.ts` (`AppCopy = WidenCopy<typeof zhCopy>`).
 * We therefore transpile zh.ts / en.ts with the repo's own TypeScript and walk
 * the real exported object — no regex guessing of the key tree.
 *
 * Read-only. Exit 0 = PASS, 1 = errors.
 *
 * Usage:
 *   node scripts/check-i18n-keys.mjs [--dir <path>] [--verbose]
 *   node scripts/check-i18n-keys.mjs --dir docs/v1.4/evidence/TASK-023/samples/copy
 */
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, relative, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const ZH = "gui/src/i18n/locales/zh.ts";
const EN = "gui/src/i18n/locales/en.ts";

const V14_FILES = [
  "gui/src/components/conversation/ComposerModeEyebrow.tsx",
  "gui/src/components/conversation/ComposerSlashMenu.tsx",
  "gui/src/components/conversation/ContinuePromptCard.tsx",
  "gui/src/components/conversation/ExportDialog.tsx",
  "gui/src/components/conversation/ModeRunMarkers.tsx",
  "gui/src/components/conversation/ModelPickerDialog.tsx",
  "gui/src/components/conversation/ReviewCard.tsx",
  "gui/src/components/conversation/workspace/CostBoard.tsx",
  "gui/src/components/conversation/workspace/CostPanel.tsx",
  "gui/src/components/conversation/workspace/FileTree.tsx",
  "gui/src/components/conversation/workspace/SessionPanel.tsx",
  "gui/src/components/conversation/workspace/SessionRailPanel.tsx",
  "gui/src/components/conversation/workspace/TaskPanel.tsx",
  "gui/src/components/conversation/workspace/WorkspacePanel.tsx",
  "gui/src/components/layout/RightRail.tsx",
  "gui/src/components/layout/RightRailTabs.tsx",
  "gui/src/components/screens/settings/P2PSection.tsx",
  "gui/src/components/screens/settings/im/ChannelFailureBlock.tsx",
  "gui/src/components/screens/settings/im/PlatformCardDingtalk.tsx",
  "gui/src/components/screens/settings/im/PlatformCardQQ.tsx",
  "gui/src/components/screens/settings/im/PlatformCardWecom.tsx",
  "gui/src/components/screens/settings/im/PlatformChannelCard.tsx",
  "gui/src/components/screens/settings/im/platform-fields.ts",
];

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

function loadKeys(rel, exportName) {
  const abs = join(ROOT, rel);
  if (!existsSync(abs)) fail(`READ_FAIL: ${rel} not found`);
  const require = createRequire(join(ROOT, "gui/package.json"));
  let ts;
  try {
    ts = require("typescript");
  } catch (err) {
    fail(`READ_FAIL: typescript not resolvable from gui/ (${err.message})`);
  }
  let src;
  try {
    src = readFileSync(abs, "utf8");
  } catch (err) {
    fail(`READ_FAIL: ${rel}: ${err.message}`);
  }
  const js = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const mod = { exports: {} };
  try {
    new Function("exports", "module", "require", js)(mod.exports, mod, () => ({}));
  } catch (err) {
    fail(`PARSE_FAIL: ${rel} did not evaluate (${err.message})`);
  }
  const copy = mod.exports[exportName];
  if (!copy || typeof copy !== "object") fail(`PARSE_FAIL: ${rel} has no export ${exportName}`);

  const keys = new Set();
  const walk = (node, prefix) => {
    for (const [k, v] of Object.entries(node)) {
      const path = prefix ? `${prefix}.${k}` : k;
      keys.add(path);
      if (v && typeof v === "object" && !Array.isArray(v)) walk(v, path);
    }
  };
  walk(copy, "");
  if (keys.size === 0) fail(`PARSE_FAIL: 0 keys parsed from ${rel} (format changed?)`);
  return keys;
}

/** Blank out `//` and block comments without shifting line numbers. */
function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/(^|[^:"'`\\])\/\/[^\n]*/g, (m, p1) => p1 + " ".repeat(m.length - p1.length));
}

const CJK = /[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]/;

/** JS members that legitimately follow a copy leaf, e.g. `copy.x.y.replace(…)`. */
const STRING_MEMBERS = ["replace", "replaceAll", "trim", "toString", "slice", "toUpperCase", "toLowerCase"];

function scanFile(rel, keys) {
  const abs = join(ROOT, rel);
  if (!existsSync(abs)) return { skipped: true, errors: [] };
  let raw;
  try {
    raw = readFileSync(abs, "utf8");
  } catch (err) {
    return { skipped: false, errors: [{ file: rel, line: 0, rule: "READ_FAIL", detail: err.message }] };
  }

  const errors = [];
  const code = stripComments(raw);
  const lines = code.split("\n");
  const isTest = /\.test\.tsx?$/.test(rel);
  const isLocale = rel === ZH || rel === EN || rel === "gui/src/lib/i18n.tsx";
  // A component may keep its own copy table as long as it ships both languages
  // (`const COPY = { zh: {...}, en: {...} }`). That is self-contained, not a
  // hardcoded-Chinese leak — see docs/v1.4/style-audit.md §3.
  const selfContained = /\bzh\s*:\s*\{/.test(raw) && /\ben\s*:\s*\{/.test(raw);
  const roots = new Set([...keys].map((k) => k.split(".")[0]));

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];

    // C1a — `copy.a.b` chains.
    for (const m of line.matchAll(/\bcopy((?:\.[A-Za-z_$][\w$]*)+)/g)) {
      const chain = m[1].slice(1);
      const root = chain.split(".")[0];
      // `copy` may also be a local variable (e.g. a per-card COPY object);
      // only chains whose root is a real copy section are ours to check.
      if (!roots.has(root)) continue;
      if (keys.has(chain)) continue;
      // Valid when the chain names a leaf, or names an object node that other
      // code destructures (i.e. some declared key extends it), or names a leaf
      // followed by a plain JS member call such as `.replace(...)`.
      const isLeaf = keys.has(chain);
      const isObjectNode = [...keys].some((k) => k.startsWith(`${chain}.`));
      const jsMember = STRING_MEMBERS.some((m) => chain.endsWith(`.${m}`));
      const ok = isLeaf || jsMember || isObjectNode;
      if (!ok) errors.push({ file: rel, line: i + 1, rule: "C1", detail: `copy.${chain}` });
    }

    // C1b — `t("a.b")` / `copy("a.b")` calls with a literal key.
    for (const m of line.matchAll(/\b(?:t|copy)\(\s*["'`]([A-Za-z0-9_$.-]+)["'`]\s*\)/g)) {
      if (!keys.has(m[1])) errors.push({ file: rel, line: i + 1, rule: "C1", detail: `t("${m[1]}")` });
    }

    // C2 — hardcoded CJK in product code.
    if (!isTest && !isLocale && !selfContained && !line.includes("copy-allow")) {
      for (const m of line.matchAll(/(["'`])((?:\\.|(?!\1)[^\\])*)\1/g)) {
        if (CJK.test(m[2])) {
          errors.push({ file: rel, line: i + 1, rule: "C2", detail: `hardcoded CJK: ${m[2].slice(0, 40)}` });
          break;
        }
      }
    }
  }
  return { skipped: false, errors };
}

function collect(dir) {
  const out = [];
  const walk = (d) => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, entry.name);
      if (entry.isDirectory()) walk(p);
      else if (/\.tsx?$/.test(entry.name)) out.push(relative(ROOT, p));
    }
  };
  walk(dir);
  return out.sort();
}

function main() {
  const argv = process.argv.slice(2);
  const verbose = argv.includes("--verbose");
  const dirFlag = argv.indexOf("--dir");
  let files;
  if (dirFlag >= 0) {
    const dir = argv[dirFlag + 1];
    if (!dir || !existsSync(dir)) fail(`READ_FAIL: ${dir ?? "(missing path)"} not found`);
    files = collect(statSync(dir).isDirectory() ? dir : dirname(dir));
    if (files.length === 0) fail(`READ_FAIL: no .tsx/.ts under ${dir}`);
  } else {
    files = V14_FILES;
  }
  const filesFlag = argv.indexOf("--files");
  if (filesFlag >= 0) {
    const raw = argv[filesFlag + 1];
    if (!raw) fail("READ_FAIL: --files needs a comma-separated list");
    files = raw.split(",").map((s) => s.trim()).filter(Boolean);
  }

  const zhKeys = loadKeys(ZH, "zhCopy");
  const enKeys = loadKeys(EN, "enCopy");
  const enMissing = [...zhKeys].filter((k) => !enKeys.has(k));
  const enExtra = [...enKeys].filter((k) => !zhKeys.has(k));

  const errors = [];
  let scanned = 0;
  let skipped = 0;
  for (const rel of files) {
    const res = scanFile(rel, zhKeys);
    if (res.skipped) {
      skipped += 1;
      if (verbose) console.log(`SKIP (not yet created) ${rel}`);
      continue;
    }
    scanned += 1;
    errors.push(...res.errors);
  }

  for (const err of errors.slice(0, 20)) {
    console.log(`  - ${err.file}:${err.line} ${err.rule} ${err.detail ?? ""}`.trimEnd());
  }

  console.log(`keys: ${zhKeys.size} zh / ${enKeys.size} en`);
  if (enMissing.length || enExtra.length) {
    errors.push({
      file: EN,
      line: 0,
      rule: "C3",
      detail: `locale drift — missing [${enMissing.slice(0, 5).join(", ")}] extra [${enExtra.slice(0, 5).join(", ")}] (${enMissing.length}/${enExtra.length})`,
    });
  }

  if (errors.length > 0) {
    console.log(`FAIL: ${errors.length} error(s)`);
    process.exit(1);
  }
  console.log(`OK: 0 errors in ${scanned} files` + (skipped ? ` (${skipped} skipped)` : ""));
}

main();
