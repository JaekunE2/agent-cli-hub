// Astryx-Aligned Codebase Architecture Brief, Ranked Hub Explorer & Exportable Artifact View
// - Prioritizes what actually matters for practitioners: Architectural Layers, Top Hub Modules, Health Risks
// - Progressive disclosure: crisp summary & ranked rows by default; Master-Detail Drawer on click; Clean macro diagram tab
// - 1-click Markdown Deliverable export (with Mermaid diagram + API inventory + Health findings)

(function () {
  const LAYER_META = [
    { id: 'ui', title: '화면 · UI', tone: 'kind-plan', desc: '사용자 화면, 폼, 스타일, 프론트엔드 상태' },
    { id: 'api', title: '서버 · API', tone: 'c', desc: 'HTTP 라우트, 웹소켓, 외부 요청 진입점' },
    { id: 'service', title: '코어 로직', tone: 'kind-dev', desc: '도메인 기능, 스캐너, CLI 제어, 비즈니스 로직' },
    { id: 'data', title: '데이터 · 저장', tone: 'kind-test', desc: 'JSON/SQLite 영속화, 인덱싱, 스키마' },
    { id: 'test', title: '테스트 · 설정', tone: 'kind-ops', desc: '단위/통합 테스트, 패키지·환경 설정' },
  ];

  const layerOf = (l) => (l === 'docs' || l === 'config' ? 'test' : l);
  const layerMetaOf = (l) => LAYER_META.find((m) => m.id === layerOf(l)) || LAYER_META[2];
  const cleanNodeSummary = (s) => String(s || '')
    .replace(/^[\s\-=*\/#]+/, '')
    .replace(/[\s\-=*\/]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  const impBadgeHTML = (n, isTopFocal = false) => {
    if (isTopFocal) return '<span class="badge tag c">핵심 허브 #1</span>';
    if (n.importance === 'core') return '<span class="badge tag">핵심 모듈</span>';
    if (n.importance === 'major') return '<span class="badge tag">주요 모듈</span>';
    return '<span class="badge tag">보조</span>';
  };

  function buildMacroLayerDiagramSVG(fp) {
    const nodes = fp.nodes || [];
    const layers = [
      { id: 'ui', tag: 'CLIENT · UI', title: '화면 · UI', x: 16 },
      { id: 'api', tag: 'HTTP · WS', title: '서버 · API', x: 232 },
      { id: 'service', tag: 'DOMAIN', title: '코어 로직', x: 448 },
      { id: 'data', tag: 'STORAGE', title: '데이터 · 저장', x: 664 },
    ];
    const topLayerId = fp.nodes?.[0] ? layerOf(fp.nodes[0].layer) : 'data';
    const arrowsHTML = layers.slice(0, -1).map((l, idx) =>
      `<path d="M ${l.x + 168},56 H ${layers[idx + 1].x - 4}" fill="none" stroke="var(--diag-muted)" stroke-width="1.2" marker-end="url(#fmMacroArr)"/>`
    ).join('');
    const labelsHTML = layers.slice(0, -1).map((l, idx) =>
      `<rect x="${l.x + 178}" y="36" width="32" height="12" rx="3" fill="var(--diag-paper)"/>
       <text x="${l.x + 194}" y="45" text-anchor="middle" font-family="var(--mono)" font-size="8" fill="var(--diag-soft)">${idx === 0 ? 'API' : idx === 1 ? 'CALL' : 'I/O'}</text>`
    ).join('');
    const nodesHTML = layers.map((l) => {
      const list = nodes.filter((n) => layerOf(n.layer) === l.id);
      const rawTop = list[0]?.name || '—';
      const topName = rawTop.length > 23 ? `${rawTop.slice(0, 22)}…` : rawTop;
      const isFocal = l.id === topLayerId;
      const fill = isFocal ? 'var(--diag-accent-tint)' : 'var(--diag-node)';
      const stroke = isFocal ? 'var(--diag-accent)' : 'var(--diag-ink)';
      const sw = isFocal ? '1.2' : '1';
      return `<g>
        <rect x="${l.x}" y="16" width="168" height="80" rx="6" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>
        <rect x="${l.x + 12}" y="26" width="72" height="14" rx="3" fill="var(--diag-paper)" stroke="${isFocal ? 'var(--diag-accent)' : 'var(--diag-rule-solid)'}" stroke-width="0.8"/>
        <text x="${l.x + 48}" y="36" text-anchor="middle" font-family="var(--mono)" font-size="7.5" font-weight="600" letter-spacing="0.08em" fill="${isFocal ? 'var(--diag-accent)' : 'var(--diag-muted)'}">${l.tag}</text>
        <text x="${l.x + 156}" y="36" text-anchor="end" font-family="var(--mono)" font-size="9.5" fill="var(--diag-soft)">${list.length}개</text>
        <text x="${l.x + 12}" y="60" font-size="12.5" font-weight="700" fill="var(--diag-ink)">${l.title}</text>
        <text x="${l.x + 12}" y="80" font-family="var(--mono)" font-size="9.5" fill="var(--diag-muted)">${esc(topName)}</text>
      </g>`;
    }).join('');
    return `<svg viewBox="0 0 848 112" role="img" aria-labelledby="fmMacroTitle fmMacroDesc">
      <title id="fmMacroTitle">시스템 4계층 아키텍처 흐름도</title>
      <desc id="fmMacroDesc">화면·UI에서 서버·API, 코어 로직, 데이터·저장 계층으로 이어지는 요청 및 모듈 의존성 흐름입니다.</desc>
      <defs>
        <marker id="fmMacroArr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M 0,1.2 L 7,4 L 0,6.8 Z" fill="var(--diag-muted)"/>
        </marker>
      </defs>
      ${arrowsHTML}
      ${labelsHTML}
      ${nodesHTML}
    </svg>`;
  }

  function healthStatus(fp) {
    if (fp.health?.error) return '점검 실패';
    if (!Array.isArray(fp.health?.issues) || !Number.isFinite(fp.health?.score)) return '점검 미실행';
    if (fp.scope?.readErrors) return '일부 경로 점검 실패';
    return fp.health.issues.length ? `발견 ${fp.health.issues.length}건` : '점검 완료 · 발견 0건';
  }
  function scanScope(fp) {
    const s = fp.scope;
    if (!s) return '제외 내역 미제공';
    const labels = [`제외 파일 ${s.excludedFiles}개`, `제외 폴더 ${s.skippedDirs}개`];
    if (s.partialFiles) labels.push(`앞부분만 확인 ${s.partialFiles}개`);
    if (s.readErrors) labels.push(`읽기 실패 ${s.readErrors}건`);
    if (s.limitReached) labels.push(`분석 상한 ${s.maxFiles}개 도달`);
    return labels.join(' · ');
  }

  function buildArchitectureMarkdown(fp, p, cwd) {
    const name = p?.name || (cwd ? cwd.split(/[\\/]/).filter(Boolean).pop() : '프로젝트');
    const nodes = fp.nodes || [];
    const topHubs = nodes.slice(0, 15);
    const issues = fp.health?.issues || [];
    const eps = fp.endpoints || [];
    const mermaidLines = ['flowchart LR'];
    const presentLayers = LAYER_META.filter((m) => nodes.some((n) => layerOf(n.layer) === m.id));
    for (const lm of presentLayers) {
      const cnt = nodes.filter((n) => layerOf(n.layer) === lm.id).length;
      const top = nodes.filter((n) => layerOf(n.layer) === lm.id).slice(0, 2).map((n) => n.name).join(', ');
      mermaidLines.push(`  L_${lm.id}["${lm.title} (${cnt}개)<br/>${top}"]`);
    }
    if (presentLayers.some((m) => m.id === 'ui') && presentLayers.some((m) => m.id === 'api')) mermaidLines.push('  L_ui -->|API 호출| L_api');
    if (presentLayers.some((m) => m.id === 'api') && presentLayers.some((m) => m.id === 'service')) mermaidLines.push('  L_api -->|처리 위임| L_service');
    if (presentLayers.some((m) => m.id === 'service') && presentLayers.some((m) => m.id === 'data')) mermaidLines.push('  L_service -->|저장 · 조회| L_data');
    if (presentLayers.some((m) => m.id === 'api') && presentLayers.some((m) => m.id === 'data')) mermaidLines.push('  L_api --> L_data');

    return [
      `# ${name} — 코드 아키텍처 & 품질 점검 보고서`,
      '',
      `- **분석 대상 경로**: \`${fp.rootDir || cwd}\``,
      `- **분석 일시**: ${new Date(fp.scannedAt || Date.now()).toLocaleString(document.documentElement.lang === 'en' ? 'en-US' : 'ko-KR')}`,
      `- **코드 규모**: ${fp.stats.files}개 파일 · ${fp.stats.lines.toLocaleString()}줄 · API 엔드포인트 ${fp.stats.endpoints}개 (프론트 매칭 ${fp.stats.matchedCalls}건)`,
      `- **코드 건강도**: **${healthStatus(fp)}${Number.isFinite(fp.health?.score) && !fp.health.error ? ` · ${fp.health.score}점` : ''}** (위험 ${fp.health?.criticalCount || 0} · 주의 ${fp.health?.warnCount || 0} · 정보 ${fp.health?.infoCount || 0})`,
      fp.externalServices?.length ? `- **감지된 외부/DB 연동**: ${fp.externalServices.join(', ')}` : '',
      '',
      '## 1. 시스템 계층 구조도',
      '```mermaid',
      ...mermaidLines,
      '```',
      '',
      '## 2. 핵심 허브 모듈 (중요도 순 Top 15)',
      '| 중요도 | 파일 경로 | 계층 | 역할 요약 | 참조 수 | API | 라인 |',
      '| --- | --- | --- | --- | ---: | ---: | ---: |',
      ...topHubs.map((n) => `| ${n.importance === 'core' ? '핵심 허브' : n.importance === 'major' ? '주요' : '보조'} | \`${n.relPath}\` | ${layerMetaOf(n.layer).title} | ${cleanNodeSummary(n.summary).replace(/\|/g, '/')} | ${n.importedBy.length} | ${n.endpoints.length} | ${n.lines} |`),
      '',
      eps.length ? '## 3. 주요 API 엔드포인트\n' + eps.slice(0, 30).map((e) => `- \`${e.method} ${e.path}\` — \`${e.file}:${e.line}\``).join('\n') : '',
      '',
      '## 4. 보안 · 구조 점검 결과 (Health Check)',
      issues.length
        ? issues.map((it, i) => `${i + 1}. **[${it.severity.toUpperCase()}] ${it.title}** (\`${it.file}:${it.line}\`)\n   - 설명: ${it.detail}\n   - 권장 조치: ${it.fixPrompt}`).join('\n')
        : '- ' + healthStatus(fp) + ' · ' + scanScope(fp),
      '',
    ].filter((x) => x !== undefined).join('\n');
  }

  function buildBlueprintFallback(p, hostDir) {
    const ico = window.UI_ICO || {};
    const topTasks = (p?.tasks || []).filter((t) => !t.parentId);
    if (!topTasks.length) {
      return `<div class="fm-wrap">
        <div class="fm-top-note">
          <div>
            <b>${ico.layers || ''} 코드 구조 (Floorplan)</b>
            <span class="ums" style="margin:0 0 0 8px">폴더(${esc(hostDir || '미지정')})에 스캔할 소스 코드 파일이 아직 없습니다.</span>
          </div>
          <div class="row" style="gap:6px">
            <button type="button" class="primary btn-sm" id="fmPickDir">${ico.folder || ''} 다른 폴더 분석</button>
            <button type="button" class="btn-sm" id="fmRescan">${ico.refresh || ''} 다시 스캔</button>
          </div>
        </div>
      </div>`;
    }
    const cols = {
      plan: topTasks.filter((t) => (typeof taskKindOf === 'function' ? taskKindOf(t) : 'dev') === 'plan'),
      dev: topTasks.filter((t) => (typeof taskKindOf === 'function' ? taskKindOf(t) : 'dev') === 'dev'),
      test: topTasks.filter((t) => ['test', 'ops'].includes(typeof taskKindOf === 'function' ? taskKindOf(t) : 'dev')),
    };
    const renderCol = (lbl, items) => `<div class="fm-bp-col">
      <div class="fm-bp-col-hd">${esc(lbl)} <span class="badge">${items.length}</span></div>
      ${items.map((t) => `<div class="fm-bp-card${t.stage === 'planned' ? ' is-blueprint' : ''}" data-bp-task="${esc(t.id)}">
        <div class="row" style="justify-content:space-between;gap:6px">${typeof kindBadgeHTML === 'function' ? kindBadgeHTML(t) : ''}${typeof stageBadgeHTML === 'function' ? stageBadgeHTML(t.stage) : ''}</div>
        <b>${esc(t.title)}</b>
        ${t.detail ? `<p>${esc(t.detail)}</p>` : ''}
      </div>`).join('') || '<div class="empty" style="padding:14px 8px">항목 없음</div>'}
    </div>`;

    return `<div class="fm-wrap">
      <div class="fm-top-note">
        <div>
          <b>${ico.layers || ''} 설계 청사진 (Blueprint) 모드</b>
          <span class="ums" style="margin:0 0 0 8px">작업 폴더(${esc(hostDir || p.cwd)})에 아직 코드가 없어 설계 태스크 청사진을 표시합니다.</span>
        </div>
        <div class="row" style="gap:6px">
          ${!p?.scope?.version ? `<button type="button" class="primary btn-sm" id="fmPickDir">${ico.folder || ''} 다른 폴더 분석</button>` : ''}
          <button type="button" class="btn-sm" id="fmRescan">${ico.refresh || ''} 다시 스캔</button>
        </div>
      </div>
      <div class="fm-bp-grid">
        ${renderCol('기획 · 아키텍처', cols.plan)}
        ${renderCol('기능 · 모듈 구현', cols.dev)}
        ${renderCol('검증 · 배포', cols.test)}
      </div>
    </div>`;
  }

  function openNodeDetailDrawer(node, allNodes, edges, p, termCtx, fp, cwd) {
    const ico = window.UI_ICO || {};
    const lm = layerMetaOf(node.layer);
    const inIds = [...new Set(edges.filter((e) => e.to === node.id).map((e) => e.from))];
    const outIds = [...new Set(edges.filter((e) => e.from === node.id).map((e) => e.to))];
    const epList = node.endpoints.map((e) => `<div class="drw-kv"><span class="mono">${esc(e.method)} ${esc(e.path)}</span><b>L${e.line}</b></div>`).join('');
    const callList = node.calls.map((c) => `<div class="drw-kv"><span class="mono">${esc(c.path)}</span><b>L${c.line}</b></div>`).join('');
    const fileIssues = (fp.health?.issues || []).filter((it) => it.file === node.relPath);

    const body = `
      <div class="drw-sec">
        <div class="row" style="gap:6px;flex-wrap:wrap">${impBadgeHTML(node, allNodes[0]?.id === node.id)}<span class="badge tag ${lm.tone}">${esc(lm.title)}</span><span class="badge tag mono">${node.lines.toLocaleString()}줄</span></div>
        <div class="mono ums" style="margin:4px 0 0;word-break:break-all">${esc(node.relPath)}</div>
        <p style="margin:6px 0 0;font-size:13.5px;line-height:1.5">${esc(cleanNodeSummary(node.summary))}</p>
      </div>
      ${fileIssues.length ? `<div class="drw-sec"><div class="drw-lbl">이 파일 점검 사항 (${fileIssues.length})</div>${fileIssues.map((it) => `<div class="rban ${it.severity === 'critical' ? 'bad' : 'warn'}" style="padding:8px 10px"><b>${esc(it.title)}</b><div class="ums" style="margin:2px 0 0">${esc(it.detail)}</div></div>`).join('')}</div>` : ''}
      <div class="drw-sec">
        <div class="drw-lbl">영향 범위 (이 파일을 사용하는 곳 · ${inIds.length})</div>
        <div class="row" style="gap:5px;flex-wrap:wrap">${inIds.length ? inIds.map((id) => `<span class="badge mono">${esc(id)}</span>`).join('') : '<span class="ums" style="margin:0">진입점 또는 직접 호출 없음</span>'}</div>
      </div>
      <div class="drw-sec">
        <div class="drw-lbl">의존하는 모듈 · API (${outIds.length})</div>
        <div class="row" style="gap:5px;flex-wrap:wrap">${outIds.length ? outIds.map((id) => `<span class="badge mono">${esc(id)}</span>`).join('') : '<span class="ums" style="margin:0">하위 로컬 의존성 없음</span>'}</div>
      </div>
      ${epList ? `<div class="drw-sec"><div class="drw-lbl">제공 API 엔드포인트 (${node.endpoints.length})</div><div>${epList}</div></div>` : ''}
      ${callList ? `<div class="drw-sec"><div class="drw-lbl">호출하는 API 경로 (${node.calls.length})</div><div>${callList}</div></div>` : ''}`;

    const primaryLbl = p ? `${ico.plus || ''} 이 파일 수정 작업 추가` : `${ico.external || ''} 터미널 입력창에 넣기`;
    const d = openDrawer({
      title: node.name,
      bodyHTML: body,
      footerHTML: `<button type="button" data-drw-close>닫기</button><button type="button" class="primary" id="drwNodeAct">${primaryLbl}</button>`,
      width: 500,
      focus: true,
    });
    $('#drwNodeAct', d).onclick = async () => {
      d.close();
      if (p) {
        const newTask = {
          id: newTaskId(),
          stage: 'planned',
          kind: node.layer === 'test' ? 'test' : 'dev',
          title: `${node.name} 기능 개선 및 점검`,
          detail: `대상 파일: ${node.relPath} (${node.summary})\n영향 범위: ${[...inIds, ...outIds].slice(0, 8).join(', ')}`,
          agent: '', account: null, model: '', effort: '', parentId: '', termId: '', after: [],
        };
        await saveProject({ ...p, tasks: [...p.tasks, newTask] }, 'design');
        toast(`“${newTask.title}” 작업을 추가했습니다`);
        return;
      }
      const txt = `${node.relPath} (${node.summary}) 확인해줘. `;
      if (termCtx?.onInsertPrompt) termCtx.onInsertPrompt(txt, false);
      else await copyText(txt);
    };
  }

  const _floorplanCache = new Map();
  const pendingScan = new WeakMap();
  const FLOORPLAN_TTL_MS = 120_000;

  async function renderFloorplanInto({ host, p = null, cwd = '', gen, previewCwd = '', termCtx = null, force = false, candidates = null }) {
    const ico = window.UI_ICO || {};
    if (!host) return;
    const scan = Symbol();
    pendingScan.set(host, scan);
    const current = () => gen === viewGen && host.isConnected && pendingScan.get(host) === scan;
    const version = p?.scope?.version;
    const allowSave = !version || !!version.workspace;
    const diagramSession = termCtx?.sessionId || currentSessionId() || '';
    const diagramTerm = termCtx?.termId || (state.sel.kind === 'term' ? state.sel.id : '');
    const canShareDiagram = !previewCwd && (p?.id || diagramSession || diagramTerm);
    const normFpPath = (v) => String(v || '').replaceAll('\\', '/').replace(/[\\/]+$/, '').toLowerCase();
    let activeCwd = version ? version.workspace || '' : previewCwd || cwd || p?.cwd || '';
    let resolvedDirs = Array.isArray(candidates) ? candidates : [];

    if (!previewCwd && !version && !p?.id) {
      const liveTerm = diagramTerm ? (state.terms || []).find((t) => String(t.id) === String(diagramTerm)) : null;
      const startedAt = termCtx?.startedAt ?? liveTerm?.startedAt ?? '';
      const sessionKey = termCtx?.termId
        ? `term:${termCtx.termId}`
        : (liveTerm?.agent && liveTerm?.sessionId ? `session:${liveTerm.agent}:${liveTerm.sessionId}` : '');
      const list = [];
      const addDir = (dir, label) => {
        if (!dir) return;
        const k = normFpPath(dir);
        if (!list.some((item) => normFpPath(item.dir) === k)) list.push({ dir, label });
      };
      let target = null;
      if (diagramTerm && startedAt !== '' && startedAt !== null) {
        try {
          const qs = new URLSearchParams({ term: String(diagramTerm), startedAt: String(startedAt) });
          target = await api(`/api/git/target?${qs}`);
          if (!current()) return;
        } catch {}
      }
      let codeFolder = '';
      if (liveTerm) {
        try { codeFolder = window.HUB_CODE?.gitFolderFor?.(liveTerm) || ''; } catch {}
      }
      let refDirs = [];
      if (sessionKey) {
        try {
          const f = await api(`/api/sessions/${encodeURIComponent(sessionKey)}/folders`);
          if (!current()) return;
          if (Array.isArray(f?.referenceDirs)) refDirs = f.referenceDirs.filter(Boolean);
        } catch {}
      }
      if (target?.pinned && target.cwd) addDir(target.cwd, '선택 대상');
      if (target?.suggested) addDir(target.suggested, '추천 저장소');
      if (codeFolder) addDir(codeFolder, '코드');
      if (target?.startRoot) addDir(target.startRoot, '시작 저장소');
      for (const r of target?.repos || []) if (r?.root) addDir(r.root, '저장소');
      if (target?.shell) addDir(target.shell, '터미널');
      for (const d of refDirs) addDir(d, '참조');
      if (p?.cwd || cwd) addDir(p?.cwd || cwd, '시작 폴더');
      resolvedDirs = list;
      activeCwd = (target?.pinned && target.cwd)
        || target?.suggested
        || codeFolder
        || target?.startRoot
        || target?.repos?.[0]?.root
        || (cwd || refDirs[0] || p?.cwd || '');
    }

    let fp, cachedAt = 0;
    if (!activeCwd && !p?.id) {
      host.innerHTML = '<div class="pj-empty"><h3>기준 폴더가 없습니다</h3><p>소스가 있는 폴더를 선택하면 코드 구조를 분석합니다.</p><button type="button" class="primary" id="fmPickDir">분석할 폴더 선택</button></div>';
      $('#fmPickDir',host).onclick=()=>openFolderPickerDialog('',chosen=>{
        if (chosen && host.isConnected && gen === viewGen) renderFloorplanInto({host,p,cwd,gen,previewCwd:chosen,termCtx});
      });
      return;
    } else {
      const url = version ? `/api/projects/floorplan?id=${encodeURIComponent(p.id)}&version=${encodeURIComponent(version.number)}` : (previewCwd || !p?.id)
        ? `/api/projects/floorplan?cwd=${encodeURIComponent(activeCwd)}`
        : `/api/projects/floorplan?id=${encodeURIComponent(p.id)}`;
      const cacheKey = JSON.stringify([url, activeCwd, version?.snapshotId, version?.completedCommit, version?.baseCommit]);
      const cached = !force ? _floorplanCache.get(cacheKey) : null;
      if (cached && (Date.now() - cached.at < FLOORPLAN_TTL_MS)) {
        cachedAt = cached.at;
        fp = cached.fp;
        activeCwd = fp.rootDir || activeCwd;
      } else {
        host.innerHTML = '<div class="empty" style="padding:24px 8px">코드 구조와 핵심 모듈을 분석하는 중…</div>';
        try {
          const r = await api(url + '&full=1');
          if (!current()) return;
          if (r.error || !r.floorplan) throw new Error(r.error || '코드 구조를 불러올 수 없습니다.');
          fp = r.floorplan;
          _floorplanCache.set(cacheKey, { at: Date.now(), fp });
          if (_floorplanCache.size > 16) _floorplanCache.delete(_floorplanCache.keys().next().value);
          activeCwd = fp.rootDir || activeCwd;
        } catch (e) {
          if (!current()) return;
          host.innerHTML = `<div class="pj-empty"><h3>${/권한|액세스|access denied|EACCES|EPERM/i.test(e.message) ? "폴더 접근 권한이 없습니다" : "점검 실패"}</h3><p role="alert">${esc(e.message)}</p><button type="button" id="fmRetry">다시 스캔</button></div>`;
          $('#fmRetry', host).onclick = () => renderFloorplanInto({ host, p, cwd, gen, previewCwd, termCtx, force: true });
          return;
        }
      }
    }

    const viewed = cachedAt || Date.now();
    const root = fp.rootDir || activeCwd || p?.name || '';
    const scope = previewCwd ? '선택한 폴더' : version ? 'v' + version.number : p ? '기본 작업' : '세션 폴더';
    const scanTime = (fp.scannedAt ? '' : '조회 ') + new Date(fp.scannedAt || viewed).toLocaleString(uiLocale());
    const chipsHTML = resolvedDirs.length > 1
      ? `<div class="row" style="gap:4px;flex-wrap:wrap" role="group" aria-label="분석 폴더 후보">${resolvedDirs.map((c) => {
          const on = normFpPath(c.dir) === normFpPath(activeCwd);
          return `<button type="button" class="btn-sm${on ? ' primary' : ' ghost'}" data-fm-dir-chip="${esc(c.dir)}" aria-pressed="${on}" title="${esc(c.dir)}">${esc(c.label)} · ${esc(base(c.dir) || c.dir)}</button>`;
        }).join('')}</div>`
      : '';
    const context = `<div class="fm-context"><b>${esc(scope)} · ${esc(base(root) || root)}</b>
      <span>${cachedAt ? '이전 분석' : force ? '재분석' : '현재 폴더 분석'} · ${esc(scanTime)}</span>
      <code class="fm-scan-root">${esc(root)}</code>${chipsHTML}`;
    const bindDirChips = () => {
      host.querySelectorAll('[data-fm-dir-chip]').forEach((btn) => {
        btn.onclick = () => {
          const chosen = btn.dataset.fmDirChip;
          if (!chosen || normFpPath(chosen) === normFpPath(activeCwd)) return;
          renderFloorplanInto({ host, p, cwd, gen, previewCwd: chosen, termCtx, candidates: resolvedDirs });
        };
      });
    };
    if (!fp.exists || !fp.nodes?.length) {
      host.innerHTML = `<div class="fm-wrap">${context}</div></div>` + buildBlueprintFallback(p, activeCwd);
      bindDirChips();
      $('#fmRescan', host)?.addEventListener('click', () => renderFloorplanInto({ host, p, cwd, gen, previewCwd, termCtx, force: true, candidates: resolvedDirs }));
      $('#fmPickDir', host)?.addEventListener('click', () => {
        if (typeof openFolderPickerDialog === 'function') {
          openFolderPickerDialog(activeCwd, (chosen) => renderFloorplanInto({ host, p, cwd, gen, previewCwd: chosen, termCtx, candidates: resolvedDirs }));
        }
      });
      host.querySelectorAll('[data-bp-task]').forEach((el) => {
        el.onclick = () => {
          const t = (p?.tasks || []).find((x) => x.id === el.dataset.bpTask);
          if (t && typeof openProjectTaskDrawer === 'function') openProjectTaskDrawer(p, t);
        };
      });
      return;
    }

    const nodes = fp.nodes;
    const edges = fp.edges || [];
    const issues = fp.health?.issues || [];
    const score = fp.health?.score;
    const checked = Number.isFinite(score) && Array.isArray(fp.health?.issues) && !fp.health.error;
    let recentFile, centerNode = false, resize;
    const scoreCls = score >= 85 ? 'ok' : score >= 65 ? 'warn' : 'lim';
    const topHub = nodes[0];
    const coreNodes = nodes.filter((n) => n.importance === 'core');

    let subTab = 'overview'; // 'overview' | 'diagram' | 'health'
    let filterLayer = 'all';
    let filterQuery = '';
    let mapScope = 'core'; // 'core' | 'all'
    let mapSelectedId = '';
    let mapQuery = '';
    let mapZoom = 1;
    const minMapZoom = 0.15;
    let savingReport = false;
    const saveLabel = termCtx?.sessionId ? '산출물 저장' : '작업 폴더에 저장';

    const LAYER_COLS = [
      { id: 'ui', title: '화면 · UI', tone: 'tag' },
      { id: 'api', title: '서버 · API', tone: 'tag' },
      { id: 'service', title: '코어 로직', tone: 'tag' },
      { id: 'data', title: '데이터 · 저장', tone: 'tag' },
      { id: 'test', title: '설정 · 문서 · 테스트', tone: 'tag' },
    ];

    const edgesForNode = (nid) => {
      const inc = new Set();
      const out = new Set();
      for (const e of edges) {
        if (e.from === nid) out.add(e.to);
        if (e.to === nid) inc.add(e.from);
      }
      return { inc, out };
    };

    const orthoRounded = (pts, rMax = 8) => {
      const clean = [];
      for (const p of pts) {
        const prev = clean[clean.length - 1];
        if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 0.5) clean.push(p);
      }
      if (clean.length < 2) return '';
      let d = `M ${clean[0].x.toFixed(1)} ${clean[0].y.toFixed(1)}`;
      for (let i = 1; i < clean.length; i++) {
        const p = clean[i];
        if (i < clean.length - 1) {
          const prev = clean[i - 1], nxt = clean[i + 1];
          const dx1 = p.x - prev.x, dy1 = p.y - prev.y;
          const dx2 = nxt.x - p.x, dy2 = nxt.y - p.y;
          const l1 = Math.hypot(dx1, dy1), l2 = Math.hypot(dx2, dy2);
          const r = Math.min(rMax, l1 * 0.45, l2 * 0.45);
          if (r >= 2) {
            const preX = p.x - (dx1 / l1) * r, preY = p.y - (dy1 / l1) * r;
            const postX = p.x + (dx2 / l2) * r, postY = p.y + (dy2 / l2) * r;
            d += ` L ${preX.toFixed(1)} ${preY.toFixed(1)} Q ${p.x.toFixed(1)} ${p.y.toFixed(1)}, ${postX.toFixed(1)} ${postY.toFixed(1)}`;
            continue;
          }
        }
        d += ` L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
      }
      return d;
    };

    const drawMapEdges = (focusId = mapSelectedId) => {
      const stage = $('.fm-map-stage', host);
      const svg = $('svg.fm-map-edges', host);
      if (!stage || !svg) return;
      const sr = stage.getBoundingClientRect();
      const z = mapZoom || 1;
      const boxOf = new Map();
      stage.querySelectorAll('[data-fm-map-node]').forEach((el) => {
        const r = el.getBoundingClientRect();
        boxOf.set(el.dataset.fmMapNode, {
          el,
          l: (r.left - sr.left) / z,
          r: (r.right - sr.left) / z,
          t: (r.top - sr.top) / z,
          b: (r.bottom - sr.top) / z,
          h: (r.bottom - r.top) / z,
          cx: ((r.left + r.right) / 2 - sr.left) / z,
          cy: ((r.top + r.bottom) / 2 - sr.top) / z,
        });
      });

      const rel = focusId ? edgesForNode(focusId) : null;
      stage.querySelectorAll('[data-fm-map-node]').forEach((el) => {
        const id = el.dataset.fmMapNode;
        el.classList.toggle('is-sel', !!focusId && id === focusId);
        el.classList.toggle('is-rel', !!focusId && id !== focusId && (rel.inc.has(id) || rel.out.has(id)));
        el.classList.toggle('is-dim', !!focusId && id !== focusId && !rel.inc.has(id) && !rel.out.has(id));
      });

      const paths = [`<defs>
        <marker id="fmArrDef" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5.5" markerHeight="5.5" orient="auto"><path d="M 0 1.2 L 7 4 L 0 6.8 z" fill="var(--diag-muted)"/></marker>
        <marker id="fmArrOut" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="var(--diag-accent)"/></marker>
        <marker id="fmArrIn" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1 L 10 5 L 0 9 z" fill="var(--ok)"/></marker>
      </defs>`];

      // Deduplicate visible edges and compute fanned attach ports (>=10px apart)
      const visEdges = [];
      const seenPair = new Set();
      for (const e of edges) {
        const a = boxOf.get(e.from), b = boxOf.get(e.to);
        if (!a || !b || e.from === e.to) continue;
        const pk = `${e.from}=>${e.to}`;
        if (seenPair.has(pk)) continue;
        seenPair.add(pk);
        visEdges.push(e);
      }

      const rightSlots = new Map(), leftSlots = new Map();
      visEdges.forEach((e, i) => {
        const a = boxOf.get(e.from), b = boxOf.get(e.to);
        const sameCol = Math.abs(a.cx - b.cx) < 30;
        const goRight = sameCol || a.cx < b.cx;
        const srcMap = goRight ? rightSlots : leftSlots;
        const dstMap = sameCol ? rightSlots : (goRight ? leftSlots : rightSlots);
        (srcMap.get(e.from) || srcMap.set(e.from, []).get(e.from)).push({ idx: i, end: 'from', peerY: b.cy });
        (dstMap.get(e.to) || dstMap.set(e.to, []).get(e.to)).push({ idx: i, end: 'to', peerY: a.cy });
      });

      const fromY = new Map(), toY = new Map();
      const assignSidePorts = (sideMap) => {
        for (const [nid, list] of sideMap.entries()) {
          const box = boxOf.get(nid);
          list.sort((u, v) => u.peerY - v.peerY);
          const n = list.length;
          const step = n <= 1 ? 0 : Math.min(12, Math.max(8, (box.h - 24) / (n - 1)));
          list.forEach((item, rank) => {
            const y = box.cy + (rank - (n - 1) / 2) * step;
            if (item.end === 'from') fromY.set(item.idx, y);
            else toY.set(item.idx, y);
          });
        }
      };
      assignSidePorts(rightSlots);
      assignSidePorts(leftSlots);

      const gapChannel = new Map();
      visEdges.forEach((e, idx) => {
        const a = boxOf.get(e.from), b = boxOf.get(e.to);
        const isOut = focusId && e.from === focusId;
        const isIn = focusId && e.to === focusId;
        const cls = ['fm-edge'];
        if (e.kind === 'api') cls.push('api');
        if (focusId) {
          if (isOut) cls.push('hi');
          else if (isIn) cls.push('hi-in');
          else cls.push('dim');
        }
        const marker = isOut ? ' marker-end="url(#fmArrOut)"' : isIn ? ' marker-end="url(#fmArrIn)"' : ' marker-end="url(#fmArrDef)"';
        const y1 = fromY.get(idx) ?? a.cy;
        const y2 = toY.get(idx) ?? b.cy;

        let pts;
        if (Math.abs(a.cx - b.cx) < 30) {
          const gKey = `same:${Math.round(a.cx / 40)}`;
          const c = gapChannel.get(gKey) || 0;
          gapChannel.set(gKey, c + 1);
          const arcX = Math.max(a.r, b.r) + 16 + (c % 3) * 6;
          pts = [{ x: a.r, y: y1 }, { x: arcX, y: y1 }, { x: arcX, y: y2 }, { x: b.r, y: y2 }];
        } else if (a.cx < b.cx) {
          const gKey = `fwd:${Math.round(a.r / 40)}:${Math.round(b.l / 40)}`;
          const c = gapChannel.get(gKey) || 0;
          gapChannel.set(gKey, c + 1);
          const midX = (b.l - a.r < 90)
            ? (a.r + b.l) / 2 + ((c % 5) - 2) * 5
            : a.r + 22 + ((c % 4) * 6);
          pts = Math.abs(y1 - y2) < 2
            ? [{ x: a.r, y: y1 }, { x: b.l, y: y2 }]
            : [{ x: a.r, y: y1 }, { x: midX, y: y1 }, { x: midX, y: y2 }, { x: b.l, y: y2 }];
        } else {
          const gKey = `rev:${Math.round(b.r / 40)}:${Math.round(a.l / 40)}`;
          const c = gapChannel.get(gKey) || 0;
          gapChannel.set(gKey, c + 1);
          const midX = (a.l - b.r < 90)
            ? (b.r + a.l) / 2 + ((c % 5) - 2) * 5
            : a.l - 22 - ((c % 4) * 6);
          pts = Math.abs(y1 - y2) < 2
            ? [{ x: a.l, y: y1 }, { x: b.r, y: y2 }]
            : [{ x: a.l, y: y1 }, { x: midX, y: y1 }, { x: midX, y: y2 }, { x: b.r, y: y2 }];
        }
        const d = orthoRounded(pts, 8);
        if (d) paths.push(`<path class="${cls.join(' ')}" d="${d}"${marker}/>`);
      });
      svg.setAttribute('width', String(stage.scrollWidth));
      svg.setAttribute('height', String(stage.scrollHeight));
      svg.innerHTML = paths.join('');
    };

    const showCreated = () => {
      const out = $('.fm-last-file',host);
      if (!recentFile || !out) return;
      out.innerHTML = `<code>${esc(recentFile.path)}</code><button type="button" class="btn-sm" data-fm-last-open>열기</button><button type="button" class="btn-sm" data-fm-last-copy>경로 복사</button>`;
      $('[data-fm-last-copy]',out).onclick = e => copyText(recentFile.path, e.currentTarget);
      $('[data-fm-last-open]',out).onclick = () => recentFile.id ? openArtifact(diagramSession, recentFile, floorplanDiagramUrl(recentFile.id))
        : window.HUB_CODE?.open({cwd:activeCwd, file:recentFile.path});
    };
    const focusNode = (nodeId) => {
      mapQuery = '';
      mapSelectedId = nodeId;
      centerNode = true;
      paint();
    };

    const paint = () => {
      if (!host.isConnected || gen !== viewGen) return;
      resize?.disconnect();
      const segBtn = (id, label, cnt = '') => `<button type="button" data-fm-sub="${id}" role="tab" aria-selected="${subTab === id}" tabindex="${subTab === id ? 0 : -1}" class="${subTab === id ? 'on' : ''}">${label}${cnt !== '' ? ` <span class="seg-cnt">${cnt}</span>` : ''}</button>`;

      const toolbar = `${context}<span>${fp.stats.files}개 파일 · 연결 ${fp.stats.edges ?? edges.length}건</span></div><div class="pj-flow-bar">
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <div class="seg" role="tablist" data-keyboard-tabs aria-label="코드 구조 보기 방식">
            ${segBtn('overview', '개요')}
            ${segBtn('diagram', '모듈 지도')}
            ${segBtn('health', '점검', checked ? issues.length : '')}
          </div>

          ${previewCwd ? `<span class="badge c mono" title="${esc(previewCwd)}">${esc(base(previewCwd))}</span><button type="button" class="ghost btn-sm" id="fmBackProjDir">원래 폴더로</button>` : ''}
        </div>
        <div class="row" style="gap:6px;flex-wrap:wrap">
          <button type="button" class="btn-sm" id="fmPreviewMd" title="아키텍처 & 품질 보고서 전문 미리보기 · 산출물 저장">${ico.file || ''} 보고서 보기</button>
          ${canShareDiagram ? '<details class="fm-exports fm-share"><summary>공유용 다이어그램</summary><p class="ums fm-local-save">공유용 HTML · SVG와 참조한 소스는 Hub의 data/floorplan-diagrams에 저장됩니다. 외부로 전송하지 않습니다.</p><button type="button" class="btn-sm" id="fmShareDiagram">공유용 다이어그램 만들기</button></details>' : ''}
          <details class="fm-exports"><summary>보고서 내보내기</summary><div class="ums">${allowSave ? 'Markdown · 작업 폴더에 FLOORPLAN.md로 저장하거나 기기에 다운로드합니다.' : 'Markdown · 기기에 다운로드합니다.'}</div><div class="row">
            ${allowSave ? `<button type="button" class="btn-sm" id="fmSaveArtifact" title="FLOORPLAN.md" ${savingReport ? 'disabled' : ''}>${ico.plus || ''} ${saveLabel}</button>` : ''}
            <button type="button" class="btn-sm" id="fmCopyMd" title="실무자 공유용 마크다운 아키텍처 보고서 복사">${ico.copy || ''} 복사</button>
            <button type="button" class="btn-sm" id="fmDownloadMd" title="아키텍처 보고서 .md 파일로 다운로드">${ico.external || ''} .md</button>
          </div></details>
          ${!version ? `<button type="button" class="btn-sm" id="fmPickDir" title="다른 프로젝트 폴더 스캔">${ico.folder || ''} 폴더 선택</button>` : ''}
          <button type="button" class="ghost icon-btn btn-sm" id="fmRescan" title="다시 스캔" aria-label="다시 스캔">${ico.refresh || ''}</button>
        </div>

        <div class="fm-last-file" role="status"></div>
      </div>`;

      let body = '';
      if (subTab === 'overview') {
        const kpiHTML = `<div class="h-stats fm-stat-pair">
          <div class="h-stat" style="cursor:default">
            <div class="h-stat-lbl"><span>프로젝트 규모</span><span class="badge">${fp.parts.length}개 계층</span></div>
            <div class="h-stat-val">${fp.stats.files}개 파일</div>
            <div class="h-stat-sub">총 ${fp.stats.lines.toLocaleString()}줄 · 핵심 허브 ${coreNodes.length}개</div>
          </div>
          <div class="h-stat" style="cursor:default">
            <div class="h-stat-lbl"><span>API · 요청 연결</span><span class="badge c">${fp.stats.matchedCalls}건 매칭</span></div>
            <div class="h-stat-val">${fp.stats.endpoints}개</div>
            <div class="h-stat-sub">프론트 호출 ${fp.stats.apiCalls}건 → 서버 라우트</div>
          </div>
        </div>`;
        const keyHTML = `<div class="h-stats fm-stat-pair">
          <button type="button" class="h-stat fm-interactive" data-fm-open-node="${esc(topHub?.id || '')}">
            <div class="h-stat-lbl"><span>최핵심 허브 (1위)</span><span class="badge c">상세 보기</span></div>
            <div class="h-stat-val" style="font-size:19px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(topHub?.name || '—')}</div>
            <div class="h-stat-sub">${topHub ? `참조 ${topHub.importedBy.length}곳 · API ${topHub.endpoints.length}개 · ${topHub.lines}줄` : ''}</div>
          </button>
          <button type="button" class="h-stat fm-interactive" data-fm-go-sub="health">
            <div class="h-stat-lbl"><span>코드 점검</span><span class="badge ${checked ? scoreCls : ''}">${healthStatus(fp)}</span></div>
            ${checked ? `<div class="h-stat-val">${score}점</div><sakuga-star-rating hub inert aria-hidden="true" value="${Math.round(score/20)}"></sakuga-star-rating>` : ''}
            <div class="h-stat-sub">${issues[0] ? esc(issues[0].title) : esc(scanScope(fp))}</div>
          </button>
        </div>`;

        // Clean 4~5-Column Subsystem Architecture Cards (Astryx layout: zero spaghetti lines!)
        const archCols = LAYER_META.map((lm) => {
          const items = nodes.filter((n) => layerOf(n.layer) === lm.id);
          if (!items.length) return '';
          const top3 = items.slice(0, 3);
          return `<div class="fm-arch-card">
            <div class="fm-arch-hd"><span class="badge ${lm.tone}">${esc(lm.title)}</span><span class="ums" style="margin:0">${items.length}개</span></div>
            <div class="fm-arch-desc">${esc(lm.desc)}</div>
            <div class="fm-arch-list">
              ${top3.map((n) => `<button type="button" class="fm-arch-item" data-fm-open-node="${esc(n.id)}">
                <span class="mono">${esc(n.name)}</span>
                <span class="ums" style="margin:0">${n.endpoints.length ? `API ${n.endpoints.length}` : `${n.lines}L`}</span>
              </button>`).join('')}
            </div>
          </div>`;
        }).filter(Boolean).join('');

        // Dense Ranked Module List (Astryx row surface)
        const qTerms = filterQuery.toLowerCase().split(/\s+/).filter(Boolean);
        const filtered = nodes.filter((n) => {
          if (filterLayer === 'core' && n.importance !== 'core') return false;
          if (filterLayer === 'api' && !n.endpoints.length) return false;
          if (filterLayer === 'issue' && !n.hasIssue) return false;
          if (['ui', 'api', 'service', 'data', 'test'].includes(filterLayer) && layerOf(n.layer) !== filterLayer) return false;
          if (qTerms.length) {
            const hay = `${n.relPath} ${n.summary} ${n.endpoints.map((e) => e.path).join(' ')}`.toLowerCase();
            return qTerms.every((t) => hay.includes(t));
          }
          return true;
        });

        const fBtn = (id, lbl) => `<button type="button" data-fm-filt="${id}" aria-pressed="${filterLayer === id}" class="${filterLayer === id ? 'on' : ''}">${lbl}</button>`;
        const rowsHTML = filtered.slice(0, 40).map((n) => {
          const lm = layerMetaOf(n.layer);
          const metaParts = [
            lm.title,
            n.importedBy.length ? `참조 ${n.importedBy.length}곳` : '',
            n.endpoints.length ? `API ${n.endpoints.length}개` : '',
            n.calls.length ? `호출 ${n.calls.length}건` : '',
            `${n.lines.toLocaleString()}줄`,
          ].filter(Boolean).join(' · ');
          return `<button type="button" class="m-row" data-fm-open-node="${esc(n.id)}">
            <span class="m-row-main">
              <span class="m-row-t" style="display:flex;align-items:center;gap:7px;flex-wrap:wrap">
                ${impBadgeHTML(n, topHub?.id === n.id)}
                <b class="mono">${esc(n.relPath)}</b>
                ${n.hasIssue ? '<span class="badge warn">점검 필요</span>' : ''}
              </span>
              <span class="m-row-s">${esc(cleanNodeSummary(n.summary))} · ${esc(metaParts)}</span>
            </span>
            <span class="m-row-end"><span class="ico">${ico.chevRight || ''}</span></span>
          </button>`;
        }).join('') || '<div class="empty" style="padding:20px 16px">조건에 맞는 모듈이 없습니다.</div>';

        body = `${keyHTML}
          <div class="fm-arch-strip">
            <div class="row" style="justify-content:space-between;gap:8px;flex-wrap:wrap">
              <b style="font-size:12.5px;color:var(--diag-ink)">계층 간 요청 · 데이터 흐름 구조도</b>
              <button type="button" class="ghost btn-sm" data-fm-go-sub="diagram">모듈 의존성 계층 맵 열기 →</button>
            </div>
            ${buildMacroLayerDiagramSVG(fp)}
            <ol class="fm-layer-list">${LAYER_COLS.map(col=>{
              const layer=nodes.filter(n=>layerOf(n.layer)===col.id);
              if (!layer.length) return '';
              return `<li><strong>${esc(col.title)}</strong> · ${layer.length}개 <button type="button" class="linkbtn" data-fm-open-node="${esc(layer[0].id)}">${esc(layer[0].name)}</button></li>`;
            }).join('')}</ol>
          </div>
          <section class="list-sec">
            <div class="list-sec-hd"><h2>계층별 핵심 구성 요약 (클릭 시 파일 상세)</h2><span class="ums" style="margin:0">${fp.externalServices?.length ? `외부 연동: ${esc(fp.externalServices.join(' · '))}` : 'UI → API → 코어 → 데이터 흐름'}</span></div>
            <div class="fm-arch-grid">${archCols}</div>
          </section>
          <details class="fm-metrics"><summary>규모 및 API 지표</summary>${kpiHTML}</details>
          <section class="sheet">
            <div class="sheet-hd" style="flex-wrap:wrap">
              <h2>중요도 순 핵심 파일 목록 <span class="badge">${filtered.length}</span></h2>
              <div class="row" style="gap:8px;flex-wrap:wrap">
                <div class="seg" role="group" aria-label="모듈 필터">
                  ${fBtn('all', '전체')}
                  ${fBtn('core', `핵심 허브 (${coreNodes.length})`)}
                  ${fBtn('api', 'API 라우트')}
                  ${fBtn('issue', `점검 (${issues.length})`)}
                </div>
                <input id="fmSearchIn" class="btn-sm" type="search" value="${esc(filterQuery)}" placeholder="파일·API·역할 필터…" style="width:180px">
              </div>
            </div>
            <div>${rowsHTML}</div>
          </section>`;
      } else if (subTab === 'diagram') {
        const qMap = mapQuery.trim().toLowerCase();
        const selNode = mapSelectedId ? nodes.find((n) => n.id === mapSelectedId) : null;
        const selRel = selNode ? edgesForNode(selNode.id) : null;
        const colsToShow = mapScope === 'all' || qMap || selNode ? LAYER_COLS : LAYER_COLS.slice(0, 4);
        const maxPerCol = mapScope === 'all' ? nodes.length : 4;

        const colsHTML = colsToShow.map((col) => {
          const allInLayer = nodes.filter((n) => layerOf(n.layer) === col.id);
          if (!allInLayer.length) return '';
          const picked = [];
          const seen = new Set();
          const addNode = (n) => { if (n && !seen.has(n.id)) { seen.add(n.id); picked.push(n); } };
          if (qMap) {
            allInLayer.filter((n) => `${n.relPath} ${n.summary}`.toLowerCase().includes(qMap)).forEach(addNode);
          } else {
            if (col.id !== 'test' || mapScope === 'all') allInLayer.slice(0, maxPerCol).forEach(addNode);
            if (selNode) {
              if (layerOf(selNode.layer) === col.id) addNode(selNode);
              allInLayer.filter((n) => selRel.inc.has(n.id) || selRel.out.has(n.id)).slice(0, 4).forEach(addNode);
            }
          }
          if (!picked.length) return '';
          return `<div class="fm-map-col">
            <div class="fm-map-col-hd">
              <span class="badge ${col.tone}">${esc(col.title)}</span>
              <span class="ums" style="margin:0">${picked.length}/${allInLayer.length}</span>
            </div>
            <div class="fm-map-col-list">
              ${picked.map((n) => {
                const isTopFocal = !selNode && topHub?.id === n.id;
                const tagTxt = isTopFocal
                  ? 'HUB #1'
                  : n.importedBy.length
                    ? `IN ${n.importedBy.length}`
                    : n.endpoints.length
                      ? `API ${n.endpoints.length}`
                      : 'MOD';
                const metric = n.importedBy.length
                  ? `참조 ${n.importedBy.length}곳`
                  : n.endpoints.length
                    ? `API ${n.endpoints.length}개`
                    : n.calls.length
                      ? `요청 ${n.calls.length}건`
                      : `${n.lines}줄`;
                return `<button type="button" class="fm-map-node${isTopFocal ? ' is-focal' : ''}" data-fm-map-node="${esc(n.id)}" aria-pressed="${mapSelectedId === n.id}">
                  <div class="fm-map-node-top">
                    <b class="mono" title="${esc(n.relPath)}">${esc(n.name)}</b>
                    <span class="fm-node-tag${isTopFocal ? ' focal' : ''}">${esc(tagTxt)}</span>
                  </div>
                  <div class="fm-map-node-sum">${esc(cleanNodeSummary(n.summary))}</div>
                  <div class="fm-map-node-meta">
                    <span>${esc(metric)}</span>
                    <span>${n.lines.toLocaleString()}L</span>
                  </div>
                </button>`;
              }).join('')}
            </div>
          </div>`;
        }).filter(Boolean).join('');

        const totalShown = (colsHTML.match(/data-fm-map-node="/g) || []).length;
        const related = ids => nodes.filter(n => ids.has(n.id)).map(n=>`<button type="button" class="linkbtn" data-fm-relative="${esc(n.id)}">${esc(n.relPath)}</button>`).join(' · ') || '없음';
        const mapStatusHTML = selNode
          ? `<div class="fm-map-status on">
              <span><b class="mono">${esc(selNode.relPath)}</b> · 들어오는 연결 <b>${selRel.inc.size}</b>개 · 나가는 연결 <b>${selRel.out.size}</b>개 </span>
              <details class="fm-relations"><summary>연결된 모듈</summary><div><b>참조하는 곳</b> ${related(selRel.inc)}</div><div><b>의존하는 대상</b> ${related(selRel.out)}</div></details>
              <span class="row" style="gap:6px">
                <button type="button" class="primary btn-sm" data-fm-open-node="${esc(selNode.id)}">상세 패널 열기 →</button>
                <button type="button" class="btn-sm" id="fmMapClearSel">선택 해제</button>
              </span>
            </div>`
          : `<div class="fm-map-status">
              <span>모듈을 선택하면 참조 관계를 확인할 수 있습니다.</span>
              <span class="ums" style="margin:0">표시 중: ${totalShown} / ${nodes.length}개 파일</span>
            </div>`;

        body = `<section class="sheet">
          <div class="sheet-hd" style="flex-wrap:wrap">
            <h2>시스템 아키텍처 계층 맵</h2>
            <div class="fm-map-bar">
              <button type="button" class="ghost btn-sm" data-fm-go-sub="overview" data-fm-jump>모듈 목록 보기</button>
              <div class="seg" role="group" aria-label="지도 범위">
                <button type="button" data-fm-map-scope="core" aria-pressed="${mapScope === 'core'}" class="${mapScope === 'core' ? 'on' : ''}">핵심 ${mapScope === 'core' && !qMap ? totalShown + '/' + nodes.length : ''}</button>
                <button type="button" data-fm-map-scope="all" aria-pressed="${mapScope === 'all'}" class="${mapScope === 'all' ? 'on' : ''}">전체 ${nodes.length}</button>
              </div>
              <input id="fmMapSearchIn" class="btn-sm" type="search" value="${esc(mapQuery)}" placeholder="맵에서 모듈 찾기…" style="width:165px">
              <div class="btn-grp" aria-label="맵 확대 축소">
                <button type="button" class="btn-sm" id="fmMapZoomOut" title="축소">-</button>
                <button type="button" class="btn-sm" id="fmMapZoomReset" title="100%">${Math.round(mapZoom * 100)}%</button>
                <button type="button" class="btn-sm" id="fmMapZoomIn" title="확대">+</button>
                <button type="button" class="btn-sm" id="fmMapFit" title="화면 너비 맞춤">맞춤</button>
              </div>
            </div>
          </div>
          <div class="fm-macro-wrap">
            ${mapStatusHTML}
            <div class="fm-map-vp" id="fmMapVp">
              <div class="fm-map-stage" style="zoom:${mapZoom}">
                <svg class="fm-map-edges" aria-hidden="true"></svg>
                <div class="fm-map-cols">${colsHTML || '<div class="empty">검색과 일치하는 모듈이 없습니다.</div>'}</div>
              </div>
            </div>
            <div class="fm-map-legend">
              <div class="fm-map-legend-items">
                <span><i class="fm-leg-line"></i>모듈 import</span>
                <span><i class="fm-leg-line api"></i>HTTP API 호출</span>
                <span><i class="fm-leg-line focal"></i>포커스 의존 경로</span>
              </div>
              <span>${totalShown} / ${nodes.length}</span>
            </div>
          </div>
        </section>`;
      } else {
        const fixBtnLabel = p ? `${ico.plus || ''} 수정 작업 추가` : `${ico.external || ''} 터미널에 수정 지시`;
        const issueHTML = issues.map((it, idx) => {
          const sevBadge = it.severity === 'critical'
            ? '<span class="badge lim">위험</span>'
            : it.severity === 'warn'
              ? '<span class="badge warn">주의</span>'
              : '<span class="badge">정보</span>';
          return `<div class="m-row" style="cursor:default">
            <div class="m-row-main">
              <div class="m-row-t" style="display:flex;align-items:center;gap:7px;flex-wrap:wrap">${sevBadge}<span>${esc(it.title)}</span><span class="mono ums" style="margin:0">${esc(it.file)}:${it.line}</span></div>
              <div class="m-row-s" style="white-space:normal">${esc(it.detail)}</div>
            </div>
            <div class="m-row-end">
              <button type="button" class="btn-sm" data-fm-open-node="${esc(it.file)}">상세 보기</button>
              <button type="button" class="primary btn-sm" data-fm-fix="${idx}">${fixBtnLabel}</button>
            </div>
          </div>`;
        }).join('') || `<div class="empty" style="padding:22px 16px">${healthStatus(fp)}${fp.health?.error ? ' · ' + esc(fp.health.error) : ''}</div>`;

        body = `<section class="sheet fm-health">
          <div class="sheet-hd">
            <h2>${ico.flask || ''} 코드 보안 · 구조 점검 ${checked ? `<span class="badge ${scoreCls}">${score}점</span>` : ''}</h2>
            <div class="ums">${fp.stats.files}개 파일 · ${esc(scanTime)} · ${esc(scanScope(fp))}</div>
          </div>
          <div>${issueHTML}</div>
        </section>`;
      }

      const oldViewport = $('#fmMapVp', host);
      const scrollLeft = oldViewport?.scrollLeft || 0;
      const scrollTop = oldViewport?.scrollTop || 0;
      host.innerHTML = `<div class="fm-wrap">${!p ? '<h1 class="sr-only">코드 구조</h1>' : ''}${toolbar}${body}</div>`;
      bindDirChips();
      showCreated();

      const srch = $('#fmSearchIn', host);
      if (srch) {
        let composing = false;
        const applySrch = () => {
          filterQuery = srch.value;
          const pos = srch.selectionStart;
          paint();
          const nextIn = $('#fmSearchIn', host);
          if (nextIn) { nextIn.focus(); try { nextIn.setSelectionRange(pos, pos); } catch {} }
        };
        srch.addEventListener('compositionstart', () => { composing = true; });
        srch.addEventListener('compositionend', () => { composing = false; applySrch(); });
        srch.oninput = (ev) => { if (!composing && !ev.isComposing) applySrch(); };
      }

      const mapSrch = $('#fmMapSearchIn', host);
      if (mapSrch) {
        let composing = false;
        const applyMapSrch = () => {
          mapQuery = mapSrch.value;
          if (mapQuery.trim()) mapSelectedId = '';
          const pos = mapSrch.selectionStart;
          paint();
          const nextIn = $('#fmMapSearchIn', host);
          if (nextIn) { nextIn.focus(); try { nextIn.setSelectionRange(pos, pos); } catch {} }
        };
        mapSrch.addEventListener('compositionstart', () => { composing = true; });
        mapSrch.addEventListener('compositionend', () => { composing = false; applyMapSrch(); });
        mapSrch.oninput = (ev) => { if (!composing && !ev.isComposing) applyMapSrch(); };
      }

      const vp = $('#fmMapVp', host);
      if (vp) {
        vp.scrollTo(scrollLeft, scrollTop);
        const redraw = () => {
          if (!vp.isConnected) { resize?.disconnect(); return; }
          drawMapEdges(mapSelectedId);
          if (!centerNode || !mapSelectedId) return;
          const node = [...vp.querySelectorAll('[data-fm-map-node]')].find(el=>el.dataset.fmMapNode===mapSelectedId);
          if (!node) return;
          const a=vp.getBoundingClientRect(), b=node.getBoundingClientRect();
          vp.scrollBy({top:b.top-a.top+(b.height-a.height)/2, left:b.left-a.left+(b.width-a.width)/2});
          node.focus({preventScroll:true});
          centerNode = false;
        };
        resize = new ResizeObserver(redraw);
        resize.observe(vp);
        vp.onmousedown = (ev) => {
          if (ev.button !== 0 || ev.target.closest('button, input')) return;
          vp.classList.add('is-panning');
          const sx = ev.clientX, sy = ev.clientY, sl = vp.scrollLeft, st = vp.scrollTop;
          let moved = false;
          const onMove = (m) => {
            if (Math.abs(m.clientX - sx) > 3 || Math.abs(m.clientY - sy) > 3) moved = true;
            vp.scrollLeft = sl - (m.clientX - sx);
            vp.scrollTop = st - (m.clientY - sy);
          };
          const onUp = () => {
            vp.classList.remove('is-panning');
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
            if (!moved && mapSelectedId && !ev.target.closest('[data-fm-map-node]')) {
              mapSelectedId = '';
              paint();
            }
          };
          window.addEventListener('mousemove', onMove);
          window.addEventListener('mouseup', onUp);
        };
        vp.querySelectorAll('[data-fm-map-node]').forEach((btn) => {
          btn.onmouseenter = () => { if (!mapSelectedId) drawMapEdges(btn.dataset.fmMapNode); };
          btn.onmouseleave = () => { if (!mapSelectedId) drawMapEdges(''); };
        });
      }
    };

    host.onclick = async (e) => {
      const subBtn = e.target.closest('[data-fm-sub]');
      if (subBtn) { subTab = subBtn.dataset.fmSub; paint(); $('[data-fm-sub][aria-selected=true]', host)?.focus({preventScroll:true}); return; }
      const goSub = e.target.closest('[data-fm-go-sub]');
      if (goSub) {
        subTab = goSub.dataset.fmGoSub;
        paint();
        if (goSub.hasAttribute('data-fm-jump')) $('#fmSearchIn', host)?.focus();
        return;
      }
      const fBtn = e.target.closest('[data-fm-filt]');
      if (fBtn) { filterLayer = fBtn.dataset.fmFilt; paint(); $('[data-fm-filt][aria-pressed=true]', host)?.focus({preventScroll:true}); return; }
      const scopeBtn = e.target.closest('[data-fm-map-scope]');
      if (scopeBtn) { mapScope = scopeBtn.dataset.fmMapScope; mapQuery = ''; centerNode = !!mapSelectedId; paint(); $('[data-fm-map-scope][aria-pressed=true]', host)?.focus({preventScroll:true}); return; }
      const relative = e.target.closest('[data-fm-relative]');
      if (relative) return focusNode(relative.dataset.fmRelative);
      if (e.target.closest('#fmMapClearSel')) { mapSelectedId = ''; paint(); return; }
      if (e.target.closest('#fmMapZoomIn')) { mapZoom = Math.min(1.4, +(mapZoom + 0.1).toFixed(2)); paint(); return; }
      if (e.target.closest('#fmMapZoomOut')) { mapZoom = Math.max(minMapZoom, +(mapZoom - 0.1).toFixed(2)); paint(); return; }
      if (e.target.closest('#fmMapZoomReset')) { mapZoom = 1; paint(); return; }
      if (e.target.closest('#fmMapFit')) {
        const vp = $('#fmMapVp', host);
        const last = $('.fm-map-col:last-child', host);
        if (vp && last) {
          const needW = last.offsetLeft + last.offsetWidth + 48;
          mapZoom = Math.max(minMapZoom, Math.min(1, Math.floor(100 * vp.clientWidth / needW) / 100));
          paint();
          $('#fmMapVp', host)?.scrollTo(0, 0);
        }
        return;
      }
      const mapNodeBtn = e.target.closest('[data-fm-map-node]');
      if (mapNodeBtn) {
        const nid = mapNodeBtn.dataset.fmMapNode;
        if (mapSelectedId === nid) {
          const n = nodes.find((x) => x.id === nid);
          if (n) openNodeDetailDrawer(n, nodes, edges, p, termCtx, fp, activeCwd);
        } else {
          focusNode(nid);
        }
        return;
      }
      if (e.target.closest('#fmRescan')) return renderFloorplanInto({ host, p, cwd, gen, previewCwd, termCtx, force:true, candidates: resolvedDirs });
      const share = e.target.closest('#fmShareDiagram');
      if (share && !share.disabled) {
        share.disabled = true;
        try {
          const query = new URLSearchParams({ id: p?.id || '', ...(version ? { version: version.number } : {}) });
          const { artifact } = await api('/api/projects/floorplan/diagram?' + query, {
            method: 'POST', requireOk: true, body: { sessionId: diagramSession, termId: diagramTerm, locale: document.documentElement.lang },
          });
          if (gen !== viewGen || !host.contains(share)) return;
          recentFile = artifact;
          showCreated();
          await openArtifact(diagramSession, artifact, floorplanDiagramUrl(artifact.id));
        } catch (error) {
          toast(error.message, 5000, 'danger');
        } finally {
          share.disabled = false;
        }
        return;
      }
      if (e.target.closest('#fmBackProjDir')) return renderFloorplanInto({ host, p, cwd, gen, previewCwd: '', termCtx, candidates: resolvedDirs });
      if (e.target.closest('#fmPickDir')) {
        if (typeof openFolderPickerDialog === 'function') {
          openFolderPickerDialog(activeCwd, (chosen) => renderFloorplanInto({ host, p, cwd, gen, previewCwd: chosen, termCtx, candidates: resolvedDirs }));
        }
        return;
      }
      const saveArtifactReport = async () => {
        if (savingReport) return;
        savingReport = true;
        const buttons = [$('#fmSaveArtifact', host), $('#drwSaveMd')].filter(Boolean);
        buttons.forEach((button) => { button.disabled = true; });
        try {
          const mdText = buildArchitectureMarkdown(fp, p, activeCwd);
          const r = await api('/api/projects/floorplan/report', {
            method: 'POST',
            body: {
              projectId: p?.id || '',
              version: version?.number || '',
              cwd: activeCwd,
              sessionId: termCtx?.sessionId || '',
              filename: 'FLOORPLAN.md',
              content: mdText,
            },
          });
          if (r.error) throw new Error(r.error);
          if (gen === viewGen && host.isConnected) { recentFile = r; showCreated(); }
          toast(r.pinned ? `FLOORPLAN.md 생성 및 산출물 탭 등록 완료` : `작업 폴더에 저장됨: ${r.path}`);
        } catch (er) {
          toast(er.message, 5000, 'danger');
        } finally {
          savingReport = false;
          for (const button of [...buttons, $('#fmSaveArtifact', host)].filter(Boolean)) button.disabled = false;
        }
      };
      if (e.target.closest('#fmSaveArtifact')) {
        await saveArtifactReport();
        return;
      }
      if (e.target.closest('#fmPreviewMd')) {
        const mdText = buildArchitectureMarkdown(fp, p, activeCwd);
        const rendered = typeof md === 'function' ? md(mdText) : `<pre class="mdpre">${esc(mdText)}</pre>`;
        const d = openDrawer({
          title: '코드 아키텍처 & 품질 점검 보고서 (FLOORPLAN.md)',
          bodyHTML: `<div class="md">${rendered}</div>`,
          footerHTML: `<button type="button" data-drw-close>닫기</button><button type="button" id="drwCopyMd">복사</button><button type="button" id="drwDlMd">.md 다운로드</button>${allowSave ? `<button type="button" class="primary" id="drwSaveMd" ${savingReport ? 'disabled' : ''}>${saveLabel}</button>` : ''}`,
          width: 680,
        });
        window.ACH_PREVIEW?.hydrateMermaid($('.drw-body', d));
        $('#drwCopyMd', d).onclick = async () => { await copyText(mdText); toast('보고서를 클립보드에 복사했습니다'); };
        $('#drwDlMd', d).onclick = () => $('#fmDownloadMd', host)?.click();
        $('#drwSaveMd', d)?.addEventListener('click', saveArtifactReport);
        return;
      }
      if (e.target.closest('#fmCopyMd')) {
        const mdText = buildArchitectureMarkdown(fp, p, activeCwd);
        await copyText(mdText);
        toast('실무자 공유용 마크다운 아키텍처 보고서를 클립보드에 복사했습니다');
        return;
      }
      if (e.target.closest('#fmDownloadMd')) {
        const mdText = buildArchitectureMarkdown(fp, p, activeCwd);
        const blob = new Blob([mdText], { type: 'text/markdown;charset=utf-8' });
        const a = document.createElement('a');
        const slug = (p?.name || base(activeCwd) || 'architecture').replace(/[^a-zA-Z0-9가-힣_-]+/g, '-');
        a.href = URL.createObjectURL(blob);
        a.download = `${slug}-floorplan-report.md`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1500);
        toast(`산출물 저장 완료: ${a.download}`);
        return;
      }
      const openNodeEl = e.target.closest('[data-fm-open-node]');
      if (openNodeEl) {
        const nid = openNodeEl.dataset.fmOpenNode;
        const n = nodes.find((x) => x.id === nid);
        if (n) openNodeDetailDrawer(n, nodes, edges, p, termCtx, fp, activeCwd);
        return;
      }
      const fixBtn = e.target.closest('[data-fm-fix]');
      if (fixBtn) {
        const it = issues[Number(fixBtn.dataset.fmFix)];
        if (!it) return;
        if (!p) {
          fixBtn.disabled = true;
          try {
            if (termCtx?.onInsertPrompt) await termCtx.onInsertPrompt(it.fixPrompt, true);
            else await copyText(it.fixPrompt);
          } catch (error) { toast(error.message, 5000, 'danger'); }
          finally { fixBtn.disabled = false; }
          return;
        }
        fixBtn.disabled = true;
        try {
          const newTask = {
            id: newTaskId(),
            stage: 'planned',
            kind: it.severity === 'critical' || /보안|인증/.test(it.title) ? 'dev' : 'test',
            title: `[점검 수정] ${it.title}`,
            detail: `${it.detail}\n\n[수정 지시]\n${it.fixPrompt}`,
            agent: '', account: null, model: '', effort: '', parentId: '', termId: '', after: [],
          };
          await saveProject({ ...p, tasks: [...p.tasks, newTask] }, 'design');
          toast(`수정 작업 카드를 추가했습니다: ${newTask.title}`);
        } finally {
          if (fixBtn.isConnected) fixBtn.disabled = false;
        }
      }
    };

    paint();
  }

  function projectFloorplan(p, gen, previewCwd = '') {
    return renderFloorplanInto({ host: $('#projectContent'), p, cwd: p?.cwd || '', gen, previewCwd });
  }

  function renderStandaloneFloorplan(cwd, gen, termCtx = null, p = null) {
    const view = $('#view');
    if (!view) return;
    view.innerHTML = '<div class="page-wrap" id="standaloneFloorplanHost"></div>';
    return renderFloorplanInto({ host: $('#standaloneFloorplanHost', view), p: p || termCtx?.project || null, cwd, gen, termCtx });
  }

  window.projectFloorplan = projectFloorplan;
  window.renderFloorplanInto = renderFloorplanInto;
  window.renderStandaloneFloorplan = renderStandaloneFloorplan;
})();
