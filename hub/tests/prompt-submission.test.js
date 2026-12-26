const test = require('node:test');
const assert = require('node:assert/strict');
const { createSessionRoutes } = require('../routes-sessions');
const { dispatchTerminalPrompt } = require('../term-manager');
const { PTY_KEYS } = require('../immediate-send');
const { prepareAgyPrompt, prepareProjectPrompt } = require('../project-prompt');
const { codexGoalContext } = require('../codex-goal');
const { writeInteractiveTerm } = require('../interactive-term-input');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const message = 'Build and test this change.';
const ready = ['› Ask Codex to do anything'];
const draft = [`› ${message}`];
const running = ['Esc to interrupt', ...ready];
const hook = ['SessionStart hooks', 'space/enter toggle · esc back'];
const unknown = ['Do you want to use this API key?', '  Yes', '❯ No (recommended)', 'Enter to confirm · Esc to cancel'];

test('short Windows Codex correction instructions preserve dashes in a UTF-8 file and submit Enter', {
  skip: process.platform !== 'win32',
}, async t => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-codex-correction-'));
  t.after(() => fs.rmSync(baseDir, { recursive: true, force: true }));
  const text = '[자동 검토 반려 · 재시도 1/2]\nBlocker — 번역을 수정하세요.\nWarning — 재검증하세요.';
  const prompt = prepareProjectPrompt(baseDir, text, 'codex.exe');
  assert.notEqual(prompt, text);
  const file = prompt.match(/"([^"]+)"/)[1];
  assert.equal(fs.readFileSync(file, 'utf8'), text);
  assert.equal(prepareProjectPrompt(baseDir, '일반 입력 test: OK', 'codex.exe'), '일반 입력 test: OK');
  const frames = [ready, [`› ${prompt}`], running];
  assert.deepEqual(await replay('automatic', frames, { cli: 'codex', text: prompt, baseDir }),
    { ok: true, writes: [prompt, PTY_KEYS.enter] });
});

test('Codex confirms follow-ups queued after the next tool call during compaction', async () => {
  for (const heading of ['Messages to be submitted after next tool call (press esc to interrupt and send immediately)',
    'Messages to be submitted at end of turn', 'Queued follow-up inputs']) {
    const queued = [running[0], 'Compacting context', '• ' + heading, '  ↳ Build and test', '    this change.', ...ready];
    const frames = [running, [running[0], ...draft], queued];
    for (const target of ['term', 'console']) {
      assert.deepEqual(await replay(target, frames), { ok: true, writes: [message, PTY_KEYS.enter] }, target + heading);
    }
  }
  const added = require('../codex-queued-prompt');
  const queue = 'Messages to be submitted after next tool call\n ↳ ' + message + '\n' + ready[0];
  assert.equal(added(queue, queue, message), false);
  assert.equal(added(queue, '', 'unrelated message'), false);
});

async function replay(target, frames, { resend = false, cli = 'codex', text = message, immediate = false,
  resendFrames, beforeReady = [], baseDir, recordedOnEnter, clearDraft = false } = {}) {
  const writes = [];
  const msgs = [];
  const term = { id: '1', exited: null, meta: { projectTask: {} } };
  let offset = 0;
  const read = () => beforeReady.shift() || frames[Math.min(writes.length - offset, frames.length - 1)];
  const write = (data) => {
    writes.push(data.replace(/^\x1b\[200~|\x1b\[201~$/g, ''));
    if (data === PTY_KEYS.enter && recordedOnEnter) msgs.push({ role: 'user', text: recordedOnEnter, ts: new Date().toISOString() });
    return { ok: true };
  };
  term.proc = { write };
  const status = () => read().includes(running[0]) ? 'busy' : 'idle';
  const hub = {
    baseDir,
    ...(recordedOnEnter && { index: { get: () => ({ msgs }) }, termSessionId: () => 'goal-fixture' }),
    PTY_KEYS, terms: new Map([[term.id, term]]), agentOf: () => cli, isCodexTerm: () => cli === 'codex',
    readTerm: read, touchUserInput() {}, codexStatus: status, claudeStatus: status, agyStatus: status,
    waitFor: async (check) => check(), sleep: async () => {}, consoleSubmitDelay: () => 0, consoleInputAt: new Map(),
    ptyPost: async (_id, _op, { data }) => write(data),
    helperCall: async ({ op, keys, text }) => op === 'read' ? { ok: true, lines: read(), title: cli }
      : write(keys.length ? PTY_KEYS[keys[0]] : text),
  };
  let ok;
  if (target === 'automatic') {
    try { ok = await dispatchTerminalPrompt(hub, term, text); }
    catch { ok = false; }
  } else {
    const { handleSessionRoutes } = createSessionRoutes(hub);
    const send = (sendNow) => handleSessionRoutes(`/api/${target}/send`, null, { method: 'POST' }, null,
      async () => ({ id: term.id, pid: 1, text, submit: true, immediate: sendNow, resendIfMissing: resend, clearDraft }),
      (_res, _status, payload) => { ok = payload.ok; }, () => true);
    await send(immediate && !resendFrames);
    if (resend) {
      if (resendFrames) { frames = resendFrames; offset = writes.length; }
      await send(immediate);
    }
  }
  return { ok, writes };
}

test('Codex converts a single pasted image path into a fresh attachment badge', async () => {
  const badge = ['› [Image #1]', '', '  GPT-6.3-Astra high · D:\\demo'];
  for (const text of ['D:\\개인\\uploads\\20261224\\145531_image.png', '"/tmp/my image.jpg"']) {
    for (const immediate of [false, true]) {
      assert.deepEqual(await replay('term', [ready, badge, running], { text, immediate }),
        { ok: true, writes: [text, PTY_KEYS.enter] });
    }
    const queued = [running[0], 'Queued follow-up inputs', '  • [Image #1]', ...ready];
    assert.deepEqual(await replay('term', [running, [running[0], ...badge], queued], { text, immediate: true }),
      { ok: true, writes: [text, PTY_KEYS.enter] });
    assert.deepEqual(await replay('term', [badge], { text, resend: true, immediate: true }),
      { ok: false, writes: [] });
  }
});

test('Codex does not repeat Enter or accept a queue entry already present before submission', async () => {
  const text = '/tmp/example.png';
  const badge = ['› [Image #1]'];
  assert.deepEqual(await replay('automatic', [ready, badge, badge], { text }),
    { ok: false, writes: [text, PTY_KEYS.enter] });
  const previous = [running[0], 'Queued follow-up inputs', '  • [Image #1]'];
  assert.deepEqual(await replay('term', [[...previous, ...ready], [...previous, ...badge], [...previous, ...ready]], { text }),
    { ok: false, writes: [text, PTY_KEYS.enter] });
});

test('an image badge cannot acknowledge other text, another CLI or multiple attachments', async () => {
  for (const [text, badge, cli] of [
    ['/tmp/a.png explain', '[Image #1]'], ['/tmp/a.png /tmp/b.png', '[Image #1]'],
    ['/tmp/a.png', '[Image #1] extra'], ['/tmp/a.png', '[Image #2]'],
    ['/tmp/a.png', '[Image #1]', 'claude'], ['/tmp/a.txt', '[Image #1]'],
  ]) {
    const result = await replay('term', [ready, ['› ' + badge], running], { text, cli });
    assert.deepEqual(result, { ok: false, writes: [text] });
  }
});

test('Codex confirms a busy /goal from its recorded objective without sending a second Enter', async () => {
  const value = '검토 내용을 "다섯 번" 확인하고 C:\\fixture 결과를 요약합니다.';
  const text = '/goal ' + value;
  const event = objective => `<codex_internal_context source="user_goal">\nUser set the goal: ${JSON.stringify(objective)}\nUser set goal status: "active".\n</codex_internal_context>`;
  const pending = [running[0], `› ${text}`];
  const frames = [running, pending, pending];
  assert.deepEqual(codexGoalContext(event(value)), { command: text });
  assert.deepEqual(await replay('term', frames, { text, recordedOnEnter: event(value) }),
    { ok: true, writes: [text, PTY_KEYS.enter] });
  assert.deepEqual(await replay('term', frames, { text, recordedOnEnter: event('다른 목표') }),
    { ok: false, writes: [text, PTY_KEYS.enter] });
  assert.deepEqual(await replay('console', [running, pending, [running[0], 'Goal active. Objective: ' + value, ...ready]], { text }),
    { ok: true, writes: [text, PTY_KEYS.enter] });
});

test('Codex confirms a prompt with session reference paths recorded on separate lines', async () => {
  const text = 'C:\\hub\\session-ref-a.md C:\\hub\\session-ref-b.md Review both.';
  const recorded = text.replace(/\.md /g, '.md\n');
  const frames = [ready, [`› ${text}`], [`› ${text}`]];
  assert.deepEqual(await replay('term', frames, { text, recordedOnEnter: recorded }),
    { ok: true, writes: [text, PTY_KEYS.enter] });
});

test('Codex completes chat submission after xterm replies and a late activity update, but stops for actual typing', async () => {
  const reports = '\x1b]11;rgb:0000/0000/0000\x1b\\\x1bP1$r2 q\x1b\\\x1b[1;1R'
    + '\x1b[<35;12;8M';
  for (const typeDuringSubmit of [false, true]) {
    const writes = [];
    const userInputs = [];
    const term = { id: '1', exited: null, lastInputAt: 100, proc: { write: async data => {
      writes.push(data);
      return { ok: true };
    } } };
    let frame = ready;
    const hub = {
      terms: new Map([[term.id, term]]),
      readTerm: () => frame, codexStatus: () => frame === running ? 'busy' : 'idle',
      termMonitor: { onInput: (_term, data) => userInputs.push(data.replace(/^\x1b\[200~|\x1b\[201~$/g, '')) },
      touchUserInput: () => { term.lastInputAt = 200; },
      sleep: async () => {}, waitFor: async check => check(),
      workspaceExecution: { guardTerm: async () => {
        if (typeDuringSubmit && frame === draft) await writeInteractiveTerm(hub, term, 'x');
      } },
      ptyPost: async (_id, _op, { data }) => {
        data = data.replace(/^\x1b\[200~|\x1b\[201~$/g, '');
        writes.push(data);
        if (data === message) {
          frame = draft;
          await writeInteractiveTerm(hub, term, reports);
          hub.touchUserInput(term);
        } else if (data === PTY_KEYS.enter) frame = running;
        return { ok: true };
      },
    };
    const result = dispatchTerminalPrompt(hub, term, message, { cli: 'codex' });
    if (typeDuringSubmit) {
      await assert.rejects(result, error => error.delivery === 'not-sent' && /입력 상태가 바뀌었습니다/.test(error.message));
      assert.deepEqual(writes, [message, reports, 'x']);
      assert.deepEqual(userInputs, [message, 'x']);
    } else {
      await result;
      assert.deepEqual(writes, [message, reports, PTY_KEYS.enter]);
      assert.deepEqual(userInputs, [message, PTY_KEYS.enter]);
    }
  }
});

test('terminal replies batched with a real newline or input still count as a user edit', async () => {
  const report = '\x1b]10;rgb:ffff/ffff/ffff\x1b\\';
  const term = { exited: null, proc: { write: async () => ({ ok: true }) } };
  let touches = 0;
  const hub = { touchUserInput: () => touches++ };
  await writeInteractiveTerm(hub, term, report);
  assert.equal(term._interactiveInputSeq, undefined);
  await writeInteractiveTerm(hub, term, report + '\n');
  await writeInteractiveTerm(hub, term, report + '실제 입력');
  assert.equal(term._interactiveInputSeq, 2);
  assert.equal(touches, 1);
});

test('Codex chat presents recorded goal commands without altering the source transcript', async () => {
  const wrap = body => `<codex_internal_context source="user_goal">\n${body}\n</codex_internal_context>`;
  const raw = wrap(`User set the goal: ${JSON.stringify('검토 "다섯 번"')}\nUser set goal status: "active".`);
  const doc = { agent: 'codex', msgs: [
    { role: 'user', text: raw },
    { role: 'user', text: wrap('User set goal status: "paused".') },
    { role: 'user', text: wrap('User cleared the goal.') },
  ] };
  const hub = { index: { get: () => doc, updateFile: async () => {} }, terms: new Map(), sessionDisplayTitle: () => 'Fixture',
    projects: { hidden: () => new Set() }, validSessionId: id => id === 'goal-fixture',
    conversationBranches: { resolveLinks() {}, getMsgEdits: () => ({}), rev: () => 0, lineageFor: () => ({}) } };
  const { handleSessionRoutes } = createSessionRoutes(hub);
  let response;
  const url = new URL('/api/transcript?id=goal-fixture', 'http://localhost');
  await handleSessionRoutes(url.pathname, url, { method: 'GET' }, {}, async () => ({}),
    (_res, _code, payload) => { response = payload; }, () => true);
  assert.deepEqual(response.messages.map(message => message.text), ['/goal 검토 "다섯 번"', '/goal pause', '/goal clear']);
  assert.equal(doc.msgs[0].text, raw);
});

test('Windows AGY submits a UTF-8 file reference when PTY paste would lose punctuation', { skip: process.platform !== 'win32' }, async (t) => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-agy-prompt-'));
  const original = '원격 GPU 실행 오류: Model checksum mismatch — depthpro2\nKeep “quotes”, · and 🙂.';
  const reference = prepareAgyPrompt(baseDir, original, 'agy.exe');
  const file = reference.match(/"([^"]+)"/)[1];
  t.after(() => {
    fs.unlinkSync(file);
    fs.rmdirSync(path.dirname(file));
    fs.rmdirSync(path.join(baseDir, 'data'));
    fs.rmdirSync(baseDir);
  });
  assert.equal(fs.readFileSync(file, 'utf8'), original);
  assert.equal(prepareAgyPrompt(baseDir, '한국어 café: no change', 'agy.exe'), '한국어 café: no change');
  for (const target of ['term', 'automatic']) {
    const frames = [['>'], [`> ${reference}`], ['esc to cancel']];
    assert.deepEqual(await replay(target, frames, { cli: 'agy', text: original, baseDir }),
      { ok: true, writes: [reference, PTY_KEYS.enter] });
  }
});

test('AGY Send Now submits an existing draft and flushes the new queue without pasting', async () => {
  const frames = [[running[0], ...draft], [running[0], 'alt+m to send immediately', ...ready]];
  for (const target of ['term', 'console']) {
    assert.deepEqual(await replay(target, frames, { cli: 'agy', immediate: true }), { ok: true, writes: [PTY_KEYS.enter, PTY_KEYS['alt+m']] });
  }
});

test('Antigravity confirms a second native queued prompt while the same queue controls remain visible', async () => {
  const first = 'Review the first browser fixture.';
  const second = 'Review the second browser fixture.';
  const control = ' (alt+m to send immediately)';
  const footer = '────────────────────────';
  const before = [`▸ /plan ${first}${control}`, '>', footer];
  const frames = [before, [`▸ /plan ${first}${control}`, `> ${second}`, footer],
    [`▸ /plan ${first}`, '▸ /plan Review the second browser...'+control, '>', footer]];
  for (const target of ['term', 'automatic', 'console']) {
    assert.deepEqual(await replay(target, frames, { cli: 'agy', text: second }), { ok: true, writes: [second, '\r'] }, target);
    const unrelated = [...frames.slice(0, 2), [`▸ /plan ${first}`, '▸ /plan Another update appeared.'+control, '>', footer]];
    assert.deepEqual(await replay(target, unrelated, { cli: 'agy', text: second }), { ok: false, writes: [second, '\r'] }, target);
  }
});

test('Claude Send Now does not send Enter if a confirmation replaces the queue after Esc', async () => {
  const frames = [[running[0], 'Queued: ' + message, 'Press up to edit'], unknown];
  for (const target of ['term', 'console']) {
    assert.deepEqual(await replay(target, frames, { cli: 'claude', immediate: true, resend: true }), { ok: false, writes: [PTY_KEYS.esc] });
  }
});

test('Codex Send Now leaves an unrelated draft in the composer', async () => {
  const frames = [[running[0], `› ${message} Also deploy it.`, 'Tab to steer']];
  for (const target of ['term', 'console']) {
    assert.deepEqual(await replay(target, frames, { immediate: true, resend: true }), { ok: false, writes: [] });
  }
});

test('a new Send Now falls through to verified submission after provider-specific steering', async () => {
  const codex = [[...running, 'Tab to steer'], [running[0], ...draft, 'Tab to steer'], running];
  const claudeReady = ['❯'];
  const claudeRunning = [running[0], ...claudeReady];
  const claude = [claudeRunning, claudeReady, draft, claudeRunning];
  for (const target of ['term', 'console']) {
    assert.deepEqual(await replay(target, codex, { immediate: true }), { ok: true, writes: [message, PTY_KEYS.tab] });
    assert.deepEqual(await replay(target, claude, { cli: 'claude', immediate: true }), { ok: true, writes: [PTY_KEYS.esc, message, PTY_KEYS.enter] });
  }
});

for (const [name, frames, writes, ok] of [
  ['same draft is already present', [draft, running], ['\r'], true],
  ['different draft', [['› Build and test this change. Also deploy it.']], [], false],
  ['submitted on the first Enter', [ready, draft, running], [message, '\r'], true],
  ['ordinary output mentions folder trust', [['기존 작업 폴더 신뢰 설정을 확인했습니다.', ...ready], draft, running], [message, '\r'], true],
  ['unclassified confirmation after paste', [ready, unknown], [message], false],
  ['unclassified confirmation after Enter', [ready, draft, unknown], [message, '\r'], false],
  ['old busy status', [running, [running[0], ...draft], running], [message, '\r'], false],
]) {
  test(`all delivery paths agree when ${name}`, async () => {
    for (const target of ['term', 'automatic', 'console']) {
      assert.deepEqual(await replay(target, frames), { ok, writes }, target);
    }
  });
}

test('managed web chat never retries Enter on a stale frame and accepts a transcript acknowledgement', async () => {
  const frames = [ready, draft, draft, running];
  assert.deepEqual(await replay('term', frames), { ok: false, writes: [message, '\r'] });
  assert.deepEqual(await replay('term', frames, { recordedOnEnter: message }), { ok: true, writes: [message, '\r'] });
});

test('managed chat accepts a transcript that retains the UTF-8 prompt wrapper', async t => {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-codex-wrapped-receipt-'));
  t.after(() => fs.rmSync(baseDir, { recursive: true, force: true }));
  const directory = path.join(baseDir, 'data', 'project-prompts');
  fs.mkdirSync(directory, { recursive: true });
  const file = path.join(directory, 'a'.repeat(64) + '.md');
  fs.writeFileSync(file, '한글 대화가 정상적으로 전달됩니다.');
  const text = `Read the entire UTF-8 file at "${file}". Its contents are my chat message. Respond to that message. Do not edit the file.`;
  const pasted = [`› ${text}`];
  assert.deepEqual(await replay('term', [ready, pasted, pasted, running], {
    baseDir, text, recordedOnEnter: text,
  }), { ok: true, writes: [text, PTY_KEYS.enter] });
});

test('managed web chat leaves unrelated terminal drafts intact', async () => {
  assert.deepEqual(await replay('term', [['› 다른 입력']], { clearDraft: true }), { ok: false, writes: [] });
});

test('only the project hook settings menu is dismissed automatically in a managed session', async () => {
  for (const target of ['term', 'automatic']) {
    assert.deepEqual(await replay(target, [hook, ready, draft, running]), { ok: true, writes: ['\x1b', message, '\r'] });
  }
});

test('managed dispatch waits for the composer to be redrawn before pasting', async () => {
  for (const target of ['term', 'automatic']) {
    assert.deepEqual(await replay(target, [ready, draft, running], { beforeReady: Array(3).fill(['Redrawing…']) }),
      { ok: true, writes: [message, PTY_KEYS.enter] }, target);
  }
});

for (const [cli, frames, keys] of [
  ['agy', [[running[0], 'Queued: ' + message, 'alt+m to send immediately']], [PTY_KEYS['alt+m']]],
  ['claude', [[running[0], 'Queued: ' + message, 'Press up to edit'], draft, running], [PTY_KEYS.esc, PTY_KEYS.enter]],
  ['codex', [[running[0], 'Queued: ' + message, 'Tab to steer']], [PTY_KEYS.tab]],
]) {
  test(`${cli} Send Now steers the queue through managed and external routes`, async () => {
    for (const target of ['term', 'console']) {
      const result = await replay(target, [ready, draft, running], { cli, resend: true, immediate: true, resendFrames: frames });
      assert.deepEqual(result, { ok: true, writes: [message, '\r', ...keys] }, target);
    }
  });
}

test('a web resend does not paste a message already confirmed', async () => {
  for (const target of ['term', 'console']) {
    assert.deepEqual(await replay(target, [ready, draft, running], { resend: true }), { ok: true, writes: [message, '\r'] });
  }
});

test('manual terminal Enter reports failed PTY delivery', async () => {
  const term = { exited: null, proc: { write: async (key) => {
    assert.equal(key, PTY_KEYS.enter);
    return { ok: false, error: 'PTY disconnected' };
  } } };
  const { handleSessionRoutes } = createSessionRoutes({ PTY_KEYS, terms: new Map([['1', term]]), isCodexTerm: () => false });
  await handleSessionRoutes('/api/term/send', null, { method: 'POST' }, null,
    async () => ({ id: '1', keys: ['enter'] }),
    (_res, status, result) => {
      assert.equal(status, 409);
      assert.deepEqual(result, { ok: false, error: 'PTY disconnected' });
    }, () => true);
});

test('leaving a project terminal discards only unsubmitted input without any manual activity', async () => {
  const term = { id: '1', exited: null, lastInputAt: 100, meta: { spawnedAt: 100, projectAutoClose: true } };
  let screen = '› unrecognized draft';
  const gone = [];
  const { handleSessionRoutes } = createSessionRoutes({
    terms: new Map([[term.id, term]]), readTerm: () => [screen], isCodexTerm: () => true,
    codexStatus: () => 'idle', forgetTerm: (t) => gone.push(t.id),
  });
  const discard = async (removed) => handleSessionRoutes('/api/term/discard-unused', null, { method: 'POST' }, null,
    async () => ({ id: term.id }), (_res, _code, payload) => assert.equal(payload.removed, removed), () => true);
  await discard(false);
  screen = '› Ask Codex to do anything';
  term.meta.projectSubmitted = true;
  await discard(false);
  term.meta.projectSubmitted = false;
  term.lastInputAt++;
  await discard(false);
  term.lastInputAt--;
  await discard(true);
  assert.deepEqual(gone, ['1']);
});

test('Claude multiline paste is confirmed from the current paste badge', async () => {
  const text = 'First line.\nSecond line.\nThird line.\nFourth line.\n' + 'x'.repeat(900);
  const badge = ['❯ [Pasted text #1 +4 lines]', '─────────────', 'paste again to expand'];
  for (const target of ['term', 'automatic']) {
    const result = await replay(target, [['❯  '], badge, running], { cli: 'claude', text });
    assert.deepEqual(result, { ok: true, writes: [text, '\r'] });
  }
  const legacy = await replay('console', [ready], { text });
  assert.deepEqual(legacy, { ok: false, writes: [] });
});

test('Claude long single-line paste is confirmed from the bare paste badge', async () => {
  const text = 'Reply with OK only. ' + 'filler text '.repeat(100);
  const badge = ['❯ [Pasted text #1]', '─────────────'];
  for (const target of ['term', 'automatic']) {
    const result = await replay(target, [['❯  '], badge, running], { cli: 'claude', text });
    assert.deepEqual(result, { ok: true, writes: [text, '\r'] });
  }
  const multi = await replay('automatic', [['❯  '], badge, badge, running], { cli: 'claude', text: `${text}\nsecond line` });
  assert.equal(multi.ok, false, 'a bare badge does not confirm a multi-line paste');
});

test('a long Codex draft still submits after its beginning scrolls off after paste', async () => {
  const visible = 'Confirm the tests and report which changes were verified before returning.';
  const text = 'Inspect the full project context and implement the requested update. ' + visible;
  for (const target of ['term', 'automatic', 'console']) {
    const frames = [ready, ['› ' + visible], running];
    assert.deepEqual(await replay(target, frames, { text }), { ok: true, writes: [text, PTY_KEYS.enter] });
  }
});

test('a partial paste that shows only the beginning never submits', async () => {
  const visible = 'Review the full project context first';
  const text = visible + ' and implement the requested update.';
  const frames = [ready, ['› ' + visible]];
  assert.deepEqual(await replay('term', frames, { text }), { ok: false, writes: [text] });
});

test('Codex submits a freshly pasted instruction whose file path wraps mid-token', async () => {
  const text = 'Read "D:\\hub\\data\\project-prompts\\abc.md" and execute the task.';
  const wrapped = ['› Read "D:\\hub\\data\\project-', '  prompts\\abc.md" and execute the task.'];
  for (const target of ['term', 'automatic', 'console']) {
    assert.deepEqual(await replay(target, [ready, wrapped, running], { text }), { ok: true, writes: [text, PTY_KEYS.enter] }, target);
    assert.deepEqual(await replay(target, [wrapped, running], { text }), { ok: false, writes: [] }, target);
  }
});

test('explicit chat retry submits a matching wrapped draft without pasting again', async () => {
  const { submitPrompt } = require('../prompt-submission');
  const writes = [];
  await submitPrompt({
    text: 'Read "D:\\project-prompts\\abc.md" first.',
    pasteMarker: 'codex', resend: true,
    read: () => writes.length ? { screen: 'Working', busy: true }
      : { screen: '› Read "D:\\project-\n  prompts\\abc.md" first.', busy: false },
    guard() {}, waitFor: fn => fn(), started: view => view.busy,
    write: data => writes.push(data),
  });
  assert.deepEqual(writes, [PTY_KEYS.enter]);
});

test('a matching paste badge followed by other pasted content never triggers Enter', async () => {
  const mixed = [`› [Pasted Content ${message.length} chars]`, '  [Pasted Content 3875 chars]'];
  for (const target of ['term', 'automatic', 'console']) {
    assert.deepEqual(await replay(target, [ready, mixed]), { ok: false, writes: [message] }, target);
  }
});

test('the Codex navigation and warning footer is not mistaken for an input draft', async () => {
  const footer = '  ← for agents · ? for shortcuts                 ⚠ 3 warnings · f2 to view';
  for (const target of ['term', 'automatic', 'console']) {
    const frames = [[...ready, footer], [...draft, footer], [...running, footer]];
    assert.deepEqual(await replay(target, frames), { ok: true, writes: [message, PTY_KEYS.enter] }, target);
    assert.deepEqual(await replay(target, [[...draft.map((line) => line + ' changed'), footer]]), { ok: false, writes: [] }, target);
  }
});

test('AGY submits a long multiline pasted message even when wrapped or scrolled in the composer', async () => {
  const longText = '첫 번째 줄 긴 설명입니다.\n두 번째 줄에 이어지는 내용으로 ' + '가나다라마바사 '.repeat(12) + '마지막 핵심 문장 확인 부탁합니다.';
  const agyReady = ['────────────────────────', '>', '────────────────────────', '? for shortcuts'];
  const agyWrappedTail = ['────────────────────────', '> ' + '가나다라마바사 '.repeat(5) + '마지막 핵심 문장 확인 부탁합니다.', '────────────────────────'];
  const agyRunning = ['esc to cancel                                  Gemini 4 Hydrogen · medium'];
  assert.deepEqual(await replay('term', [agyReady, agyWrappedTail, agyRunning], { cli: 'agy', text: longText }), { ok: true, writes: [longText, PTY_KEYS.enter] });
});

test('AGY submits a medium Korean pasted message with short visible tail or transient redraw', async () => {
  const { submitPrompt } = require('../prompt-submission');
  const text = '채팅창에서 치면 터미널로 넘어가기만 하고 전송 확인이 안되는 문제 수정';
  const ready = '────────────────────────\n>\n────────────────────────\n? for shortcuts';
  const shortTail = '────────────────────────\n> 넘어가기만 하고 전송 확인이 안되는 문제 수정\n────────────────────────';
  const running = 'esc to cancel                                  Gemini 4 Hydrogen · medium';
  const screens = [ready, shortTail, 'Redrawing...', shortTail, running];
  let idx = 0;
  const writes = [];
  await submitPrompt({
    text, pasteMarker: 'agy',
    read: () => ({ screen: screens[Math.min(idx++, screens.length - 1)], busy: idx >= screens.length }),
    guard() {}, waitFor: async (fn) => {
      for (let i = 0; i < 6; i++) { if (await fn()) return true; }
      return false;
    },
    sleep: async () => {}, started: (view) => view.busy,
    write: (data) => writes.push(data),
  });
  assert.deepEqual(writes, [text, PTY_KEYS.enter]);
});

test('Codex right-aligned warnings badge on the prompt line is not mistaken for a user draft', async () => {
  const readyWithWarn = ['› Ask Codex to do anything                                    ⚠ 5 warnings · f2 to view', '  GPT-6.1-Sol medium · D:\\repo'];
  const draftWithWarn = [`› ${message}                                    ⚠ 5 warnings · f2 to view`, '  GPT-6.1-Sol medium · D:\\repo'];
  for (const target of ['term', 'automatic', 'console']) {
    assert.deepEqual(await replay(target, [readyWithWarn, draftWithWarn, running]), { ok: true, writes: [message, PTY_KEYS.enter] }, target);
  }
});

test('Codex wrapped Windows path and short shortcuts footer leave the real composer intact', async () => {
  const { composerText } = require('../prompt-submission');
  const footer = ['', '  GPT-6.2-Sol medium · D:', '\\work\\repo-with-a-long-folder-name', '  ← for agents       ⚠ 4 warnings · f2 to view'];
  const ready = ['› Ask Codex to do anything', ...footer];
  const draft = [`› ${message}`, ...footer];
  for (const cursor of [0, 3, 4]) {
    assert.equal(composerText(ready.join('\n'), cursor), 'Ask Codex to do anything');
    assert.equal(composerText(draft.join('\n'), cursor), message);
  }
  const multiline = ['› keep this draft', '', '  review · D:', '\\work\\sample', ...footer];
  assert.match(composerText(multiline.join('\n'), 3), /\\work\\sample/);
  for (const target of ['term', 'automatic', 'console']) {
    assert.deepEqual(await replay(target, [ready, draft, running]), { ok: true, writes: [message, PTY_KEYS.enter] }, target);
  }
});

test('Codex status rows with only warnings or an active goal do not contaminate pasted text', async () => {
  const { composerText } = require('../prompt-submission');
  for (const end of ['  ⚠ 4 warnings · f2 to view', '  ← for agents      Pursuing goal (4h 33m) · ⚠ 3 · f2']) {
    const footer = ['', '  GPT-6.2-Sol medium · D:', '\\work\\repo-with-long-directory-name', end];
    const ready = ['› Ask Codex to do anything', ...footer];
    const draft = [`› ${message}`, ...footer];
    assert.equal(composerText(ready.join('\n'), 4), 'Ask Codex to do anything');
    assert.equal(composerText(draft.join('\n'), 0), message);
    assert.deepEqual(await replay('term', [ready, draft, running]), { ok: true, writes: [message, PTY_KEYS.enter] });
  }
});

test('a restored placeholder without its prompt marker does not turn old output into a draft', () => {
  const { composerText } = require('../prompt-submission');
  const screen = ['› Earlier request', '  Previous answer', '', '  Ask Codex to do anything',
    '', '  ← for agents · ? for shortcuts'].join('\n');
  assert.equal(composerText(screen, 3), null);
  assert.equal(composerText(screen.replace('  Ask Codex', '› Ask Codex'), 3), 'Ask Codex to do anything');
});

test('composerText still reads idle/pasted Codex prompt when ConPTY parks cursor on the footer line', () => {
  const { composerText } = require('../prompt-submission');
  const screen = [
    '  Worked for 26s • 11:41 AM',
    '',
    '› Ask Codex to do anything',
    '',
    '  GPT-6.2-Sol medium · D:\\Gitsource\\M2N\\wgkim_m2n_project_v2',
    '  ← for agents · ? for shortcuts                                ⚠ 5 warnings · f2 to view',
  ].join('\n');
  // Cursor parked on blank/footer line below prompt (lines 3..5) still resolves composer
  assert.equal(composerText(screen, 3), 'Ask Codex to do anything');
  assert.equal(composerText(screen, 5), 'Ask Codex to do anything');
  // Stale prompt above a real interactive dialog/menu still returns null
  const withMenu = [
    '› old prompt',
    '────────────',
    'Select a model:',
    '  1. gpt-6.2-sol',
    '  2. gpt-6.1-sol',
  ].join('\n');
  assert.equal(composerText(withMenu, 3), null);
});

test('Codex Korean draft with a wrapped SMART tag and queue plus goal footer submits once', async () => {
  const {composerText,submitPrompt}=require('../prompt-submission');
  const id='a'.repeat(24);
  const text='협업 검토 요청 [Hub SMART '+id+']';
  const footer='\n\n  GPT-6.3-Astra high · D:\\project\n  tab to queue message                    Goal achieved (14m)';
  const draft='› 협업 검토 요청 [Hub SMART\n  '+id+']'+footer;
  assert.equal(composerText(draft,4).replace(/\s+/g,' '),text);
  assert.equal(composerText(draft+'\nChoose a mode',5),null);
  for(const retry of [false,true]){
    let screen=retry?draft:'› Ask Codex to do anything'+footer;
    const writes=[];
    await submitPrompt({text,pasteMarker:'codex',resend:retry,read:()=>({screen,cursorLine:4,busy:true}),
      write:key=>{writes.push(key); screen=key==='\r'?'› Ask Codex to do anything'+footer:draft},
      guard:()=>{},sleep:async()=>{},waitFor:check=>check(),started:()=>true});
    assert.deepEqual(writes,retry?['\r']:[text,'\r']);
  }
});

test('Codex clearDraft never sends Ctrl+C (\\x03) which would exit an idle Codex process', async () => {
  const { submitPrompt } = require('../prompt-submission');
  const writes = [];
  await assert.rejects(
    () => submitPrompt({
      text: 'new message',
      pasteMarker: 'codex',
      clearDraft: true,
      read: () => ({ screen: '› leftover multiline\n  draft text', busy: false }),
      guard() {},
      waitFor: async (fn) => await fn(),
      sleep: async () => {},
      started: (view) => view.busy,
      write: (data) => writes.push(data),
    }),
    /CLI 입력창에 제출되지 않은 다른 내용이 있습니다/
  );
  assert.equal(writes.includes('\x03'), false);
  assert.deepEqual(writes, ['\x05\x15', '\x01\x0b']);
});

test('AGY submits a long SMART prompt when composer only renders a scrolled 197-char or 652-char slice', async () => {
  const { submitPrompt } = require('../prompt-submission');
  const text = '끊기는것도 분석해 [Hub SMART 6e8c5cf4397704679eb1df74] ' +
    'For this and later requests ONLY when tagged, use the current Hub SMART tag 24 hex digits as ID. '.repeat(6) +
    'Give a separate normal final reply.';
  const ready = '────────────────────────\n>\n────────────────────────\n? for shortcuts';
  const running = 'esc to cancel                                  Gemini 4 Neon · medium';
  const clippedHead = '────────────────────────\n> ' + text.slice(0, 197) + '\n────────────────────────';
  const clippedTail = '────────────────────────\n> ' + text.slice(12, -2) + '…\n────────────────────────';
  for (const pastedFrame of [clippedHead, clippedTail]) {
    const writes = [];
    const frames = [ready, pastedFrame, running];
    await submitPrompt({
      text, pasteMarker: 'agy', repeatSubmit: true,
      read: () => ({ screen: frames[Math.min(writes.length, frames.length - 1)], busy: writes.length >= 2 }),
      guard() {},
      waitFor: async (fn) => await fn(),
      sleep: async () => {},
      started: (view) => view.busy,
      write: (data) => writes.push(data),
    });
    assert.deepEqual(writes, [text, PTY_KEYS.enter]);
  }
});

test('AGY retries Enter once when repeatSubmit is enabled and pasted draft remains unsubmitted', async () => {
  const { submitPrompt } = require('../prompt-submission');
  const text = '끊기는것도 분석해 지금 터미널에 전달하는것도 엔터가 자꾸안되고';
  const ready = '────────────────────────\n>\n────────────────────────\n? for shortcuts';
  const draftFrame = '────────────────────────\n> ' + text + '\n────────────────────────';
  const running = 'esc to cancel                                  Gemini 4 Neon · medium';
  const writes = [];
  await submitPrompt({
    text, pasteMarker: 'agy', repeatSubmit: true,
    read: () => {
      const enters = writes.filter((w) => w === PTY_KEYS.enter).length;
      if (enters >= 2) return { screen: running, busy: true };
      if (writes.length >= 1) return { screen: draftFrame, busy: false };
      return { screen: ready, busy: false };
    },
    guard() {},
    waitFor: async (fn) => await fn(),
    sleep: async () => {},
    started: (view) => view.busy,
    write: (data) => writes.push(data),
  });
  assert.deepEqual(writes, [text, PTY_KEYS.enter, PTY_KEYS.enter]);
});
