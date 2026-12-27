'use strict';

const ANSI_RE = /\x1b\[[0-9;?]*[A-Za-z]/g;

function extractApprovalHint(text) {
  const m = /(?:Allow|Run|Execute|Command|Approve)\s+(?:command\s+)?[`"']?([^\r\n`"']{2,40})[`"']?/i.exec(text);
  if (!m) return '';
  const cleaned = m[1].replace(/\s+/g, ' ').trim();
  if (/^(?:once|always|yes|no|this|the|all|to)$/i.test(cleaned)) return '';
  return cleaned.length > 28 ? `${cleaned.slice(0, 27)}…` : cleaned;
}

function classifyStallReason(term, rawTail = '') {
  if (!term || term.exited !== null || term.startupHandling || term.startupBlock === 'hooks-running') {
    return null;
  }
  const tail = String(rawTail || '').replace(ANSI_RE, '').slice(-1400);
  const idle = term.status !== 'busy';

  if (term.responseKind === 'approval') {
    const cmd = extractApprovalHint(tail);
    return {
      code: 'approval',
      label: cmd ? `승인 필요 · ${cmd}` : '승인 필요',
      hint: '명령 실행 승인 대기 중',
    };
  }
  if (term.responseKind === 'selection') {
    return { code: 'selection', label: '선택 대기', hint: '옵션 선택이 필요합니다' };
  }
  if (term.startupBlock === 'login' || ((idle || term.needsInput) && /(?:please log in|sign in to continue|authentication required|re-authenticate|oauth token expired)/i.test(tail))) {
    return { code: 'auth', label: '로그인 필요', hint: 'CLI 계정 재인증이 필요합니다' };
  }
  if (term.startupBlock === 'hooks-menu') {
    return { code: 'hooks', label: '훅 설정 확인 필요', hint: '프로젝트 훅 설정 확인이 필요합니다' };
  }
  if ((idle || term.needsInput) && /(?:rate limit|too many requests|\bHTTP 429\b|usage limit reached|quota exceeded|limit resets? (?:in|at)\s+\d)/i.test(tail)) {
    return { code: 'rate_limit', label: '레이트 리밋 대기', hint: '사용량 제한으로 대기 중입니다' };
  }
  if ((idle || term.needsInput) && /(?:context (?:window|limit|full)|9[0-9]%\s*(?:context|used)|auto-?compact(?:ing)?\s+(?:required|recommended|soon))/i.test(tail)) {
    return { code: 'context_full', label: '컨텍스트 한도 근접 (/compact)', hint: '대화가 길어져 /compact를 권장합니다' };
  }
  if (idle && (term.turnStoppedAt || term.turnAborted)) {
    return { code: 'aborted', label: '중단됨 (재개 가능)', hint: '직전 턴이 중단되었습니다' };
  }
  if (idle && Number(term.lastInputAt || 0) > 0 && (term.unreadDone || term.needsInput)
      && /(?:\bFAIL\b|\b[1-9]\d*\s+failing|\b[1-9]\d*\s+failed\b|AssertionError|exit code [1-9])/i.test(tail)) {
    return { code: 'test_fail', label: '테스트·명령 실패 확인', hint: '실패한 테스트나 명령 출력을 확인하세요' };
  }
  if (term.needsInput) {
    return { code: 'input', label: '입력 필요', hint: '사용자 응답을 기다리고 있습니다' };
  }
  return null;
}

module.exports = { classifyStallReason };
