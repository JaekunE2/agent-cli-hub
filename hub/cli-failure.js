'use strict';

const { redactSecrets } = require('./ai-delegation');

function cliFailure(stderr, stdout, exitCode) {
  const source = String(stderr || stdout || '');
  const lines = source.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const line = lines.find(line => /^(?:error[: ]|AGY_ERROR:|Error:|\{"error"\s*:)/i.test(line))
    || lines.find(line => /error|failed|exception|denied|enoent/i.test(line)) || lines.at(-1) || '';
  const detail = redactSecrets(line).slice(0, 350);
  let code = 'CLI_FAILED';
  if (/not logged in|unauthorized|\b401\b|login required|authentication|invalid api key|expired token/i.test(line)) code = 'CLI_AUTH';
  else if (/quota.{0,50}(?:reached|exceeded|exhausted)|(?:insufficient|exhausted).{0,30}(?:quota|credits)|usage limit.{0,30}(?:reached|exceeded)|hit your usage limit/i.test(line)) code = 'CLI_QUOTA_EXHAUSTED';
  else if (/rate.?limit|too many requests|resource_exhausted|(?:http|status|code)\D{0,8}429\b/i.test(line)) code = 'CLI_RATE_LIMIT';
  else if (/invalid model selection|model.{0,80}(?:not recognized|not found|not supported)|unsupported model/i.test(line)) code = 'CLI_MODEL_UNAVAILABLE';
  else if (/ECONNREFUSED|ECONNRESET|ETIMEDOUT|fetch failed|connection.{0,20}(?:failed|closed|reset)|(?:HTTP|status)\D{0,8}50[234]\b/i.test(line)) code = 'CLI_CONNECTION';
  return Object.assign(new Error(detail ? `CLI 실행 오류 (종료 코드 ${exitCode}): ${detail}` : `CLI 실행 실패 (종료 코드 ${exitCode}).`), { code });
}

module.exports = { cliFailure };
