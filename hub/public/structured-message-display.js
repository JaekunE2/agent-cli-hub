'use strict';

function structuredMessageText(message, fallback) {
  const text = message.text || '';
  // Historical records may already contain lossy input; never guess their contents.
  const suspect = text.includes('\ufffd') || (text.match(/\?{2,}/g) || []).length >= 8;
  const warning = suspect ? '<p class="structured-input-warning">문자 손상 의심: 저장된 원문에 대체 문자가 반복됩니다. 입력 시 인코딩을 확인하세요.</p>' : '';
  const content = warning + (fallback || md(text, message.role === 'user'));
  if (message.role !== 'user' || message.origin !== 'schedule') return content;
  return `<details class="structured-schedule-message"><summary>스케줄 자동 요청 · 지시문 보기</summary>${content}</details>`;
}
