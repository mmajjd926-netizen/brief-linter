#!/usr/bin/env node
// brief-linter: tells a Taskmarket requester why a draft brief will get bad entries, before it is posted.
// Usage: node brief-linter.mjs <brief.md> [--rules rules.json] [--json] [--only id,id] [--skip id,id]
// Exit code: 0 clean, 1 at least one rule broken, 2 usage or file error. Node 20+, no dependencies.
import { readFileSync, existsSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const opts = { file: null, rules: join(HERE, 'rules.json'), json: false, only: null, skip: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') opts.json = true;
    else if (a === '--rules') opts.rules = argv[++i];
    else if (a === '--only') opts.only = (argv[++i] || '').split(',').filter(Boolean);
    else if (a === '--skip') opts.skip = (argv[++i] || '').split(',').filter(Boolean);
    else if (a === '-h' || a === '--help') opts.help = true;
    else if (a.startsWith('--')) throw new Error(`unknown option ${a}`);
    else if (!opts.file) opts.file = a;
    else throw new Error(`unexpected argument ${a}`);
  }
  return opts;
}

const USAGE = `brief-linter: check a Taskmarket brief before you post it

  node brief-linter.mjs draft.md            print every broken rule with a fix
  node brief-linter.mjs draft.md --json     the same as JSON
  node brief-linter.mjs draft.md --skip emoji,hashtags
  node brief-linter.mjs draft.md --rules my-rules.json

Exit code 0 means the brief passes every rule.`;

// A regex built from a rule. Default flags are case-insensitive and multiline; a rule can set its own.
function rx(pattern, flags, global = false) {
  const f = flags ?? 'im';
  const withM = f.includes('m') ? f : f + 'm';
  return new RegExp(pattern, global && !withM.includes('g') ? withM + 'g' : withM);
}

function lineOf(text, index) {
  return text.slice(0, index).split('\n').length;
}

function quote(s, n = 70) {
  const one = s.replace(/\s+/g, ' ').trim();
  return one.length > n ? one.slice(0, n - 1) + '…' : one;
}

// Lines that belong to the section whose heading matches `heading`, up to the next heading-like line.
function sectionLines(lines, heading) {
  const start = lines.findIndex((l) => heading.test(l));
  if (start < 0) return null;
  const out = [];
  const head = lines[start].replace(heading, '').replace(/^[\s:*]+/, '');
  if (head.trim()) out.push({ n: start + 1, text: head });
  for (let i = start + 1; i < lines.length; i++) {
    const l = lines[i];
    const isHeading = /^\s*#{1,6}\s/.test(l) || /^\s*(\*\*)?[A-Z][A-Za-z /()-]{2,40}:(\*\*)?\s*$/.test(l) || /^\s*\*\*[^*]{2,40}\*\*:?\s*$/.test(l);
    if (isHeading && out.length) break;
    if (isHeading) continue;
    const started = out.some((o) => LIST_ITEM.test(o.text));
    if (started && l.trim() && !LIST_ITEM.test(l) && !/^\s{2,}\S/.test(l)) break;
    out.push({ n: i + 1, text: l });
  }
  return out;
}

const NEGATION = /\b(no|not|never|none|nor|avoid|without|banned|forbidden|don't|do not|leave out)\b/i;
const LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/;

// Each kind returns a list of findings: { line, text } or a bare { } when the rule fails as a whole.
const KINDS = {
  min_chars(rule, text) {
    const n = text.replace(/\s+/g, ' ').trim().length;
    return n < rule.min ? [{ detail: `${n} characters, rule asks for at least ${rule.min}` }] : [];
  },
  require(rule, text) {
    return rx(rule.pattern, rule.flags).test(text) ? [] : [{}];
  },
  forbid(rule, text) {
    const out = [];
    for (const m of text.matchAll(rx(rule.pattern, rule.flags, true))) {
      // A brief may name a banned thing to forbid it ("No income or profit framing"): skip negated mentions.
      const before = text.slice(text.lastIndexOf('\n', m.index) + 1, m.index).split(/[.;!?]\s/).pop();
      if (!rule.ignoreNegation && NEGATION.test(before)) continue;
      out.push({ line: lineOf(text, m.index), text: m[0] });
      if (out.length >= 5) break;
    }
    return out;
  },
  max_count(rule, text) {
    const all = [...text.matchAll(rx(rule.pattern, rule.flags, true))];
    return all.length > rule.max ? [{ line: lineOf(text, all[rule.max].index), text: all[rule.max][0], detail: `${all.length} found, at most ${rule.max}` }] : [];
  },
  if_then(rule, text) {
    const m = rx(rule.when, rule.flags).exec(text);
    if (!m || rx(rule.require, rule.flags).test(text)) return [];
    const n = lineOf(text, m.index);
    return [{ line: n, text: text.split('\n')[n - 1], detail: 'nothing in the brief answers this' }];
  },
  if_forbid(rule, text) {
    if (!rx(rule.when, rule.flags).test(text)) return [];
    return KINDS.forbid({ ...rule, pattern: rule.forbid }, text);
  },
  items_have_size(rule, text, lines) {
    const sec = sectionLines(lines, rx(rule.section, rule.flags));
    if (!sec) return []; // the "deliverables" rule reports a missing section
    const size = rx(rule.size, rule.flags);
    const items = sec.filter((l) => LIST_ITEM.test(l.text));
    return items
      .map((l) => ({ ...l, body: l.text.replace(LIST_ITEM, '') }))
      .filter((l) => !size.test(l.body))
      .map((l) => ({ line: l.n, text: quote(l.body) }));
  },
  checklist(rule, text, lines) {
    const sec = sectionLines(lines, rx(rule.section, rule.flags));
    const boxes = lines.map((l, i) => ({ n: i + 1, text: l })).filter((l) => /^\s*[-*+]\s+\[[ xX]\]/.test(l.text));
    const items = sec ? sec.filter((l) => LIST_ITEM.test(l.text)) : boxes;
    if (!items.length) return [{ detail: 'no checklist found' }];
    if (items.length < rule.min) return [{ line: items[0].n, detail: `${items.length} item(s), at least ${rule.min}` }];
    if (items.length > rule.max) return [{ line: items[rule.max].n, detail: `${items.length} items, at most ${rule.max}` }];
    const vague = items.filter((l) => /\b(good|nice|quality|high[- ]quality|great|appropriate|well[- ]written|professional)\b/i.test(l.text) && !/\d/.test(l.text));
    return vague.map((l) => ({ line: l.n, text: quote(l.text.replace(LIST_ITEM, '')), detail: 'not answerable yes or no' }));
  },
};

export function lint(text, rules) {
  const lines = text.split(/\r?\n/);
  const results = [];
  for (const rule of rules) {
    const run = KINDS[rule.kind];
    if (!run) throw new Error(`rule ${rule.id}: unknown kind "${rule.kind}"`);
    const hits = run(rule, text, lines);
    if (hits.length) results.push({ id: rule.id, title: rule.title, fix: rule.fix, why: rule.why, source: rule.source, hits });
  }
  return results;
}

function format(file, results, total) {
  const out = [];
  if (!results.length) {
    out.push(`${file}: passes all ${total} rules.`);
    return out.join('\n');
  }
  out.push(`${file}: ${results.length} of ${total} rules broken`);
  for (const r of results) {
    out.push('');
    out.push(`✗ ${r.id}  ${r.title}`);
    for (const h of r.hits) {
      const where = h.line ? `line ${h.line}` : 'brief';
      const what = [h.text && `"${quote(h.text)}"`, h.detail].filter(Boolean).join(': ');
      if (h.line || what) out.push(`    ${where}${what ? ': ' + what : ''}`);
    }
    out.push(`    fix: ${r.fix}`);
    out.push(`    why: ${r.why}`);
  }
  return out.join('\n');
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (e) {
    console.error(e.message + '\n\n' + USAGE);
    return 2;
  }
  if (opts.help || !opts.file) {
    console.log(USAGE);
    return opts.help ? 0 : 2;
  }
  if (!existsSync(opts.file)) {
    console.error(`no such file: ${opts.file}`);
    return 2;
  }
  let rules;
  try {
    rules = JSON.parse(readFileSync(opts.rules, 'utf8')).rules;
  } catch (e) {
    console.error(`cannot read rules from ${opts.rules}: ${e.message}`);
    return 2;
  }
  if (opts.only) rules = rules.filter((r) => opts.only.includes(r.id));
  rules = rules.filter((r) => !opts.skip.includes(r.id));
  const text = readFileSync(opts.file, 'utf8');
  const results = lint(text, rules);
  if (opts.json) console.log(JSON.stringify({ file: opts.file, rules: rules.length, broken: results.length, results }, null, 2));
  else console.log(format(opts.file, results, rules.length));
  return results.length ? 1 : 0;
}

const invoked = process.argv[1] && existsSync(process.argv[1]) ? realpathSync(process.argv[1]) : '';
if (invoked === realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main();
