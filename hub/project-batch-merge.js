'use strict';
const { overlap } = require('./project-ownership');

// Only sibling commits created from this exact base, with declared disjoint
// write sets and the same cumulative preview, can share one merge commit.
function combined(tasks, plan) {
  if (!plan.tree || tasks.length < 2 || tasks.length !== plan.clean.length) return;
  const reserved = [];
  for (const t of tasks) {
    if (!t.writePaths?.length || t.startBase?.commit !== plan.base || overlap(t.writePaths, reserved)) return;
    reserved.push(...t.writePaths);
  }
  return { base: plan.base, tree: plan.tree };
}

async function mergeTogether({ git, call, worktree, entries, base, preview, current, seed = base }) {
  if (preview?.base !== base || !current()) return false;
  const head = () => call(worktree, ['rev-parse', 'HEAD']);
  const staged = () => call(worktree, ['write-tree']);
  const match = async () => {
    if (await staged() !== preview.tree) throw new Error('통합 파일이 사전 확인 결과와 일치하지 않습니다.');
  };
  const merging = async () => (await git(worktree, ['rev-parse', '-q', '--verify', 'MERGE_HEAD'])).ok;
  const [initial, inProgress, dirty] = await Promise.all([head(), merging(), call(worktree, ['status', '--porcelain'])]);
  if (initial !== base && initial !== seed) {
    // Reattach a previously committed batch without making a second commit.
    const tree = await call(worktree, ['rev-parse', 'HEAD^{tree}']);
    if (tree === preview.tree) return true;
    return false;
  }
  if (!inProgress) {
    if (dirty) return false;
    const remaining = initial === base ? entries : entries.slice(1);
    const merged = await git(worktree, ['merge', '--no-ff', '--no-commit', '--no-edit', ...remaining.map(e => e.commit)], 30000);
    if (!merged.ok) {
      if (!await merging() && await head() === initial && !await call(worktree, ['status', '--porcelain'])) return false;
      throw new Error(merged.stderr || merged.stdout || 'Git merge failed');
    }
  }
  await match();
  await call(worktree, ['diff', '--cached', '--check', base]);
  if (!current()) throw new Error('통합 대기열의 작업이 변경되었습니다.');
  await call(worktree, ['commit', '-m', 'hub: integrate ' + entries.map(e => e.id.slice(0, 8)).join(', ')]);
  await match();
  return true;
}

module.exports = { combined, mergeTogether };
