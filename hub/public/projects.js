let projectId = '', projectTab = 'board';
const projectRecentPlan = new Map();

async function openProjectWiki(p) {
  try {
    const {showWiki} = await import(`${hubRelayPrefix}/group-wiki.js?project=1`);
    if (state.sel.kind === 'projects' && state.sel.id === p.id) showWiki(p,document.body,true);
  } catch (e) {
    toast('프로젝트 위키를 열지 못했습니다. ' + e.message,4000,'danger');
  }
}
const subChatSeenKey = (projectId, taskId, chatId) => `ach.subchat-seen:${projectId}:${taskId}:${chatId}`;
const projectStages = [['planned', '대기'], ['doing', '진행'], ['review', '검토'], ['merge', '병합'], ['done', '완료']];
const projectTaskKinds = [['plan', '설계·기획'], ['dev', '개발·구현'], ['test', '테스트·검증'], ['review', '교차 리뷰·감사'], ['ops', '배포·문서']];
const projectViews = [
  ['design', '작업 설계', '목표와 작업을 정의하고 편집합니다.'],
  ['board', '칸반 보드', '작업을 상태별로 보고 옮깁니다.'],
  ['flow', '작업 흐름', '선행 작업과 의존성을 확인합니다.'],
  ['refs', '산출물', '이 프로젝트의 산출물과 레퍼런스를 확인합니다.'],
  ['versions', '버전 이력', '작업 파일을 버전으로 저장하고 이전 버전에서 이어 작업합니다.'],
  ['floorplan', '코드 구조', '코드 구성과 주요 연결을 확인합니다.'],
  ['git', 'Git 현황', '브랜치 노선도와 변경분(Diff)을 읽기 전용으로 확인합니다.'],
  ['resources', '리소스 · 서버', '이 프로젝트가 사용하는 서버 · 데이터 · 프로그램 · 활성 세션과 GPU 작업을 묶어서 확인합니다.'],
  ['collab', '팀 협업', '프로젝트 내 질문·답장·공지·담당·상태 구독·공동 검토와 실제 대화 그래프를 확인합니다.'],
  ['terms', '터미널 모아보기', '이 프로젝트에서 열린 터미널을 확인합니다.'],
];
const newTaskId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');

function taskKindOf(t) {
  if (t?.kind && projectTaskKinds.some(([k]) => k === t.kind)) return t.kind;
  const title = String(t?.title || '').trim();
  const detail = String(t?.detail || '').trim();
  if (/리뷰|교차\s*검토|코드\s*감사|아키텍처\s*감사|cross[\s-]*review|code[\s-]*audit|review|audit/i.test(title)) return 'review';
  if (/테스트|검증|점검|QA|벤치마크|단위\s*테스트|통합\s*테스트|E2E|회귀|test|verif|validat|assert|qa|benchmark/i.test(title)) return 'test';
  if (/배포|문서|가이드|매뉴얼|릴리스|패키징|CI\/CD|도커|운영|README|deploy|release|doc|readme|docker|publish|ops/i.test(title)) return 'ops';
  if (/설계|기획|정의|범위|요구\s*사항|아키텍처|스키마\s*정의|구조|분석|조사|초안|명세|plan|design|spec|architect|requir|scope|analy|research/i.test(title)) return 'plan';
  if (/개발|구현|작성|추가|연동|적용|생성|빌드|컴포넌트|API|UI|화면|기능|모듈|수정|개선|implement|build|create|add|develop|feature|integrate|code/i.test(title)) return 'dev';
  if (/테스트\s*실행|검증\s*절차|통과\s*여부\s*확인|unit\s*test|integration\s*test/i.test(detail)) return 'test';
  return 'dev';
}

function kindBadgeHTML(t, short = false) {
  const k = taskKindOf(t);
  const label = projectTaskKinds.find(([id]) => id === k)?.[1] || '개발·구현';
  const shown = short ? ({ review:'검토', dev:'개발', ops:'운영', test:'검증', plan:'설계' })[k] || label : label;
  const kindTip = `작업 종류: ${label}`;
  return `<span class="badge kind-${esc(k)}" title="${esc(kindTip)}">${esc(shown)}</span>`;
}

function projectDraft({ scope, ...draft }) {
  if (!scope) return draft;
  const edited = new Map(draft.tasks.map((task) => [task.id, { ...task, version: scope.number }]));
  const removed = new Set(scope.allTasks.filter((task) => (task.version || '') === scope.number && !edited.has(task.id)).map((task) => task.id));
  draft.tasks = scope.allTasks.filter((task) => !removed.has(task.id)).map((task) => {
    const next = edited.get(task.id) || task;
    edited.delete(task.id);
    if (!removed.size) return next;
    return { ...next, parentId: removed.has(next.parentId) ? '' : next.parentId, after: next.after.filter((id) => !removed.has(id)) };
  }).concat([...edited.values()]);
  return draft;
}

async function saveProject(p, tab, version, onSaved) {
  const gen = viewGen;
  const r = await api('/api/projects', { method: 'POST', body: projectDraft(p) });
  if (r.error) throw new Error(r.error);
  if (!r.project?.id) throw new Error('저장 결과를 확인할 수 없습니다. 프로젝트를 다시 열어 확인하세요.');
  onSaved?.(r.project);
  if (p.snapshotVersion || p.restoreVersion) {
    const saved = r.project;
    state.projects = state.projects.map(row => row.id === saved.id && !(row.revision > saved.revision)
      ? { ...row, ...saved } : row);
    if (state.sel.kind === 'projects' && state.sel.id === saved.id && gen === viewGen) {
      await openProject(saved.id, tab || projectTab, version);
    }
    return;
  }
  if (Array.isArray(r.autoStarted) && r.autoStarted.length) {
    toast(`자동 진행: 후속 작업 ${r.autoStarted.length}개 터미널을 시작했습니다.`);
    if (typeof refreshOverview === 'function') refreshOverview();
  }
  if (typeof refreshProjects === 'function') await refreshProjects();
  if (gen === viewGen) openProject(r.project.id, tab || (p.id ? projectTab : 'board'), version);
}

function projectVersionPreference(id, version) {
  if (!id) return '';
  const key = `ach.project-version:${id}`;
  try {
    if (version !== undefined) localStorage.setItem(key, version);
    return localStorage.getItem(key) || '';
  } catch { return ''; }
}

function openProject(id = projectId, tab = projectTab, version) {
  version = version ?? (state.sel.kind === 'projects' && state.sel.id === id ? state.sel.version || '' : projectVersionPreference(id));
  if (typeof preserveProjectLeaderFocus === 'function') preserveProjectLeaderFocus(id);
  return select({ kind: 'projects', id, ...(version ? { version } : {}) }, tab);
}

function scopedProject(p, number) {
  const version = p.versions?.find((entry) => entry.number === number);
  return { ...p, tasks: p.tasks.filter((task) => (task.version || '') === (version?.number || '')),
    scope: { number: version?.number || '', version, allTasks: p.tasks } };
}

function projectWorkspaceReason(p,t) {
  if(t.worktreePath)return '기존 격리 폴더 · '+t.worktreePath;
  if(p.scope?.version?.workspace)return '버전 폴더 · '+p.scope.version.workspace;
  if(t.writePaths?.length===0)return '원본 폴더 · 읽기 전용';
  if(t.stage==='planned' && p.worktreeIsolation!==false && (p.autopilot||t.leaderTurnId)){
    if(t.writePaths?.length)return 'Git 격리 폴더 생성 예정 · 담당 파일 보호';
    if(p.tasks.some(other=>other!==t && other.stage!=='done'))return '병렬 실행 시 Git 격리 폴더 생성';
  }
  return '원본 폴더 · '+p.cwd;
}
function projectAttentionReason(t) {
  if(t.stage==='done')return '';
  if(t.reviewStatus==='awaiting-input')return '답변 대기';
  if(t.reviewStatus==='merge-blocked')return '병합 차단';
  if(t.launchBlock)return t.launchBlock.message || '실행 차단';
  if(t.scopeAlert)return '작업 범위 확인';
  if(t.reviewPaused || t.reviewStatus==='error')return t.reviewNote || '검토 필요';
  return '';
}
function projectOverviewHTML(project) {
  const linked=(project.linkedProjects||[]).map(id=>state.projects.find(p=>p.id===id)).filter(Boolean);
  const tasks=project.tasks;
  if(!tasks.length && !linked.length && !project.decisions) return '';
  const count=(list,stage)=>list.filter(t=>t.stage===stage).length;
  const waits=tasks.filter(projectAttentionReason).sort((a,b)=>
    Number(b.reviewStatus==='awaiting-input')-Number(a.reviewStatus==='awaiting-input'));
  const evidence=tasks.flatMap(t=>t.reviewRun?.verification?.items || t.checkResults || []);
  const criteria=tasks.reduce((n,t)=>n+(t.checks?.length||0),0);
  const estimate=typeof projectFinishEstimate==='function' && projectFinishEstimate(project);
  const remaining=tasks.filter(t=>t.stage!=='done');
  const delay=remaining.some(t=>t.reviewStatus==='retry-queued'||t.retryCount)?'재시도':
    remaining.some(t=>t.reviewRun?.started && t.stage==='review')?'검증 진행 중':'';
  const eta=project.pausedAt?'일시정지':waits.some(t=>t.reviewStatus==='awaiting-input')?'응답 대기':
    waits.length?'확인 대기':estimate?'예상 완료 '+new Date(estimate).toLocaleString(undefined,{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):
    remaining.some(t=>t.stage!=='planned')?'예상 시각 계산 중':'';
  const scope=projectTokenTotals(project);
  const hints=[scope?.total?.total && '누적 토큰 '+reportedTokens(scope),
    scope?.unmeasured && '미집계 '+scope.unmeasured+'건',
    Number.isFinite(scope?.estimateUsd) && '추정 비용 $'+scope.estimateUsd.toFixed(3),
    eta,delay].filter(Boolean);
  if(!linked.length && !waits.length && !project.decisions && !criteria && !hints.length)return '';
  const lines=[waits.length && '확인 필요 '+waits.length, linked.length && '연결 프로젝트 '+linked.length+'개',
    project.decisions && '결정 사항',criteria && '검증 결과',hints.length && '작업 통계'].filter(Boolean);
  return `<details class="pj-review-target pj-overview"${linked.length||waits.length?' data-priority':''}><summary>${lines.join(' · ')}</summary>
    ${hints.length?`<p class="ums" style="font-variant-numeric:tabular-nums">현재 버전 · ${esc(hints.join(' · '))}</p>`:''}
    ${project.decisions?`<p>${esc(project.decisions)}</p>`:''}
    ${criteria?`<p>검증 통과 ${evidence.filter(r=>r.verdict==='APPROVE').length}/${criteria}건</p>`:''}
    ${waits.map(t=>`<button class="ghost btn-sm" type="button" data-attention-task="${esc(t.id)}">${esc(t.title)} · ${esc(projectAttentionReason(t).slice(0,100))} ↗</button>`).join('')}
    ${linked.map(p=>`<button type="button" class="ghost btn-sm" data-linked-project="${esc(p.id)}" title="${esc(p.cwd)}">${esc(p.name)} · 전체 ${count(p.tasks,'done')}/${p.tasks.length} 완료 ↗</button>`).join('')}
  </details>`;
}

function projectTokenTotals(p) {
  if (!p.scope || !p.versions?.length) return p.tokens || {};
  return p.tokens?.byVersion?.[p.scope.number] || {};
}

function stageBadgeHTML(stage) {
  const label = projectStages.find((x) => x[0] === stage)?.[1] || stage;
  return `<span class="badge st-${esc(stage)}">${esc(label)}</span>`;
}

function tokFmt(n) {
  return typeof fmtTok === 'function' ? fmtTok(n) : String(n || 0);
}

// Compute hierarchical rollup token data for any task (own tokens + all descendant subtasks' tokens rolled up to top!)
function taskTokenRollupOf(p, taskId) {
  const pre = p?.tokens?.rollupByTask?.[taskId];
  if (pre) return pre;
  const byTask = p?.tokens?.byTask || {};
  const tasks = p?.tasks || [];
  const desc = typeof taskDescendants === 'function' ? taskDescendants(tasks, taskId) : new Set([taskId]);
  const empty = () => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 });
  const add = (dst, src) => {
    if (!src) return dst;
    dst.input += Number(src.input) || 0;
    dst.output += Number(src.output) || 0;
    dst.cacheRead += Number(src.cacheRead) || 0;
    dst.cacheWrite += Number(src.cacheWrite) || 0;
    dst.total += Number(src.total) || 0;
    return dst;
  };
  const total = empty(), today = empty(), ownTotal = empty(), subTotal = empty();
  const byAgent = {};
  let sessions = 0, subSessions = 0, todayUnmeasured = 0;
  for (const id of desc) {
    const entry = byTask[id];
    if (!entry) continue;
    add(total, entry.total);
    add(today, entry.today);
    todayUnmeasured += entry.todayUnmeasured || 0;
    if (id === taskId) add(ownTotal, entry.total);
    else { add(subTotal, entry.total); subSessions += entry.sessions || 0; }
    sessions += entry.sessions || 0;
    for (const [ag, v] of Object.entries(entry.byAgent || {})) add(byAgent[ag] ||= empty(), v);
  }
  return { total, today:today.total ? today : undefined, todayUnmeasured, ownTotal, subTotal, byAgent, sessions, subSessions, subtaskCount: Math.max(0, desc.size - 1) };
}
window.taskTokenRollupOf = taskTokenRollupOf;

function reportedTokens(roll) {
  const sum = roll.sessions || roll.total?.total ? tokFmt(roll.total?.total) : '미집계';
  const n = roll.today?.total;
  const partial = roll.todayUnmeasured ? '일부 미확인' : '';
  const today = Number.isFinite(n) ? ['오늘', tokFmt(n), partial].filter(Boolean).join(' ')
    : partial ? '오늘 미확인' : '';
  return [sum, today].filter(Boolean).join(' · ');
}

function taskTokenBadgeHTML(p, task, compact = false) {
  const roll = taskTokenRollupOf(p, task.id);
  const tot = roll.total?.total || 0;
  if (!roll.sessions && !tot) return compact ? '' : '<span class="badge tok-badge">토큰 미집계</span>';
  const own = roll.ownTotal?.total || 0;
  const sub = roll.subTotal?.total || 0;
  const hasSubs = (roll.subtaskCount || 0) > 0;
  const tipParts = [
    `누적 토큰: ${tot.toLocaleString()} (입력 ${(roll.total?.input || 0).toLocaleString()} · 출력 ${(roll.total?.output || 0).toLocaleString()})`,
    hasSubs ? `최상위 태스크 합산 — 본 작업 ${own.toLocaleString()} + 하위 서브태스크(${roll.subtaskCount}개) ${sub.toLocaleString()}` : '',
    roll.sessions ? `집계 세션 ${roll.sessions}개` : '아직 실행된 CLI 토큰 기록 없음',
  ].filter(Boolean);
  const label = '누적 토큰 ' + reportedTokens(roll) +
    (!compact && hasSubs && sub > 0 ? ` (서브 +${tokFmt(sub)})` : '');
  return `<span class="badge tok-badge${tot > 0 ? ' active' : ''}" style="white-space:normal;max-inline-size:100%" title="${esc(tipParts.join(' · '))}">${esc(label)}</span>`;
}
window.taskTokenBadgeHTML = taskTokenBadgeHTML;

function projectCostLabel(row){
  if(!row)return '';
  const usd=row.estimateUsd;
  const value=Number.isFinite(usd)?'약 $'+usd.toFixed(usd<.01?6:3):'비용 미확인';
  return value+(row.unpricedTokens?' · 단가 미반영 '+tokFmt(row.unpricedTokens)+' 토큰':'');
}
function openProjectTokensDrawer(p) {
  const tk = projectTokenTotals(p);
  const t = tk.total || { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 };
  const scope = p.versions?.length && p.scope ? (p.scope.number ? `v${p.scope.number}` : '기본 작업') : '프로젝트 전체';
  const measured = tk.sessions || 0;
  const roles={plan:'메인 설계',execution:'작업 실행',retry:'재시도',review:'검토',mixed:'실행·재시도 합산',unknown:'역할 미확인'};
  const breakdown=Object.entries(tk.byRole||{}).map(([role,row])=>
    `<div class="drw-kv"><span>${roles[role]||'기타'}</span><b>${reportedTokens(row)}${row.unmeasured?' · 미집계 '+row.unmeasured+'건':''} · ${projectCostLabel(row)}</b></div>`).join('');
  const other=(state.projects||[]).filter(x=>x.id!==p.id).flatMap(x=>x.tasks).filter(t=>t.stage==='doing').length;
  const whole=p.tokens;
  const summary = `<div class="drw-kv"><span>프로젝트 누적 · 재시도 포함</span><b>${projectCostLabel(whole)}</b></div>
    <div class="ums">세션 중복 제외 · 사용량 미수신 ${whole?.unmeasured??0}건 · API 환산 추정치로 실제 청구액과 다를 수 있습니다.</div>
    ${tk!==whole?`<div class="drw-kv"><span>${esc(scope)}</span><b>${projectCostLabel(tk)}</b></div>`:''}
    ${breakdown}<div class="ums">다른 프로젝트 진행 카드 ${other}개 · 현재 프로젝트 동시 실행 한도 ${p.maxConcurrent||2}개</div><div class="ums">${esc(scope)} · 하위 작업 포함 · 집계 ${measured}개${tk.unmeasured == null ? '' : ` · 미집계 ${tk.unmeasured}개`}</div>`;
  const drawer = html => openDrawer({ title: `${p.name}${p.versions?.length ? ` · ${scope}` : ''} · 누적 토큰`, bodyHTML: summary + html, footerHTML: '<button data-drw-close>닫기</button>', width: 500 });
  if (!t.total) return drawer(measured
    ? '<div class="drw-kv"><span>총 토큰</span><b>0</b></div>'
    : '<div class="empty">집계된 세션 없음</div>');
  const agEntries = Object.entries(tk.byAgent || {}).filter(([, v]) => (v?.total || 0) > 0).sort((a, b) => (b[1].total || 0) - (a[1].total || 0));
  const allIds = new Set((p.tasks || []).map((x) => x.id));
  const topTasks = (p.tasks || []).filter((x) => !(x.parentId && allIds.has(x.parentId)));
  const agRows = agEntries.map(([ag, v]) => `<div class="drw-kv">
    <span class="row" style="gap:7px">${typeof agentIcon === 'function' ? agentIcon(ag) : ''}${esc(providerName(ag))}</span>
    <b>${tokFmt(v.total)} <span style="font-weight:400;color:var(--muted);font-size:11.5px">(입력 ${tokFmt(v.input)} · 출력 ${tokFmt(v.output)}${v.cacheRead ? ` · 캐시 ${tokFmt(v.cacheRead)}` : ''})</span></b>
  </div>`).join('') || '<div class="empty" style="padding:0">아직 집계된 CLI 토큰 기록이 없습니다.</div>';

  const taskRows = topTasks.map(task => ({ task, roll: taskTokenRollupOf(p, task.id) }))
    .filter(({ roll }) => roll.total.total > 0).sort((a, b) => b.roll.total.total - a.roll.total.total)
    .map(({ task, roll }) => {
    const subs = (p.tasks || []).filter((x) => x.parentId === task.id);
    const chips = Object.entries(roll.byAgent || {}).filter(([, v]) => (v?.total || 0) > 0)
      .map(([ag, v]) => `<span class="badge">${esc(providerName(ag))} ${tokFmt(v.total)}</span>`).join('');
    const subBreakdown = subs.length
      ? `<div style="margin-top:4px;padding-left:10px;border-left:2px solid var(--line);display:flex;flex-direction:column;gap:3px;font-size:12px;color:var(--muted)">
          <div>본 작업: <b class="mono">${roll.sessions > roll.subSessions ? tokFmt(roll.ownTotal.total) : '미집계'}</b> · 하위 서브 합산(${subs.length}개): <b class="mono">${roll.subSessions ? tokFmt(roll.subTotal.total) : '미집계'}</b></div>
          ${subs.map((st) => {
            const stRoll = taskTokenRollupOf(p, st.id);
            return `<div class="row" style="justify-content:space-between"><span>↳ ${esc(st.title)}</span><span class="mono">${reportedTokens(stRoll)}</span></div>`;
          }).join('')}
        </div>`
      : '';
    return `<div style="padding:9px 0;border-top:1px solid var(--line)">
      <div class="row" style="justify-content:space-between"><span class="row" style="gap:6px">${kindBadgeHTML(task)}<b>${esc(task.title)}</b>${subs.length ? `<span class="badge">서브 ${subs.length}</span>` : ''}</span><b class="mono">${reportedTokens(roll)} · ${projectCostLabel(roll)}</b></div>
      ${chips ? `<div class="pj-tok-sub">${chips}</div>` : ''}
      ${subBreakdown}
    </div>`;
  }).join('');

  const body = `
    <div class="drw-sec">
      <div class="drw-lbl">누적 토큰 합계 (CLI 변경·서브 개발·하위 태스크 전체 합산)</div>
      <div class="drw-kv"><span>총 토큰</span><b class="mono" style="font-size:15px;font-variant-numeric:tabular-nums">${reportedTokens(tk)}</b></div>
      <div class="drw-kv"><span>입력 / 출력</span><b class="mono">${tokFmt(t.input)} / ${tokFmt(t.output)}</b></div>
      <div class="drw-kv"><span>캐시 읽기 / 쓰기</span><b class="mono">${tokFmt(t.cacheRead)} / ${tokFmt(t.cacheWrite)}</b></div>
    </div>
    <div class="drw-sec">
      <div class="drw-lbl">CLI별 누적 사용량</div>
      <div>${agRows}</div>
    </div>
    ${taskRows ? `<div class="drw-sec">
      <div class="drw-lbl">작업별 누적 사용량 · 하위 작업 포함</div>
      <div>${taskRows}</div>
    </div>` : ''}`;
  drawer(body);
}

function projectFileRunLinksHTML(p, taskId) {
  const runs = (p.fileRuns || []).filter((run) => run.taskId === taskId && run.startedAt).reverse();
  if (!runs.length) return '';
  return `<div class="drw-sec"><div class="drw-lbl">파일 스냅샷</div>${runs.map((run) => `<div class="row">
    <button type="button" class="btn-sm" data-drw-file-run="${esc(run.id)}" data-phase="start">시작 스냅샷</button>
    ${run.finishedAt ? `<button type="button" class="btn-sm" data-drw-file-run="${esc(run.id)}" data-phase="finish">완료 스냅샷</button>` : ''}
    <span class="ums">${new Date(run.startedAt).toLocaleString()}</span>
    ${run.error ? `<span class="ums">${esc(run.error)}</span>` : ''}
  </div>`).join('')}</div>`;
}

// Unified Right Detail Drawer for any Project Task (includes embedded Chat-Based Sub-Development Workspace!)
function openProjectTaskDrawer(p, task, focusSubChat = false, preferredChat, onClose, replyDraft) {
  if (!task) return;
  const ico = window.UI_ICO || {};
  const all = p.scope?.allTasks || p.tasks;
  const visible = new Set(p.tasks.map(t=>t.id));
  const byId = new Map(all.map(t=>[t.id,t]));
  const deps = (task.prerequisites || task.after || []).map(id=>byId.get(id));
  const followers = all.filter(t=>(t.prerequisites || t.after || []).includes(task.id));
  // Advisory only. Existing scheduling and workspace checks remain authoritative.
  const normal = s=>String(s||'').trim().replace(/\s+/g,' ').toLowerCase();
  const paths = t=>new Set((String(t.detail||'')+' '+t.title)
    .match(/[a-zA-Z0-9_가-힣./\\-]+\.(?:[cm]?[jt]sx?|py|rs|go|css|html|json|java|cs|cpp|md|yaml|yml)\b/gi)
    ?.map(s=>s.replace(/\\/g,'/').replace(/^\.\//,'').toLowerCase()));
  const own=paths(task), overlaps=[], duplicates=[], parallel=[];
  const ready=t=>t.stage==='planned' && (t.prerequisites||t.after||[]).every(id=>byId.get(id)?.stage==='done');
  const candidate=ready(task)||task.stage==='doing';
  for(const t of p.tasks){
    if(t.id===task.id || t.stage==='done') continue;
    if(normal(t.title) && normal(t.title)===normal(task.title)) duplicates.push(t);
    else if(own.size && [...paths(t)].some(path=>own.has(path))) overlaps.push(t);
    else if(candidate && ready(t) && !t.parentId && !task.parentId) parallel.push(t);
  }
  const links = (label,rows) => rows.length ? `<div class="drw-sec pj-linked-tasks">
    <div class="drw-lbl">${label} (${rows.length})</div>
    ${rows.map(t=>{
      if (!t) return '<small class="err">연결된 카드를 찾을 수 없습니다.</small>';
      const local = visible.has(t.id);
      const owner = t.apiExecution || effectiveTaskConfig(p,t);
      const meta = [t.version && 'v'+t.version, projectApiName(owner.agent)].filter(Boolean).join(' · ');
      return `<button type="button" class="ghost" ${local?'data-drw-open-sub="'+esc(t.id)+'"':'disabled'}>
        ${stageBadgeHTML(t.stage)}<span>${esc(t.title)}</span><small>${esc(meta)}</small></button>`;
    }).join('')}
  </div>` : '';
  const parent = task.parentId ? p.tasks.find((x) => x.id === task.parentId) : null;
  const subs = p.tasks.filter((x) => x.parentId === task.id);
  const term = projectTaskTerm(p, task);
  const cfg = effectiveTaskConfig(p, task);
  const plannedBy = projectApiName(p.execution?.plan?.agent || task.apiExecution?.agent || cfg.agent);
  const ag = term?.agent || cfg.agent;
  const taskRoll = taskTokenRollupOf(p, task.id);
  const taskTokChips = Object.entries(taskRoll.byAgent || {}).filter(([, v]) => (v?.total || 0) > 0)
    .map(([a, v]) => `<span class="badge">${esc(providerName(a))} ${tokFmt(v.total)}</span>`).join('');
  const stageSeg = projectStages.map(([st, lbl]) =>
    `<button type="button" data-drw-stage="${st}" aria-pressed="${task.stage === st}" class="${task.stage === st ? 'on' : ''}">${lbl}</button>`
  ).join('');
  const summaries = new Map((task.childResults?.items || []).map(item => [item.taskId, item]));
  const childLabels = { done:'완료 보고', failed:'실패', cancelled:'취소', delayed:'대기', running:'실행', review:'검토', planned:'예정' };
  const counts = Object.entries(task.childResults?.counts || {}).map(([state, n]) => `${childLabels[state] || state} ${n}건`);
  const subRowsHTML = subs.map((st) => {
    const result = summaries.get(st.id);
    const sTerm = projectTaskTerm(p, st);
    const sCfg = st.apiExecution || effectiveTaskConfig(p, st);
    const sRoll = taskTokenRollupOf(p, st.id);
    return `<div class="pj-drw-sub-item">
      <button type="button" class="pj-drw-sub-main ghost" data-drw-open-sub="${esc(st.id)}">
        <span class="pj-drw-sub-title">${kindBadgeHTML(st)} ${esc(st.title)}</span>
        <span class="pj-drw-sub-meta">${stageBadgeHTML(st.stage)}<span>${esc([projectApiName(sCfg.agent), sCfg.model, sCfg.effort].filter(Boolean).join(' · '))}</span>${projectLastRunHTML(st)}<span class="badge tok-badge${sRoll.total.total > 0 ? ' active' : ''}">토큰 ${reportedTokens(sRoll)}</span></span>
        ${result ? `<span class="pj-drw-sub-meta" data-child-status="${esc(result.status)}">${esc(result.reason)}${result.startedAt ? ' · 실행 ' + esc(result.attempt.slice(0,8)) : ''}</span>` : ''}
      </button>
      <button type="button" class="btn-sm" data-drw-start-sub="${esc(st.id)}">${sTerm ? '열기 ↗' : '시작'}</button>
    </div>`;
  }).join('');
  const cliLine = (task.apiExecution ? [projectApiName(task.apiExecution.agent), task.apiExecution.model, task.apiExecution.effort]
    : [providerName(ag), term?.account?.label || (cfg.account || ''), cfg.model || '', cfg.effort ? `추론 ${cfg.effort}` : '']).filter(Boolean).join(' · ');
  const body = `
    <div class="drw-sec pj-card-owner">
      <div><span class="badge st-${esc(task.stage)}">${esc(projectStages.find(([s]) => s === task.stage)?.[1] || task.stage)}</span>
        ${task.version || p.scope?.number ? `<span class="ums">v${esc(task.version || p.scope.number)}</span>` : ''}
        <b>${esc(cliLine)}</b></div>
      <button type="button" class="btn-sm" data-drw-assign>실행 설정</button>
    </div>
    ${task.worktreePath?'<button type="button" class="ghost btn-sm" data-worktree-state>격리 폴더 정리 가능 여부 확인</button>':''}
    <div class="ums" data-workspace-reason>${esc(projectWorkspaceReason(p,task))}${task.lastRun?.decisionVersion?' · 결정 '+esc(task.lastRun.decisionVersion):''}</div>
    ${projectReplyHTML()}
    ${task.lastRun || task.launchBlock ? `<div class="drw-sec"><div class="row">${projectLastRunHTML(task)}</div></div>` : ''}
    <div data-project-run-history></div>
    <div data-drw-file-runs>${projectFileRunLinksHTML(p, task.id)}</div>
    ${parent ? `<div class="drw-sec"><div class="drw-lbl">상위 작업</div><button type="button" class="ghost btn-sm" data-drw-open-sub="${esc(parent.id)}">↳ ${esc(parent.title)}</button></div>` : ''}
    <div class="drw-sec">
      <div class="row" style="justify-content:space-between">
        <div class="row" style="gap:6px"><span class="drw-lbl" style="margin:0">작업 종류 · 진행 단계</span>${kindBadgeHTML(task)}
          <span aria-live="polite" data-handoff-task="${esc(task.id)}" data-handoff-revision="${esc(p.revision)}">${projectHandoffBadgeHTML(task)}</span>
        </div>
      </div>
      <div class="seg" role="group" aria-label="작업 단계 선택">${stageSeg}</div>
    </div>
    ${(task.reviewStatus || task.reviewPaused || task.reviewNote || task.retryCount || task.lastOutput || ['doing', 'review'].includes(task.stage) || task.worktreePath) ? `<div class="drw-sec">
      <div class="row" style="gap:6px;flex-wrap:wrap;justify-content:space-between">
        <div class="row" style="gap:6px;flex-wrap:wrap">
          <span class="drw-lbl" style="margin:0">진행 · 검토 상태 및 사유</span>
          ${typeof projectLiveStatusBadgeHTML === 'function' ? projectLiveStatusBadgeHTML(p, task) : ''}
          ${projectReviewBadgeHTML(task, false)}
        </div>
        ${projectStageActionHTML(task, p)}
      </div>
      ${typeof projectReviewNoteHTML === 'function' ? projectReviewNoteHTML(task, false) : ''}
      ${task.lastOutput ? `<details class="pj-last-out"><summary>에이전트 최종 출력 요약 보기</summary><pre>${esc(task.lastOutput)}</pre></details>` : ''}
    </div>` : ''}
    <div class="drw-sec">
      <div class="drw-lbl">작업 지시 · 완료 기준</div>
      ${task.detail ? `<div class="pj-task-instructions">${projectTaskTextHTML(task.detail)}</div>` : '<div class="ums">아직 작성된 작업 지시가 없습니다. 아래 수정 버튼으로 추가할 수 있습니다.</div>'}
    </div>
    <div class="drw-sec">
      ${projectAISelection(cfg.aiChoice)}
      <div data-task-checks>${projectChecksHTML(task,true)}</div>
      ${task.checks?.length ? '<div class="row"><small class="ums">세부 판정과 직접 실행한 테스트 결과는 별도로 기록됩니다.</small><button class="btn-sm" type="button" data-open-evidence>실행 근거 보기</button></div>' : ''}
      <div data-task-timing>${typeof projectTaskTimingHTML === 'function' ? projectTaskTimingHTML(task) : ''}</div>
    </div>
    <div class="drw-sec" data-task-verification></div>
    <div class="drw-sec" data-project-task-result></div>
    ${!['review', 'merge'].includes(task.stage) && (!p.scope?.version?.snapshotId || p.scope.version.workspace) ? projectImprovementHTML(p, task) : ''}
    <section class="drw-sec pj-subchat-section" aria-labelledby="subChatTitle">
      <div class="pj-subchat-heading">
        <h3 id="subChatTitle">${ico.chat || ''} 별도 개발 대화</h3>
        <select id="scAgentPick" class="btn-sm" aria-label="서브 개발 CLI 선택">
          ${['codex', 'claude', 'agy'].map((id) => `<option value="${id}" ${(cfg.agent === id || (cfg.agent === 'cursor' && id === 'codex')) ? 'selected' : ''}>${esc(providerName(id))}</option>`).join('')}
        </select>
      </div>
      <div class="pj-subchat" id="subChatHost">
        <div class="pj-subchat-search" id="subChatSearch" hidden>
          <input type="search" aria-label="서브 개발 채팅 검색" placeholder="채팅 이름·메시지 검색">
        </div>
        <div class="pj-subchat-hd" id="subChatHead" hidden></div>
        <div class="pj-subchat-msgs" id="subChatMsgs" hidden></div>
        <form class="pj-subchat-bar" id="subChatForm">
          <textarea id="subChatIn" rows="1" aria-label="서브 개발 메시지" aria-describedby="subChatKeys" title="Enter 전송 · Shift+Enter 줄바꿈" placeholder="질문 또는 수정 요청"></textarea>
          <button type="submit" class="${focusSubChat ? 'primary' : ''}" id="subChatSend">전송</button>
        </form>
      </div>
      <p class="ums pj-subchat-keys" id="subChatKeys">작업 폴더 공유 · 대화는 별도 저장</p>
      <div data-sc-failures hidden></div>
      <div class="row" data-sc-recovery hidden>
        <span class="ums" role="status"></span>
        <button type="button" class="btn-sm" data-sc-check>다시 확인</button>
        <button type="button" class="btn-sm" data-sc-resend hidden>같은 요청 다시 보내기</button>
      </div>
    </section>
    <details class="drw-sec pj-subchat-vault">
      <summary class="drw-lbl">Vault 적용 기록</summary>
      <div data-vault-runs class="ums">적용 기록을 불러오는 중…</div>
    </details>
    ${task.lastRun?.apiChatId && task.stage !== 'doing' ? '<button type="button" class="btn-sm" data-drw-api-chat>작업 대화 열기</button>' : ''}
    ${!parent ? `<div class="drw-sec">
      <div class="row" style="justify-content:space-between">
        <div class="drw-lbl" style="margin:0">하위 서브태스크 (${subs.length})</div>
        <div class="row" style="gap:6px">
          <button type="button" class="btn-sm" data-drw-ai-sub title="선택한 CLI 또는 API로 검증 기준을 포함한 하위 작업 2~12개 설계">${ico.spark || ''} AI 서브 분해${p.execution?.plan ? ' · ' + esc(plannedBy) : ''}</button>
          <button type="button" class="btn-sm" data-drw-add-sub>${ico.plus || ''} 서브 추가</button>
        </div>
      </div>
      ${counts.length ? `<div class="ums" role="status" data-child-results>${esc(counts.join(' · '))}</div>` : ''}
      <div data-sub-progress></div>
      <div style="display:flex;flex-direction:column;gap:6px">${subRowsHTML || '<div class="empty" style="padding:4px 0">필요하면 큰 작업을 하위 서브태스크로 쪼개서 관리할 수도 있습니다.</div>'}</div>
    </div>` : ''}
    <div class="drw-sec">
      <div class="drw-lbl">태스크 누적 토큰 (본 작업 + 하위 서브태스크·서브 개발 최상위 합산)</div>
      <div class="drw-kv"><span>최상위 합산 총 토큰</span><b class="mono">${taskRoll.sessions ? `${reportedTokens(taskRoll)} 토큰 <span style="font-weight:400;color:var(--muted);font-size:11.5px">(입력 ${tokFmt(taskRoll.total.input)} · 출력 ${tokFmt(taskRoll.total.output)} · 세션 ${taskRoll.sessions}개)</span>` : '미집계'}</b></div>
      ${subs.length ? `<div class="drw-kv"><span>본 작업 / 하위 서브태스크(${subs.length}개)</span><b class="mono">${taskRoll.sessions > taskRoll.subSessions ? tokFmt(taskRoll.ownTotal.total) : '미집계'} / ${taskRoll.subSessions ? tokFmt(taskRoll.subTotal.total) : '미집계'}</b></div>` : ''}
      ${taskTokChips ? `<div class="pj-tok-sub">${taskTokChips}</div>` : ''}
    </div>
    ${links('선행 작업',deps)}
    ${links('후속 작업',followers)}
    ${links('제목 중복 확인',duplicates)}
    ${links('동일 파일 언급',overlaps)}
    ${links('병렬 후보',parallel.slice(0,4))}`;
  const foot = `
    <button type="button" class="danger ghost" data-drw-del>${ico.trash || ''} 삭제</button>
    <span class="sp"></span>
    <button type="button" data-drw-edit>${ico.edit || ''} 수정</button>
    ${term ? '<button type="button" class="btn-sm" data-drw-start>메인 터미널 열기 ↗</button>'
      : task.stage === 'planned' ? projectStartWait(p, task)
        ? '<span class="ums">' + esc(projectStartWait(p, task)) + '</span>'
        : '<button type="button" class="primary" data-drw-start>' + (task.apiExecution ? 'API 작업 시작' : '메인 터미널 시작') + '</button>'
      : task.stage === 'done' && (!p.scope?.version?.snapshotId || p.scope.version.workspace)
        ? '<button type="button" class="primary" data-drw-follow>후속 지시</button>' : ''}`;
  const d = openDrawer({ title: task.title, bodyHTML: body, footerHTML: foot, width: 600, onClose });
  const inspectTree=$('[data-worktree-state]',d);
  if(inspectTree)inspectTree.onclick=async()=>{
    inspectTree.disabled=true;
    inspectTree.textContent='격리 폴더 확인 중…';
    try{
      const result=await api('/api/projects/worktree-status?'+new URLSearchParams({id:p.id,task:task.id}),{requireOk:true});
      inspectTree.textContent=result.state+' · 다시 확인';
    }catch(e){inspectTree.textContent='다시 확인';toast(e.message,4000,'danger');}
    finally{inspectTree.disabled=false;}
  };
  mountProjectRunHistory($('[data-project-run-history]', d), p, task);
  mountProjectReply(d, p.id, task.id, replyDraft && { text: replyDraft, termId: task.lastRun?.termId, sessionId: task.lastRun?.apiChatId });
  mountProjectImprovement(d, p, task);
  mountProjectTaskResult(d, p, task);
  if (typeof mountTaskVerification === 'function') mountTaskVerification($('[data-task-verification]', d), p, task);

  d.addEventListener('click', async (e) => {
    const snapshot = e.target.closest('[data-drw-file-run]');
    if (snapshot) {
      d.close();
      await openProject(p.id, 'versions', '');
      const row = document.querySelector(`[data-file-run="${snapshot.dataset.drwFileRun}"] [data-file-run-phase="${snapshot.dataset.phase}"]`);
      row?.scrollIntoView({ block: 'center' });
      row?.querySelector('[data-file-run-view]')?.focus({ preventScroll: true });
      return;
    }
    const action = e.target.closest('[data-start-task]');
    if (action) {
      if (task.stage === 'review' || task.stage === 'merge') return requestProjectReview(p, task, action, d);
      d.close();
      return runProjectCardAction(p, task, action);
    }
    if (e.target.closest('[data-drw-follow]')) {
      const section = $('[data-project-improvement]', d);
      section.open = true;
      $('textarea', section).focus();
      return;
    }
    const stBtn = e.target.closest('[data-drw-stage]');
    if (stBtn) {
      const nextStage = stBtn.dataset.drwStage;
      if (nextStage === task.stage) return;
      d.close();
      saveProject({ ...p, tasks: p.tasks.map((t) => (t.id === task.id ? { ...t, stage: nextStage } : t)) }).catch((er) => toast(er.message, 5000, 'danger'));
      return;
    }
    const openSub = e.target.closest('[data-drw-open-sub]');
    if (openSub) {
      const target = p.tasks.find((x) => x.id === openSub.dataset.drwOpenSub);
      if (target) { d.close(); openProjectTaskDrawer(p, target); }
      return;
    }
    const startSub = e.target.closest('[data-drw-start-sub]');
    if (startSub) {
      const target = p.tasks.find((x) => x.id === startSub.dataset.drwStartSub);
      if (target) { d.close(); runProjectCardAction(p, target, startSub); }
      return;
    }
    if (e.target.closest('[data-drw-add-sub]')) { d.close(); return taskForm(p, null, false, task.id); }
    const aiSubBtn = e.target.closest('[data-drw-ai-sub]');
    if (aiSubBtn) {
      const progHost = d.querySelector('[data-sub-progress]');
      aiSubBtn.disabled = true;
      try {
        const { r } = await runPlanWithProgress(
          progHost,
          plannedBy,
          () => api('/api/projects/subtasks', {
            method: 'POST',
            body: { projectId: p.id, taskId: task.id, expectedPlanner: p.execution?.plan || null,
              ...(!task.apiExecution && !p.execution?.plan && {
              agent: cfg.agent, account: cfg.account, model: cfg.model, effort: cfg.effort }) },
          }),
          '서브 개발 단계 분해 중…',
        );
        if (!Array.isArray(r.tasks) || !r.tasks.length) throw new Error(r.error || '서브 작업을 생성하지 못했습니다.');
        const saved = await api('/api/projects', { method: 'POST', body: projectDraft({ ...p, tasks: [...p.tasks, ...r.tasks] }) });
        if (saved.error) throw new Error(saved.error);
        if (typeof refreshProjects === 'function') await refreshProjects();
        toast(`서브 개발 작업 ${r.tasks.length}개를 추가했습니다`);
        d.close();
        openProject(saved.project.id, projectTab);
        const freshTask = saved.project.tasks.find((x) => x.id === task.id);
        if (freshTask) openProjectTaskDrawer(scopedProject(saved.project, freshTask.version), freshTask);
      } catch (er) {
        if (progHost) progHost.textContent = '';
        toast(er.message, 6000, 'danger');
      } finally {
        if (aiSubBtn.isConnected) aiSubBtn.disabled = false;
      }
      return;
    }
    if (e.target.closest('[data-drw-assign]')) { d.close(); return taskForm(p, task, true); }
    if (e.target.closest('[data-drw-api-chat]')) { d.close(); return select({ kind: 'structured', id: task.lastRun.apiChatId }); }
    if (e.target.closest('[data-drw-edit]')) { d.close(); return taskForm(p, task); }
    if (e.target.closest('[data-drw-del]')) {
      const subCnt = typeof taskDescendants === 'function' ? taskDescendants(p.tasks, task.id).size - 1 : 0;
      const msg = subCnt > 0
        ? `이 작업과 하위 서브 작업 ${subCnt}개를 함께 삭제할까요?`
        : '이 작업을 삭제하고 다른 카드에 연결된 선행 작업에서도 제거할까요?';
      if (!await confirmHubMessage(msg)) return;
      d.close();
      const tasks = typeof removeTaskCascade === 'function'
        ? removeTaskCascade(p, task.id)
        : p.tasks.filter((t) => t.id !== task.id).map((t) => ({ ...t, after: t.after.filter((id) => id !== task.id) }));
      saveProject({ ...p, tasks }).catch((er) => toast(er.message, 5000, 'danger'));
      return;
    }
    const startBtn = e.target.closest('[data-drw-start]');
    if (startBtn) {
      d.close();
      startProjectTask(p, task, startBtn, { openTerminal: true });
    }
  });
  mountTaskSubChat(d, p, task, cfg, focusSubChat, preferredChat);
  return d;
}

function paintTaskVaultRuns(host, runs) {
  const areas = { terminal: '터미널', plan: '작업 설계', subchat: '서브 채팅', review: '자동 검토' };
  const reasons = {
    missing: '자원 파일 없음', empty: '내용 없음', disabled: '자원 비활성화',
    'unsupported-target': 'CLI 적용 대상에서 제외', 'unsupported-cli': '지원되지 않는 CLI 실행 환경',
    'autoload-disabled': 'Vault 자동 적용 꺼짐', 'sync-failed': 'CLI 설정 동기화 실패',
    'mcp-missing': 'MCP가 Vault에 등록되지 않음', 'mcp-invalid': 'MCP 실행 명령 또는 URL 누락',
    'mcp-unsupported': 'CLI 또는 스킬의 적용 대상에서 제외됨',
    'mcp-disabled': 'MCP 자동 활성화가 허용되지 않음', 'mcp-activation-failed': 'MCP 구성 활성화 실패',
    'mcp-unreachable': 'MCP 초기 연결에 실패함', 'mcp-config-changed': '확인 중 MCP 설정이 변경됨',
  };
  host.innerHTML = runs.slice().sort((a, b) => b.at - a.at).map((run) => `
    <details>
      <summary>${esc(areas[run.area] || run.area)} · ${esc(providerName(run.agent))} · ${esc(new Date(run.at).toLocaleString())}</summary>
      <div>${run.applied.length ? `<span>적용 자원</span> · ${run.applied.map(esc).join(', ')}` : '적용된 자원 없음'}</div>
      ${run.omitted.length ? `<ul>${run.omitted.map(({ id, reason }) => `<li>${esc(id)} · ${esc(reasons[reason] || reason)}</li>`).join('')}</ul>` : ''}
      ${run.error ? `<div>${esc(reasons[run.error] || run.error)}</div>` : ''}
    </details>`).join('') || '기록된 실행이 없습니다.';
}

function mountTaskSubChat(d, p, task, cfg, focusSubChat, preferredChat) {
  const ico = window.UI_ICO || {};
  const headEl = $('#subChatHead', d);
  const msgsEl = $('#subChatMsgs', d);
  const formEl = $('#subChatForm', d);
  const inEl = $('#subChatIn', d);
  const sendBtn = $('#subChatSend', d);
  const agPick = $('#scAgentPick', d);
  const search = $('#subChatSearch input', d);
  const recovery = $('[data-sc-recovery]', d);
  const recoveryStatus = $('[role=status]', recovery);
  const resend = $('[data-sc-resend]', recovery);
  const vaultHost = d.querySelector('[data-vault-runs]');
  if (!headEl || !msgsEl || !formEl || !inEl) return;

  let chats = Array.isArray(p.subChats?.[task.id]) ? [...p.subChats[task.id]] : [];
  const viewKey = `ach.subchat:${p.id}:${task.id}`;
  let savedView;
  try { savedView = JSON.parse(sessionStorage.getItem(viewKey)); } catch {}
  let activeChatId = savedView?.id === '' || chats.some(chat => chat.id === savedView?.id)
    ? savedView.id : chats[chats.length - 1]?.id ?? null;
  if (preferredChat) activeChatId = preferredChat;
  let activeTurn = null;
  let submission = null;
  let pending = savedView?.pending || null;
  const failures = $('[data-sc-failures]', d);
  const rejected = new Map((Array.isArray(savedView?.rejected) ? savedView.rejected : [])
    .filter(r => r && typeof r.prompt === 'string' && typeof r.requestId === 'string').map(r => [r.requestId, r]));
  let lastFailures = '';
  let pendingMissing = false;
  let requestReceipts = false;
  let pollTimer = null;
  let syncing = false, syncAgain = false;
  let branching = false;
  let messageActions = false;
  let isolatedBranches = false;
  let managedWorkspaces = false;
  let workspaceApproval = false;
  let confirmTurns = false;
  let chatRevision = 0, snapshotRevision = -1, snapshotTag = '', loadError = false;
  let vaultRunCount = -1;
  let lastHeader = '';
  const followMessages = ChatFeed.follow(msgsEl, inEl);
  const drafts = new Map(Object.entries(savedView?.drafts || {}).filter(([, value]) => typeof value === 'string'));
  const saveView = () => {
    if (!d.isConnected) return;
    if (activeChatId !== null) {
      if (inEl.value) drafts.set(activeChatId, inEl.value);
      else drafts.delete(activeChatId);
    }
    const early = activeChatId === null ? inEl.value : undefined;
    try { sessionStorage.setItem(viewKey, JSON.stringify({ id: activeChatId ?? savedView?.id, early, drafts: Object.fromEntries(drafts), pending, rejected: [...rejected.values()] })); } catch {}
  };
  // A new conversation only gets its permanent id after the first request.
  const adoptChatId = (from, id) => {
    if (from !== '' || !id) return;
    const next = activeChatId === from ? inEl.value : drafts.get(from);
    if (next && !drafts.has(id)) drafts.set(id, next);
    drafts.delete(from);
    if (activeChatId === from) activeChatId = id;
  };
  const progress = document.createElement('div');
  progress.className = 'pj-sc-msg assistant';

  const curChat = () => chats.find((c) => c.id === activeChatId) || null;
  const renderMsgHTML = (txt) => (typeof md === 'function' ? md(String(txt || '')) : esc(String(txt || '')));
  const resizeInput = () => {
    inEl.style.height = '';
    if (inEl.value) inEl.style.height = `${inEl.scrollHeight + inEl.offsetHeight - inEl.clientHeight}px`;
  };

  const markVisibleReply = () => {
    const cur = curChat();
    const reply = cur?.messages?.at(-1);
    if (reply?.role === 'assistant' && !reply.error && reply.ts) {
      try { localStorage.setItem(subChatSeenKey(p.id, task.id, cur.id), reply.ts); } catch {}
    }
  };
  let lastReply;
  const readObserver = new IntersectionObserver(entries => {
    if (entries.some(e => e.target === lastReply && e.isIntersecting && e.intersectionRect.height > 0)) markVisibleReply();
  });
  d.addEventListener('close', () => readObserver.disconnect(), { once: true });
  const paint = () => {
    if (!d.isConnected) return;
    const cur = curChat();
    const pendingHere = submission && submission.chatId === activeChatId;
    const turn = (activeTurn?.chatId && (activeTurn.chatId === activeChatId || (pendingHere && !activeChatId)))
      ? activeTurn : pendingHere ? submission : null;
    sendBtn.disabled = !!(activeChatId === null || cur?.unloaded || submission || activeTurn || branching || pending || cur?.isolation?.closed);
    const failedHere = [...rejected.values()].filter(r => r.chatId === activeChatId);
    const failureKey = JSON.stringify([sendBtn.disabled, failedHere.map(r => r.requestId)]);
    if (failureKey !== lastFailures) {
      lastFailures = failureKey;
      failures.hidden = !failedHere.length;
      failures.innerHTML = failedHere.map(r => `<details data-sc-failed="${esc(r.requestId)}">
        <summary>미전송 · ${esc(providerName(r.agent))} · ${esc(r.prompt.slice(0, 36))}</summary>
        <div class="chat-queue-text">${esc(r.prompt)}</div>
        <button type="button" class="btn-sm" data-sc-repeat ${sendBtn.disabled ? 'disabled' : ''}>이 요청만 다시 보내기</button>
        <button type="button" class="ghost btn-sm" data-sc-forget>목록에서 지우기</button>
      </details>`).join('');
    }
    recovery.hidden = !loadError && (!pending || !!submission);
    const recoveryText = loadError ? '카드 대화를 불러오지 못했습니다.' : pendingMissing ? '서버에 접수 기록이 없습니다.' : '요청의 접수 상태를 확인해야 합니다.';
    if (recoveryStatus.textContent !== recoveryText) recoveryStatus.textContent = recoveryText;
    resend.hidden = !pendingMissing;
    resend.disabled = !!activeTurn || loadError;
    const boundary = activeChatId === null || cur?.unloaded ? (loadError ? '대화 조회 실패 · 다시 확인하세요.' : '대화 불러오는 중…') : cur?.isolation ? '격리 폴더 사용 · 대화는 별도 저장' : '작업 폴더 공유 · 대화는 별도 저장';
    const desc = $('#subChatKeys', d);
    const detail = submission || activeTurn ? '응답 중 · 다음 요청은 초안으로 저장됩니다.' : boundary;
    if (desc.textContent !== detail) desc.textContent = detail;
    if (cur && agPick) agPick.value = cur.agent || cfg.agent || 'codex';
    if (agPick) agPick.disabled = !!cur || !!pendingHere || pending?.chatId === activeChatId;
    const query = search.value.trim().toLocaleLowerCase();
    search.parentElement.hidden = chats.length < 2;
    const tabsHTML = chats.map((c, idx) => !query || c.title.toLocaleLowerCase().includes(query) ||
      (c.messages || []).some(m => m.text.toLocaleLowerCase().includes(query)) ?
      `<button type="button" class="pj-subchat-tab${c.id === activeChatId ? ' on' : ''}" aria-pressed="${c.id === activeChatId}" data-sc-tab="${esc(c.id)}" title="${esc(c.title)}">#${idx + 1} ${esc(c.title)}</button>`
      : '').join('');
    const header = `<div class="pj-subchat-tabs">
        ${tabsHTML || (query ? '<span class="ums" role="status">일치하는 채팅이 없습니다.</span>' : '')}
        <button type="button" class="ghost btn-sm" data-sc-new="1"${activeChatId === null ? ' disabled' : ''} aria-pressed="${activeChatId === ''}" title="이 태스크 안에 새 서브 개발 채팅 시작">${ico.plus || ''} 새 채팅</button>
      </div>
      <div class="row" style="gap:4px">
        ${cur?.isolation ? `<span class="badge">${cur.isolation.closed ? '정리된 격리 폴더' : '격리 작업 폴더'}</span>` : ''}
        ${cur?.isolation && isolatedBranches && !cur.isolation.closed ? `
          ${cur.isolation.kind !== 'copy' ? `<button type="button" class="ghost btn-sm" data-sc-apply-branch${turn || branching ? ' disabled' : ''}>커밋을 원본에 적용</button>` : ''}
          ${managedWorkspaces ? `<button type="button" class="ghost btn-sm" data-sc-close-workspace${turn || branching ? ' disabled' : ''}>격리 폴더 정리</button>` : ''}` : ''}
        ${cur?.isolation && (!cur.isolation.closed || cur.isolation.archivedPath) ? '<button type="button" class="ghost btn-sm" data-sc-copy-workspace>폴더 경로 복사</button>' : ''}
        ${cur?.sessionId && !cur?.isolation?.closed ? `<button type="button" class="ghost btn-sm" data-sc-open-term="${esc(cur.sessionId)}" data-sc-open-ag="${esc(cur.agent)}"${turn ? ' disabled' : ''} title="이 대화를 대화형 터미널에서 이어서 열기">${ico.external || ''} 터미널로</button>` : ''}
        ${cur && messageActions ? `<button type="button" class="ghost icon-btn btn-sm" data-sc-rename aria-label="채팅 이름 변경" title="채팅 이름 변경"${turn ? ' disabled' : ''}>${ico.edit || '이름 변경'}</button>` : ''}
        ${cur ? `<button type="button" class="ghost icon-btn btn-sm" data-sc-del="${esc(cur.id)}"${turn ? ' disabled' : ''} title="이 서브 채팅 삭제" aria-label="서브 채팅 삭제">${ico.close || '✕'}</button>` : ''}
      </div>`;
    if (header !== lastHeader) {
      const focusedTab = headEl.contains(document.activeElement) ? document.activeElement.dataset.scTab : '';
      headEl.innerHTML = lastHeader = header;
      if (focusedTab) [...headEl.querySelectorAll('[data-sc-tab]')].find(button => button.dataset.scTab === focusedTab)?.focus({ preventScroll: true });
    }
    headEl.hidden = !chats.length;

    const msgs = cur?.messages || [];
    const lastUser = msgs.findLast(msg => msg.role === 'user');
    const optimistic = pendingHere && (!lastUser || lastUser.text !== submission.prompt || lastUser.ts === submission.lastTs);
    const rows = (optimistic ? [...msgs, { role: 'user', text: submission.prompt }] : msgs).map((m, index) => {
      if (m.error) return `<div class="pj-sc-msg assistant pj-sc-error">
        <b>실행 실패</b><span>${esc(m.error)}</span>
        ${index === msgs.length - 1 && !submission && !activeTurn ? `<button type="button" class="btn-sm" data-sc-retry="${esc(m.ts)}">다시 시도</button>` : ''}
      </div>`;
      const actions = index < msgs.length && m.text ? `<div class="pj-sc-actions">
        <button type="button" class="ghost icon-btn btn-sm" data-sc-message="${index}" data-sc-action="copy" aria-label="${esc('메시지 복사')} #${index + 1}" title="메시지 복사">${ico.copy || '복사'}</button>
        <button type="button" class="ghost icon-btn btn-sm" data-sc-message="${index}" data-sc-action="quote" aria-label="${esc('이 메시지 참조')} #${index + 1}" title="${esc('이 메시지 참조')}">${ico.reply || '참조'}</button>
        ${messageActions ? `<button type="button" class="ghost icon-btn btn-sm" data-sc-message="${index}" data-sc-action="branch" aria-label="${esc('이 메시지에서 분기')} #${index + 1}" title="${esc('이 메시지에서 분기')}"${submission || activeTurn || branching ? ' disabled' : ''}>${ico.branch || '분기'}</button>` : ''}
        ${isolatedBranches ? `<button type="button" class="ghost btn-sm" data-sc-message="${index}" data-sc-action="isolate"${submission || activeTurn || branching ? ' disabled' : ''}>격리 분기</button>` : ''}
        ${messageActions && m.role === 'user' ? `<button type="button" class="ghost icon-btn btn-sm" data-sc-message="${index}" data-sc-action="edit" aria-label="${esc('수정 후 재실행')} #${index + 1}" title="${esc('수정 후 재실행')}"${submission || activeTurn || branching ? ' disabled' : ''}>${ico.edit || '수정'}</button>` : ''}
      </div>` : '';
      if (m.role === 'user') {
        const uncertain = m.turn?.state === 'unconfirmed'
          ? (cur?.sessionId ? '응답 확인 불가 · 기존 세션에서 실행 결과를 확인하세요.' : '응답 확인 불가 · CLI 실행 여부를 확인할 수 없습니다.') : '';
        return `<div class="pj-sc-msg user" data-feed-row="${index}"><div>${esc(m.text)}</div>
          ${uncertain ? `<p class="pj-sc-unconfirmed">${esc(uncertain)}</p>` : ''}
          ${uncertain && confirmTurns ? `<button type="button" class="btn-sm" data-sc-confirm-turn="${esc(m.turn.id)}">실행 종료 확인</button>` : ''}
          ${actions}</div>`;
      }
      const agName = providerName(cur?.agent || agPick?.value || cfg.agent);
      return `<div class="pj-sc-msg assistant" data-feed-row="${index}" data-feed-reply>
        <div class="pj-sc-meta">${typeof agentIcon === 'function' ? agentIcon(cur?.agent || cfg.agent) : ''}<b>${esc(agName)}</b>${actions}</div>
        <div>${renderMsgHTML(m.text)}</div>
      </div>`;
    });

    if (ChatFeed.defer(msgsEl, () => paint())) return;
    const finish = followMessages('sub:' + p.id + ':' + task.id + ':' + activeChatId,
      msgs.filter(m => m.role === 'assistant').length);
    ChatFeed.patch(msgsEl, rows);
    if (turn) {
      const sec = Math.max(0, Math.floor((turn.elapsedMs || 0) / 1000));
      const logs = (turn.logs || []).map((l) => `<div>${esc(l)}</div>`).join('');
      progress.innerHTML = `<div class="pj-sc-meta"><span class="dot busy"></span><b>${esc(providerName(turn.agent || cfg.agent))}</b> · ${esc(turn.stage || '작업 중…')} (<span data-chat-elapsed>${sec}</span>초)</div>
        ${turn.reply ? `<div class="pj-sc-partial">${esc(turn.reply)}</div>` : ''}
        ${logs ? `<div class="pj-plan-log" style="margin-top:4px">${logs}</div>` : ''}`;
      if (progress.parentNode !== msgsEl) msgsEl.append(progress);
    } else progress.remove();
    msgsEl.hidden = !rows.length && !turn;
    finish();
    const visibleReply = msgsEl.querySelector('[data-feed-reply]:last-child');
    if (lastReply !== visibleReply) {
      readObserver.disconnect();
      lastReply = visibleReply;
      if (lastReply) readObserver.observe(lastReply);
    }
  };

  msgsEl.addEventListener('click', event => {
    const confirmTurn = event.target.closest('[data-sc-confirm-turn]');
    if (confirmTurn) {
      const chatId = curChat()?.id;
      const turnId = confirmTurn.dataset.scConfirmTurn;
      projectDialog('이전 실행 종료 확인', '<p>기존 CLI에서 작업이 끝났는지 확인한 경우에만 계속하세요.</p>', async () => {
        const r = await api('/api/projects/task-chat', { method: 'POST', requireOk: true, body: {
          projectId: p.id, taskId: task.id, chatId, confirmTurn: turnId,
        } });
        chatRevision++;
        chats = r.chats;
        if (p.subChats) p.subChats[task.id] = chats;
        paint();
      }, '', '종료 확인');
      return;
    }
    const retry = event.target.closest('[data-sc-retry]');
    if (retry) { void submitMsg(retry.dataset.scRetry); return; }
    const button = event.target.closest('[data-sc-message]');
    if (!button) return;
    const index = Number(button.dataset.scMessage);
    const message = curChat()?.messages?.[index];
    if (!message?.text) return;
    if (button.dataset.scAction === 'copy') { void copyText(message.text); return; }
    if (button.dataset.scAction === 'isolate') {
      const note = workspaceApproval
        ? '현재 커밋 또는 일반 폴더의 작업 파일을 별도 보관합니다. 비밀 파일과 설치 폴더는 제외되며 원본에는 자동 반영되지 않습니다.'
        : managedWorkspaces ? 'Git 폴더는 현재 커밋에서, 일반 폴더는 파일 복사본에서 격리 작업을 시작합니다.'
        : '격리 분기는 Git 작업 폴더에서 사용할 수 있습니다.';
      projectDialog('격리 분기', `<p>${esc(note)}</p>`,
        async () => { if (!await branchChat(index, message, false, true)) return false; }, '', '격리 분기 만들기');
      return;
    }
    if (['branch', 'edit'].includes(button.dataset.scAction)) {
      void branchChat(index, message, button.dataset.scAction === 'edit');
      return;
    }
    if (inEl.disabled) return;
    const quote = window.messageQuote.normalize(message.text);
    inEl.value = `${window.messageQuote.block({ ...quote, index: index + 1 })}\n\n${inEl.value}`;
    resizeInput();
    saveView();
    inEl.focus();
    inEl.setSelectionRange(inEl.value.length, inEl.value.length);
    if (quote.truncated) toast('긴 메시지의 처음 2,400자를 인용했습니다.');
  });

  const syncFromServer = async () => {
    if (!d.isConnected) { clearTimeout(pollTimer); return; }
    if (document.hidden) return;
    if (syncing) { syncAgain = true; return; }
    syncing = true;
    const revision = chatRevision;
    try {
      const query = new URLSearchParams({ projectId: p.id, taskId: task.id, ...(pending && { requestId: pending.requestId }) });
      if (snapshotTag && revision === snapshotRevision && !pending && !loadError) query.set('since', snapshotTag);
      const r = await api('/api/projects/task-chat?' + query, { requireOk: true });
      if (!d.isConnected || revision !== chatRevision) return;
      if (r.unchanged) {
        const seconds = String(Math.max(0,Math.floor(r.elapsedMs/1000)));
        const timer = progress.querySelector('[data-chat-elapsed]');
        if (timer && timer.textContent !== seconds) timer.textContent = seconds;
        return;
      }
      loadError = false;
      snapshotTag = r.tag;
      snapshotRevision = revision;
      if (Array.isArray(r.vaultRuns) && vaultRunCount !== r.vaultRuns.length) {
        vaultRunCount = r.vaultRuns.length;
        paintTaskVaultRuns(vaultHost, r.vaultRuns);
      }
      if (Array.isArray(r.chats)) {
        chats = r.chats;
        if (p.subChats) p.subChats[task.id] = chats;
        if (activeChatId === null) {
          activeChatId = chats.some(chat => chat.id === savedView?.id) ? savedView.id : chats[chats.length - 1]?.id ?? '';
          inEl.value = [drafts.get(activeChatId), inEl.value].filter(Boolean).join('\n\n');
          resizeInput();
          saveView();
        }
      }
      activeTurn = r.active || null;
      messageActions = r.messageActions === true;
      isolatedBranches = r.isolatedBranches === true;
      managedWorkspaces = r.managedWorkspaces === true;
      workspaceApproval = r.workspaceApproval === true;
      confirmTurns = r.confirmTurns === true;
      requestReceipts = r.requestReceipts === true;
      if (pending && !submission && requestReceipts && Array.isArray(r.chats)) {
        const found = chats.find(chat => chat.id === r.receipt?.chatId || chat.messages.some(message => message.turn?.id === pending.requestId));
        if (found || r.receipt) {
          const previousId = pending.chatId;
          rejected.delete(pending.requestId);
          pending = null;
          pendingMissing = false;
          adoptChatId(previousId, found?.id || r.receipt?.chatId);
          saveView();
        } else pendingMissing = true;
      }
      paint();
    } catch {
      if (!d.isConnected || revision !== chatRevision) return;
      if (activeChatId === null || curChat()?.unloaded || pending && !submission) { loadError = true; paint(); }
      if (vaultRunCount < 0) vaultHost.textContent = 'Vault 적용 기록을 불러오지 못했습니다.';
    } finally {
      syncing = false;
      clearTimeout(pollTimer);
      if (syncAgain) { syncAgain = false; void syncFromServer(); }
      else if (d.isConnected && !document.hidden && (submission || activeTurn)) pollTimer = setTimeout(syncFromServer, 900);
    }
  };

  const moveToChat = (id) => {
    drafts.set(activeChatId, inEl.value);
    activeChatId = id;
    inEl.value = drafts.get(id) || '';
    resizeInput();
    saveView();
    paint();
  };
  const branchChat = async (index, message, edit, isolated = false) => {
    if (submission || activeTurn || branching) return false;
    const sourceId = activeChatId;
    branching = true;
    paint();
    try {
      const r = await api('/api/projects/task-chat', { method: 'POST', requireOk: true, body: {
        projectId: p.id, taskId: task.id, chatId: sourceId, branchFrom: { index, ts: message.ts, edit, isolated },
      } });
      chatRevision++;
      chats = r.chats;
      if (p.subChats) p.subChats[task.id] = chats;
      if (edit) drafts.set(r.chat.id, message.text);
      if (d.isConnected && activeChatId === sourceId) {
        moveToChat(r.chat.id);
        inEl.focus();
      }
      return true;
    } catch (error) {
      if (isolated) throw error;
      toast(error.message, 5000, 'danger');
      return false;
    }
    finally { branching = false; paint(); }
  };
  headEl.onclick = async (e) => {
    const tabBtn = e.target.closest('[data-sc-tab]');
    if (tabBtn) { moveToChat(tabBtn.dataset.scTab); return; }
    if (e.target.closest('[data-sc-new]')) {
      search.value = '';
      moveToChat('');
      inEl.focus();
      return;
    }
    if (e.target.closest('[data-sc-apply-branch]')) {
      const chat = curChat();
      if (!chat?.isolation) return;
      let approval, note = '원본에서 이어지는 분기 커밋을 적용합니다. 원본과 분기의 변경을 먼저 커밋하고, 적용할 내용을 확인하세요.';
      if (workspaceApproval) {
        if (branching || submission || activeTurn) return;
        branching = true;
        paint();
        try {
          const r = await api('/api/projects/task-chat', { method: 'POST', requireOk: true, body: {
            projectId: p.id, taskId: task.id, chatId: chat.id, previewBranch: true,
          } });
          if (!d.isConnected || activeChatId !== chat.id) return;
          const v = r.preview;
          approval = r.approval;
          note = `${v.branch} · ${v.head.slice(0, 10)} → ${v.commit.slice(0, 10)} · 변경 파일 ${v.files.length}개`;
          if (v.files.length) note += ' · ' + v.files.slice(0, 5).join(', ') + (v.files.length > 5 ? ' …' : '');
        } catch (error) {
          toast(error.message, 5000, 'danger');
          return;
        } finally { branching = false; paint(); }
      }
      projectDialog('격리 분기 커밋 적용', `<p>${esc(note)}</p>`, async () => {
        const r = await api('/api/projects/task-chat', { method: 'POST', requireOk: true, body: {
          projectId: p.id, taskId: task.id, chatId: chat.id, applyBranch: true, confirmWorkspace: approval,
        } });
        chatRevision++;
        chats = r.chats;
        if (p.subChats) p.subChats[task.id] = chats;
        paint();
        toast('격리 분기 커밋을 원본에 적용했습니다.');
      }, '', '커밋 적용');
      return;
    }
    if (e.target.closest('[data-sc-copy-workspace]')) {
      const chat = curChat();
      if (chat?.isolation) void copyText(chat.isolation.archivedPath || chat.cwd);
      return;
    }
    if (e.target.closest('[data-sc-close-workspace]')) {
      const chat = curChat();
      if (!chat?.isolation) return;
      const note = workspaceApproval
        ? '이 폴더를 쓰는 모든 하위 대화를 읽기 전용으로 전환합니다. 기록과 파일은 기존 폴더에 보관합니다.'
        : chat.isolation.kind === 'copy'
        ? '파일을 보관 폴더로 옮깁니다. 같은 폴더를 사용하는 모든 채팅의 기록은 남습니다.'
        : '미반영 변경이 없는 Git 작업 폴더를 정리합니다. 같은 폴더를 사용하는 모든 채팅의 기록은 남습니다.';
      projectDialog('격리 폴더 정리', `<p>${esc(note)}</p>`, async () => {
        const r = await api('/api/projects/task-chat', { method: 'POST', requireOk: true, body: {
          projectId: p.id, taskId: task.id, chatId: chat.id, closeWorkspace: true,
        } });
        chatRevision++;
        chats = r.chats;
        if (p.subChats) p.subChats[task.id] = chats;
        paint();
      }, '', '폴더 정리');
      return;
    }
    if (e.target.closest('[data-sc-rename]')) {
      const chat = curChat();
      if (!chat) return;
      projectDialog('채팅 이름 변경', `<label>채팅 이름<input name="title" required maxlength="120" value="${esc(chat.title)}" autofocus></label>`, async form => {
        const r = await api('/api/projects/task-chat', { method: 'PATCH', requireOk: true, body: {
          projectId: p.id, taskId: task.id, chatId: chat.id, title: form.get('title'),
        } });
        chatRevision++;
        chats = r.chats;
        if (p.subChats) p.subChats[task.id] = chats;
        search.value = '';
        paint();
      });
      return;
    }
    const delBtn = e.target.closest('[data-sc-del]');
    if (delBtn) {
      const cid = delBtn.dataset.scDel;
      const r = await api('/api/projects/task-chat', { method: 'DELETE', body: { projectId: p.id, taskId: task.id, chatId: cid } });
      if (r.error) return toast(r.error, 5000, 'danger');
      if (Array.isArray(r.chats)) {
        chatRevision++;
        chats = r.chats;
        if (p.subChats) p.subChats[task.id] = chats;
        if (activeChatId === cid) moveToChat(chats[chats.length - 1]?.id || '');
        drafts.delete(cid);
        saveView();
        paint();
      }
      return;
    }
    const termBtn = e.target.closest('[data-sc-open-term]');
    if (termBtn) {
      const sid = termBtn.dataset.scOpenTerm;
      const ag = termBtn.dataset.scOpenAg || cfg.agent || 'codex';
      const chat = curChat();
      termBtn.disabled = true;
      const t = await api('/api/term/new', { method: 'POST', body: { kind: ag, resume: sid,
        cwd: chat?.cwd || p.scope?.version?.workspace || task.worktreePath || p.cwd, ...(chat?.account ? { account: chat.account } : {}), skipPermissions: true } });
      termBtn.disabled = false;
      if (t.error) return toast(t.error, 5000, 'danger');
      d.close();
      await refreshOverview();
      select({ kind: 'term', id: t.id, project: p.id, projectVersion: task.version || '', projectTab });
    }
  };

  const submitMsg = async (retryTs = '', resendRequest = null) => {
    const prompt = resendRequest?.prompt ?? (retryTs ? curChat()?.messages?.at(-2)?.text : inEl.value.trim());
    if (!prompt || activeChatId === null || curChat()?.unloaded || submission || activeTurn || branching || (pending && !resendRequest) || curChat()?.isolation?.closed) return;
    const chosenAgent = resendRequest?.agent || (agPick ? agPick.value : (cfg.agent || 'codex'));
    const current = curChat();
    if (!resendRequest && current && current.agent !== chosenAgent) return toast('다른 CLI로 작업하려면 새 채팅을 시작하세요.', 4000, 'danger');
    const chatId = resendRequest ? resendRequest.chatId : (activeChatId = current?.id || '');
    const request = resendRequest || {
      requestId: newTaskId(), chatId, prompt, ...(retryTs ? { retryTs } : {}), agent: chosenAgent,
      ...(!chatId && chosenAgent === cfg.agent && !cfg.autoModel ? { account: cfg.account, model: cfg.model, effort: cfg.effort } : {}),
    };
    submission = { chatId, prompt, lastTs: current?.messages?.findLast(msg => msg.role === 'user')?.ts, agent: chosenAgent, stage: 'CLI 실행 준비 중…' };
    if (requestReceipts) pending = request;
    pendingMissing = false;
    if (!retryTs && !resendRequest) {
      drafts.delete(chatId);
      ChatFeed.clearSent(inEl, msgsEl);
      resizeInput();
    }
    saveView();
    paint();
    clearTimeout(pollTimer);
    pollTimer = setTimeout(syncFromServer, 900);

    let responseReceived = false;
    try {
      const r = await api('/api/projects/task-chat', {
        method: 'POST',
        body: { projectId: p.id, taskId: task.id, ...request },
      });
      responseReceived = true;
      if (r.error && !r.chat) throw new Error(r.error);
      chatRevision++;
      submission = activeTurn = null;
      pending = null;
      if (Array.isArray(r.chats)) {
        chats = r.chats;
        if (p.subChats) p.subChats[task.id] = chats;
      }
      rejected.delete(request.requestId);
      adoptChatId(chatId, r.chat?.id);
      saveView();
      if (r.tokens) {
        p.tokens = r.tokens;
      }
      paint();
      void syncFromServer();
      if (r.error) toast(r.error, 5000, 'danger');
      if (typeof refreshProjects === 'function') refreshProjects();
    } catch (er) {
      chatRevision++;
      submission = activeTurn = null;
      if (responseReceived) pending = null;
      if (d.isConnected && !pending && !retryTs) {
        rejected.set(request.requestId, request);
        saveView();
      }
      if (responseReceived && retryTs) saveView();
      void syncFromServer();
      toast(er.message, 5000, 'danger');
    } finally {
      paint();
    }
  };

  failures.onclick = e => {
    const item = rejected.get(e.target.closest('[data-sc-failed]')?.dataset.scFailed);
    if (!item || item.chatId !== activeChatId) return;
    if (e.target.closest('[data-sc-forget]')) {
      rejected.delete(item.requestId);
      saveView();
      paint();
    } else if (e.target.closest('[data-sc-repeat]') && !sendBtn.disabled) {
      void submitMsg('', item);
    }
  };
  formEl.onsubmit = (e) => { e.preventDefault(); submitMsg(); };
  $('[data-sc-check]', recovery).onclick = () => void syncFromServer();
  resend.onclick = () => { if (pendingMissing && pending) void submitMsg(pending.retryTs || '', pending); };
  inEl.addEventListener('input', () => { resizeInput(); saveView(); });
  search.addEventListener('input', () => paint());
  inEl.addEventListener('keydown', (e) => {
    if (!sendBtn.disabled && e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      submitMsg();
    }
  });

  inEl.value = [drafts.get(activeChatId), savedView?.early].filter(Boolean).join('\n\n');
  resizeInput();
  paint();
  syncFromServer();
  const resumeChat = () => { if (!document.hidden && d.isConnected) void syncFromServer(); };
  document.addEventListener('visibilitychange', resumeChat);
  window.addEventListener('online', resumeChat);
  d.addEventListener('close', () => {
    clearTimeout(pollTimer);
    document.removeEventListener('visibilitychange', resumeChat);
    window.removeEventListener('online', resumeChat);
  }, { once: true });
  if (focusSubChat) inEl.focus();
}

function projectResourcesView(p) {
  const host = $('#projectContent');
  if (!host) return;
  const ROLE_LABEL = { dataset: '데이터셋', workspace: '작업 폴더', model: '모델 · 가중치', server: '웹 · API 서버', program: '프로그램 · 도구', other: '기타 리소스' };
  const servers = Array.isArray(state.gpu?.servers) ? state.gpu.servers : [];
  const srvMap = new Map(servers.map((s) => [s.id, s]));
  const resources = Array.isArray(p.resources) ? [...p.resources] : [];
  const linkedHostIds = new Set(resources.map((r) => r.hostId).filter((id) => id && id !== 'local'));

  const normPath = (s) => String(s || '').replace(/\\/g, '/').toLowerCase().replace(/\/+$/, '');
  const pCwd = normPath(p.cwd);
  const matchTerms = (state.terms || []).filter((t) => {
    if (t.exited !== null) return false;
    const owner = t.projectTask?.projectId || t.meta?.projectTask?.projectId || projectOfTerm(t)?.id;
    if (owner) return owner === p.id;
    return p.termIds?.includes(t.id) || (t.sessionId && p.sessionIds?.includes(t.sessionId));
  });

  const gpuJobs = [...(state.gpu?.active || []), ...(state.gpu?.waiting || [])].filter((j) => {
    if (j.projectId) return j.projectId === p.id;
    const jc = normPath(j.cwd);
    if (pCwd && jc && (jc === pCwd || jc.startsWith(`${pCwd}/`))) return true;
    const gHost = String(j.gpu || j.asked || '').split(':')[0];
    return gHost && linkedHostIds.has(gHost);
  });

  const serverLabel = (hid) => {
    if (!hid || hid === 'local') return '이 PC (로컬)';
    const s = srvMap.get(hid);
    return s ? `${s.name || s.id} (${s.ssh || s.id})` : hid;
  };
  const serverBadge = (hid) => {
    if (!hid || hid === 'local') return '<span class="badge c">로컬</span>';
    const s = srvMap.get(hid);
    if (!s) return `<span class="badge">${esc(hid)}</span>`;
    const dot = s.reachable === true ? 'ok' : s.reachable === false ? 'lim' : '';
    return `<button type="button" class="badge ${dot}" data-pj-go-srv="${esc(s.id)}" style="cursor:pointer" title="서버 상세 보기">${esc(s.name || s.id)} · ${s.reachable ? '온라인' : s.reachable === false ? '오프라인' : '확인 중'} ↗</button>`;
  };

  const lastUse = r => {
    const remote = srvMap.get(r.hostId);
    const location = normPath(r.path);
    const last = Math.max(0, ...matchTerms.filter(t => {
      const dir = normPath(t.cwd);
      if (r.hostId && r.hostId !== 'local') return t.serverId === r.hostId && dir && dir === location;
      return !t.serverId && location && dir && (dir === location || dir.startsWith(location + '/'));
    }).map(t => termActivityTs(t)));
    const stamp = at => new Date(at).toLocaleString(uiLocale());
    return [remote?.checkedAt ? '서버 확인 ' + stamp(remote.checkedAt) : '', last ? '폴더 활동 ' + stamp(last) : '사용 기록 없음'].filter(Boolean).join(' · ');
  };
  const resRows = resources.length
    ? resources.map((r) => `<div class="m-row" style="cursor:default;align-items:center">
        <div class="m-row-main" style="min-width:0">
          <div class="row" style="gap:6px;flex-wrap:wrap;align-items:center">
            <span class="badge">${esc(ROLE_LABEL[r.role] || r.role)}</span>
            ${serverBadge(r.hostId)}
            ${r.path ? `<code style="font-size:12px;word-break:break-all">${esc(r.path)}</code>` : ''}
          </div>
          <span class="ums">${esc(lastUse(r))}</span>
          ${r.note ? `<div class="m-row-s" style="margin-top:2px">${esc(r.note)}</div>` : ''}
        </div>
        <button type="button" class="danger ghost btn-sm" data-pj-del-res="${esc(r.id)}" aria-label="${esc(r.path || r.hostId)} 연결 해제">연결 해제</button>
      </div>`).join('')
    : '<div class="empty" style="padding:14px">참고할 서버·폴더·프로그램을 연결할 수 있습니다.</div>';

  const termRows = matchTerms.length
    ? matchTerms.map((t) => `<div class="m-row" data-pj-go-term="${esc(t.id)}" role="button" tabindex="0">
        <span class="dot ${termStateOf(t) === 'busy' ? 'busy' : 'idle'}"></span>
        <div class="m-row-main"><div class="m-row-t">${esc(termLabel(t))}</div><div class="m-row-s">${esc(t.cwd || '')}</div></div>
        <span class="badge">${esc(t.agent || 'term')} · ${termStateOf(t) === 'busy' ? '실행 중' : '유휴'}</span>
      </div>`).join('')
    : '<div class="empty" style="padding:12px">이 프로젝트에 실행 중인 활성 세션이 없습니다.</div>';

  const jobRows = gpuJobs.length
    ? gpuJobs.map((j) => `<div class="m-row" style="cursor:default">
        <span class="dot ${['active','granted'].includes(j.status) ? 'busy' : 'idle'}"></span>
        <div class="m-row-main"><div class="m-row-t">${esc(j.label || j.id)}</div><div class="m-row-s">${esc(j.gpu || j.asked || 'auto')} · ${j.memMB ? `${j.memMB}MB` : 'VRAM 자동'}</div></div>
        <span class="badge">${['active','granted'].includes(j.status) ? '실행 중' : '대기'}</span>
      </div>`).join('')
    : '<div class="empty" style="padding:12px">이 프로젝트와 연결된 GPU 작업이 없습니다.</div>';

  host.innerHTML = `<div style="display:flex;flex-direction:column;gap:14px;padding-bottom:24px">
    <section class="sheet">
      <div class="sheet-hd">
        <h2>이 프로젝트의 리소스 <span class="badge">${resources.length}</span></h2>
        <button type="button" class="primary btn-sm" id="pjAddRes" ${resources.length >= 30 ? 'disabled' : ''}>+ 리소스 연결</button>
      </div>
      <div class="ums pj-resource-range">연결 가능한 항목 · 이 PC와 등록된 서버 ${servers.length}대 · 최대 30개</div>
      <div>${resRows}</div>
    </section>
    <section class="sheet">
      <div class="sheet-hd"><h2>이 프로젝트의 활성 세션 <span class="badge">${matchTerms.length}</span></h2></div>
      <div>${termRows}</div>
    </section>
    <section class="sheet">
      <div class="sheet-hd"><h2>연결된 폴더·서버의 GPU 작업 <span class="badge">${gpuJobs.length}</span></h2></div>
      ${gpuJobs.length ? '<p class="ums pj-resource-range">같은 폴더나 서버를 쓰는 다른 작업도 포함합니다.</p>' : ''}
      <div>${jobRows}</div>
    </section>
  </div>`;

  host.querySelectorAll('[data-pj-go-srv]').forEach((b) => {
    b.onclick = () => { state.gpuTab = 'devices'; state.gpuHostTab = b.dataset.pjGoSrv; select({ kind: 'gpu' }); };
  });
  host.querySelectorAll('[data-pj-go-term]').forEach((b) => {
    b.onclick = () => select({ kind: 'term', id: b.dataset.pjGoTerm, project: p.id, projectVersion: state.sel.version || '', projectTab: 'resources' });
    b.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); b.click(); } };
  });
  host.querySelectorAll('[data-pj-del-res]').forEach((b) => {
    b.onclick = async () => {
      const next = resources.filter((x) => x.id !== b.dataset.pjDelRes);
      const r = await api('/api/projects/resources', { method: 'POST', requireOk: true, body: { projectId: p.id, resources: next } }).catch((e) => ({ error: e.message }));
      if (r.error) return toast(r.error, 5000, 'danger');
      p.resources = r.resources;
      projectResourcesView(p);
    };
  });
  $('#pjAddRes', host)?.addEventListener('click', () => {
    const srvOpts = `<option value="local">이 PC (로컬)</option>${servers.map((s) => `<option value="${esc(s.id)}">${esc(serverLabel(s.id))}</option>`).join('')}`;
    const roleOpts = Object.entries(ROLE_LABEL).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('');
    const d = openDrawer({
      title: `리소스 · 서버 연결 · ${p.name}`,
      width: 440,
      focus: true,
      bodyHTML: `<form id="pjResForm" style="display:flex;flex-direction:column;gap:10px">
        <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px">종류
          <select id="pjResRole">${roleOpts}</select>
        </label>
        <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px">호스트 / 서버
          <select id="pjResHost">${srvOpts}</select>
        </label>
        <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px">경로 · 프로그램명 · 주소
          <input id="pjResPath" type="text" maxlength="260" required placeholder="예: /data/replica-3dgs, Blender 4.2, http://localhost:3001">
        </label>
        <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px">메모 (선택)
          <input id="pjResNote" type="text" maxlength="140" placeholder="예: 학습용 원본 데이터셋 / 전처리 도구">
        </label>
        <div class="row" style="justify-content:flex-end;gap:8px;margin-top:4px">
          <button type="button" data-drw-close>취소</button>
          <button type="submit" class="primary">연결 추가</button>
        </div>
      </form>`,
    });
    const form = $('#pjResForm', d);
    if (form) {
      form.onsubmit = async (ev) => {
        ev.preventDefault();
        const item = {
          id: `res-${Date.now().toString(36)}`,
          role: $('#pjResRole', form).value,
          hostId: $('#pjResHost', form).value,
          path: $('#pjResPath', form).value.trim(),
          note: $('#pjResNote', form).value.trim(),
        };
        if (!item.path) return;
        if (resources.some(x => x.hostId === item.hostId && x.role === item.role && x.path === item.path)) return toast('이미 연결된 항목입니다.');
        const r = await api('/api/projects/resources', { method: 'POST', requireOk: true, body: { projectId: p.id, resources: [...resources, item] } }).catch((e) => ({ error: e.message }));
        if (r.error) return toast(r.error, 5000, 'danger');
        p.resources = r.resources;
        d.close();
        toast('프로젝트 리소스를 연결했습니다');
        projectResourcesView(p);
      };
    }
  });
}

async function viewProjects() {
  const gen = viewGen;
  projectTab = projectViews.some(([id]) => id === state.tab) ? state.tab : projectTab;
  setBar('');

  const renderWithList = (projectList) => {
    if (gen !== viewGen) return null;
    const fullProject = projectList.find(x => x.id === (state.sel.id || projectId)) || projectList[0];
    if (fullProject) { projectId = fullProject.id; state.sel.id = fullProject.id; }
    if (typeof renderSide === 'function') renderSide();
    if (!fullProject) {
      const ico = window.UI_ICO || {};
      $('#view').innerHTML = `<div class="pj">
        <div class="pj-top"><div class="pj-top-left"><h1>프로젝트</h1></div></div>
        <div class="pj-empty">${window.hubAscii?.emblem?.('folder') || ''}<h2>첫 프로젝트를 시작하세요</h2><p>폴더와 목표를 정한 뒤 메인 채팅에 할 일을 알려주세요.</p><button id="firstProject" class="primary">${ico.plus || ''} 프로젝트 만들기</button></div>
      </div>`;
      $('#firstProject').onclick = () => projectForm();
      return null;
    }
    const p = scopedProject(fullProject, state.sel.version);
    const leaderAvailable = typeof mountProjectLeader === 'function';
    const current = p.scope.version;
    const unopened = current?.snapshotId && !current.workspace;
    if (state.sel.version && !current) {
      projectVersionPreference(p.id, '');
      openProject(p.id, projectTab, '');
      return null;
    }
    if (current) projectVersionPreference(p.id, current.number);
    const displayCwd = current?.workspace || (!current ? p.cwd : '');
    const total = p.tasks.length;
    const cnt = { planned: 0, doing: 0, review: 0, merge: 0, done: 0 };
    for (const t of p.tasks) cnt[t.stage] = (cnt[t.stage] || 0) + 1;
    const completedVersion = current && (current.completedCommit || (total > 0 && cnt.done === total));
    const pct = total ? Math.round((cnt.done / total) * 100) : 0;
    const completed = current ? '카드 완료' : '완료';
    const progress = `${completed} ${cnt.done}/${total}`;
    const ico = window.UI_ICO || {};
    const totalTok = reportedTokens(projectTokenTotals(p));
    const directKey = `ach.project-direct:${p.id}`;
    let showDirect = !leaderAvailable;
    let switchRequest;
    try { showDirect ||= !state.sel.plan && sessionStorage.getItem(directKey) === '1'; } catch {}
    $('#view').innerHTML = `<div class="pj">
      <h1 class="sr-only">${esc(p.name)}</h1>
      <header class="pj-top">
        <div class="pj-top-left">
          <select id="projectPick" title="${esc(p.name)}" class="pj-pick" aria-label="Project 선택">${projectList.map(x => `<option value="${esc(x.id)}" ${x.id === p.id ? 'selected' : ''}>${x.archivedAt?'[보관] ':x.pausedAt?'[일시정지] ':''}${esc(x.name)}</option>`).join('')}</select>
          ${p.versions?.length ? `<select id="projectVersionPick" class="pj-version-pick" aria-label="작업 버전">
            ${[...p.versions].reverse().map((v) => `<option value="${esc(v.number)}"${v === current ? ' selected' : ''}>v${esc(v.number)}</option>`).join('')}
            <option value=""${!current ? ' selected' : ''}>기본 작업</option>
          </select>` : ''}
          ${displayCwd ? `<button type="button" class="ghost pj-cwd" data-copy-cwd="${esc(displayCwd)}" title="${esc(displayCwd)}" aria-label="${esc(current ? '버전 작업 폴더' : base(displayCwd) || displayCwd)} 경로 복사">${ico.folder || ''}${esc(current ? '버전 작업 폴더' : base(displayCwd) || displayCwd)}</button>` : ''}
          ${current && projectTab !== 'versions' ? '<button type="button" class="ghost btn-sm" id="projectRelease">출시 상태</button>' : ''}
        </div>
        <div class="pj-top-right">
          ${total ? `<span class="pj-prog-lbl" role="progressbar" aria-label="작업 진행률" aria-valuenow="${pct}" title="${esc(progress)}">${esc(progress)}<sakuga-progress hub aria-hidden="true" value="${pct/100}"></sakuga-progress></span>` : ''}
          ${leaderAvailable ? '<button type="button" id="projectLeader" class="primary" aria-controls="projectLeaderPanel" aria-expanded="false">메인 채팅</button><button type="button" id="projectCreateVersion" class="btn-sm">새 버전</button>'
            : '<button type="button" id="projectImprove" class="primary">개선 시작</button>'}
          ${projectTab === 'versions' ? '' : unopened
            ? '<button id="projectOpenWorkspace" class="btn-sm">이 버전에서 이어 작업</button>'
            : `<button id="projectAdd" class="btn-sm">${ico.plus || ''} 작업</button>`}
          <button id="projectMore" class="ghost icon-btn" aria-label="Project 메뉴" aria-haspopup="menu" aria-expanded="false" title="작업 · 설정 · 관리">${ico.more || '⋯'}</button>
        </div>
      </header>
      <div class="pj-toolbar">
        <button class="ghost icon-btn" data-pj-prev aria-label="이전 보기" hidden>‹</button>
        <div class="tablist" role="tablist" data-keyboard-tabs aria-label="Project 보기">${projectViews.filter(([id]) => id !== 'design').map(([id, label, description]) => `<button type="button" role="tab" id="project-tab-${id}" data-pjtab="${id}" title="${description}" aria-controls="projectContent" aria-selected="${projectTab === id}" tabindex="${projectTab === id || (projectTab === 'design' && id === 'board') ? 0 : -1}" class="${projectTab === id ? 'on' : ''}">${label}</button>`).join('')}</div>
        <button class="ghost icon-btn" data-pj-next aria-label="다음 보기" hidden>›</button>
      </div>
      ${(() => {
        const board = projectTab === 'board';
        const queue = projectQueueCounts(p);
        const readyN = current || p.autopilot ? 0 : queue.ready;
        const waiting = p.tasks.filter(t => t.reviewStatus === 'awaiting-input').length;
        const answered = p.tasks.filter(t => t.reviewStatus === 'awaiting-input' && t.timeline?.at(-1)?.phase === 'reply-queued').length;
        const retry = p.tasks.filter(t => t.reviewStatus === 'retry-queued').length;
        const groups = p.tasks.filter(t => t.stage === 'doing' && !t.reviewPaused).flatMap(t => t.earlyReview || []);
        const early = state.hubDown ? 0 : groups.filter(g => g.startedAt && !g.finishedAt).length;
        const prechecked = groups.reduce((n, g) => n + (g.finishedAt && g.ok ? g.items.length : 0), 0);
        const reviewing = p.tasks.filter(t => t.stage === 'review' && !t.reviewPaused && t.reviewStatus === 'reviewing');
        const active = reviewing.filter(t => t.reviewRun?.started && !(t.reviewRun.retryAt > Date.now()));
        const batches = active.reduce((n, t) => {
          const state = t.reviewRun.verification;
          return n + (state?.parts || []).filter(ids => ids.some(id =>
            state.items.some(r => r.id === id && r.startedAt && !r.finishedAt))).length;
        }, 0);
        const native = p.tasks.reduce((n, t) => n + (t.stage === 'doing' && !t.reviewPaused && t.reviewStatus !== 'awaiting-input' ? t.nativeActivity?.active || 0 : 0), 0);
        const activity = [['진행', board ? 0 : cnt.doing - waiting], ['사전 통과', prechecked], ['CLI 하위 실행 중', state.hubDown ? 0 : native],
          ['구현 중 검증', early], ['검토 중', active.length], ['검증 묶음', batches], ['선행 작업 대기', queue.blocked],
          ['검토 대기', cnt.review - active.length - retry - p.tasks.filter(t => t.stage === 'review' && t.reviewPaused).length],
          ['병합', cnt.merge], ['답변 대기', waiting - answered], ['답장 접수 · 빈자리 대기', answered], ['재작업 대기', retry],
          ['확인 필요', p.tasks.filter(projectAttentionReason).length]].filter(([, n]) => n > 0);
        const checks = p.tasks.reduce((n, task) => n + (task.checks?.length || 0), 0);
        const passed = checks && p.tasks.reduce((n, task) => n + (task.reviewRun?.verification?.items || task.checkResults || []).filter(row => row.verdict === 'APPROVE').length, 0);
        if (!board && !activity.length && !readyN) return '';
        return `<div class="pj-activity">
          ${board ? p.tasks.some(projectAttentionReason)
            ? '<button type="button" class="ghost btn-sm" data-pj-running aria-label="확인 필요한 작업 열기"></button>'
            : '<strong data-pj-running role="status"></strong>' : ''}
          ${board ? `<button type="button" class="ghost btn-sm" data-pj-activity-toggle aria-expanded="false">진행 상세</button>` : ''}
          ${board && checks ? `<span>검증 통과 <b>${passed}/${checks}</b></span>` : ''}
          ${activity.map(([label, count]) => `<span>${label} <b>${count}</b></span>`).join('')}
          ${board ? `<label class="pj-limit" title="답변 대기 중에는 독립 작업이 빈자리를 사용합니다. 이미 실행 중인 작업은 계속됩니다.">동시 실행 한도
            <select id="projectLimit">${[1,2,3,4,5,6].map(n => `<option${n === (p.maxConcurrent || 2) ? ' selected' : ''}>${n}</option>`).join('')}</select></label>` : ''}
          ${board && !current ? `<button type="button" class="btn-sm" id="projectKickoff" aria-pressed="${!!p.autopilot}" title="${p.autopilot ? '프로젝트 자동 진행 끄기' : '프로젝트 자동 진행 켜기'}">
            ${p.autopilot ? '전체 자동 진행 켜짐' : '전체 자동 진행 꺼짐'}${queue.ready ? ' · 준비 '+queue.ready+'개' : ''}</button>` : !board && readyN ? `<span>시작 가능 ${readyN}개</span>` : ''}
          ${board ? `<div class="pj-workers" hidden></div>
            <details class="pj-times" data-pj-timeline hidden>
              <summary>실행 시간표</summary>
              <p>겹친 시간은 두 카드 이상이 함께 작성한 시간입니다. 각 단계에서는 동시에 진행된 구간을 한 번만 셉니다.</p>
              <button type="button" class="ghost btn-sm" data-pj-wait hidden></button>
              <div class="pj-time-key"><span>작성</span><span>검토</span><span>통합</span><span>준비·대기</span></div>
              <p data-pj-durations hidden></p>
              <div data-pj-bars></div>
            </details>` : ''}
        </div>`;
      })()}
      ${projectOverviewHTML(p)}
      ${leaderAvailable ? projectLeaderHTML() : ''}
      ${!unopened ? `<div data-project-direct-request${showDirect ? '' : ' hidden'}>${leaderAvailable ? '<button type="button" class="ghost btn-sm" data-main-mode>메인 에이전트에게 요청</button>' : ''}${projectImprovementHTML(p)}</div>` : ''}
      <div id="projectContent" ${projectTab === 'design' ? `role="region" aria-label="${esc('작업 설계')}"` : `role="tabpanel" aria-labelledby="project-tab-${projectTab}"`} tabindex="0"></div>
    </div>`;
    for(const b of $('#projectContent').closest('.pj').querySelectorAll('[data-attention-task]'))
      b.onclick=()=>openProjectTaskDrawer(p,p.tasks.find(t=>t.id===b.dataset.attentionTask));
    for(const b of $('#projectContent').closest('.pj').querySelectorAll('[data-linked-project]'))
      b.onclick=()=>openProject(b.dataset.linkedProject,'board');
    mountProjectImprovement($('#projectContent').closest('.pj'), p);
    $('#projectPick').onchange = e => openProject(e.target.value);
    $('#projectRelease')?.addEventListener('click', () => openProjectRelease(p));
    $('[data-copy-cwd]')?.addEventListener('click', (e) => copyText(e.currentTarget.dataset.copyCwd));
    $('#projectVersionPick')?.addEventListener('change', async (e) => {
      const nextView = viewGen + 1;
      projectVersionPreference(p.id, e.target.value);
      await openProject(p.id, projectTab === 'versions' ? 'board' : projectTab, e.target.value);
      if (viewGen === nextView && document.activeElement === document.body) $('#projectVersionPick')?.focus();
    });
    const tablist = $('.pj-toolbar [role=tablist]');
    projectStrip(tablist, '[role=tab]');
    const tabs = [...tablist.querySelectorAll('[data-pjtab]')];
    tabs.forEach(tab => {
      tab.onclick = async () => {
        const nextView = viewGen + 1;
        await openProject(p.id, tab.dataset.pjtab);
        if (viewGen === nextView && document.activeElement === document.body) {
          document.getElementById(tab.id)?.focus();
        }
      };
    });
    const togglePilot = async () => {
      const all=p.scope?.allTasks||p.tasks;
      const approved=all.filter(t=>t.leaderTurnId && !t.autoExclude && t.stage!=='done');
      const manual=all.filter(t=>!t.leaderTurnId && !t.autoExclude && t.stage==='planned');
      if(!p.autopilot && manual.length && (p.planFirst || approved.length)){
        const scope=manual.slice(0,3).map(t=>t.title).join(', ')+(manual.length>3?' 외 '+(manual.length-3)+'개':'');
        if(!await confirmHubMessage('모든 버전에 자동 진행을 켤까요?\n기존 대기 카드 '+manual.length+'개도 조건이 되면 실행됩니다.\n'+scope))return;
      }
      try{
        await saveProject({...p,autopilot:!p.autopilot});
        if(p.autopilot && approved.length)toast('이미 승인한 요청의 작업은 계속 진행됩니다.');
      }catch(error){toast(error.message,5000,'danger')}
    };
    $('button[data-pj-running]')?.addEventListener('click',()=>{
      const overview=$('.pj-overview');
      const target=overview?.querySelector('[data-attention-task]');
      if(target){overview.open=true;target.focus();}
    });
    $('#projectKickoff')?.addEventListener('click', togglePilot);
    $('[data-pj-activity-toggle]')?.addEventListener('click', e => {
      const button = e.currentTarget;
      const expand = button.getAttribute('aria-expanded') !== 'true';
      button.setAttribute('aria-expanded', String(expand));
      button.textContent=expand?'상세 접기':'진행 상세';
      const timing = button.parentElement.querySelector('[data-pj-timeline]');
      if (!expand && timing) timing.open = false;
    });
    $('#projectLimit')?.addEventListener('change', async ({ currentTarget: input }) => {
      input.disabled = true;
      try {
        const maxConcurrent = Number(input.value);
        await saveProject({ ...p, maxConcurrent }, 'board', p.scope.number, saved => {
          if (saved.maxConcurrent !== maxConcurrent) throw new Error('동시 실행 한도를 저장하려면 Hub 서버 업데이트가 필요합니다.');
        });
        if (state.sel.id === p.id && document.activeElement === document.body) $('#projectLimit')?.focus();
      } catch (error) {
        input.value = p.maxConcurrent || 2;
        toast(error.message, 5000, 'danger');
      } finally { input.disabled = false; }
    });
    if (leaderAvailable) {
      const panel = $('#projectLeaderPanel');
      const openLeader = mountProjectLeader(p, $('#projectLeader'), panel);
      const direct = $('[data-project-direct-request]');
      if (direct) {
        const toggle = bindProjectRequestMode(panel, direct, showDirect);
        switchRequest = () => {
          if (panel.hidden) openLeader();
          showDirect = toggle();
          try { sessionStorage.setItem(directKey, showDirect ? '1' : '0'); } catch {}
        };
        panel.querySelector('[data-leader-direct]').onclick = $('[data-main-mode]').onclick = switchRequest;
      }
      $('#projectCreateVersion').onclick = () => projectSnapshotForm(fullProject, current, null, true);
    } else {
      $('#projectImprove').onclick = () => projectFollowupForm(fullProject, !!(unopened || completedVersion), current?.number, { prompt: '', quick: true });
    }
    $('#projectOpenWorkspace')?.addEventListener('click', (e) => restoreProjectVersion(p, current, e.currentTarget, projectTab));
    $('#projectAdd')?.addEventListener('click', () => taskForm(p));
    $('#projectMore').onclick = (e) => {
      e.stopPropagation();
      openMoreMenu(e.currentTarget, [
        { heading:'작업' },
        switchRequest ? { label: showDirect ? '메인 에이전트에게 요청' : '직접 작업 요청', onClick: switchRequest } : null,
        state.features?.projectWiki ? { label:'프로젝트 위키', icon:ico.edit || '', onClick:()=>openProjectWiki(p) } : null,
        { label: '목표 · 설계 수정', icon: ico.edit || '', onClick: () => editProjectScope(p) },
        { label: '계획과 완료 기준 보기', onClick: () => openProject(p.id, 'design', p.scope.number) },
        { divider: true }, { heading: '설정 · 사용량' },
        { label: '프로젝트 검토 설정', onClick: () => projectReviewSettingsForm(fullProject) },
        { label: 'Role 하네스', onClick: () => openProjectHarnessDrawer() },
        { label: `누적 토큰 ${totalTok}`, onClick: () => openProjectTokensDrawer(p) },
        !current && projectTab !== 'board' ? { label: p.autopilot ? '프로젝트 자동 진행 끄기' : '프로젝트 자동 진행 켜기', onClick: togglePilot } : null,
        { divider: true }, { heading: '관리' },
        !p.archivedAt ? { label: p.pausedAt?'자동 실행 재개':'새 자동 작업 일시정지',
          onClick:()=>changeProjectLifecycle(fullProject,p.pausedAt?'resume':'pause') } : null,
        { label:p.archivedAt?'보관에서 복원':'프로젝트 보관', onClick:()=>changeProjectLifecycle(fullProject,p.archivedAt?'restore':'archive') },
        p.archivedAt ? { label: '프로젝트 삭제…', icon: ico.trash || '', tone: 'danger', onClick: () => removeProject(fullProject, $('#projectMore')) } : null,
      ]);
    };
    if (projectTab === 'design') projectDesign(p);
    else if (projectTab === 'versions') {
      projectVersions(fullProject);
      for (const link of document.querySelectorAll('#projectContent [data-open-version]')) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'ghost btn-sm';
        button.textContent = '출시 상태';
        button.setAttribute('aria-label', `v${link.dataset.openVersion} 출시 상태`);
        button.onclick = () => openProjectRelease(scopedProject(fullProject, link.dataset.openVersion));
        link.closest('.row').append(button);
      }
    }
    else if (projectTab === 'floorplan' && typeof projectFloorplan === 'function') projectFloorplan(p, gen);
    else if (projectTab === 'git' && typeof projectGitView === 'function') projectGitView(p, gen);
    else if (projectTab === 'refs' && typeof projectRefsView === 'function') projectRefsView(p, gen);
    else if (projectTab === 'resources') projectResourcesView(fullProject);
    else if (projectTab === 'collab' && window.ProjectCollabUI) window.ProjectCollabUI.render(fullProject, $('#projectContent'));
    else if (projectTab === 'terms') projectTerminals(p, gen);
    else projectBoard(p);
    if (state.sel.task) {
      const task = p.tasks.find(item => item.id === state.sel.task);
      delete state.sel.task;
      if (task) openProjectTaskDrawer(p, task);
    }
    return fullProject;
  };

  // Instant SWR render when projects are already loaded (no blank "불러오는 중..." flash!)
  const cachedList = Array.isArray(state.projects) && state.projects.length ? state.projects : null;
  let paintedProject = null;
  const cachedTarget = cachedList?.find(row => row.id === (state.sel.id || projectId)) || cachedList?.[0];
  if (cachedList && !cachedTarget?.summaryOnly) {
    paintedProject = renderWithList(cachedList);
    // If fetched very recently (< 15s) and we already have the target project, skip redundant full refetch
    if (paintedProject && (Date.now() - (projectBoardReadAt.get(paintedProject) || 0) < 15_000)) return;
  } else {
    $('#view').innerHTML = '<div class="pj"><div class="empty">프로젝트를 불러오는 중…</div></div>';
  }

  try {
    const r = await api(projectBoardUrl());
    if (gen !== viewGen) return;
    if (r.error) throw new Error(r.error);
    const projectList = r.projects;
    if (projectList.length && projectList.every(p => p.summaryOnly)) {
      return openProject(projectList[0].id, projectTab, '');
    }
    const prevIds = (state.projects || []).map((x) => `${x.id}:${x.revision}`).join(',');
    applyProjectBoard(r);
    const nextIds = state.projects.map((x) => `${x.id}:${x.revision}`).join(',');
    // Only re-render if we didn't paint from cache yet, or if the project data actually changed
    if (!paintedProject || prevIds !== nextIds) {
      renderWithList(state.projects);
    }
  } catch (e) {
    if (gen !== viewGen || paintedProject) return;
    $('#view').innerHTML = `<div class="pj"><div class="pj-empty"><p role="alert">${esc(e.message)}</p><button id="projectRetry">다시 불러오기</button></div></div>`;
    $('#projectRetry').onclick = () => openProject();
  }
}

async function changeProjectLifecycle(p,action){
  const message={
    archive:'대화와 작업 파일을 보존하고 새 자동 실행을 멈춥니다. 실행 중인 작업은 유지됩니다. 보관할까요?',
    restore:'자동 실행을 멈춘 상태로 복원할까요?',
    pause:'진행 중인 작업을 유지하고 새 배정·검토·예약·CI 감시를 일시정지할까요?',
    resume:'대기 중인 작업과 예약이 실행될 수 있습니다. 자동 실행을 재개할까요?'
  }[action];
  if(!await confirmHubMessage(p.name+' · '+message))return;
  try {
    const {project,error}=await api('/api/projects/lifecycle',{method:'POST',body:{id:p.id,revision:p.revision,action},requireOk:true});
    if(!project)throw Error(error||'저장 상태를 확인하세요.');
    const current=state.projects.find(x=>x.id===p.id);
    if(current && current.revision<=project.revision)Object.assign(current,{pausedAt:null,archivedAt:null},project);
    queueHubPaint();
    if(state.sel.kind==='projects' && state.sel.id===p.id)await openProject(p.id);
    toast(project.archivedAt?'프로젝트 보관됨':project.pausedAt?'새 자동 작업 일시정지됨':'자동 실행 재개됨');
  }catch(e){toast(e.message,5000,'danger');}
}

async function removeProject(p, button) {
  const running=(state.terms||[]).filter(t=>(t.projectTask||t.meta?.projectTask)?.projectId===p.id && t.exited===null).length;
  const en=document.documentElement.lang==='en', count=p.sessionIds?.length||0;
  const t=(ko,english)=>en?english:ko;
  const label=(key,text,required=false)=>`<label class="row"><input type="checkbox" name="${key}"${required?' required':''}><span>${esc(text)}</span></label>`;
  const title=t('프로젝트 삭제','Delete project');
  if(running&&state.projectCapabilities?.stopProjectTerminals===false){
    const message=t(`전용 터미널 ${running}개가 열려 있습니다. 실행 중인 작업을 보호하기 위해 프로젝트를 유지합니다. 작업이 끝나면 터미널을 종료한 뒤 다시 삭제하세요.`,
      `${running} dedicated terminals are open. The project is protected. Close the terminals after work finishes, then retry.`);
    projectDialog(title,'<p>'+esc(message)+'</p>',()=>true,'',t('확인','OK'));
    return;
  }
  const counts=t(`카드 ${p.tasks.length}개 · 연결 대화 ${count}개`,`${p.tasks.length} cards · ${count} linked chats`);
  const html=`<strong style="overflow-wrap:anywhere">${esc(p.name)}</strong><p class="muted">${counts}</p>
    <p>${t('기본적으로 프로젝트만 목록에서 삭제합니다. 작업 파일은 항상 유지됩니다.','Only the project is removed by default. Workspace files are always kept.')}</p>
    ${running?label('stopRunning',t(`실행 중인 전용 터미널 ${running}개 종료 (필수)`,`Stop ${running} dedicated terminals (required)`),true):''}
    ${label('deleteWiki',t('프로젝트 위키 영구 삭제','Permanently delete the project wiki'))}
    ${count?label('deleteConversations',t('이 프로젝트 전용 CLI 대화 원본 영구 삭제','Permanently delete dedicated CLI conversations')):''}
    <p class="muted">${t('선택하지 않은 원본과 다른 프로젝트에서 함께 쓰는 대화는 유지됩니다.','Unselected records and shared chats are kept.')}</p>`;
  const dialog=projectDialog(title,html,async(form,submit)=>{
    const body={id:p.id,revision:p.revision,stopRunning:form.has('stopRunning'),
      deleteWiki:form.has('deleteWiki'),deleteConversations:form.has('deleteConversations')};
    if(submit)submit.textContent=t('삭제 중…','Deleting…');
    if(button)button.disabled=true;
    try{
      const r=await api('/api/projects/remove',{method:'DELETE',body,requireOk:true});
      if(r.error||!Number.isInteger(r.removed))throw Error(r.error||t('삭제 결과를 확인할 수 없습니다.','Deletion could not be verified.'));
      await Promise.allSettled([refreshRecent(),refreshOverview(),typeof refreshProjects==='function'&&refreshProjects()]);
      if(state.sel.kind==='projects'&&projectId===p.id)openProject('','design');
      toast(r.cleanupPending?t('프로젝트 삭제 완료 · 일부 원본 정리 보류','Project removed. Some records were kept.'):
        t(`프로젝트 삭제 완료 · 삭제한 CLI 원본 ${r.removed}개`,`Project removed · ${r.removed} CLI conversations deleted`));
    }finally{
      if(button)button.disabled=false;
      if(submit)submit.textContent=title;
    }
  },'',title);
  dialog.querySelector('.dlg-foot [data-cancel]').focus();
}
