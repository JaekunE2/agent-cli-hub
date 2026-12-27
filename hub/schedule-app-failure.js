'use strict';

const { errorKind } = require('./app-runtime');

// Logs are untrusted. Only fixed guidance can cross into schedule history.
const guidance = {
  TIMEOUT: '실행 시간이 초과됐습니다. 작업량과 스케줄 제한 시간을 확인하세요.',
  CANCELLED: '앱 실행이 취소됐습니다. 필요하면 다시 실행하세요.',
  quota: '요청 또는 사용량 한도에 도달했습니다. 앱에 지정한 계정의 잔여량과 초기화 시각을 확인하세요.',
  auth: '인증에 실패했습니다. 앱에 지정한 계정의 로그인 상태를 확인하세요.',
  access: '접근이 거부됐습니다. 계정과 작업 폴더의 권한을 확인하세요.',
  network: '연결에 실패했거나 응답이 늦습니다. 네트워크와 대상 서버 상태를 확인하세요.',
  runtime: '실행에 필요한 파일이나 프로그램을 찾지 못했습니다. 앱 설정과 설치 상태를 확인하세요.',
  port: '포트가 이미 사용 중입니다. 앱의 포트 설정을 확인하세요.',
  start: '앱 실행에 실패했습니다. 앱 설정과 입력 파일을 확인하세요.',
};

function failureKind({ reason, stderr, stdout }) {
  if (reason === 'TIMEOUT' || reason === 'CANCELLED') return reason;
  for (const value of [stderr, stdout]) {
    const text = String(value || '').slice(-32000);
    if (/\b429\b|too many requests|(?:usage|rate)[_ -]?limit|quota|resource_exhausted|한도|할당량/i.test(text)) return 'quota';
    if (/\b401\b|unauthorized|not authenticated|authentication (?:failed|required)|log[ -]?in|sign[ -]?in|invalid[_ -](?:grant|api[_ -]?key)|token.{0,48}expired|로그인|인증.{0,32}(?:실패|만료|필요)/i.test(text)) return 'auth';
    if (/\b403\b|forbidden|access denied|permission denied|EACCES|EPERM|권한.{0,32}(?:없|부족)/i.test(text)) return 'access';
    if (/ECONN|ETIMEDOUT|ENOTFOUND|network error|fetch failed|timed out|timeout/i.test(text)) return 'network';
    const kind = errorKind(text);
    if (kind !== 'start') return kind;
  }
  return 'start';
}

function appFailure(run) {
  return guidance[Object.hasOwn(guidance, run.failureKind) ? run.failureKind : failureKind(run)];
}

// Never expose arbitrary diagnostics in the inbox or on a remote client.
function publicCause(run) {
  if (!run.targetSnapshot?.appId || run.reason !== 'APP_FAILED') return '';
  const match = Object.keys(guidance).find(key => guidance[key] === run.errorSummary);
  return ({ quota:'사용량 한도 도달', auth:'앱 계정 로그인 필요', access:'접근 권한 확인',
    network:'서버 연결 확인', runtime:'실행 파일 확인', port:'포트 사용 중' })[match] || '';
}

module.exports = { appFailure, failureKind, publicCause };
