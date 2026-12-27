'use strict';

const { fingerprints, checkInputs } = require('./project-check-evidence');
const { reviewChecks, limited } = require('./project-check-review');

async function reviewGate({ hub, project, task, run, git, cwd, update, inspect, shared, test, force, earlyProofs }) {
  const state = run.verification;
  const inputs = () => fingerprints(hub, project, task, run.target, cwd, git);
  const assertInputs = values => {
    if (JSON.stringify(state.inputs) !== JSON.stringify(values)) {
      throw Object.assign(new Error('검토 중 대상 파일 또는 검증 조건이 변경되었습니다. 다시 검토하세요.'), {
        code: 'REVIEW_WORKSPACE_CHANGED', reviewCompleted: true,
      });
    }
  };
  let fresh;
  if (state?.adaptive) {
    const values = await inputs();
    if (state.inputs) assertInputs(values);
    else fresh = values;
  }

  const gate = shared.test = require('./project-test-times').measure(run, timing => {
    if (!timing) update('사전 테스트 및 변경 내역 확인 중…', true);
    else update(timing.ran ? timing.ok ? '사전 테스트 통과' : '사전 테스트 실패' : '검토 준비 완료');
  }, () => {
    if (hub.preReviewChecks) return hub.preReviewChecks(cwd);
    return hub.reviewTask ? { ran: false } : test(cwd);
  });
  // A file-only review can outlive an early test error. Observe rejection
  // immediately and propagate it below after the last reader has finished.
  gate.catch(() => {});
  let verdict;
  try {
    if (fresh) {
      state.inputs = fresh;
      const early = (task.earlyReview || []).filter(g => g.ok && g.finishedAt).flatMap(g => g.items);
      checkInputs(state.items, fresh, force ? [] : [...early, ...(task.checkProof || [])]);
    }
    if (state) {
      const pending = !force && task.earlyReview?.filter(g => !g.finishedAt).flatMap(g => g.items);
      const join = pending?.length && earlyProofs ? async batch => {
        if (!batch.some(row => pending.some(item => item.id === row.id && row.fingerprint === item.fingerprint))) return;
        checkInputs(batch, state.inputs, await earlyProofs(batch));
      } : null;
      verdict = await reviewChecks(project, state, inspect, update, gate, join);
    }
    else {
      await gate;
      verdict = await limited(project, inspect);
    }
  } finally {
    // Never let a repair write into the workspace before all readers and tests exit.
    await gate;
  }
  if (state?.inputs && Object.keys(state.inputs).length) assertInputs(await inputs());
  const result = await gate;
  if (result.ran && !result.ok && verdict?.verdict === 'APPROVE') {
    throw Object.assign(new Error('사전 테스트 실패 · ' + result.command + ' (exit ' + result.exitCode + '). 테스트 결과를 확인하고 다시 검토하세요.'),
      { code: 'REVIEW_TEST_FAILED', reviewCompleted: true });
  }
  return verdict;
}

module.exports = { reviewGate };
