'use strict';

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);

async function runGit(cwd, args) {
  const { stdout } = await execFileAsync('git', args, {
    cwd,
    env: {...process.env, GIT_OPTIONAL_LOCKS:'0'},
    timeout: 5000,
    maxBuffer: 2 * 1024 * 1024,
    windowsHide: true,
  });
  return stdout;
}

function buildMermaidGitGraph(commits) {
  if (!commits.length) return '';
  // Build a simple chronological Mermaid gitGraph (oldest -> newest)
  const ordered = [...commits].reverse().slice(-18);
  const lines = ['gitGraph'];
  const cleanMsg = (s) => String(s || '').replace(/["`\\]/g, "'").replace(/\s+/g, ' ').trim().slice(0, 36);
  for (const c of ordered) {
    const refs = (c.refs || []).filter((r) => !r.startsWith('HEAD'));
    lines.push(`  commit id: "${c.short}"${refs.length ? ` tag: "${cleanMsg(refs[0])}"` : ''}`);
  }
  return lines.join('\n');
}

async function inspectGit(cwd, { file = '', staged = false, untracked = false, includePushTarget = false, summary = false, changesOnly = false } = {}) {
  if (!cwd || !fs.existsSync(cwd)) return { ok: false, error: '작업 폴더를 찾을 수 없습니다.' };
  if (!require('./non-git-turn-snapshot').isGitWorkspace(cwd))
    return { ok: false, notRepo: true, error: 'Git 저장소가 아닙니다.' };
  function readStatus(dir) {
    return Promise.all([
      runGit(dir, ['status', '--porcelain=v1', '-b', '-z', '--untracked-files=normal']),
      summary || changesOnly ? '' : runGit(dir, ['worktree', 'list', '--porcelain']).catch(() => ''),
      includePushTarget ? runGit(dir, ['for-each-ref','--points-at=HEAD','--format=%(if)%(HEAD)%(then)%(push:short)%(end)','refs/heads']).catch(()=>'') : '',
      includePushTarget ? runGit(dir, ['config','--get','remote.origin.url'])
        .then(raw => {
          const { lab, base } = require('./forge').forge(raw.trim());
          return { lab, base };
        }).catch(() => null) : null,
      summary || changesOnly ? '' : runGit(dir, ['log', '--format=%H%x1f%h%x1f%P%x1f%D%x1f%an%x1f%at%x1f%s', '-n', '20']).catch(() => ''),
    ]);
  }

  const args = ['rev-parse','--show-toplevel'];
  if (changesOnly && !summary) args.push('--revs-only','HEAD');
  // Porcelain v1 reports root-relative paths even from a nested session directory.
  const [root, status] = await Promise.all([
    runGit(cwd,args).catch(()=>null),
    !file && (changesOnly || summary) ? readStatus(cwd).catch(error=>({error})) : null,
  ]);
  if (!root) return { ok: false, notRepo: true, error: 'Git 저장소가 아닙니다.' };
  if (status?.error) throw status.error;
  const [topLevel,head] = root.trimEnd().split(/\r?\n/);

  if (file) {
    const cleanRel = String(file).replace(/^["']|["']$/g, '');
    if (untracked) {
      const full = path.resolve(topLevel, cleanRel);
      if (!full.startsWith(path.resolve(topLevel))) return { ok: false, error: '잘못된 파일 경로입니다.' };
      try {
        const txt = fs.readFileSync(full, 'utf8').slice(0, 24_000);
        const diff = txt.split(/\r?\n/).map((l) => `+${l}`).join('\n');
        return { ok: true, file: cleanRel, staged: false, untracked: true, diff };
      } catch (e) {
        return { ok: false, error: e.message };
      }
    }
    const args = ['--literal-pathspecs', 'diff', '--no-ext-diff', '--no-textconv', '--no-color', '--no-renames', '--default-prefix', '--unified=3', ...(staged ? ['--cached'] : []), '--', cleanRel];
    const diff = await runGit(topLevel, args).catch((e) => `Diff error: ${e.message}`);
    const version = require('node:crypto').createHash('sha256').update(diff).digest('hex');
    return { ok: true, file: cleanRel, staged: Boolean(staged), version, diff: diff || '(변경 내용 없음)' };
  }

  const [statusRaw, worktreeRaw, pushRaw, origin, logRaw] = status || await readStatus(topLevel);

  let branch = '', upstream = '', ahead = 0, behind = 0;
  const stagedFiles = [], unstagedFiles = [], untrackedFiles = [];

  const records = statusRaw.split('\0');
  for (let i=0; i<records.length; i++) {
    const line = records[i];
    if (!line) continue;
    if (line.startsWith('## ')) {
      const hdr = line.slice(3);
      const [brPart, trackPart] = hdr.split('...');
      branch = brPart || '';
      if (trackPart) {
        upstream = trackPart.split(' ')[0] || '';
        const ah = /ahead (\d+)/.exec(trackPart);
        const bh = /behind (\d+)/.exec(trackPart);
        if (ah) ahead = Number(ah[1]);
        if (bh) behind = Number(bh[1]);
      }
      continue;
    }
    const x = line[0], y = line[1], p = line.slice(3);
    if (/[RC]/.test(x+y)) i++; // -z emits destination, then original name.
    if (x === '?' && y === '?') {
      untrackedFiles.push({ status: '?', path: p });
      continue;
    }
    if (x !== ' ') stagedFiles.push({ status: x, path: p });
    if (y !== ' ') unstagedFiles.push({ status: y, path: p });
  }

  const worktrees = [];
  let curWt = null;
  for (const line of worktreeRaw.split(/\r?\n/)) {
    if (!line.trim()) {
      if (curWt) { worktrees.push(curWt); curWt = null; }
      continue;
    }
    if (line.startsWith('worktree ')) curWt = { path: line.slice(9).trim(), branch: '', head: '' };
    else if (curWt && line.startsWith('HEAD ')) curWt.head = line.slice(5).trim().slice(0, 7);
    else if (curWt && line.startsWith('branch ')) curWt.branch = line.slice(7).trim().replace(/^refs\/heads\//, '');
  }
  if (curWt) worktrees.push(curWt);

  const commits = head ? [{hash:head,short:head.slice(0,7)}] : [];
  for (const line of logRaw.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [hash, short, parents, refsRaw, author, ts, subject] = line.split('\x1f');
    commits.push({
      hash,
      short,
      parents: parents ? parents.split(' ').filter(Boolean) : [],
      refs: refsRaw ? refsRaw.split(',').map((r) => r.trim()).filter(Boolean) : [],
      author,
      ts: Number(ts) * 1000 || 0,
      subject,
    });
  }

  return {
    ok: true,
    root: topLevel,
    branch,
    upstream,
    ...(includePushTarget ? { origin, pushTarget: upstream ? pushRaw.trim() : '' } : {}),
    ahead,
    behind,
    worktrees,
    staged: stagedFiles,
    unstaged: unstagedFiles,
    untracked: untrackedFiles,
    commits,
    mermaid: buildMermaidGitGraph(commits),
  };
}

module.exports = { inspectGit };
