// Relay performs this check before forwarding any text, including peer replies.
const secretPatterns=[
  /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/,
  /\bsk-(?:ant-)?[a-zA-Z0-9_-]{16,}/,
  /\b(?:gh[pousr]_|github_pat_|AIza)[A-Za-z0-9_-]{20,}/,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}/,
  /Bearer\s+[A-Za-z0-9._~+/=-]{16,}/i,
  /(?:x-token|api[_-]?key|secret|password|passwd|access[_-]?token|auth[_-]?token)["']?\s*[:=]\s*["']?[^\s"',;}{\x60]{8,}/i,
]
export function hasSecrets(text){
  return secretPatterns.some(pattern=>pattern.test(text))
}
