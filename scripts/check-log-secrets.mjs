#!/usr/bin/env node
/**
 * TASK-024 — log redaction gate.
 *
 * Scans the Rust logging surface and fails when a secret-bearing identifier is
 * interpolated straight into a log macro or a print, unless the value passes
 * through a redaction helper first.
 *
 *   log::(trace|debug|info|warn|error)!(...)
 *   println! / eprintln! / print! / eprint! / dbg!
 *
 * Secret identifiers: appSecret, app_secret, token, apiKey, api_key, aesKey,
 * aes_key, password, secret, accessToken, access_token.
 *
 * Usage:
 *   node scripts/check-log-secrets.mjs [--root core/src,runner] [--verbose]
 *
 * `// log-allow: <reason>` on the line (or the line above) exempts it; reasons
 * are counted and must stay <= 5.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const DEFAULT_ROOTS = ["core/src", "runner"];
const EXEMPT_LIMIT = 5;

const LOG_MACRO =
  /\b(?:log::(?:trace|debug|info|warn|error)|println|eprintln|print|eprint|dbg)!\s*\(/;
const SECRET = /(\bapp_?secret\b|(?:^|[^a-z_])_?(?:token|api_?key|aes_?key|password|secret|access_?token)\b)/i;
const REDACTED = /(redact|mask|scrub|sanitiz|obfuscat|hash_|sha256|fingerprint)/i;
const ALLOW = /\/\/\s*log-allow:\s*(.+)$/;

function collect(dir) {
  if (!existsSync(dir)) return [];
  if (statSync(dir).isFile()) return [dir];
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...collect(p));
    else if (entry.name.endsWith(".rs")) out.push(p);
  }
  return out;
}

/** Gather the full macro invocation starting at `start`, respecting nesting. */
function invocation(text, start) {
  let depth = 0;
  for (let i = start; i < text.length; i += 1) {
    const c = text[i];
    if (c === "(") depth += 1;
    else if (c === ")") {
      depth -= 1;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return text.slice(start);
}

function scanFile(abs) {
  const rel = relative(ROOT, abs) || abs;
  const lines = readFileSync(abs, "utf8").split("\n");
  const errors = [];
  const notes = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!LOG_MACRO.test(line)) {
      i += 1;
      continue;
    }
    const start = line.search(LOG_MACRO);
    // macros may span lines: rebuild a window until the parentheses balance
    let text = lines.slice(i, Math.min(i + 12, lines.length)).join("\n").slice(start);
    text = invocation(text, text.indexOf("("));
    const consumed = Math.min(i + text.split("\n").length - 1, lines.length - 1);

    const allow = ALLOW.exec(line) ?? ALLOW.exec(lines[i - 1] ?? "");
    const secret = SECRET.test(text) && !REDACTED.test(text);
    if (secret) {
      if (allow) {
        if (allow[1].trim().length < 8) {
          errors.push({ file: rel, line: i + 1, detail: "log-allow reason too vague" });
        } else {
          notes.push({ file: rel, line: i + 1, reason: allow[1].trim() });
        }
      } else {
        errors.push({ file: rel, line: i + 1, detail: `raw secret in log: ${text.slice(0, 110)}` });
      }
    }
    i = consumed + 1;
  }
  return { errors, notes };
}

function main() {
  const argv = process.argv.slice(2);
  const verbose = argv.includes("--verbose");
  const rootIdx = argv.indexOf("--root");
  const roots =
    rootIdx >= 0 && argv[rootIdx + 1]
      ? argv[rootIdx + 1].split(",").map((s) => s.trim()).filter(Boolean)
      : DEFAULT_ROOTS;

  const files = roots.flatMap((r) => collect(join(ROOT, r)));
  const errors = [];
  const notes = [];
  for (const abs of files) {
    const r = scanFile(abs);
    errors.push(...r.errors);
    notes.push(...r.notes);
  }

  for (const e of errors.slice(0, 25)) console.log(`FAIL secret leak: ${e.file}:${e.line} ${e.detail}`);
  if (verbose) {
    console.log(`INFO exemptions: ${notes.length} (limit ${EXEMPT_LIMIT})`);
    for (const n of notes) console.log(`     ${n.file}:${n.line} — ${n.reason}`);
  }
  if (notes.length > EXEMPT_LIMIT) {
    console.log(`FAIL: ${notes.length} log-allow exemptions exceeds limit ${EXEMPT_LIMIT}`);
    return 1;
  }
  if (errors.length) {
    console.log(`FAIL: ${errors.length} leak(s) in ${files.length} files`);
    return 1;
  }
  console.log(`OK: 0 leaks in ${files.length} files`);
  return 0;
}

process.exit(main());
