'use strict';
const { dependencies } = require('./project-dependencies');

const locked = t => t.stage === 'merge' || t.reviewStatus === 'reviewing' || t.reviewStatus?.startsWith('merge-');
const instruction = t => [t.title, t.detail, t.checks, t.writePaths];
const assignment = (t, index) => [
  t.kind, t.role || '', t.version || '', t.parentId || '', t.after, dependencies(t, index),
];

function children(index) {
  const byParent = new Map();
  for (const t of index.values()) {
    if (!t.parentId || t.autoExclude) continue;
    if (!byParent.has(t.parentId)) byParent.set(t.parentId, []);
    byParent.get(t.parentId).push(t.id);
  }
  return byParent;
}

// A review covers the selected card plus the completed inputs it consumed.
// Independent completion events and unrelated board edits must remain possible.
function assertUnchanged(previous, tasks) {
  const pending = [...previous.values()].filter(locked);
  if (!pending.length) return;
  const current = new Map(tasks.map(t => [t.id, t]));
  const before = children(previous), after = children(current);
  const evidence = (index, ids) => JSON.stringify(ids.map(id => {
    const t = index.get(id);
    return t && [instruction(t), assignment(t, index), t.stage, t.lastRun?.startedAt, t.lastOutput || '', t.reviewNote || ''];
  }));
  for (const prior of pending) {
    const task = current.get(prior.id);
    if (!task) continue;
    if (JSON.stringify(instruction(prior)) !== JSON.stringify(instruction(task))) {
      throw new Error('검토와 병합 중에는 작업 지시와 세부 검증 항목을 변경할 수 없습니다.');
    }
    if (JSON.stringify(assignment(prior, previous)) !== JSON.stringify(assignment(task, current))) {
      throw new Error('검토와 병합 중에는 작업 종류·역할·버전·상위 작업·선행 작업을 변경할 수 없습니다.');
    }
    const childIds = before.get(task.id) || [];
    const inputs = [...new Set([...dependencies(prior, previous), ...childIds])].filter(id => previous.get(id)?.stage === 'done');
    if (JSON.stringify(childIds.sort()) !== JSON.stringify((after.get(task.id) || []).sort())
      || evidence(previous, inputs) !== evidence(current, inputs)) {
      throw new Error('검토와 병합 중에는 선행 작업 결과와 하위 작업 구성을 변경할 수 없습니다.');
    }
  }
}

module.exports = { assertUnchanged };
