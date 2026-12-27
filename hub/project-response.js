'use strict';

const instructions = '현재 작업의 산출물과 검증 결과를 남기세요. 구현 요청은 계획만 제출하지 말고 허용된 범위에서 실행하세요. 사용자 답변·승인이 꼭 필요하면 마지막 줄을 HUB_NEEDS_INPUT: 질문 형식으로 남기고 기다리세요. 권한 요청을 우회하지 마세요.';

// The latest user turn invalidates any previous answer, including a pending question.
function latestReply(messages, since = 0) {
  return messages?.findLast(m => (m.role === 'user' || (m.role === 'assistant'
    && String(m.text || '').trim() && !String(m.text).trimStart().startsWith('⚙')))
    && (!since || Number(new Date(m.ts)) >= since));
}

function inputReason(task, text) {
  const body = String(text || '').replace(/\x1b\[[0-9;]*m/g, '').replace(/\x60{3}[\s\S]*?\x60{3}/g, '')
    .replace(/^>.*$/gm, '').trim();
  const tail = body.slice(-720)
    .replace(/(?:승인|동의|허가)(?:이|가|은|는)?\s*필요(?:하지\s*않|가?\s*없)/g, '')
    .replace(/\b(?:don't|do not|never|no longer)\s+(?:need|awaiting)\s+(?:your\s+)?(?:approval|permission|confirmation)\b/gi, '');
  const completed = /(?:완료했|통과했|구현했|수정했|tests? passed)/i.test(tail);
  if (/^❓|^\s*HUB_NEEDS_INPUT\s*[:：]/imu.test(body)) return '질문에 답변해 주세요.';
  if (/(?:승인|허가|동의)(?:을|이|해)?\s*(?:주시면|주셔야|주실|하시면|하셔야|후에?[\s,]+.{0,25}(?:하겠|할 예정)|필요|대기|부탁|해\s*주세요)|\b(?:waiting for|awaiting|need|pending|once you give)\s+(?:your\s+)?(?:approval|permission|confirmation)|\b(?:please approve|if you approve|once you approve)\b/i.test(tail))
    return '실행 승인을 기다리고 있습니다.';
  if (/(?:진행|적용|구현|시작|수정|실행)(?:해도 될까요|할까요|해도 되나요)|(?:선택|결정|알려)\s*해?\s*주세요[.?]?$|(?:shall I|should I|may I|can I|do you want me to) (?:proceed|start|implement|continue|apply|make)/i.test(tail))
    return '질문에 답변해 주세요.';
  if (/(?:무엇|어떤|어느|어떻게|어디|which|what|where|how).{0,100}[?？]$/i.test(tail)
    && !completed) return '질문에 답변해 주세요.';
  const plan = /^(?:#{1,5}\s*)?(?:(?:(?:구현|작업|수정)\s*)?계획(?:입니다)?|(?:implementation )?plan)\s*[.:：]?\s*(?:\n|$)/i.test(body);
  const pending = /(?:아직 .{0,25}(?:않았|전입니다)|계획만 (?:제시|작성)|구현(?:할 예정|하겠습니다)[.!]?$|\b(?:no changes (?:made|yet)|implementation pending|plan only)\b)/i.test(tail);
  if (task.kind === 'dev' && !completed && (plan || pending))
    return '구현 결과가 없는 계획입니다. 작업 대화에서 진행 여부를 확인하세요.';
  return '';
}

function setWaiting(hub, project, task, reason) {
  if (task?.stage !== 'doing' || (reason ? task.reviewStatus === 'awaiting-input' && task.reviewNote === reason
    : task.reviewStatus !== 'awaiting-input')) return;
  hub.projects.save({ ...project, tasks: project.tasks.map(t => t.id !== task.id ? t : {
    ...t, reviewPaused: false, reviewStatus: reason ? 'awaiting-input' : '', reviewNote: reason,
  }) });
  hub.overviewStale?.();
  if (reason && task.reviewStatus !== 'awaiting-input') hub.projectEvents?.release?.(project.id);
}

module.exports = { instructions, latestReply, inputReason, setWaiting };
