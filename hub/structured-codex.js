'use strict';

const { openStdio } = require('./structured-stdio');

async function runCodex(launch, chat, text, control, connect = openStdio) {
  let threadId = chat.nativeId, receiving = false;
  let complete;
  const completed = new Promise(resolve => { complete = resolve; });
  const client = connect(launch, async ({ id, method, params }, reply) => {
    if (receiving && params?.threadId === threadId) {
      if (method === 'item/agentMessage/delta') control.delta(params.delta);
      if (method === 'item/completed' && params.item?.type === 'agentMessage') {
        control.boundary?.();
        control.questions?.(params.item);
      }
      if (method === 'item/completed' && params.item?.type === 'commandExecution') {
        const item = params.item;
        control.check?.(item.command, item.status === 'failed' || Number(item.exitCode) > 0);
      }
      if (method === 'turn/completed') {
        for (const item of params.turn?.items || []) if (item.type === 'agentMessage') control.questions?.(item);
        complete(params.turn);
      }
      if (id != null && ['item/commandExecution/requestApproval', 'item/fileChange/requestApproval'].includes(method)) {
        const choices = [{ value: 'accept', label: '이번만 허용' }, { value: 'decline', label: '거부' }];
        const allowed = params.availableDecisions;
        const decision = await control.ask(params.reason || params.command || '작업 승인',
          allowed ? choices.filter(option => allowed.includes(option.value)) : choices, 'cancel');
        reply({ id, result: { decision } });
        return;
      }
      if (id != null && method === 'item/tool/requestUserInput') {
        const answers = {};
        for (const question of params.questions || []) {
          const value = await control.ask(question.question || question.header, [],
            '', (question.options || []).map(option => ({ value: option.label, label: option.label })), question.isSecret);
          answers[question.id] = { answers: value ? [value] : [] };
        }
        reply({ id, result: { answers } });
        return;
      }
    }
    if (id != null) reply({ id, error: { code: -32601, message: 'Unsupported client request' } });
  });
  let timer;
  try {
    await client.request('initialize', { clientInfo: { name: 'agent_cli_hub', version: '1.0.0' } });
    client.notify('initialized', {});
    const opened = await client.request(threadId ? 'thread/resume' : 'thread/start', {
      ...(threadId ? { threadId } : {}), cwd: chat.cwd,
    });
    threadId = opened?.thread?.id;
    if (!threadId) throw new Error('Codex 대화 ID를 받지 못했습니다.');
    control.nativeId(threadId);
    if (control.stopped()) return 'stopped';
    receiving = true;
    const turn = (await client.request('turn/start', { threadId, input: [{ type: 'text', text }] }))?.turn;
    if (!turn?.id) throw new Error('Codex가 입력의 접수를 확인하지 못했습니다.');
    control.onStop(() => client.request('turn/interrupt', { threadId, turnId: turn.id }));
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Codex 완료 이벤트를 받지 못했습니다.')), 30 * 60_000);
      timer.unref?.();
    });
    const result = await Promise.race([completed, client.disconnected, deadline]);
    if (result?.id !== turn.id || !['completed', 'interrupted'].includes(result.status)) {
      throw new Error('Codex가 작업을 완료하지 못했습니다.');
    }
    return result.status === 'interrupted' ? 'stopped' : 'done';
  } finally {
    clearTimeout(timer);
    client.close();
  }
}

module.exports = { runCodex };
