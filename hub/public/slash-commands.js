'use strict';

const hubSlashCommands = [
  ['schedule', '스케줄 만들기', /스케줄|hub-schedule/],
  ['calendar', '캘린더 일정 등록', /일정|캘린더|event|cal/],
  ['todo', '할 일 등록', /할일|task/],
  ['app', '앱 등록 · 가져오기 · 실행', /앱|apps/],
  ['branch', '현재 세션 분기', /분기|fork|fork-session|hub-branch/],
  ['switch', '현재 세션 계정 · CLI 전환', /전환|hub-switch/],
  ['new', '새 세션 열기', /새세션|hub-new/],
  ['resume', '이전 세션 찾기', /이어하기/],
  ['notice', '허브 공지 등록', /공지/],
  ['usage', 'AI 사용량 보기', /사용량/],
  ['gpu', 'GPU 대기열 보기'],
  ['mcp', 'Hub MCP 서버 관리'],
  ['skills', 'Hub 스킬 관리'],
  ['model', '현재 세션 실행 설정', /effort/],
  ['sidechat', '사이드 채팅 열기', /사이드채팅|btw/],
  ['before', '먼저 다른 AI에 묻고 그 결과로 작업 (/before @codex 내용)', /before|선행/],
  ['after', '현재 작업 완료 후 다른 AI로 자동 검토 (/after @claude 내용)', /after|후행/],
  ['compare', '여러 AI에 동시 실행 후 결과 비교 (/compare @claude @codex 내용)', /compare|비교/],
  ['dot', 'ChatGPT Dot에 지시 전달 · 답장 자동 반환 (/dot 내용 또는 /dot --here 내용)', /닷|dots/],
  ['nb', 'Gemini Notebook 관리 (/nb create|add|gen|note|ask)', /노트북|notebook/],
  ['android', 'Android 테스트 기기', /안드로이드/],
  ['snippet', '프롬프트 스니펫 관리', /스니펫|snippets/],
].map(([name, description, alternate]) => {
  // Aliases are input syntax and must survive UI translation.
  const aliases = [name, ...(alternate?.source.split('|') || [])];
  const preferred = typeof document !== 'undefined' && document.documentElement.lang === 'en' ? name : aliases[1] || name;
  return { command: '/' + preferred, name, description, aliases, hub: true };
});

const hubSlashAliases = new Map(hubSlashCommands.flatMap(entry =>
  entry.aliases.map(alias => [alias, entry])));

const nativeSlashCommands = {
  claude: 'compact clear context cost plan review memory permissions status help',
  codex: 'compact clear plan review diff status permissions goal fast ultrafast',
  agy: 'plan goal compact browser grill-me teamwork learn boost clear help agents permissions context',
};
const nativeDescriptions = {
  clear: ['새 대화 시작', 'Start a fresh conversation'],
  compact: ['대화 내용 요약', 'Compact the conversation'],
  context: ['컨텍스트 사용량', 'Context usage'],
  cost: ['세션 비용 확인', 'Session cost'],
  plan: ['계획 모드', 'Plan mode'],
  review: ['코드 검토', 'Review code'],
  memory: ['메모리 관리', 'Manage memory'],
  permissions: ['권한 설정', 'Manage permissions'],
  status: ['세션 상태', 'Session status'],
  help: ['도움말', 'Help'],
  diff: ['변경 내용 비교', 'View changes'],
  goal: ['작업 목표 설정', 'Set a goal'],
  fast: ['Fast 속도 전환', 'Toggle Fast mode'],
  ultrafast: ['Ultrafast 속도 전환', 'Toggle Ultrafast mode'],
  browser: ['브라우저 작업', 'Browser task'],
  'grill-me': ['질문으로 요구사항 구체화', 'Clarify requirements'],
  teamwork: ['협업 요청', 'Team task'],
  learn: ['학습 모드', 'Learning mode'],
  boost: ['부스트 모드', 'Boost mode'],
  agents: ['에이전트 관리', 'Manage agents'],
};
function nativeDescription(name) {
  const en = typeof document !== 'undefined' && document.documentElement.lang === 'en';
  return nativeDescriptions[name]?.[en ? 1 : 0] || '';
}
const terminalMenuCommands = new Set('memory permissions status help agents diff fast ultrafast'.split(' '));
const composableHubCommands = new Set(['before', 'after']);
const composableNativeCommands = new Set(['plan', 'goal', 'boost', 'grill-me', 'teamwork', 'browser']);
const singleOnlyNativeCommands = new Set(['compact', 'clear', 'context', 'cost', 'review', 'memory', 'permissions', 'status', 'help', 'diff', 'agents', 'fast', 'ultrafast']);

function isComposableSlash(entryOrToken) {
  if (!entryOrToken) return false;
  if (typeof entryOrToken === 'string') {
    const clean = entryOrToken.trim().toLowerCase();
    if (!clean.startsWith('/')) return false;
    const key = clean.slice(1);
    const hub = hubSlashEntry(key);
    if (hub) return composableHubCommands.has(hub.name);
    if (composableNativeCommands.has(key)) return true;
    return !singleOnlyNativeCommands.has(key);
  }
  if (entryOrToken.customSnippet) return true;
  if (entryOrToken.hub) return composableHubCommands.has(entryOrToken.name);
  if (entryOrToken.tui) return false;
  const key = String(entryOrToken.command || '').replace(/^\//, '').toLowerCase();
  if (composableNativeCommands.has(key)) return true;
  return !singleOnlyNativeCommands.has(key);
}

function slashInput(value) {
  const match = /^\s*\/([\p{L}\p{N}_.:-]+)(?:\s+([\s\S]*))?$/u.exec(value);
  return match && { key: match[1].toLowerCase(), args: (match[2] || '').trim() };
}

function hubSlashEntry(token) {
  return hubSlashAliases.get(token.toLowerCase().replace(/^(?:\/?prompts:|[/$])/, ''));
}

function slashCatalog(agent, discovered = []) {
  const names = (nativeSlashCommands[agent] || '').split(' ').filter(Boolean);
  const builtins = names.map(name => ({ command: '/' + name, description: nativeDescription(name),
    clearsChat: name === 'clear', tui: terminalMenuCommands.has(name), takesArgs: name === 'goal' }));
  const unique = new Map();
  for (const entry of [...builtins, ...discovered]) {
    const { command } = entry;
    const key = command.toLowerCase();
    if (!hubSlashEntry(command) && !unique.has(key)) unique.set(key, entry);
  }
  return [...hubSlashCommands, ...unique.values()];
}

function nativeSlashEntry(value, catalog) {
  const parsed = slashInput(value);
  if (!parsed || hubSlashEntry(parsed.key)) return null;
  const entry = catalog.find(item => !item.hub && item.command.toLowerCase() === '/' + parsed.key);
  if (!entry) return null;
  if (entry.clearsChat && !/[\r\n\t]/.test(value)) {
    return { ...entry, text: parsed.args ? entry.command + ' ' + parsed.args : entry.command };
  }
  if (entry.command === '/goal') {
    const args = parsed.args.replace(/\s*[\r\n\t]\s*/g, ' ');
    return { ...entry, text: args ? `${entry.command} ${args}` : entry.command };
  }
  return /[\r\n\t]/.test(value) ? null : { ...entry, text: value.trim() };
}
