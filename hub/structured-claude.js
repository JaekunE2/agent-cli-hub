'use strict';

async function runClaude(env, chat, text, control, loadSdk = () => import('@anthropic-ai/claude-agent-sdk')) {
  if (!env.ANTHROPIC_API_KEY) throw new Error('Claude 구조화 채팅에 사용할 ANTHROPIC_API_KEY를 Hub 실행 환경에 설정하세요.');
  const { query } = await loadSdk();
  const options = {
    cwd: chat.cwd, env, settingSources: ['user', 'project', 'local'], includePartialMessages: true,
    ...(chat.model ? { model: chat.model } : {}),
    ...(chat.effort ? { effort: chat.effort } : {}),
    ...(chat.projectReadOnly ? { tools: ['Read','Glob','Grep'], settingSources: [] } : {}),
    ...(chat.planOnly ? { tools: [], settingSources: [], persistSession: false } : {}),
    ...(chat.nativeId ? { resume: chat.nativeId } : {}),
    async canUseTool(tool, input, { signal }) {
      if (chat.projectReadOnly && !['Read','Glob','Grep','AskUserQuestion'].includes(tool))
        return {behavior:'deny',message:'읽기 전용 작업입니다.'};
      if (tool === 'AskUserQuestion') {
        const answers = {};
        for (const question of input.questions || []) {
          const choices = (question.options || []).map(option => ({ value: option.label, label: option.label }));
          const answer = await control.ask(question.question, [], '', choices);
          if (!answer || signal.aborted) return { behavior: 'deny', message: '사용자가 답변을 취소했습니다.' };
          answers[question.question] = answer;
        }
        return { behavior: 'allow', updatedInput: { ...input, answers } };
      }
      const choice = await control.ask(tool, [{ value: 'allow', label: '이번만 허용' }, { value: 'deny', label: '거부' }], 'deny');
      return choice === 'allow' && !signal.aborted ? { behavior: 'allow', updatedInput: input }
        : { behavior: 'deny', message: '사용자가 실행을 승인하지 않았습니다.' };
    },
  };
  async function* prompts() {
    yield { type: 'user', message: { role: 'user', content: text }, parent_tool_use_id: null, session_id: chat.nativeId || '' };
  }
  if (control.stopped()) return 'stopped';
  const run = query({ prompt: prompts(), options });
  control.onStop(() => run.interrupt());
  try {
    for await (const event of run) {
      if (event.session_id) control.nativeId(event.session_id);
      if (event.type === 'stream_event' && event.event.type === 'content_block_delta' && event.event.delta.type === 'text_delta') {
        control.delta(event.event.delta.text);
      }
      if (event.type === 'stream_event' && event.event.type === 'content_block_stop') control.boundary?.();
      if (control.check && event.type === 'user' && Array.isArray(event.message?.content)) {
        for (const part of event.message.content) {
          if (part.type === 'tool_result') control.check(part.tool_use_id, !!part.is_error);
        }
      }
      if (event.type === 'result') {
        if (control.stopped()) return 'stopped';
        if (event.is_error || event.subtype !== 'success') throw new Error('Claude가 작업을 완료하지 못했습니다.');
        control.fallbackText(event.result);
        return 'done';
      }
    }
    if (control.stopped()) return 'stopped';
    throw new Error('Claude 완료 이벤트를 받지 못했습니다.');
  } finally {
    run.close();
  }
}

module.exports = { runClaude };
