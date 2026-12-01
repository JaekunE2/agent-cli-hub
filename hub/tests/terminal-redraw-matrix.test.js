'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { waitForTerminalInput, dispatchTerminalPrompt } = require('../term-manager');
const { composerText, isPlaceholder } = require('../prompt-submission');

const profiles = [
  ['narrow viewer', 45, 30, {}], ['wide viewer', 245, 55, {}],
  ['headless narrow', 55, 32, null], ['headless wide', 245, 32, null],
  ['hidden browser tab', 65, 38, { hiddenTermViewer: true }],
  ['read-only preview', 95, 29, { readOnlyTermViewer: true }],
  ['HTTP fallback viewer', 75, 30, 'http'], ['one-row viewport', 36, 1, {}],
  ['permission prompt', 81, 26, {}, 'Allow Codex to run this command?'],
  ['wrapped hook menu', 55, 25, {}, 'Hooks need review\n› Review hooks\nContinue without trusting'],
  ['login prompt', 65, 30, null, 'Sign in with ChatGPT'],
  ['shared daemon restart menu', 50, 34, {}, '1. Run without daemon this time\n2. Restart with these settings\n› 3. Cancel'],
  ['resize by viewer while redrawing', 113, 40, {}, 'resize'],
  ['user starts typing during readiness wait', 70, 31, {}, 'input'],
  ['terminal exits during readiness wait', 100, 32, {}, 'exit'],
  ['input never returns', 200, 40, null, 'missing'],
];

for (const cli of ['codex', 'claude', 'agy']) {
  for (const [name, cols, rows, viewer, scenario] of profiles) {
    test(`${cli}: ${name}, three independent input recovery runs`, async context => {
      let now = 30_000;
      context.mock.method(Date, 'now', () => now);
      for (let round = 0; round < 3; round++, now += 15000) {
        const term = { id: '1', cols, rows, exited: null, clients: new Set(viewer && viewer !== 'http' ? [viewer] : []) };
        if (viewer === 'http') term.lastHttpViewerAt = now;
        const sizes = [];
        const interactive = scenario?.includes(' ');
        const hidden = !viewer || viewer.hiddenTermViewer || viewer.readOnlyTermViewer;
        const widens = !interactive && cli === 'codex' && hidden && cols < 200;
        const ready = () => scenario !== 'missing' && sizes.length >= (widens || scenario === 'resize' ? 1 : 2);
        const hub = {
          terms: new Map([[term.id, term]]), agentOf: () => cli,
          readTerm: () => interactive ? scenario.split('\n') : [ready() ? '› Ask anything' : 'Redraw pending'],
          inputReady: ready,
          waitFor: async check => {
            for (let i = 0; i < 4; i++, now += 1300) {
              if (viewer === 'http') term.lastHttpViewerAt = now;
              if (i === 1 && scenario === 'input') term._interactiveInputSeq = 1;
              if (i === 1 && scenario === 'exit') term.exited = 0;
              if (await check()) return true;
            }
            return false;
          },
          sleep: async () => {
            if (scenario === 'resize') Object.assign(term, { cols: cols + 11, rows: rows + 5, lastResizeAt: now + 1 });
            now += 250;
          },
          resizeTerm: (term, c, r) => {
            Object.assign(term, { cols: c, rows: r, lastResizeAt: now });
            sizes.push([c, r]);
          },
          ptyPost: () => assert.fail('Readiness recovery must not type'),
        };
        if (interactive) {
          await assert.rejects(waitForTerminalInput(hub, term), /확인|로그인/);
          assert.deepEqual(sizes, []);
        } else if (scenario === 'input' || scenario === 'exit') {
          await assert.rejects(waitForTerminalInput(hub, term), /입력/);
          assert.deepEqual(sizes, []);
        } else if (scenario === 'missing') {
          await assert.rejects(waitForTerminalInput(hub, term), /준비/);
          assert.deepEqual(sizes, [[cols, rows - 1], [cols, rows]]);
        } else {
          await waitForTerminalInput(hub, term);
          const expected = widens ? [[200, rows]] : [[cols, rows === 1 ? 2 : rows - 1]];
          if (!widens && scenario !== 'resize') expected.push([cols, rows]);
          assert.deepEqual(sizes, expected);
          if (scenario === 'resize') assert.equal(term.cols, cols + 11);
        }
      }
    });
  }
}

test('Antigravity clipped mode hints are empty inputs while actual drafts remain distinct', () => {
  for (const value of ['Plan mode: research & plan only (shift+tab to cycle)', 'Plan mode: research & plan only (shift+tab t...',
    'Auto mode: edits & safe commands auto-approved (shift+tab to cycle)', 'Auto mode: edits & safe commands…']) {
    assert.equal(isPlaceholder(composerText(`> ${value}\n─────────────────\n? for shortcuts`)), true);
  }
  assert.equal(isPlaceholder('Plan mode: explain these changes...'), false);
});

test('a fast Claude reply is recognized after an older completion row', async () => {
  const term = { id: '1', exited: null };
  const writes = [];
  const old = '✻ Churned for 1s · done 3:32 PM';
  let frame = `${old}\n❯`;
  const hub = {
    terms: new Map([[term.id, term]]), agentOf: () => 'claude', readTerm: () => [frame],
    claudeStatus: () => 'idle', waitFor: async check => check(), sleep: async () => {},
    ptyPost: async (_id, _route, { data }) => {
      writes.push(data);
      frame = data === '\r' ? `${old}\n✻ Churned for 1s · done 3:33 PM\n❯` : `${old}\n❯ ${data}`;
      return { ok: true };
    },
  };
  await dispatchTerminalPrompt(hub, term, 'Quick reply', { cli: 'claude', repeatSubmit: false });
  assert.deepEqual(writes, ['Quick reply', '\r']);
});
