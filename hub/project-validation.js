const stages = ['planned', 'doing', 'review', 'merge', 'done'];
const agents = ['claude', 'codex', 'agy', 'cursor'];
const kinds = ['plan', 'dev', 'test', 'review', 'ops'];
const efforts = ['', 'minimal', 'low', 'medium', 'high', 'xhigh', 'ultra', 'max'];
const MODEL_RE = /^[\w.\-:/\[\]]{0,120}$/;
const { cleanReviewSettings } = require('./project-review-settings');
const VERSION_RE = /^(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})$/;
const isProjectApi = agent => agent === 'local' || agent === 'claude-api';
function cleanProjectApi(value) {
  if (value?.agent === 'claude-api' && typeof value.model === 'string' && MODEL_RE.test(value.model)
    && ['', 'low', 'medium', 'high', 'xhigh', 'max'].includes(value.effort)) {
    return { agent: value.agent, model: value.model, effort: value.effort };
  }
  if (value?.agent === 'local' && typeof value.serverId === 'string' && /^[a-zA-Z\d-]{1,80}$/.test(value.serverId)
    && !['auto', 'default-login'].includes(value.serverId)
    && typeof value.model === 'string' && value.model.trim() && value.model.length <= 200
    && ['auto', 'off', 'on', 'low', 'medium', 'high', 'xhigh', 'max'].includes(value.effort)) {
    return { agent: value.agent, serverId: value.serverId, model: value.model, effort: value.effort };
  }
  throw new Error('API 실행 설정을 확인하세요.');
}

function inferTaskKind(title = '', detail = '') {
  const t = String(title || '').trim();
  const d = String(detail || '').trim();
  if (/리뷰|교차\s*검토|코드\s*감사|아키텍처\s*감사|cross[\s-]*review|code[\s-]*audit|review|audit/i.test(t)) return 'review';
  if (/테스트|검증|점검|QA|벤치마크|단위\s*테스트|통합\s*테스트|E2E|회귀|test|verif|validat|assert|qa|benchmark/i.test(t)) return 'test';
  if (/배포|문서|가이드|매뉴얼|릴리스|패키징|CI\/CD|도커|운영|README|deploy|release|doc|readme|docker|publish|ops/i.test(t)) return 'ops';
  if (/설계|기획|정의|범위|요구\s*사항|아키텍처|스키마\s*정의|구조|분석|조사|초안|명세|plan|design|spec|architect|requir|scope|analy|research/i.test(t)) return 'plan';
  if (/개발|구현|작성|추가|연동|적용|생성|빌드|컴포넌트|API|UI|화면|기능|모듈|수정|개선|implement|build|create|add|develop|feature|integrate|code/i.test(t)) return 'dev';
  if (/테스트\s*실행|검증\s*절차|통과\s*여부\s*확인|unit\s*test|integration\s*test/i.test(d) && !/구현|개발|작성/i.test(t)) return 'test';
  return 'dev';
}

function validate(p) {
  const fail = (message) => { throw new Error(message); };
  const str = (s, max, required = false) => typeof s === 'string' && s.length <= max && (!required || s.trim());
  if (p?.summaryOnly) fail('프로젝트 상세 정보를 불러온 뒤 저장하세요.');
  if (!p || !str(p.name, 120, true) || !str(p.cwd, 1000, true) || !str(p.goal, 6000)) fail('프로젝트 이름·폴더·목표를 확인하세요.');
  if (p.decisions !== undefined && !str(p.decisions,3000)) fail('공유 결정은 3,000자 이내로 입력하세요.');
  if (p.linkedProjects !== undefined && (!Array.isArray(p.linkedProjects) || p.linkedProjects.length>12 ||
      p.linkedProjects.some(id=>typeof id!=='string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(id) || id===p.id)))
    fail('연결할 프로젝트를 확인하세요. 최대 12개까지 가능합니다.');
  if (p.agent !== undefined && p.agent !== '' && !agents.includes(p.agent)) fail('Project 기본 CLI를 확인하세요.');
  if (p.mcpFallbackAgent && !['claude', 'codex', 'agy'].includes(p.mcpFallbackAgent)) fail('필수 MCP 대체 CLI를 확인하세요.');
  if (p.account !== undefined && !str(p.account, 160)) fail('Project 기본 계정을 확인하세요.');
  if (p.useWiki !== undefined && typeof p.useWiki!=='boolean') fail('위키 참고 설정을 확인하세요.');
  if (p.autoModel !== undefined && typeof p.autoModel!=='boolean') fail('자동 모델 설정을 확인하세요.');
  if (p.model !== undefined && (!str(p.model, 120) || !MODEL_RE.test(p.model.trim()))) fail('Project 기본 모델 이름이 올바르지 않습니다.');
  if (p.effort !== undefined && !efforts.includes(String(p.effort || ''))) fail('Project 추론 성능 설정이 올바르지 않습니다.');
  if (!Array.isArray(p.termIds) || p.termIds.length > 100 || p.termIds.some(id => !str(id, 80, true))) fail('터미널 목록이 올바르지 않습니다.');
  if (!Array.isArray(p.tasks) || p.tasks.length > 200) fail('작업은 최대 200개까지 등록할 수 있습니다.');
  if (p.maxConcurrent !== undefined && (!Number.isInteger(p.maxConcurrent) || p.maxConcurrent < 1 || p.maxConcurrent > 6)) {
    fail('동시 실행 한도는 1~6 사이의 정수로 지정하세요.');
  }
  const versions = p.versions ?? [];
  if (!Array.isArray(versions)) fail('프로젝트 버전 정보가 올바르지 않습니다.');
  const versionNumbers = new Set();
  const commit = (sha) => typeof sha === 'string' && /^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(sha) ? sha : '';
  const cleanVersions = versions.map((version) => {
    if (!version || typeof version.number !== 'string' || !VERSION_RE.test(version.number) || versionNumbers.has(version.number)
      || !str(version.goal, 6000, true)) fail('버전 번호와 목표를 확인하세요. 같은 버전 번호는 한 번만 사용할 수 있습니다.');
    versionNumbers.add(version.number);
    return { number: version.number, goal: version.goal.trim(), createdAt: Number(version.createdAt) || 0,
      baseCommit: commit(version.baseCommit), completedCommit: commit(version.completedCommit),
      ...(/^[a-f0-9-]{36}$/.test(version.snapshotId || '') ? { snapshotId: version.snapshotId } : {}),
      ...(str(version.workspace, 1000, true) ? { workspace: version.workspace } : {}) };
  });
  const seen = new Set();
  for (const t of p.tasks) {
    if (!t || !str(t.id, 80, true) || seen.has(t.id) || !str(t.title, 240, true) || !str(t.detail, 6000) || !stages.includes(t.stage)) fail('작업 정보가 올바르지 않습니다.');
    if (t.kind !== undefined && t.kind !== '' && !kinds.includes(t.kind)) fail('작업 종류를 확인하세요.');
    if (!Array.isArray(t.after) || t.after.length > p.tasks.length) fail('선행 작업 목록이 올바르지 않습니다.');
    if (!str(t.termId, 80) || (t.termId && !p.termIds.includes(t.termId))) fail('작업 터미널을 프로젝트에 먼저 연결하세요.');
    if (t.agent !== undefined && t.agent !== '' && !agents.includes(t.agent)) fail('작업 CLI를 확인하세요.');
    if (t.account != null && !str(t.account, 160)) fail('작업 계정을 확인하세요.');
    if (t.model !== undefined && t.model !== null && (!str(t.model, 120) || !MODEL_RE.test(String(t.model).trim()))) fail('작업 모델 이름이 올바르지 않습니다.');
    if (t.effort !== undefined && t.effort !== null && !efforts.includes(String(t.effort || ''))) fail('작업 추론 성능 설정이 올바르지 않습니다.');
    if (t.parentId !== undefined && t.parentId !== null && !str(t.parentId, 80)) fail('상위 작업 ID가 올바르지 않습니다.');
    if (t.version && !versionNumbers.has(t.version)) fail('작업에 연결된 프로젝트 버전을 찾을 수 없습니다.');
    seen.add(t.id);
  }
  const byId = new Map(p.tasks.map(t => [t.id, t]));
  // Validate parentId hierarchy (no self-parent, must exist, no cycle)
  for (const t of p.tasks) {
    if (!t.parentId) continue;
    if (t.parentId === t.id || !byId.has(t.parentId)) fail('상위 작업을 찾을 수 없습니다.');
    const trail = new Set([t.id]);
    let cur = t.parentId;
    while (cur) {
      if (trail.has(cur)) fail('상위·서브 작업이 순환 연결될 수 없습니다.');
      trail.add(cur);
      cur = byId.get(cur)?.parentId || '';
    }
  }
  const checking = new Set(), checked = new Set();
  const { dependencies, children } = require('./project-dependencies');
  const grouped = children(p);
  function visit(id) {
    if (checked.has(id)) return;
    if (!byId.has(id)) fail('선행 작업을 찾을 수 없습니다.');
    if (checking.has(id)) fail('선행 작업이 서로를 기다리는 순환 연결은 저장할 수 없습니다.');
    checking.add(id);
    const task = byId.get(id);
    const auto = task.stage === 'planned' && !task.autoExclude && (p.autopilot || task.leaderTurnId);
    (auto ? dependencies(task, byId) : task.after).forEach(visit);
    if (auto) for (const child of grouped.get(id) || []) if (child.stage === 'planned') visit(child.id);
    checking.delete(id);
    checked.add(id);
  }
  seen.forEach(visit);
  const { paths, covers } = require('./project-ownership');
  const scopes = new Map();
  function scopeOf(task) {
    if (!task) return;
    if (scopes.has(task)) return scopes.get(task);
    const parent = scopeOf(byId.get(task.parentId));
    const scope = task.writePaths === undefined ? parent : paths(task.writePaths);
    if (parent && scope.some(file => !parent.some(dir => covers(dir, file)))) {
      fail('하위 작업의 담당 경로가 상위 작업 범위를 벗어났습니다.');
    }
    scopes.set(task, scope);
    return scope;
  }
  p.tasks.forEach(scopeOf);
  const versionOf = (task) => task.version || (task.parentId ? versionOf(byId.get(task.parentId)) : '');
  return {
    name: p.name.trim(),
    cwd: p.cwd.trim(),
    goal: p.goal,
    autopilot: !!p.autopilot,
    ...(p.decisions?.trim() && {decisions:p.decisions.trim()}),
    ...(p.linkedProjects?.length && {linkedProjects:[...new Set(p.linkedProjects)]}),
    ...(p.planFirst === true && { planFirst: true }),
    ...(p.useWiki===true && {useWiki:true}),
    ...(p.autoModel === true && { autoModel: true }),
    ...(p.nativeChecks === true && { nativeChecks: true }),
    ...(p.earlyChecks === true && { earlyChecks: true }),
    ...(p.maxConcurrent !== undefined && { maxConcurrent: p.maxConcurrent }),
    autoCloseDoneTerms: !!p.autoCloseDoneTerms,
    agent: p.agent || 'codex',
    ...(p.mcpFallbackAgent ? { mcpFallbackAgent: p.mcpFallbackAgent } : {}),
    account: p.account || '',
    model: String(p.model || '').trim(),
    effort: String(p.effort || ''),
    ...(p.reviewSettings !== undefined ? { reviewSettings: cleanReviewSettings(p.reviewSettings, cleanProjectApi) } : {}),
    ...(p.execution !== undefined && { execution: require('./project-execution-settings').executionSettings(p.execution, cleanProjectApi) }),
    termIds: [...new Set(p.termIds)],
    versions: cleanVersions,
    tasks: p.tasks.map(t => ({
      id: t.id,
      title: t.title.trim(),
      detail: t.detail,
      ...(t.checks !== undefined && { checks: require('./project-checks').checklist(t.checks) }),
      ...(scopes.get(t) && { writePaths: scopes.get(t) }),
      stage: t.stage,
      kind: kinds.includes(t.kind) ? t.kind : inferTaskKind(t.title, t.detail),
      role: typeof t.role === 'string' && kinds.includes(t.role.trim()) ? t.role.trim() : '',
      agent: t.agent || '',
      ...(t.aiChoice && {aiChoice:require('./project-auto-model').clean(t.aiChoice)}),
      account: t.account ?? null,
      model: String(t.model || '').trim(),
      effort: String(t.effort || ''),
      parentId: t.parentId ? String(t.parentId) : '',
      ...(t.parentId && { prerequisites: dependencies(t, byId) }),
      version: versionOf(t),
      ...(t.apiExecution ? { apiExecution: cleanProjectApi(t.apiExecution) } : {}),
      autoExclude: !!t.autoExclude,
      reviewStatus: ['awaiting-input', 'retry-queued', 'reviewing', 'approved', 'rejected', 'error', 'merge-pending', 'merge-integrating', 'merge-session', 'merge-blocked'].includes(t.reviewStatus) ? t.reviewStatus : '',
      mergeCommit: commit(t.mergeCommit),
      ...(t.mergeTip ? { mergeTip: commit(t.mergeTip) } : {}),
      ...(typeof t.mergeTermId === 'string' && t.mergeTermId ? { mergeTermId: t.mergeTermId.slice(0, 80) } : {}),
      mergeApprovalNote: typeof t.mergeApprovalNote === 'string' ? t.mergeApprovalNote.slice(0, 2000) : '',
      reviewPaused: t.reviewPaused === true,
      reviewNote: typeof t.reviewNote === 'string' ? t.reviewNote.slice(0, 2000) : '',
      lastOutput: typeof t.lastOutput === 'string' ? t.lastOutput.slice(0, 2000) : '',
      lastSessionId: typeof t.lastSessionId === 'string' ? t.lastSessionId.slice(0, 120) : '',
      worktreePath: typeof t.worktreePath === 'string' ? t.worktreePath.slice(0, 1000) : '',
      retryCount: Math.max(0, Math.min(20, Number(t.retryCount) || 0)),
      termId: t.termId,
      after: [...new Set(t.after)],
    })),
  };
}
module.exports = { validate, stages, agents, kinds, efforts, MODEL_RE, VERSION_RE, inferTaskKind, isProjectApi, cleanProjectApi };
