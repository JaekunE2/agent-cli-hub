'use strict';

// Blended per-1M token estimates (USD) for quick session-level cost awareness.
const RATES_PER_M = {
  claude: { input: 3.0, output: 15.0, cacheRead: 0.3, cacheWrite: 3.75 },
  codex: { input: 2.5, output: 10.0, cacheRead: 0.625, cacheWrite: 2.5 },
  agy: { input: 1.25, output: 5.0, cacheRead: 0.3, cacheWrite: 1.25 },
  default: { input: 2.5, output: 10.0, cacheRead: 0.5, cacheWrite: 2.5 },
};

function formatTokCount(n) {
  const v = Math.max(0, Number(n) || 0);
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${Math.round(v / 1_000)}K`;
  return String(Math.round(v));
}

function summarizeSessionTokens(agent, tokens) {
  if (!tokens || typeof tokens !== 'object') return null;
  const input = Math.max(0, Number(tokens.input) || 0);
  const output = Math.max(0, Number(tokens.output) || 0);
  const cacheRead = Math.max(0, Number(tokens.cacheRead) || 0);
  const cacheWrite = Math.max(0, Number(tokens.cacheWrite) || 0);
  const total = Math.max(input + output + cacheRead + cacheWrite, Number(tokens.total) || 0);
  if (total <= 0) return null;

  const rate = RATES_PER_M[String(agent || '').toLowerCase()] || RATES_PER_M.default;
  const estUsdRaw = (input * rate.input + output * rate.output + cacheRead * rate.cacheRead + cacheWrite * rate.cacheWrite) / 1_000_000;
  const estUsd = estUsdRaw >= 0.1 ? Math.round(estUsdRaw * 100) / 100 : Math.round(estUsdRaw * 1000) / 1000;
  const cacheHitPct = cacheRead > 0 ? Math.round((cacheRead / Math.max(1, input + cacheRead)) * 100) : 0;

  const parts = [`${formatTokCount(total)} tok`];
  if (cacheHitPct > 0) parts.push(`캐시 ${cacheHitPct}%`);
  parts.push(`~$${estUsd.toFixed(estUsd >= 0.1 ? 2 : 3)}`);

  const detail = [
    `총 ${total.toLocaleString('en-US')} tokens`,
    `입력 ${formatTokCount(input)} · 출력 ${formatTokCount(output)}`,
    ...(cacheRead > 0 || cacheWrite > 0 ? [`캐시 읽기 ${formatTokCount(cacheRead)} (${cacheHitPct}%) · 쓰기 ${formatTokCount(cacheWrite)}`] : []),
    `추정 비용 ~$${estUsd.toFixed(estUsd >= 0.1 ? 2 : 3)} (기준 단가 추정치)`,
  ].join(' · ');

  return {
    total,
    input,
    output,
    cacheRead,
    cacheWrite,
    cacheHitPct,
    estUsd,
    label: parts.join(' · '),
    detail,
  };
}

module.exports = { summarizeSessionTokens, formatTokCount, RATES_PER_M };
