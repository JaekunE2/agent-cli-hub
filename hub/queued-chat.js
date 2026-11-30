'use strict';

const { composerText, isPlaceholder } = require('./prompt-submission');
const { dispatchTerminalPrompt, sessionStartupBlock, widenHeadlessCodex } = require('./term-manager');

function createQueuedChat(hub, onChange, beforeSend) {
  const updates = new WeakMap();
  const items = term => term.meta?.queuedChat || [];
  const serialize = (term, action) => {
    const current = (updates.get(term) || Promise.resolve()).then(action);
    updates.set(term, current.catch(() => {}));
    return current;
  };
  const save = async (term, queuedChat) => {
    const result = await hub.ptyPost(term.id, '/meta', { id: term.id, meta: { queuedChat } });
    if (!result?.ok) throw new Error('대기 메시지를 터미널에 저장하지 못했습니다.');
    term.meta.queuedChat = queuedChat;
    onChange();
  };
  const read = term => {
    const n = Math.max(40, term.rows || 0);
    const raw = (hub.readTermForInput || hub.readTerm)(term, n).join('\n');
    const screen = hub.stripAnsi?.(raw) || raw;
    return { screen, draft: composerText(screen, hub.termCursorLine?.(term, n)) };
  };
  const enqueue = (term, text) => serialize(term, async () => {
    if (term.exited !== null || hub.terms.get(term.id) !== term) throw new Error('대기 메시지를 저장할 터미널이 종료됐습니다.');
    if (items(term).length >= 20) throw new Error('터미널 대기 메시지가 20개를 넘을 수 없습니다.');
    await save(term, [...items(term), { text }]);
  });
  const drain = async term => {
    if (term.exited !== null || term.restoring || term._promptSubmission || hub.codexStatus?.(term) === 'busy') return;
    const [first, ...rest] = items(term);
    if (!first || first.sending) return;
    if (await widenHeadlessCodex(hub, term)) return;
    const { screen, draft } = read(term);
    if (sessionStartupBlock(screen) || draft === null || (draft && !isPlaceholder(draft))) return;
    await beforeSend(term, first.text);
    await save(term, [{ ...first, sending: true }, ...rest]);
    try {
      await dispatchTerminalPrompt(hub, term, first.text, { cli: 'codex' });
    } catch (error) {
      if (error.delivery === 'not-sent') await save(term, [first, ...rest]);
      return;
    }
    await save(term, rest);
  };
  const active = new WeakSet();
  function tick() {
    const tasks = [];
    for (const term of hub.terms.values()) {
      if (!items(term).length || active.has(term)) continue;
      active.add(term);
      tasks.push(serialize(term, () => drain(term)).catch(() => {}).finally(() => active.delete(term)));
    }
    return Promise.all(tasks);
  }
  return { enqueue, items, tick };
}

module.exports = { createQueuedChat };
