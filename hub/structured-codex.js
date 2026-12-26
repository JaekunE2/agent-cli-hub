'use strict';

const { openStdio } = require('./structured-stdio');
const { cliFailure } = require('./cli-failure');

function turnFailure(error) {
  const message = String(error?.message || '').trim();
  const info = error?.codexErrorInfo ?? error?.codex_error_info;
  if (/^usage_?limit_?exceeded$/i.test(info) || /hit your usage limit/i.test(message)) {
    const time = message.match(/try again at (\d{1,2}:\d{2})\s*(AM|PM)\b/i);
    const when = time ? (time[2].toUpperCase() === 'PM' ? '오후 ' : '오전 ') + time[1] + ' 이후 ' : '한도가 갱신된 뒤 ';
    return new Error('Codex 사용량 한도에 도달했습니다. ' + when + '다시 보내세요. 자동 재전송되지 않습니다.');
  }
  const reason = { CLI_AUTH:'로그인 상태를 확인하세요.', CLI_RATE_LIMIT:'요청이 많습니다. 잠시 후 다시 시도하세요.',
    CLI_CONNECTION:'서버 연결을 확인하세요.', CLI_MODEL_UNAVAILABLE:'선택한 모델을 사용할 수 없습니다.',
    CLI_QUOTA_EXHAUSTED:'사용량 한도를 확인하세요.' }[cliFailure(message, '', 1).code];
  return new Error(reason ? 'Codex 요청 실패 · ' + reason : 'Codex가 작업을 완료하지 못했습니다.');
}

async function runCodex(launch, chat, text, control, connect = openStdio) {
  let threadId = chat.nativeId, receiving = false;
  let complete, lastError;
  const completed = new Promise(resolve => { complete = resolve; });
  const client = connect(launch, async ({ id, method, params }, reply) => {
    if (receiving && params?.threadId === threadId) {
      if (method === 'error' && !params.willRetry) lastError = { id: params.turnId, error: params.error };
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
    let cancel;
    const cancelled = new Promise(resolve => { cancel = resolve; });
    control.onStop(cancel);
    await Promise.race([cancelled, client.request('initialize', { clientInfo: { name: 'agent_cli_hub', version: '1.0.0' } })]);
    if (control.stopped()) return 'stopped';
    client.notify('initialized', {});
    const opened = await Promise.race([cancelled, client.request(threadId ? 'thread/resume' : 'thread/start', {
      ...(threadId ? { threadId } : {}), cwd: chat.cwd,
      ...(control.review && {ephemeral:true, sandbox:'read-only', approvalPolicy:'never', model:control.review.model || undefined}),
    })]);
    if (control.stopped()) return 'stopped';
    threadId = opened?.thread?.id;
    if (!threadId) throw new Error('Codex 대화 ID를 받지 못했습니다.');
    control.nativeId(threadId);
    if (control.stopped()) return 'stopped';
    receiving = true;
    control.submitting?.();
    const turn = (await client.request('turn/start', { threadId, input: [{ type: 'text', text }],
      ...(control.review?.effort && {effort:control.review.effort}) }))?.turn;
    if (!turn?.id) throw new Error('Codex가 입력의 접수를 확인하지 못했습니다.');
    control.onStop(async () => {
      let timeout;
      try {
        const missing = new Promise((_,reject) => {
          timeout = setTimeout(() => reject(Error('중단 확인 시간 초과')), 6000);
        });
        await Promise.race([completed, missing,
          client.request('turn/interrupt', { threadId, turnId: turn.id }, 5000).then(() => completed)]);
      } finally { clearTimeout(timeout); }
    });
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Codex 완료 이벤트를 받지 못했습니다.')), 30 * 60_000);
      timer.unref?.();
    });
    const result = await Promise.race([completed, client.disconnected, deadline]);
    if (result?.id === turn.id && result.status === 'failed') {
      throw turnFailure(result.error || (lastError?.id === turn.id && lastError.error));
    }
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
