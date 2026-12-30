'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const EXTENSIONS = new Set(['.js', '.cjs', '.mjs', '.rs', '.ps1', '.css', '.html', '.ts', '.tsx']);
const EXCLUDED_SEGMENTS = new Set(['docs', 'dist', 'node_modules', 'vendor', 'target', '.hub-worktrees']);
const FUNC_EXTS = new Set(['.js', '.cjs', '.mjs', '.rs']);

function parseArgs(argv) {
  const opts = {
    base: 'HEAD',
    all: false,
    files: null,
    maxLines: 2000,
    warnFuncLines: 300,
    warnOnly: false,
    json: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--all') opts.all = true;
    else if (arg === '--warn-only') opts.warnOnly = true;
    else if (arg === '--json') opts.json = true;
    else if (arg === '--base' && i + 1 < argv.length) opts.base = argv[++i];
    else if (arg === '--files' && i + 1 < argv.length) {
      opts.files = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
    } else if (arg === '--max-lines' && i + 1 < argv.length) {
      const n = Number(argv[++i]);
      if (!Number.isFinite(n) || n < 1) throw new Error('Invalid --max-lines value');
      opts.maxLines = Math.floor(n);
    } else if (arg === '--warn-func-lines' && i + 1 < argv.length) {
      const n = Number(argv[++i]);
      if (!Number.isFinite(n) || n < 1) throw new Error('Invalid --warn-func-lines value');
      opts.warnFuncLines = Math.floor(n);
    } else {
      throw new Error('Unknown argument: ' + arg);
    }
  }
  return opts;
}

function toPosix(file) {
  return file.replace(/\\/g, '/').replace(/^\.\//, '');
}

function inScope(posixPath) {
  if (!posixPath) return false;
  const parts = posixPath.split('/');
  for (const part of parts) {
    if (EXCLUDED_SEGMENTS.has(part)) return false;
  }
  return EXTENSIONS.has(path.posix.extname(posixPath).toLowerCase());
}

function countLines(text) {
  if (!text || text.length === 0) return 0;
  return text.split(/\r?\n/).length;
}

function gitLines(cwd, args) {
  try {
    const out = execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    return out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).map(toPosix);
  } catch {
    return [];
  }
}

function getBaseLineCount(cwd, base, posixPath) {
  try {
    const out = execFileSync('git', ['show', `${base}:${posixPath}`], {
      cwd,
      encoding: 'utf8',
      windowsHide: true,
      maxBuffer: 32 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return countLines(out);
  } catch {
    return null;
  }
}

function collectFiles(cwd, opts) {
  if (opts.files) return [...new Set(opts.files.map(toPosix))];
  if (opts.all) return [...new Set(gitLines(cwd, ['ls-files']))];
  const changed = [
    ...gitLines(cwd, ['diff', '--name-only', opts.base]),
    ...gitLines(cwd, ['diff', '--cached', '--name-only']),
    ...gitLines(cwd, ['ls-files', '--others', '--exclude-standard']),
  ];
  return [...new Set(changed)];
}

function findLongFunctions(content, ext, threshold) {
  if (!FUNC_EXTS.has(ext)) return [];
  const lines = content.split(/\r?\n/);
  const re = ext === '.rs'
    ? /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?(?:unsafe\s+)?fn\s+([A-Za-z_][A-Za-z0-9_]*)\s*[<(]/
    : /^\s*(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/;
  const warnings = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(re);
    if (!m) continue;
    const name = m[1];
    let depth = 0;
    let started = false;
    let endLine = i;
    for (let j = i; j < lines.length; j++) {
      const line = lines[j];
      for (let k = 0; k < line.length; k++) {
        const ch = line[k];
        if (ch === '{') { depth++; started = true; }
        else if (ch === '}') {
          depth--;
          if (started && depth === 0) {
            endLine = j;
            j = lines.length;
            break;
          }
        }
      }
    }
    if (started && depth === 0) {
      const len = endLine - i + 1;
      if (len > threshold) {
        warnings.push({ name, startLine: i + 1, endLine: endLine + 1, lines: len });
      }
    }
  }
  return warnings;
}

function main() {
  const cwd = path.resolve(__dirname, '..');
  const opts = parseArgs(process.argv.slice(2));
  const candidates = collectFiles(cwd, opts).filter(inScope);

  const violations = [];
  const warnings = [];
  const legacyHeld = [];
  let checked = 0;

  for (const rel of candidates) {
    const full = path.join(cwd, rel);
    if (!fs.existsSync(full)) continue;
    const stat = fs.lstatSync(full);
    if (!stat.isFile()) continue;

    checked++;
    const content = fs.readFileSync(full, 'utf8');
    const lines = countLines(content);
    const baseLines = getBaseLineCount(cwd, opts.base, rel);
    const ext = path.posix.extname(rel).toLowerCase();

    if (lines > opts.maxLines) {
      if (baseLines === null) {
        violations.push({
          file: rel,
          kind: 'new-file-over-limit',
          lines,
          baseLines: null,
          maxLines: opts.maxLines,
          delta: lines - opts.maxLines,
        });
      } else if (lines > baseLines) {
        violations.push({
          file: rel,
          kind: 'ratchet-regressed',
          lines,
          baseLines,
          maxLines: opts.maxLines,
          delta: lines - baseLines,
        });
      } else {
        legacyHeld.push({ file: rel, lines, baseLines, delta: lines - baseLines });
      }
    }

    for (const fn of findLongFunctions(content, ext, opts.warnFuncLines)) {
      warnings.push({ file: rel, ...fn });
    }
  }

  const summary = {
    ok: violations.length === 0,
    checked,
    maxLines: opts.maxLines,
    warnFuncLines: opts.warnFuncLines,
    violations,
    warnings,
    legacyHeld,
  };

  if (opts.json) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    for (const l of legacyHeld) {
      console.log(`[held] ${l.file}: ${l.lines} lines (base ${l.baseLines}, delta ${l.delta})`);
    }
    for (const w of warnings) {
      console.warn(`[warn] ${w.file}:${w.startLine}-${w.endLine} ${w.name}() has ${w.lines} lines (> ${opts.warnFuncLines})`);
    }
    for (const v of violations) {
      if (v.kind === 'new-file-over-limit') {
        console.error(`[violation] ${v.file}: new file has ${v.lines} lines (limit ${v.maxLines}, +${v.delta})`);
      } else {
        console.error(`[violation] ${v.file}: grew from ${v.baseLines} to ${v.lines} lines (+${v.delta}, limit ${v.maxLines})`);
      }
    }
    if (violations.length === 0) {
      console.log(`Code health OK: checked ${checked} file(s), ${warnings.length} warning(s), 0 ratchet violation(s)`);
    } else {
      console.error(`Code health FAILED: checked ${checked} file(s), ${warnings.length} warning(s), ${violations.length} ratchet violation(s)`);
    }
  }

  if (violations.length > 0 && !opts.warnOnly) process.exit(1);
}

main();
