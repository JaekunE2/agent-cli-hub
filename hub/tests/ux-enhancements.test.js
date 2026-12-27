'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { classifyStallReason } = require('../stall-reason');

test('classifyStallReason distinguishes approval hints, selection, auth, hooks, rate limit, context full, abort, and test failure', () => {
  assert.equal(classifyStallReason({ exited: 0, responseKind: 'approval' }, 'Allow npm install'), null);
  assert.equal(classifyStallReason({ exited: null, status: 'busy' }, 'running tests...'), null);

  const app = classifyStallReason({ exited: null, status: 'idle', responseKind: 'approval' }, 'Allow command `npm install`?');
  assert.equal(app.code, 'approval');
  assert.ok(app.label.startsWith('승인 필요'));
  assert.ok(app.label.includes('npm install'));

  assert.equal(classifyStallReason({ exited: null, status: 'idle', responseKind: 'selection' }, '').code, 'selection');
  assert.equal(classifyStallReason({ exited: null, status: 'idle', startupBlock: 'login' }, '').code, 'auth');
  assert.equal(classifyStallReason({ exited: null, status: 'idle', startupBlock: 'hooks-menu' }, '').code, 'hooks');
  assert.equal(classifyStallReason({ exited: null, status: 'idle' }, 'Error: HTTP 429 rate limit exceeded').code, 'rate_limit');
  assert.equal(classifyStallReason({ exited: null, status: 'idle' }, '92% context used').code, 'context_full');
  assert.equal(classifyStallReason({ exited: null, status: 'idle', turnAborted: true }, '').code, 'aborted');
  assert.equal(classifyStallReason({ exited: null, status: 'idle', lastInputAt: 100, unreadDone: true }, 'FAIL tests/foo.test.js').code, 'test_fail');
  assert.equal(classifyStallReason({ exited: null, status: 'idle', needsInput: true }, 'Ready').code, 'input');
  assert.equal(classifyStallReason({ exited: null, status: 'idle' }, 'All done!'), null);
});

test('interactive-ux extractPlanSteps, buildPlanChecklistHTML, and buildTurnFooterHTML work safely', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'interactive-ux.js'), 'utf8');
  const sandbox = {
    hubRelayPrefix: '',
    window: { addEventListener: () => {}, matchMedia: () => ({ matches: false, addEventListener: () => {} }) },
    document: { addEventListener: () => {}, querySelector: () => null, querySelectorAll: () => [], body: { appendChild: () => {} }, readyState: 'loading' },
    localStorage: { getItem: () => null, setItem: () => {} },
    MutationObserver: class { observe() {} disconnect() {} },
    setTimeout, clearTimeout, setInterval, clearInterval,
    console,
    Date,
    esc: (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])),
  };
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);
  const UX = sandbox.window.HUB_UX;

  // Non-plan prose returns empty
  assert.deepEqual([...UX.extractPlanSteps('Just a normal answer without any plan or list.')], []);

  // Checkbox list extracts cleanly even inside XSS payload
  const cbHtml = UX.buildPlanChecklistHTML('- [ ] First <script>x</script>\n- [ ] Second step\n- [ ] Third step', 5);
  assert.ok(cbHtml.includes('계획 체크리스트 (3단계)'));
  assert.ok(!cbHtml.includes('<script>x</script>'));
  assert.ok(cbHtml.includes('data-plan-run="5"'));

  // Numbered list with plan cue extracts cleanly
  const steps = UX.extractPlanSteps('진행 계획입니다:\n1. 모듈 분리\n2. 테스트 작성\n3. 배포 검증');
  assert.deepEqual([...steps], ['모듈 분리', '테스트 작성', '배포 검증']);

  // Turn footer proof pills
  const footPass = UX.buildTurnFooterHTML({ elapsedMs: 5200, toolCount: 3, hasEdits: true, gi: 9, editedFiles: ['a.js', 'b.js'], testStatus: 'pass' });
  assert.ok(!footPass.includes('파일 2개 수정'));
  assert.ok(footPass.includes('테스트 통과'));
  assert.ok(!footPass.includes('data-turn-open-diff'));

  const footFail = UX.buildTurnFooterHTML({ elapsedMs: 2000, toolCount: 1, hasEdits: false, gi: 10, testStatus: 'fail' });
  assert.ok(footFail.includes('테스트 실패'));
});
