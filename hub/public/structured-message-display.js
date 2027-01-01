'use strict';

function structuredProviderReport(report) {
  if (!report || !Number.isSafeInteger(report.requests) || report.requests < 1) return '';
  const count = n => Number.isSafeInteger(n) && n >= 0 ? n.toLocaleString() : '–';
  const {tokens, measured, requests, cache, tools, readback} = report;
  const usage = tokens && measured > 0
    ? `서버 보고 토큰 (${count(measured)}/${count(requests)}건) · 입력 ${count(tokens.input)} · 출력 ${count(tokens.output)}`
    : '토큰 미수신';
  const lines = [usage + ' · 비용 미확인'];
  if (report.emptyRetry) lines.push('빈 응답으로 도구 없이 1회 재요청');
  if (cache) {
    lines.push(`캐시 접두부 검사 ${count(cache.checks)}회 · 변경 ${count(cache.changes)}회`);
    const turns = {
      baseline:'캐시 접두부 비교 기준을 저장했습니다.',
      unchanged:'이전 턴과 시스템 지침 및 도구가 같습니다.',
      system:'이전 턴보다 시스템 지침이 달라졌습니다.',
      tools:'이전 턴보다 도구 구성이 달라졌습니다.',
      both:'이전 턴보다 시스템 지침과 도구 구성이 달라졌습니다.',
    };
    if (Object.hasOwn(turns,cache.turn)) lines.push(turns[cache.turn]);
  }
  if (tools) {
    const kinds = {compiler:'컴파일 오류', link:'링크 오류', dependency:'의존성 오류', configuration:'빌드 설정 오류', build:'빌드 실패'};
    lines.push(`반복 권고 ${count(tools.reminders)}회 · 실패 유형 ${count(tools.failureGroups)}개`);
    if (Array.isArray(tools.clusters)) for (const group of tools.clusters.slice(0, 8)) {
      if (typeof group?.key !== 'string' || !/^[a-f0-9]{64}$/i.test(group.key)) continue;
      const label = typeof group.kind === 'string' && Object.hasOwn(kinds, group.kind) ? kinds[group.kind] : '실패';
      lines.push(`${label} ${group.key.slice(0, 12)} · ${count(group.count)}회`);
    }
  }
  if (readback) lines.push(`긴 결과 임시 보관 ${count(readback.saved)}건 · 보관 불가 ${count(readback.failed)}건`);
  return `<details class="msg-token-usage structured-schedule-message" data-provider-report>
    <summary>모델 요청 ${count(requests)}건 · 사용량 및 진단</summary>
    ${lines.map(line => '<div>' + esc(line) + '</div>').join('')}</details>`;
}

function structuredMessageText(message, fallback) {
  const text = message.text || '';
  // Historical records may already contain lossy input; never guess their contents.
  const suspect = text.includes('\ufffd') || (text.match(/\?{2,}/g) || []).length >= 8;
  const warning = suspect ? '<p class="structured-input-warning">문자 손상 의심: 저장된 원문에 대체 문자가 반복됩니다. 입력 시 인코딩을 확인하세요.</p>' : '';
  const content = warning + (fallback || md(text, message.role === 'user'));
  if (message.role === 'assistant') return content + structuredProviderReport(message.providerReport);
  if (message.role !== 'user' || message.origin !== 'schedule') return content;
  return `<details class="structured-schedule-message"><summary>스케줄 자동 요청 · 지시문 보기</summary>${content}</details>`;
}
