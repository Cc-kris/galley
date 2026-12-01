#!/usr/bin/env node
/**
 * TASK-024 — accessibility gate for the new v1.4 screens.
 *
 * Four static rules, all regex/line based on purpose: this must run in CI on a
 * repo without a browser, and it must never edit product code.
 *
 *   A1 missing-name    interactive element with no aria-label / aria-labelledby
 *                      and no visible text
 *   A2 aria-state      role="switch" / role="tab" / segmented control without
 *                      aria-checked / aria-selected / aria-pressed
 *   A3 esc-close       overlay (role="dialog" / "menu") in a file that never
 *                      handles Escape, or never traps Tab focus
 *   A4 focus-visible   `outline: none` / `outline-none` with no replacement
 *
 * Usage:
 *   node scripts/check-a11y.mjs [--dir <path> | --files a.tsx,b.tsx] [--verbose]
 *
 * `// a11y-allow: <reason>` exempts the line; reasons are counted and listed.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

const V14_FILES = [
  "gui/src/components/layout/RightRail.tsx",
  "gui/src/components/layout/RightRailTabs.tsx",
  "gui/src/components/conversation/workspace/CostPanel.tsx",
  "gui/src/components/conversation/workspace/CostBoard.tsx",
  "gui/src/components/conversation/workspace/SessionRailPanel.tsx",
  "gui/src/components/conversation/workspace/TaskPanel.tsx",
  "gui/src/components/conversation/workspace/WorkspacePanel.tsx",
  "gui/src/components/conversation/ComposerModeEyebrow.tsx",
  "gui/src/components/screens/settings/P2PSection.tsx",
];

const RULES = {
  A1: "missing-name",
  A2: "aria-state",
  A3: "esc-close",
  A4: "focus-visible",
};

const EXEMPT_LIMIT = 5;
// Known debt inherited from earlier cards (TASK-015 shipped `outline-none` on
// composer pills before this gate existed). Keyed by "<file> <rule>" with the
// exact number of hits we accept today: one more hit here fails the gate, and
// so does a smaller count (that means the baseline is stale and must shrink).
const BASELINE = {
  "gui/src/components/conversation/ComposerModeEyebrow.tsx focus-visible": 4,
};
const ALLOW_RE = /\/\/\s*a11y-allow:\s*(.+)$/;

const INTERACTIVE = /<(button|a|input|select|textarea|label)\b([^>]*)>/g;
const NAMED = /(aria-label|aria-labelledby|title|placeholder|children|type="hidden")/;

function collect(target) {
  if (!existsSync(target)) return [];
  if (statSync(target).isFile()) return [target];
  const out = [];
  for (const entry of readdirSync(target, { withFileTypes: true })) {
    const p = join(target, entry.name);
    if (entry.isDirectory()) out.push(...collect(p));
    else if (/\.(tsx|jsx|ts)$/.test(entry.name) && !/\.(test|spec)\./.test(entry.name)) out.push(p);
  }
  return out;
}

function scanFile(abs) {
  const rel = relative(ROOT, abs) || abs;
  const lines = readFileSync(abs, "utf8").split("\n");
  const text = lines.join("\n");
  const errors = [];
  const notes = [];

  const push = (line, rule, detail) => {
    const m = ALLOW_RE.exec(lines[line - 1] ?? "");
    if (m) {
      if (m[1].trim().length < 8) {
        errors.push({ file: rel, line, rule: `${rule}:vague-exemption`, detail: m[1].trim() });
      } else {
        notes.push({ file: rel, line, rule, reason: m[1].trim() });
      }
      return;
    }
    errors.push({ file: rel, line, rule, detail });
  };

  // A1 — every interactive element must expose a readable name: an explicit
  // aria/title attribute, or a text child (JSX text or an i18n expression).
  for (const m of text.matchAll(INTERACTIVE)) {
    const tag = m[1];
    const line = text.slice(0, m.index).split("\n").length;
    const closeIdx = text.indexOf(`</${tag}>`, m.index);
    const endIdx = text.indexOf(">", m.index);
    const selfClosing = text[endIdx - 1] === "/" || tag === "input" || closeIdx < 0;
    const whole = text.slice(m.index, selfClosing ? endIdx + 1 : closeIdx + tag.length + 3);
    if (NAMED.test(whole)) continue;
    // an icon-only control is fine only with an aria-label, handled above
    // strip child elements and brace expressions: only real text or an
    // i18n/text prop expression can name the control
    const inner = selfClosing ? "" : whole.slice(whole.indexOf(">") + 1, whole.lastIndexOf(`</${tag}`));
    const bare = inner
      .replace(/<[^>]*>/g, " ")
      // `{t.retry}` / `{cost.unpricedRounds}` render text; `{false}` does not
      .replace(/\{[^{}]*\}/g, (expr) =>
        /[A-Za-z_$][\w$]*(\.[\w$]+)+/.test(expr) ? " TEXT " : " ",
      );
    const hasText = /[\u4e00-\u9fff]|[A-Za-z]{3,}/.test(bare);
    if (hasText) continue;
    push(line, RULES.A1, `<${tag}> has no readable name`);
  }

  // A2 — stateful roles must expose their state. A shared component
  // (SegmentedControl, Switch) owns the role/aria; its call sites only pass
  // props, so this rule looks at the element that declares the role.
  const stateful = [
    [/role="switch"/g, /aria-checked/, "switch"],
    [/role="tab"/g, /aria-selected/, "tab"],
    [/role="radio"/g, /aria-checked/, "radio"],
    [/role="menuitemcheckbox"|role="menuitemradio"/g, /aria-checked/, "menuitem"],
  ];
  stateful.forEach(([re, need, kind]) => {
    for (const hit of text.matchAll(re)) {
      const from = text.lastIndexOf("<", hit.index);
      const to = text.indexOf(">", hit.index);
      const el = text.slice(from, to + 1);
      if (need.test(el)) continue;
      push(text.slice(0, hit.index).split("\n").length, RULES.A2, `${kind} without ${need.source}`);
    }
  });


  // A3 — an overlay must be closable and keep focus inside.
  const overlay = /role="(dialog|menu|alertdialog|listbox)"/.test(text);
  if (overlay) {
    const esc = /(key\s*===?\s*["'`]Escape["'`])|((["'`]Escape["'`])\s*===?\s*key)|onKeyDown/.test(text);
    const trap = /(focus-trap|FocusTrap|useFocusTrap|focusTrap|getFocusable|preventScroll)/i.test(text);
    const line = text.split("\n").findIndex((l) => /role="(dialog|menu|alertdialog|listbox)"/.test(l)) + 1;
    if (!esc) push(line, RULES.A3, "overlay without Escape key handling");
    if (!trap) push(line, RULES.A3, "overlay without Tab focus containment");
  }

  // A4 — focus must stay visible.
  lines.forEach((l, i) => {
    if (/(outline:\s*none|outline-none|outline:\s*0)/.test(l)) {
      const near = lines.slice(Math.max(0, i - 2), i + 3).join(" ");
      if (!/(focus-visible|ring-|outline-offset|shadow-)/.test(near)) {
        push(i + 1, RULES.A4, "outline removed with no focus replacement");
      }
    }
  });

  return { errors, notes };
}

function main() {
  const argv = process.argv.slice(2);
  const verbose = argv.includes("--verbose");
  const dirIdx = argv.indexOf("--dir");
  const filesIdx = argv.indexOf("--files");
  let files;
  if (dirIdx >= 0) {
    const dir = argv[dirIdx + 1];
    if (!dir || !existsSync(dir)) {
      console.error(`READ_FAIL: ${dir ?? "(missing path)"} not found`);
      process.exit(1);
    }
    files = collect(dir);
  } else if (filesIdx >= 0) {
    const raw = argv[filesIdx + 1];
    if (!raw) {
      console.error("READ_FAIL: --files needs a comma-separated list");
      process.exit(1);
    }
    files = raw.split(",").map((s) => s.trim()).filter(Boolean).map((f) => join(ROOT, f));
  } else {
    files = V14_FILES.map((f) => join(ROOT, f));
  }

  const errors = [];
  const notes = [];
  let scanned = 0;
  for (const abs of files) {
    if (!existsSync(abs)) {
      if (verbose) console.log(`SKIP (not yet created) ${relative(ROOT, abs)}`);
      continue;
    }
    scanned += 1;
    const r = scanFile(abs);
    errors.push(...r.errors);
    notes.push(...r.notes);
  }

  // Known-debt baseline: compare per (file, rule) instead of failing outright.
  // Only the default file set owns the baseline; an explicit --dir/--files run
  // is a fixture run and must report exactly what it scanned.
  const useBaseline = dirIdx < 0 && filesIdx < 0;
  if (!useBaseline) {
    for (const e of errors.slice(0, 25)) {
      console.log(`  - ${e.file}:${e.line} ${e.rule} ${e.detail ?? ""}`.trimEnd());
    }
    console.log(
      `${errors.length ? "FAIL" : "OK"}: ${errors.length} error(s) in ${scanned} files (no baseline in fixture mode)`,
    );
    return errors.length ? 1 : 0;
  }
  const counts = new Map();
  for (const e of errors) {
    const k = `${e.file} ${e.rule}`;
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const unexpected = [];
  for (const e of errors) {
    const k = `${e.file} ${e.rule}`;
    const allowed = BASELINE[k] ?? 0;
    if (allowed > 0) continue; // accounted for below
    unexpected.push(e);
  }
  const baselineNotes = [];
  for (const [k, allowed] of Object.entries(BASELINE)) {
    const seen = counts.get(k) ?? 0;
    if (seen > allowed) baselineNotes.push(`${k}: ${seen} > baseline ${allowed} (new regression)`);
    else if (seen < allowed) baselineNotes.push(`${k}: ${seen} < baseline ${allowed} (baseline stale, shrink it)`);
    else console.log(`BASELINE ${k}: ${seen} known hit(s)`);
  }

  for (const e of unexpected.slice(0, 25)) {
    console.log(`  - ${e.file}:${e.line} ${e.rule} ${e.detail ?? ""}`.trimEnd());
  }
  if (verbose) {
    console.log(`INFO exemptions: ${notes.length} (limit ${EXEMPT_LIMIT})`);
    for (const n of notes) console.log(`     ${n.file}:${n.line} ${n.rule} — ${n.reason}`);
  }

  if (notes.length > EXEMPT_LIMIT) {
    console.log(`FAIL: ${notes.length} exemptions exceeds limit ${EXEMPT_LIMIT}`);
    return 1;
  }
  if (baselineNotes.length) {
    for (const b of baselineNotes) console.log(`FAIL: baseline drift — ${b}`);
    return 1;
  }
  if (unexpected.length) {
    console.log(`FAIL: ${unexpected.length} new error(s) in ${scanned} files`);
    return 1;
  }
  console.log(`OK: 0 errors in ${scanned} files`);
  return 0;
}

process.exit(main());
