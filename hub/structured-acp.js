'use strict';

const { openStdio } = require('./structured-stdio');

async function runAcp(launch, chat, text, control, connect = openStdio) {
  let receiving = false;
  let id = chat.nativeId;
  let canClose = false;
  const client = connect(launch, async ({ method, params, id: requestId }, reply) => {
    if (method === 'session/update' && receiving && params.sessionId === id) {
      const update = params.update;
      if (update?.sessionUpdate === 'tool_call') control.boundary?.();
      if (update?.sessionUpdate === 'tool_call_update' && ['failed','completed'].includes(update.status)) {
        control.check?.(update.toolCallId, update.status === 'failed');
      }
      if (update?.sessionUpdate === 'agent_message_chunk' && update.content?.type === 'text') {
        control.delta(update.content.text);
      }
    }
    if (requestId == null) return;
    if (method !== 'session/request_permission' || params.sessionId !== id || !receiving) {
      reply({ id: requestId, error: { code: -32601, message: 'Unsupported client request' } });
      return;
    }
    const options = (params.options || []).map(option => ({ value: option.optionId, label: option.name }));
    const choice = await control.ask(params.toolCall?.title || '도구 실행 승인', options, null);
    reply({ id: requestId, result: { outcome: choice == null
      ? { outcome: 'cancelled' } : { outcome: 'selected', optionId: choice } } });
  });
  try {
    const init = await client.request('initialize', { protocolVersion: 1, clientCapabilities: {} });
    if (init?.protocolVersion !== 1) throw new Error('지원되는 ACP 버전을 확인하세요.');
    canClose = Boolean(init.agentCapabilities?.sessionCapabilities?.close);
    const workspace = { cwd: chat.cwd, mcpServers: [] };
    if (id) {
      const caps = init.agentCapabilities || {};
      if (caps.sessionCapabilities?.resume) await client.request('session/resume', { ...workspace, sessionId: id });
      else if (caps.loadSession) await client.request('session/load', { ...workspace, sessionId: id });
      else throw new Error('설치된 CLI에서 ACP 세션 이어쓰기를 지원하지 않습니다.');
    } else {
      id = (await client.request('session/new', workspace))?.sessionId;
      if (!id) throw new Error('ACP 세션 ID를 받지 못했습니다. CLI 로그인 상태를 확인하세요.');
      control.nativeId(id);
    }
    if (control.stopped()) return 'stopped';
    receiving = true;
    control.onStop(() => client.notify('session/cancel', { sessionId: id }));
    const result = await client.request('session/prompt', {
      sessionId: id, prompt: [{ type: 'text', text }],
    }, 30 * 60_000);
    if (result?.stopReason !== 'end_turn') control.check?.('session/prompt', true);
    return result?.stopReason === 'cancelled' ? 'stopped' : 'done';
  } finally {
    if (canClose && id) await client.request('session/close', { sessionId: id }, 2000).catch(() => {});
    client.close();
  }
}

module.exports = { runAcp };
