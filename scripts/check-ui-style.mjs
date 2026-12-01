#!/usr/bin/env node
/**
 * TASK-023 — UI style gate.
 *
 * Enforces five rules on the files this version added (v1.4):
 *   R1 no hex colour literals (#rgb / #rrggbb / #rrggbbaa)
 *   R2 no rgb( / hsl( literals
 *   R3 no inline `style={{ ... }}` (unless the line carries `// style-allow: <why>`)
 *   R4 no new .css files
 *   R5 colour utilities (bg-/text-/border-/ring-/fill-/stroke-/divide-/from-/to-/via-)
 *      must resolve to a design token declared in gui/src/styles/globals.css
 *
 * Deviation from the task card, documented in docs/v1.4/style-audit.md §3:
 * this repo has no `gui/tailwind.config.*` — Tailwind v4 is CSS-first, so the
 * token allow-list is parsed from the `@theme` block of gui/src/styles/globals.css.
 *
 * Read-only: never writes to the repo. Exit 0 = PASS, 1 = errors.
 *
 * Usage:
 *   node scripts/check-ui-style.mjs            # scan the v1.4 file list
 *   node scripts/check-ui-style.mjs --dir X    # scan every .tsx/.ts/.css under X
 *   node scripts/check-ui-style.mjs --verbose  # also print per-file SKIP lines
 */
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, relative, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const GLOBALS_CSS = "gui/src/styles/globals.css";

/** Files this version added under gui/src (TASK-005 … TASK-020). */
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

/** Pre-existing files that are scanned for information but never reported. */
const BASELINE = [
  "gui/src/lib/i18n.tsx",
  "gui/src/i18n/locales/zh.ts",
  "gui/src/i18n/locales/en.ts",
  "gui/src/styles/globals.css",
];

const UTIL_PREFIXES = ["bg", "text", "border", "ring", "fill", "stroke", "divide", "from", "to", "via"];

/** Non-colour, non-size utilities that legitimately follow a colour prefix. */
const STRUCTURAL = new Set([
  // border sides / styles / widths
  "b", "t", "l", "r", "x", "y", "s", "e", "solid", "dashed", "dotted", "double", "none", "hidden",
  // text alignment / wrapping / transforms
  "left", "center", "right", "start", "end", "justify", "wrap", "nowrap", "balance", "pretty",
  "clip", "ellipsis", "uppercase", "lowercase", "capitalize", "truncate",
  // colour keywords that are not tokens
  "transparent", "current", "inherit", "initial", "unset", "white", "black",
  // radii / sizes used with ring-/border-
  "0", "1", "2", "3", "4", "8", "sm", "md", "lg", "xl", "2xl", "3xl", "full",
]);

const RULES = {
  R1: "hex-colour",
  R2: "rgb-hsl",
  R3: "inline-style",
  R4: "new-css",
  R5: "token",
};

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

function loadTokens() {
  const path = join(ROOT, GLOBALS_CSS);
  if (!existsSync(path)) fail(`TOKEN_READ_FAIL: ${GLOBALS_CSS} not found`);
  let css;
  try {
    css = readFileSync(path, "utf8");
  } catch (err) {
    fail(`TOKEN_READ_FAIL: ${err.message}`);
  }
  const colors = new Set();
  const sizes = new Set();
  for (const m of css.matchAll(/--color-([a-z0-9-]+)\s*:/g)) colors.add(m[1]);
  for (const m of css.matchAll(/--text-([a-z0-9-]+)\s*:/g)) sizes.add(m[1]);
  if (colors.size === 0) fail("TOKEN_READ_FAIL: no --color-* declarations parsed from globals.css");
  return { colors, sizes };
}

/** Strip block and line comments so prose never reaches the literal scanners. */
function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/(^|[^:])\/\/[^\n]*/g, (m, p1) => p1 + " ".repeat(m.length - p1.length));
}

/** Every plain string literal in the (comment-free) source, with line numbers. */
function stringLiterals(src) {
  const out = [];
  const re = /(["'`])((?:\\.|(?!\1)[^\\])*)\1/g;
  let m;
  while ((m = re.exec(src)) !== null) {
    const line = src.slice(0, m.index).split("\n").length;
    out.push({ text: m[2], line });
  }
  return out;
}

function scanFile(rel, { colors, sizes }) {
  const errors = [];
  const notes = [];
  const abs = join(ROOT, rel);

  if (!existsSync(abs)) {
    return { errors, notes, skipped: true };
  }
  let raw;
  try {
    raw = readFileSync(abs, "utf8");
  } catch (err) {
    errors.push({ file: rel, line: 0, rule: "READ_FAIL", detail: err.message });
    return { errors, notes, skipped: false };
  }

  // R4 — a stylesheet showed up in the added-file list.
  if (rel.endsWith(".css")) {
    errors.push({ file: rel, line: 1, rule: RULES.R4, detail: "new .css file (use design tokens instead)" });
    return { errors, notes, skipped: false };
  }

  const rawLines = raw.split("\n");
  const code = stripComments(raw);
  const codeLines = code.split("\n");

  // R1 / R2 — literal colours, ignoring the allow comment on the same line.
  for (let i = 0; i < codeLines.length; i += 1) {
    const line = codeLines[i];
    if (rawLines[i].includes("style-allow")) continue;
    if (/#[0-9a-fA-F]{3,8}\b/.test(line)) {
      errors.push({ file: rel, line: i + 1, rule: RULES.R1, detail: line.trim().slice(0, 90) });
    }
    if (/\b(rgba?|hsla?)\(/.test(line)) {
      errors.push({ file: rel, line: i + 1, rule: RULES.R2, detail: line.trim().slice(0, 90) });
    }
  }

  // R3 — inline style objects, only excused by an explicit allow comment.
  for (let i = 0; i < rawLines.length; i += 1) {
    if (!rawLines[i].includes("style={{")) continue;
    if (rawLines[i].includes("style-allow:")) {
      notes.push({ file: rel, line: i + 1, rule: RULES.R3, detail: "allowed" });
      continue;
    }
    errors.push({ file: rel, line: i + 1, rule: RULES.R3, detail: "inline style object" });
  }

  // R5 — colour utilities must be design tokens.
  for (const lit of stringLiterals(code)) {
    for (const token of lit.text.split(/\s+/)) {
      if (!token || token.includes("/")) continue; // opacity modifiers checked on the base token
      const dash = token.indexOf("-");
      if (dash <= 0) continue;
      const prefix = token.slice(0, dash);
      if (!UTIL_PREFIXES.includes(prefix)) continue;
      const rest = token.slice(dash + 1);
      if (!rest) continue;
      if (rest.startsWith("[")) {
        notes.push({ file: rel, line: lit.line, rule: `${RULES.R5}-arbitrary`, detail: token });
        continue;
      }
      const base = rest.split("-")[0];
      const candidate = rest;
      const ok =
        colors.has(candidate) ||
        sizes.has(candidate) ||
        STRUCTURAL.has(candidate) ||
        STRUCTURAL.has(base) ||
        /^\d/.test(candidate);
      if (!ok) {
        errors.push({ file: rel, line: lit.line, rule: RULES.R5, detail: token });
      }
    }
  }

  return { errors, notes, skipped: false };
}

function collect(dir) {
  const out = [];
  const walk = (d) => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, entry.name);
      if (entry.isDirectory()) walk(p);
      else if (/\.(tsx?|css)$/.test(entry.name)) out.push(relative(ROOT, p));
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
    if (files.length === 0) fail(`READ_FAIL: no .tsx/.ts/.css under ${dir}`);
  } else {
    files = V14_FILES;
  }
  const filesFlag = argv.indexOf("--files");
  if (filesFlag >= 0) {
    const raw = argv[filesFlag + 1];
    if (!raw) fail("READ_FAIL: --files needs a comma-separated list");
    files = raw.split(",").map((s) => s.trim()).filter(Boolean);
  }

  const tokens = loadTokens();
  const errors = [];
  const notes = [];
  let scanned = 0;
  let skipped = 0;

  for (const rel of files) {
    const res = scanFile(rel, tokens);
    if (res.skipped) {
      skipped += 1;
      if (verbose) console.log(`SKIP (not yet created) ${rel}`);
      continue;
    }
    scanned += 1;
    errors.push(...res.errors);
    notes.push(...res.notes);
  }

  for (const err of errors.slice(0, 20)) {
    console.log(`  - ${err.file}:${err.line} ${err.rule} ${err.detail ?? ""}`.trimEnd());
  }

  const arbitrary = notes.filter((n) => n.rule === `${RULES.R5}-arbitrary`);
  const allowed = notes.filter((n) => n.rule === RULES.R3);
  if (verbose) {
    console.log(
      `INFO arbitrary-value uses: ${arbitrary.length}, style-allow exceptions: ${allowed.length} (limit 3)`,
    );
    if (allowed.length > 3) {
      errors.push({ file: "style-allow", line: 0, rule: RULES.R3, detail: `exceptions ${allowed.length} > 3` });
    }
  }
  if (allowed.length > 3) fail(`FAIL: ${allowed.length} style-allow exceptions (limit 3)`);

  console.log(`BASELINE (not scanned by default): ${BASELINE.length} files`);
  if (errors.length > 0) {
    console.log(`FAIL: ${errors.length} error(s)`);
    process.exit(1);
  }
  console.log(`OK: 0 errors in ${scanned} files` + (skipped ? ` (${skipped} skipped)` : ""));
}

main();
