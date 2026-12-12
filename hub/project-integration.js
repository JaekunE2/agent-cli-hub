'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { branchHead } = require('./project-git-meta');

const names = (result) => result.stdout.split('\0').filter(Boolean);
const digest = (value) => createHash('sha256').update(value).digest('hex');

async function integrateBatch({ cwd, entries, git, resolve, check, progress, current, runId, target, saveTarget, conflict, saveConflict, preview }) {
  const call = async (dir, args, raw = false) => {
    const r = await git(dir, args, 30_000);
    if (!r.ok) throw new Error((r.stderr || r.stdout || args.join(' ')).trim().slice(-1300));
    return raw ? r.stdout : r.stdout.trim();
  };
  const { commit: headAtStart, ref: refAtStart, prefix } = await branchHead(git, cwd);
  const base = target?.base || headAtStart;
  const ref = target?.ref || refAtStart;
  const branchChanged = '대상 브랜치가 변경되었습니다.';
  if (ref !== refAtStart) return { error: `${branchChanged} (${ref} → ${refAtStart})` };
  const ancestor = async (dir, commit, tip = 'HEAD') => (await git(dir, ['merge-base', '--is-ancestor', commit, tip])).ok;
  const cleanHead = async (dir, expected) => {
    const [tip, dirty] = await Promise.all([
      call(dir, ['rev-parse', 'HEAD']), call(dir, ['status', '--porcelain', '-uno']),
    ]);
    if (expected && (dirty || tip !== expected)) throw new Error('통합 테스트 중 작업 폴더가 변경되었습니다.');
    if (dirty) throw new Error('통합 작업 폴더에 커밋되지 않은 변경이 있습니다.');
    return tip;
  };
  const key = digest(JSON.stringify([runId, ref, base, entries.map(({ commit }) => commit)])).slice(0, 20);
  const root = path.join(cwd, '.hub-worktrees');
  const worktree = path.join(root, `integrate-${key}`);
  if (!require('./project-worktree').localFolder(cwd, worktree)) return { error: '통합 작업 폴더를 확인할 수 없습니다.' };
  // Fast-forward the isolated checkout to the first reviewed parent. Two
  // independent cards then require just an ordinary two-head merge.
  const first = entries[0].commit;
  const start = !conflict && (entries.length === 1 || preview?.base === base) && first !== base
    ? git(cwd, ['merge-base', '--is-ancestor', base, first]) : null;
  let repairable = false;
  const cleanup = async () => {
    if (!fs.existsSync(worktree)) return;
    const removed = await git(cwd, ['worktree', 'remove', worktree], 15_000);
    if (!removed.ok) console.error('[project-integration-cleanup]', worktree, removed.stderr || removed.stdout);
  };
  try {
    if ((await Promise.all(entries.map(({ commit }) => ancestor(cwd, commit)))).every(Boolean)) {
      if (await call(cwd, ['status', '--porcelain', '-uno'])) throw new Error('이미 반영된 커밋을 검증하려면 작업 폴더에 커밋되지 않은 변경이 없어야 합니다.');
      await check(cwd);
      const saved = await branchHead(git, cwd);
      if (saved.commit !== headAtStart || saved.ref !== ref ||
          await call(cwd, ['status', '--porcelain', '-uno'])) throw new Error('통합 테스트 중 대상 브랜치 또는 작업 폴더가 변경되었습니다.');
      if (target?.base) await cleanup();
      return { ok: true, tip: headAtStart, ref };
    }
    const seed = (await start)?.ok ? first : base;
    const direct = entries.length === 1 && seed === first;
    if (!target?.base) saveTarget({ base, ref });
    if (!fs.existsSync(worktree)) {
      fs.mkdirSync(root, { recursive: true });
      await call(cwd, ['worktree', 'add', '--detach', worktree, seed]);
    } else {
      const registered = names(await git(cwd, ['worktree', 'list', '--porcelain', '-z']));
      const valid = registered.some((line) => line.startsWith('worktree ') && path.relative(worktree, line.slice(9)) === '');
      if (!valid || (await git(worktree, ['symbolic-ref', '-q', 'HEAD'])).ok || !await ancestor(worktree, base)) {
        throw new Error('통합 작업 폴더를 확인할 수 없습니다.');
      }
    }
    const combined = !conflict && await require('./project-batch-merge').mergeTogether({
      git, call, worktree, entries, base, preview, current, seed,
    });
    for (const entry of combined || direct ? [] : entries) {
      if (!current()) return { skipped: true };
      if (await ancestor(worktree, entry.commit)) continue;
      progress('통합 진행 중', worktree);
      const head = await call(worktree, ['rev-parse', 'HEAD']);
      const active = await git(worktree, ['rev-parse', '-q', '--verify', 'MERGE_HEAD']);
      if (active.ok && active.stdout.trim() !== entry.commit) throw new Error('통합 작업 폴더의 병합 대상이 변경되었습니다.');
      if (!active.ok) {
        const merged = await git(worktree, ['merge', '--no-ff', '--no-commit', entry.commit], 30_000);
        if (!merged.ok && !(await git(worktree, ['rev-parse', '-q', '--verify', 'MERGE_HEAD'])).ok) {
          throw new Error(merged.stderr.trim() || merged.stdout.trim() || 'Git merge failed');
        }
      }
      const previous = conflict?.entryId === entry.id ? conflict : null;
      const conflicts = previous?.files || (await call(worktree, ['diff', '--name-only', '--diff-filter=U', '-z'], true)).split('\0').filter(Boolean);
      if (!conflicts.length && active.ok && !(await git(worktree, ['diff', '--cached', '--check', 'HEAD'])).ok) {
        // A prior attempt may have staged incomplete resolutions. Git retains their original conflict entries.
        const stagedConflicts = await git(worktree, ['ls-files', '--resolve-undo', '-z']);
        conflicts.push(...new Set(names(stagedConflicts).map((line) => line.slice(line.indexOf('\t') + 1))));
      }
      if (conflicts.length) {
        const index = async () => digest((await call(worktree, ['ls-files', '-s', '-z'], true)).split('\0')
          .filter((line) => !conflicts.includes(line.slice(line.indexOf('\t') + 1))).join('\0'));
        const untracked = async () => digest(await call(worktree, ['ls-files', '--others', '--exclude-standard', '-z'], true));
        const state = previous || { entryId: entry.id, files: conflicts, head, index: await index(), untracked: await untracked() };
        if (!previous) saveConflict(state);
        progress('통합 충돌 해결 중', worktree);
        repairable = true;
        await resolve(worktree, entry, conflicts);
        repairable = false;
        if (await call(worktree, ['rev-parse', 'HEAD']) !== state.head || await call(worktree, ['rev-parse', 'MERGE_HEAD']) !== entry.commit) {
          throw new Error('통합 작업 폴더의 병합 대상이 변경되었습니다.');
        }
        const extra = names(await git(worktree, ['diff', '--name-only', '-z'])).filter((name) => !conflicts.includes(name));
        if (extra.length || await index() !== state.index || await untracked() !== state.untracked) {
          throw new Error('충돌 파일 외에 수정된 파일이 있습니다.');
        }
        await call(worktree, ['--literal-pathspecs', 'add', '--', ...conflicts]);
      }
      await call(worktree, ['diff', '--cached', '--check', 'HEAD']);
      await call(worktree, ['commit', '-m', `hub: integrate ${entry.id.slice(0, 8)}`]);
    }
    const tip = await cleanHead(worktree);
    const [tree, included] = await Promise.all([
      preview?.base === base && call(worktree, ['rev-parse', tip + '^{tree}']),
      Promise.all(entries.map(({ commit }) => ancestor(worktree, commit, tip))),
    ]);
    if (preview?.base === base && tree !== preview.tree) {
      throw new Error('통합 파일이 사전 확인 결과와 일치하지 않습니다.');
    }
    if (direct) {
      if (tip !== first) throw new Error('직접 반영할 작업 커밋이 변경되었습니다.');
      await call(worktree, ['diff', '--check', base, tip]);
    }
    if (!included.every(Boolean)) {
      throw new Error('통합 결과에 검토한 작업 커밋이 누락되었습니다.');
    }
    progress('통합 테스트 중', worktree);
    repairable = true;
    await check(path.join(worktree, prefix));
    repairable = false;
    await cleanHead(worktree, tip);
    if (!current()) return { skipped: true };
    const [before, activeMerge] = await Promise.all([
      branchHead(git, cwd), git(cwd, ['rev-parse', '-q', '--verify', 'MERGE_HEAD']),
    ]);
    if (before.ref !== ref) throw new Error(branchChanged);
    if (before.commit !== base) {
      await cleanup();
      return { pending: true, worktree };
    }
    if (activeMerge.ok)
      throw new Error('대상 브랜치에 진행 중인 Git 병합이 있습니다.');
    if (!current()) return { skipped: true };
    progress('대상 브랜치 반영 중', worktree);
    const publish = await git(cwd, ['merge', '--ff-only', '--no-autostash', '--no-overwrite-ignore', tip], 30_000);
    if (!publish.ok) throw new Error(`대상 브랜치 반영 실패: ${(publish.stderr || publish.stdout).trim().slice(-1300)}`);
    const after = await branchHead(git, cwd);
    if (after.commit !== tip || after.ref !== ref) {
      return { pending: true, worktree };
    }
    await cleanup();
    return { ok: true, tip, ref, direct, combined };
  } catch (error) { return { error: error.message, code: error.code, worktree, repairable }; }
}

module.exports = { integrateBatch };
