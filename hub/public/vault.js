// Unified Shared Resources (Skills · MCP · Harness) view & CLI inspector UI
'use strict';
(function () {
  let vaultTab = 'skills';
  let skillQuery = '',filterMode='related',statusFilter='all',harnessCli='codex';
  const sharedDrafts=new Map();
  let sourceFilter = 'all'; // 'all' | 'claude' | 'codex' | 'agy' | 'vault'
  let vaultState = null;
  let skillCheckEnv = null;
  let skillCheckEnvLoading = false;
  const descFixCache = new Map();
  let hydratingDescs = false;

  const isScalarMarkerOnly = (txt) => /^[>|](?:[1-9]?[+-]?|[+-]?[1-9]?)(?:\s*#.*)?$/.test(String(txt || '').trim());
  const SKILL_CHECK_REASONS = {
    uvx_missing: 'uvx 미설치',
    skillevaluator_not_cached: '오프라인 캐시 없음',
    timeout: '확인 시간 초과',
  };
  function extractSkillMdMeta(mdText) {
    const src = String(mdText || '').replace(/^\uFEFF/, '');
    const m = /^---[ \t]*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(src);
    return m ? m[1] : '';
  }
  function parseSkillMdDesc(mdText) {
    const body = extractSkillMdMeta(mdText);
    if (!body) return '';
    const lines = body.split(/\r?\n/);
    let inDesc = false;
    const parts = [];
    for (const line of lines) {
      if (inDesc) {
        if (!line.trim() || /^[ \t]/.test(line)) {
          if (line.trim()) parts.push(line.trim());
          continue;
        }
        break;
      }
      const m = /^[ \t]*description[ \t]*:[ \t]*(.*)$/.exec(line);
      if (!m) continue;
      inDesc = true;
      const raw = m[1].trim();
      if (raw && !isScalarMarkerOnly(raw)) parts.push(raw.replace(/^['"]|['"]$/g, '').trim());
    }
    return parts.join(' ').slice(0, 260);
  }
  function hasSkillMdDesc(meta) {
    const lines = String(meta || '').split(/\r?\n/);
    let inDesc = false;
    for (const line of lines) {
      if (inDesc) {
        if (!line.trim()) continue;
        if (/^[ \t]/.test(line)) return true;
        return false;
      }
      const m = /^[ \t]*description[ \t]*:[ \t]*(.*)$/.exec(line);
      if (!m) continue;
      const raw = m[1].trim();
      if (raw && !isScalarMarkerOnly(raw)) return true;
      inDesc = true;
    }
    return false;
  }
  async function loadSkillCheckEnv(force = false) {
    if (skillCheckEnvLoading || (skillCheckEnv && !force)) return skillCheckEnv;
    skillCheckEnvLoading = true;
    try {
      const r = await api('/api/vault/skill-check/env');
      if (r && typeof r === 'object') {
        skillCheckEnv = r;
        const bar = $('#vCheckEnvBar');
        if (bar) paintVault();
      }
    } catch {
      skillCheckEnv = { ok: false, skillevaluatorReady: false, runner: 'auto', reason: '', setupCmd: 'npm --prefix hub run skill:setup' };
    } finally {
      skillCheckEnvLoading = false;
    }
    return skillCheckEnv;
  }
  function resolvedSkillDesc(sk) {
    if (!sk) return '';
    if (descFixCache.has(sk.name)) return descFixCache.get(sk.name);
    return isScalarMarkerOnly(sk.description) ? '' : String(sk.description || '');
  }
  async function hydrateBrokenSkillDescs(skills) {
    if (hydratingDescs) return;
    const targets = (skills || []).filter((sk) => isScalarMarkerOnly(sk.description) && !descFixCache.has(sk.name));
    if (!targets.length) return;
    hydratingDescs = true;
    try {
      await Promise.all(targets.map(async (sk) => {
        try {
          const r = await api('/api/vault/skill?name=' + encodeURIComponent(sk.name));
          const parsed = parseSkillMdDesc(r?.content || '');
          descFixCache.set(sk.name, parsed);
          sk.description = parsed;
        } catch {
          descFixCache.set(sk.name, '');
        }
      }));
      if ($('#vaultBody')) paintVault();
    } finally {
      hydratingDescs = false;
    }
  }

  function buildVaultTopologySVG(st) {
    const skillsN = (st.skills || []).filter((x) => x.enabled !== false).length;
    const mcpsN = (st.mcps || []).filter((x) => x.enabled !== false).length;
    const rulesN = (st.rules || []).filter((x) => x.enabled !== false).length + 1;
    const clis = st.clis || {};
    const rows = [
      { key: 'claude', label: 'Claude Code', y: 12 },
      { key: 'codex', label: 'Codex CLI', y: 60 },
      { key: 'agy', label: 'Antigravity', y: 108 },
    ];
    return `<svg class="v-diag-svg" viewBox="0 0 560 160" role="img" aria-labelledby="vDiagTitle vDiagDesc">
      <title id="vDiagTitle">통합 공통 자원 동기화 구조도</title>
      <desc id="vDiagDesc">공통 볼트의 스킬 ${skillsN}개, MCP ${mcpsN}개, 하네스 규칙 ${rulesN}개가 Claude Code, Codex CLI, Antigravity로 정션 및 변환 동기화되는 다이어그램입니다.</desc>
      <defs>
        <marker id="vArr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
          <path d="M 0,1.2 L 7,4 L 0,6.8 Z" fill="var(--diag-muted)"/>
        </marker>
      </defs>
      <path d="M 200,60 H 264 Q 272,60 272,52 V 40 Q 272,32 280,32 H 344" fill="none" stroke="var(--diag-muted)" stroke-width="1.2" marker-end="url(#vArr)"/>
      <path d="M 200,80 H 344" fill="none" stroke="var(--diag-muted)" stroke-width="1.2" marker-end="url(#vArr)"/>
      <path d="M 200,100 H 264 Q 272,100 272,108 V 120 Q 272,128 280,128 H 344" fill="none" stroke="var(--diag-muted)" stroke-width="1.2" marker-end="url(#vArr)"/>

      <rect x="220" y="62" width="88" height="12" rx="3" fill="var(--diag-paper)"/>
      <text x="264" y="71" text-anchor="middle" font-family="var(--mono)" font-size="8" font-weight="500" fill="var(--diag-soft)">Junction · Sync</text>

      <rect x="12" y="40" width="188" height="80" rx="6" fill="var(--diag-accent-tint)" stroke="var(--diag-accent)" stroke-width="1.2"/>
      <rect x="24" y="50" width="80" height="14" rx="3" fill="var(--diag-node)" stroke="var(--diag-accent)" stroke-width="0.8"/>
      <text x="64" y="60" text-anchor="middle" font-family="var(--mono)" font-size="8" font-weight="600" letter-spacing="0.1em" fill="var(--diag-accent)">SHARED VAULT</text>
      <text x="24" y="84" font-size="12.5" font-weight="700" fill="var(--diag-ink)">통합 공통 자원 허브</text>
      <text x="24" y="104" font-family="var(--mono)" font-size="9.5" fill="var(--diag-muted)">Skills ${skillsN} · MCP ${mcpsN} · Rules ${rulesN}</text>

      ${rows.map((r) => {
        const c = clis[r.key] || {};
        const ok = c.installed===true;
        return `<g>
          <rect x="348" y="${r.y}" width="200" height="40" rx="6" fill="var(--diag-node)" stroke="${ok ? 'var(--diag-ink)' : 'var(--diag-rule-solid)'}" stroke-width="1"${ok ? '' : ' stroke-dasharray="4 3"'}/>
          <text x="360" y="${r.y + 18}" font-size="12" font-weight="650" fill="var(--diag-ink)">${esc(r.label)}</text>
          <text x="360" y="${r.y + 32}" font-family="var(--mono)" font-size="9.5" fill="var(--diag-muted)">스킬 ${c.scannedSkills?Number(c.skillsCount):'—'} · MCP ${c.scannedMcp?Number(c.mcpCount):'—'}</text>
          <circle cx="534" cy="${r.y + 20}" r="3.5" fill="${ok ? 'var(--ok)' : 'var(--diag-soft)'}"/>
        </g>`;
      }).join('')}
    </svg>`;
  }

  const CLI_LABELS = { claude: 'Claude', codex: 'Codex', agy: 'AGY', local: '로컬 LLM' };
  const SOURCE_META = [
    { id: 'claude', label: 'Claude Code', icon: () => agentIcon('claude') },
    { id: 'codex', label: 'Codex CLI', icon: () => agentIcon('codex') },
    { id: 'agy', label: 'Antigravity', icon: () => agentIcon('agy') },
    { id: 'shared', label: '공용 · 직접 등록', icon: () => UI_ICO.layers || '' },
  ];

  function primarySourceOf(item) {
    const srcs = Array.isArray(item.sources) ? item.sources : (item.source ? [item.source] : []);
    if (srcs.includes('claude')) return 'claude';
    if (srcs.includes('codex')) return 'codex';
    if (srcs.includes('agy')) return 'agy';
    return 'shared';
  }

  function matchesSourceFilter(item, f) {
    if (f === 'all') return true;
    const srcs = Array.isArray(item.sources) ? item.sources : (item.source ? [item.source] : []);
    if (f === 'vault') return !srcs.some((s) => ['claude', 'codex', 'agy'].includes(s));
    return srcs.includes(f) || (Array.isArray(item.targets) && item.targets.includes(f));
  }

  function switchHTML(kind, id, enabled) {
    const on = !!enabled;
    return `<button type="button" class="sw ${on ? 'on' : ''}" data-v-sw="${esc(kind)}" data-v-id="${esc(id)}" data-on="${on ? 1 : 0}" aria-pressed="${on}" aria-label="${esc(id)} · ${on ? '전체 켜짐' : '전체 꺼짐'}"><i></i>${on ? '전체 켜짐' : '전체 꺼짐'}</button>`;
  }

  function renderGroupedBySource(items, renderRowFn) {
    if (!items.length) return '';
    if (sourceFilter !== 'all') {
      return `<div class="v-list">${items.map(renderRowFn).join('')}</div>`;
    }
    const groups = new Map(SOURCE_META.map((g) => [g.id, []]));
    for (const it of items) {
      groups.get(primarySourceOf(it)).push(it);
    }
    return SOURCE_META.filter((g) => groups.get(g.id).length > 0).map((g) => {
      const list = groups.get(g.id).slice().sort((a, b) => a.name.localeCompare(b.name));
      return `<section class="v-grp">
        <div class="v-grp-hd">${g.icon()}<span>${esc(g.label)}</span><span class="badge">${list.length}</span></div>
        <div class="v-list">${list.map(renderRowFn).join('')}</div>
      </section>`;
    }).join('');
  }

  const drafts=new Map();
  const clis=['claude','codex','agy'];
  const namesFor=list=>list.map(k=>CLI_LABELS[k]).filter(Boolean).join(' · ')||'미지정';
  function targetFields(kind,item){
    const options=kind==='rule'?clis:item?.cliOnly?[item.source]:[...clis,'local'];
    const targets=item?.targets||clis;
    return `<fieldset class="v-choice"><legend>적용 대상</legend>${options.map(k=>
      `<label><input type="checkbox" name="targets" value="${esc(k)}" ${targets.includes(k)?'checked':''}>${esc(CLI_LABELS[k])}</label>`).join('')}</fieldset>`;
  }
  function vaultFeedback(text){
    const el=$('#vFeedback');
    if(el)el.textContent=text;
    else toast(text);
  }
  function savedFeedback(text){
    const failed=Object.keys(vaultState.lastSyncSummary||{}).filter(c=>vaultState.lastSyncSummary[c].failed);
    if(failed.length) toast(`저장 완료 · ${namesFor(failed)} 적용 실패 · CLI 상태를 확인하세요.`,6000,'warn');
    else vaultFeedback(text);
  }
  function openDocument(kind,existing,proposal){
    const skill=kind==='skill';
    const title=(skill?'공통 스킬':'하네스 규칙')+(existing?` 수정 · ${existing.name}`:' 추가');
    const d=document.createElement('dialog');
    d.className='pj-dialog v-edit';
    d.setAttribute('aria-label',title);
    const key=JSON.stringify([vaultState.vaultDir,kind,existing?.name]);
    const draft=drafts.get(key);
    if(proposal&&draft)return toast('보관된 초안을 먼저 저장하거나 정리하세요.',4000,'warn');
    const registered=(vaultState.mcps||[]).map(m=>m.name);
    const needed=existing?.requiredMcps||[];
    const mcps=[...new Set([...needed,...registered,...(draft?.requiredMcps||[])])];
    const md=name=>`---\nname: ${name||'my-shared-skill'}\ndescription: 이 스킬이 필요한 작업을 설명하세요.\n---\n\n# ${name||'my-shared-skill'}\n`;
    d.innerHTML=`<form>
      <div class="dlg-head"><h3>${esc(title)}</h3><button type="button" class="ghost icon-btn" data-close aria-label="닫기">${UI_ICO.close}</button></div>
      <label>${skill?'스킬 폴더 이름':'규칙 파일명'}<input name="name" maxlength="80" ${existing?'readonly':''} required placeholder="${skill?'my-shared-skill':'coding-standards.md'}"></label>
      <output data-location class="ums"></output>
      ${targetFields(kind,draft||existing)}
      ${skill?`<details class="v-required"><summary>필수 MCP <span></span></summary>
        ${mcps.map(k=>`<label><input type="checkbox" name="requiredMcps" value="${esc(k)}" ${(draft?.requiredMcps||needed).includes(k)?'checked':''}>${esc(k)}${!registered.includes(k)?' · 미등록':''}</label>`).join('')||'<p>등록된 MCP가 없습니다.</p>'}</details>`:''}
      <label>${skill?'SKILL.md 내용':'규칙 내용 (Markdown)'}<textarea class="mono" name="content" rows="9" required></textarea></label>
      <output data-impact class="ums"></output><p role="alert" class="pj-error"></p>
      <div class="dlg-foot">${draft?'<button type="button" data-reset>초안 버리기</button>':''}
        <button type="button" data-close>취소</button>
        <button type="submit" class="primary">공통 자원에 저장</button></div></form>`;
    if(skill && existing?.enabled!==false){
      const area=document.createElement('div');
      area.innerHTML='<button type="button" class="btn-sm" data-preview-check>저장 전 검사</button><div role="status"></div>';
      $('.dlg-foot',d).before(area);
      const button=$('button',area),box=$('[role=status]',area);
      button.onclick=async()=>{
        if(!check())return;
        const before=collect();
        button.disabled=true;
        box.textContent='초안 검사 중…';
        try{
          const {check:c}=await api('/api/vault/skill/check',{method:'POST',requireOk:true,
            body:{name:before.name,content:before.content}});
          if(before.name===name.value.trim() && before.content===content.value)box.innerHTML=skillReport(c,true);
        }catch(e){box.textContent=e.message;}
        finally{button.disabled=false;}
      };
      $('form',d).addEventListener('input',()=>{box.textContent='';});
    }
    const form=$('form',d),name=form.elements.name,content=form.elements.content;
    const save=$('[type=submit]',d), error=$('.pj-error',d);
    let baseContent=existing?.content,dirty=false,busy=false,restored=false;
    let loading=!!(existing && skill);
    name.value=draft?.name||existing?.name||'';
    content.value=draft?.content??existing?.content??(existing?'':skill?md(''):'# Shared Rule\n');
    const collect=()=>{
      const fd=new FormData(form);
      return {name:name.value.trim(),content:content.value,targets:fd.getAll('targets'),
        requiredMcps:fd.getAll('requiredMcps'),baseContent:existing?(draft?.baseContent??baseContent):undefined};
    };
    const check=()=>{
      if(loading)return false;
      const data=collect(), n=data.name;
      const file=skill || /\.(md|rules|txt)$/i.test(n)?n:n+'.md';
      const list=skill?vaultState.skills:vaultState.rules;
      let problem='';
      if(n && (/[<>:"/\\|?*\x00-\x1f]|\.\.|^[-.]|[-.]$|^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(n)))problem='이름에 사용할 수 없는 문자나 예약어가 있습니다.';
      else if(!existing && n && list.some(i=>i.name.toLowerCase()===file.toLowerCase())) problem='이미 등록된 이름입니다. 기존 항목을 수정하세요.';
      else if(n && !data.content.trim())problem='본문을 입력하세요.';
      if(skill){
        $('.v-required span',d).textContent=data.requiredMcps.join(', ')||'없음';
        const meta=extractSkillMdMeta(data.content);
        const heading=/^[ \t]*name[ \t]*:[ \t]*(.+)$/m.exec(meta)?.[1]?.trim().replace(/^['"]|['"]$/g,'');
        const missing=data.requiredMcps.filter(k=>!registered.includes(k));
        if(!problem && n && (!heading || !hasSkillMdDesc(meta)))problem='SKILL.md 머리말에 name과 description을 입력하세요.';
        else if(!problem && heading && n && heading!==n)problem='SKILL.md의 name과 폴더 이름을 맞추세요.';
        if(!problem && missing.length){problem=`필수 MCP 미등록 · ${missing.join(', ')}`;$('.v-required',d).open=true;}
      }
      const root=skill?vaultState.vaultDir+'/skills':vaultState.rulesDir||vaultState.vaultDir+'/harness/rules';
      $('[data-location]',d).textContent=root+'/'+(n?file:'…')+(skill?'/SKILL.md':'');
      const prev=existing?`${namesFor(existing.targets||[])} → `:'';
      const prevMcps=skill&&existing?` · 필수 MCP ${needed.join(', ')||'없음'} → ${data.requiredMcps.join(', ')||'없음'}`:'';
      $('[data-impact]',d).textContent=`${draft?'초안 복원 · ':''}${existing?'현재 문서 수정':'새 파일 생성'} · ${prev}${namesFor(data.targets)}${prevMcps} · ${existing?.enabled===false?'전체 꺼짐':vaultState.autoLoad===false?'수동 적용':'저장 시 적용 · 새 세션에서 확인'}`;
      error.textContent=problem;
      save.disabled=!!problem || busy;
      return !problem && !!n;
    };
    form.oninput=e=>{
      dirty=true;
      if(skill && !existing && e.target===name){
        const value=name.value.trim();
        if(!restored) content.value=md(value);
      }
      if(e.target===content)restored=true;
      check();
    };
    restored=!!draft;
    d.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>{if(!busy || loading)d.close();});
    d.oncancel=e=>{if(busy && !loading)e.preventDefault();};
    d.onclose=()=>{
      if(!loading && dirty && d.returnValue!=='saved'){
        drafts.set(key,collect());
        vaultFeedback('초안을 보관했습니다. 같은 항목을 다시 열어 이어서 편집하세요.');
      }
      d.remove();
    };
    const discard=$('[data-reset]',d);
    if(discard)discard.onclick=async()=>{
      if(!await confirmHubMessage('보관된 초안을 버리고 원본으로 돌아갈까요?'))return;
      drafts.delete(key);dirty=false;d.close();openDocument(kind,existing);
    };
    form.onsubmit=async e=>{
      e.preventDefault();
      if(busy || !check())return;
      const data=collect();
      if(!skill)delete data.requiredMcps;
      form.querySelectorAll('input,textarea').forEach(c=>c.disabled=true);
      busy=save.disabled=true;
      try{
        const body={action:skill?'save':'save-rule',...data,createOnly:!existing,enabled:existing?.enabled!==false,sync:vaultState.autoLoad!==false};
        if(skill&&existing&&!await reviewVaultChange('skill',body))return;
        const r=await api(skill?'/api/vault/skill':'/api/vault/harness',{method:'POST',requireOk:true,body});
        if(!r.state)throw Error('저장하지 못했습니다.');
        drafts.delete(key);
        vaultState=r.state;
        descFixCache.delete(data.name);
        d.close('saved');
        paintVault();
        savedFeedback('공통 자원에 저장했습니다.');
      }catch(err){error.textContent=err.message;dirty=true;}
      finally{busy=save.disabled=false;form.querySelectorAll('input,textarea').forEach(c=>c.disabled=false);}
    };
    document.body.append(d);
    if(existing && skill){
      content.disabled=busy=save.disabled=true;
      error.textContent='원본을 읽는 중…';
      api('/api/vault/skill?name='+encodeURIComponent(existing.name),{requireOk:true}).then(result=>{
        if(typeof result?.content!=='string')throw Error();
        baseContent=result.content;
        if(proposal&&proposal.baseContent!==baseContent){
          busy=false;error.textContent='원본이 변경되어 수정안을 적용할 수 없습니다. 다시 검사하세요.';return;
        }
        content.value=proposal?.answer??draft?.content??baseContent;
        dirty=!!proposal;
        content.disabled=busy=loading=false;
        check();
      }).catch(()=>{busy=false;save.disabled=true;error.textContent='원본을 읽지 못했습니다. 다시 열어주세요.';});
    }else check();
    d.showModal();
  }
  const openSkillModal=item=>openDocument('skill',item);
  const openRuleModal=item=>openDocument('rule',item);

  function mcpStart(item){
    if(item?.enabled!==false)return 'on';
    return item.lazy?'lazy':item.autoEnable?'auto':'off';
  }
  const startLabels={on:'사용 중',lazy:'필요한 세션에서만',auto:'필요할 때 켜고 유지',off:'사용 안 함'};
  function openMcpModal(existing){
    const d=document.createElement('dialog');
    d.className='pj-dialog v-edit';
    const title=existing?`MCP 수정 · ${existing.name}`:'새 MCP 서버 추가';
    d.setAttribute('aria-label',title);
    const fields=(name,label)=>`<div class="v-fieldset"><div class="row"><b>${label}</b><button type="button" class="btn-sm" data-v-add="${name}">${UI_ICO.plus} 추가</button></div>
      <div data-v-fields="${name}"></div></div>`;
    d.innerHTML=`<form>
      <div class="dlg-head"><h3>${esc(title)}</h3><button type="button" class="ghost icon-btn" data-m-close aria-label="닫기">${UI_ICO.close}</button></div>
      <label>MCP 이름<input name="name" maxlength="80" value="${esc(existing?.name||'')}" ${existing?'readonly':''} required placeholder="context7"></label>
      ${targetFields('mcp',existing)}
      <label>언제 실행할지<select name="start">${Object.entries(startLabels).map(([id,label])=>
        `<option value="${id}" ${id===mcpStart(existing)?'selected':''}>${label}</option>`).join('')}</select></label>
      <div class="v-transport">
        <label>연결 방식<select id="vMcpTransport" name="transport"><option value="stdio">stdio</option><option value="http">HTTP</option></select></label>
        <label>세션 공유<select id="vMcpIsolation" name="sessionIsolation">
          <option value="per-session">세션별 실행</option><option value="shared">서버 공유</option><option value="shared-isolated">서버 공유 · 세션 분리</option>
        </select></label>
      </div>
      <output class="ums" data-v-behavior></output>
      <div id="vMcpStdio">
        <label>실행 명령<input name="command" value="${esc(existing?.command||'')}" placeholder="npx, python, cmd"></label>
        ${fields('args','인자 · 한 칸에 하나씩')}
        ${fields('env','환경 변수')}
      </div>
      <div id="vMcpHttp">
        <label>서버 URL<input type="url" name="url" value="${esc(existing?.url||'')}" placeholder="https://mcp.example.com/mcp"></label>
        ${fields('headers','HTTP 헤더')}
      </div>
      <p role="alert" class="pj-error"></p>
      <div class="dlg-foot"><button type="button" data-m-close>취소</button><button type="submit" class="primary">MCP 저장</button></div></form>`;
    const form=$('form',d), f=form.elements, error=$('.pj-error',d),save=$('[type=submit]',d);
    const read=vaultMcpFields(form,existing);
    f.transport.value=existing?.transport==='http'||existing?.url?'http':'stdio';
    f.sessionIsolation.value=existing?.sessionIsolation||'per-session';
    function show(){
      const http=f.transport.value==='http';
      $('#vMcpStdio',form).hidden=http;
      $('#vMcpHttp',form).hidden=!http;
      for(const el of form.querySelectorAll('#vMcpStdio input,#vMcpHttp input'))el.disabled=el.closest('[hidden]')!==null && !el.hidden;
      f.url.required=http;
      f.command.required=!http;
      if(http && f.sessionIsolation.value==='per-session')f.sessionIsolation.value='shared';
      if(!http)f.sessionIsolation.value='per-session';
      for(const opt of f.sessionIsolation.options)opt.disabled=(opt.value==='per-session')===http;
      const mode=f.start.value;
      const trigger={on:'선택한 세션 시작 시 사용합니다.',lazy:'필수 스킬이 요청한 CLI 세션을 시작할 때만 활성화합니다.',
        auto:'필수 스킬을 처음 실행할 때 켠 뒤 유지합니다.',off:'자동 시작하지 않습니다.'}[mode];
      const share=http?(f.sessionIsolation.value==='shared-isolated'?'두 세션이 서버 하나에 연결합니다. 격리는 서버의 세션 ID 지원이 필요합니다.':'두 세션이 HTTP 서버 하나에 연결합니다.'):'두 세션에서 각각 사용하면 프로세스가 2개 실행됩니다.';
      $('[data-v-behavior]',form).textContent=trigger+(mode==='off'?'':' '+share)+(mode!=='on' && Array.from(form.querySelectorAll('[name=targets]')).some(c=>c.value==='local' && c.checked)?' 로컬 LLM에서는 사용 중인 MCP만 연결합니다.':'');
    }
    form.onchange=()=>{
      if(f.sessionIsolation.value==='shared-isolated'&&!f.url.value.trim()){
        if(f.name.value.trim()==='sequential-thinking')f.url.value='http://127.0.0.1:4789/mcp/sequential-thinking';
        else if(f.name.value.trim()==='chatgpt-dot')f.url.value='http://127.0.0.1:4789/mcp';
      }
      show();
    };
    show();
    d.onclose=()=>d.remove();
    d.oncancel=e=>{if(save.disabled)e.preventDefault();};
    d.querySelectorAll('[data-m-close]').forEach(b=>b.onclick=()=>{if(!save.disabled)d.close();});
    form.onsubmit=async e=>{
      e.preventDefault();
      if(save.disabled)return;
      const http=f.transport.value==='http', mode=f.start.value, name=f.name.value.trim();
      const url=http?f.url.value.trim():'';
      if(!name || (!existing && vaultState.mcps.some(m=>m.name.toLowerCase()===name.toLowerCase()))){
        error.textContent='이름을 입력하고 중복 여부를 확인하세요.';f.name.focus();return;
      }
      if(http && !/^https?:\/\//i.test(url)){error.textContent='HTTP 서버 주소를 확인하세요.';f.url.focus();return;}
      if(existing && http!==(existing.transport==='http') && !await confirmHubMessage('연결 방식을 바꾸면 이전 연결의 인자와 인증 정보는 제거됩니다. 저장할까요?'))return;
      try{
        const data={...read(http),action:'save',name,createOnly:!existing,url,command:http?'':f.command.value.trim(),
          enabled:mode==='on',sessionIsolation:f.sessionIsolation.value,targets:new FormData(form).getAll('targets'),
          sync:vaultState.autoLoad!==false};
        if(!existing || mode!==mcpStart(existing)){
          data.lazy=mode==='lazy';
          data.autoEnable=mode==='auto';
        }
        save.disabled=true;
        if(existing&&!await reviewVaultChange('mcp',data))return;
        const r=await api('/api/vault/mcp',{method:'POST',requireOk:true,body:data});
        if(!r.state)throw Error('저장하지 못했습니다.');
        vaultState=r.state;
        d.close();
        paintVault();
        savedFeedback('MCP 설정을 공통 자원에 저장했습니다');
      }catch(err){error.textContent=err.message;}
      finally{save.disabled=false;}
    };
    document.body.append(d);
    d.showModal();
  }

  function hasTarget(item,cli){
    return !!(item.enabled && item.targets?.includes(cli) && (!item.cliOnly || item.source===cli));
  }
  function targetState(item,cli){
    const slots=item.slots?.[cli]||[],applied=slots.filter(x=>['linked','configured'].includes(x)).length;
    const issue=vaultState.lastSyncSummary?.[cli];
    if(item.cliOnly && cli!==item.source)return '지원 안 함';
    if(!hasTarget(item,cli)){
      if(applied)return '해제 대기';
      return item.targets?.includes(cli)?'전체 꺼짐':'미지정';
    }
    if(cli==='local')return item.hasSkillMd===false?'파일 없음':'사용 가능';
    if(applied && applied===slots.length)return slots[0]==='linked'?'연결됨':'설정됨';
    if(issue?.failed && (!issue.onlySkills||issue.onlySkills.includes(item.name)))return '적용 실패';
    if(slots.some(s=>s==='conflict'||s==='otherLink'))return '이름 충돌';
    if(applied)return '일부 연결';
    return '적용 대기';
  }
  function targetPillsHTML(kind,item){
    const list=kind==='rule'?clis:[...clis,'local'];
    return list.map(cli=>{
      const active=item.targets?.includes(cli), status=targetState(item,cli);
      return `<button type="button" class="v-cli-pill${active?' on':''}" data-v-tgt="${kind}" data-v-id="${esc(item.name)}"
        data-cli="${cli}" aria-pressed="${!!active}" ${item.cliOnly&&item.source!==cli?'disabled':''}>
        ${CLI_LABELS[cli]}<span>${status}</span></button>`;
    }).join('')+(item.cliOnly?'':`<button class="ghost btn-sm" data-v-tgt-cycle="${kind}" data-v-id="${esc(item.name)}">
       ${clis.every(c=>item.targets?.includes(c))?(clis.some(c=>(item.sources||[item.source]).includes(c))?'출처 CLI만':'전체 CLI 해제'):'전체 CLI 선택'}</button>`);
  }
  function skillAction(sk,cli,slot){
    if(!hasTarget(sk,cli))return slot==='linked'?'링크 해제':'유지';
    return {linked:'연결 유지',otherLink:'기존 링크 교체',conflict:'이름 충돌 · 백업 후 연결',empty:'링크 생성'}[slot]||'경로 확인 필요';
  }
  function reviewAction(title,body,apply,action){
    const d=document.createElement('dialog');
    d.className='pj-dialog v-edit';
    d.setAttribute('aria-label',title);
    d.innerHTML=`<form><h3>${esc(title)}</h3>${body}
      <p class="pj-error" role="alert"></p><div class="dlg-foot">
      <button type="button" data-close>취소</button><button class="primary" type="submit">${esc(apply)}</button></div></form>`;
    const btn=$('button.primary',d);
    const busy=()=>btn.getAttribute('aria-busy')==='true';
    $('[data-close]',d).onclick=()=>{if(!busy())d.close();};
    d.oncancel=e=>{if(busy())e.preventDefault();};
    d.onclose=()=>d.remove();
    $('form',d).onsubmit=async e=>{
      e.preventDefault();
      if(btn.disabled)return;
      btn.disabled=true;btn.setAttribute('aria-busy','true');btn.textContent='처리 중…';
      try{await action();d.close();}
      catch(err){$('.pj-error',d).textContent=err.message;btn.disabled=false;btn.textContent=apply;}
      finally{btn.removeAttribute('aria-busy');}
    };
    document.body.append(d);
    d.showModal();
    return d;
  }
  async function reviewGather(){
    const {plan}=await api('/api/vault/gather',{requireOk:true});
    const labels={move:'원본 이동',keep:'원본 유지',backup:'충돌 · 원본 백업 후 Vault 항목 유지',unlink:'기존 링크 해제 · Vault 항목 유지',
      copy:'원본 유지 · 가져오기',follow:'참조 원본 유지 · 가져온 뒤 기존 링크 해제'};
    if(!plan?.length)return toast('가져올 항목이 없습니다.');
    const rows=plan.map(p=>`<li><b>${esc(p.name)} · ${esc(labels[p.action])}</b><div>${esc(p.src)}</div></li>`).join('');
    reviewAction('CLI에서 가져오기',`<p>${esc(vaultState.vaultDir)}</p><ul class="v-preview">${rows}</ul>`,'가져오기',async()=>{
      const r=await api('/api/vault/gather',{method:'POST',requireOk:true});
      if(!r.state)throw Error('가져올 항목을 확인하세요.');
      vaultState=r.state;
      paintVault();
      toast(`수집 완료 · 스킬 ${r.addedSkills} · MCP ${r.addedMcps} · 규칙 ${r.addedRules}`);
    });
  }
  function reviewApply(targets=clis,onlySkills){
    if(!targets.length||!targets.every(cli=>clis.includes(cli)))return toast('적용할 CLI를 다시 선택하세요.');
    const st=vaultState, native=!onlySkills&&st.harnessPreview===true;
    const request={clis:targets,...(onlySkills&&{onlySkills}),partial:true};
    const list=st.skills||[],selected=onlySkills?list.filter(s=>onlySkills.includes(s.name)):list;
    const layout=targets.map(cli=>{
      const rows=selected.map(sk=>{
        const actions=sk.slots?.[cli]?.map(x=>skillAction(sk,cli,x))||['경로 확인 필요'];
        const actionsText=[...new Set(actions)].join(' · ');
        return `<li><b>${esc(sk.name)} · ${actionsText}</b><div>${esc(sk.path||'')}</div></li>`;
      });
      if(!onlySkills){
        if(native){
          rows.push('<li data-servers="'+cli+'" hidden></li>');
          rows.push('<li data-guide="'+cli+'"></li>');
        }else{
          for(const m of st.mcps||[])rows.push(`<li>MCP · ${esc(m.name)} · ${hasTarget(m,cli)?'설정 적용':m.slots?.[cli]?.[0]==='empty'?'유지':'설정 해제'}</li>`);
          rows.push(`<li>기본 지침 · ${st.sharedHarness?.trim()?'적용':'비어 있음'} · 규칙 ${(st.rules||[]).filter(r=>hasTarget(r,cli)).length}</li>`);
        }
      }
      return `<section><strong>${CLI_LABELS[cli]}</strong><p>${esc(st.clis?.[cli]?.skillDirs?.join(' · ')||'')}</p><ul class="v-preview">${rows.join('')}</ul></section>`;
    }).join('');
    const intro=native?'<p role="status" data-state>개인 지침과 변경 범위를 확인하고 있습니다.</p>'+
      '<label class="v-choice" hidden data-option><input type="checkbox" checked>이후 허브에서 지침을 저장할 때도 자동으로 반영</label>'+
      '<label class="v-choice" hidden data-mcp-option><input type="checkbox">아래 MCP 변경도 적용 · 다음 CLI 시작 시 서버가 실행되거나 연결될 수 있습니다.</label>':'';
    let proof,serverProof;
    const d=reviewAction('CLI에 적용',intro+layout,'적용',async()=>{
      if(st!==vaultState)throw Error('공통 자원이 변경됐습니다. 닫고 다시 확인하세요.');
      const body=native?{...request,confirmed:true,proof,
        ...(serverProof&&$('[data-mcp-option] input',d).checked&&{serverProof}),autoUpdate:$('[data-option]:not([hidden]) input',d)?.checked===true}:request;
      const r=await api('/api/vault/sync',{method:'POST',requireOk:true,body});
      if(!r.state)throw Error('적용할 대상을 확인하세요.');
      vaultState=r.state;
      paintVault();
      savedFeedback('CLI에 적용했습니다.');
    });
    if(!native)return;
    const apply=$('button.primary',d),status=$('[data-state]',d);
    apply.disabled=true;
    const labels={create:'새 지침 파일 생성',append:'공통 구역 추가',replace:'공통 구역 갱신',
      remove:'공통 구역 제거',mirror:'공통 규칙 갱신',keep:'변경 없음'};
    api('/api/vault/sync/preview',{method:'POST',requireOk:true,body:{...request,preview:true}}).then(({preview:p})=>{
      if(!d.open)return;
      if(!p?.proof)throw Error('변경 정보를 받지 못했습니다.');
      for(const cli of targets){
        const row=p.profiles?.[cli];
        if(!row||!Object.hasOwn(labels,row.action))throw Error('CLI 변경을 확인할 수 없습니다.');
        const box=$('[data-servers="'+cli+'"]',d);
        const ops={add:'추가',replace:'설정 갱신',remove:'허브 설정 해제',conflict:'개인 설정 유지',
          check:'연결 검사 필요 · 적용 제외',blocked:'개인 설정 확인 필요 · 적용 제외'};
        for(const server of row.servers||[]){
          const note=document.createElement('div');
          note.textContent=server.name+' · '+(server.transport==='stdio'?'로컬 실행 · ':server.transport==='http'?'HTTP 연결 · ':'')+(ops[server.action]||'확인 필요');
          box.append(note);box.hidden=false;
        }
        const info=row.backups?' · 원본 '+row.backups+'개 백업':'';
        $('[data-guide="'+cli+'"]',d).textContent='기본 지침 · '+labels[row.action]+info;
      }
      status.textContent='개인 지침은 유지합니다. 기존 파일이 달라지면 다시 확인합니다.';
      $('[data-option]',d).hidden=p.auto!==true;
      serverProof=p.serverProof;
      $('[data-mcp-option]',d).hidden=!serverProof;
      proof=p.proof;
      apply.disabled=false;
    }).catch(err=>{if(d.open){status.textContent='';$('.pj-error',d).textContent=err.message;}});

  }
  let savingTargets=false;
  async function reviewVaultChange(kind,data){
    const url='/api/vault/'+kind;
    const view=await api(url,{method:'POST',requireOk:true,body:{...data,preview:true}});
    if(!view.before||!view.after||!view.updateProof)throw Error('변경 전후 정보를 읽을 수 없습니다.');
    const describe=row=>{
      const details=[`버전 ${row.version}`,`출처 ${row.source}`,row.enabled?'사용':'중지',
        '적용 대상 '+(row.targets.join(', ')||'없음')];
      if(kind==='skill')details.push('필수 MCP '+(row.requiredMcps.join(', ')||'없음'));
      else details.push(row.transport,row.isolation,`환경 변수 ${row.env}개`,`헤더 ${row.headers}개`,
        row.auth?'인증 사용':'별도 인증 없음',row.autoEnable?'자동 활성화':row.lazy?'필요 시 시작':'일반 시작');
      return details.join(' · ');
    };
    const ok=await window.confirmHubAction({title:`${data.name} 변경 확인`,action:'변경 저장',
      detail:`현재 설정\n${describe(view.before)}\n\n변경 후\n${describe(view.after)}`});
    if(ok)data.updateProof=view.updateProof;
    return ok;
  }

  async function saveItemTargets(kind,id,enabled,targets){
    if(savingTargets)return;
    const item=(kind==='skill'?vaultState.skills:kind==='mcp'?vaultState.mcps:vaultState.rules).find(v=>v.name===id);
    if(!item)return;
    const sync=vaultState.autoLoad!==false;
    const conflicts=kind==='skill' && enabled && sync && targets.filter(c=>item.slots?.[c]?.some(s=>['otherLink','conflict'].includes(s)));
    if(conflicts?.length)return toast(`${id} · ${namesFor(conflicts)} · 같은 이름의 원본이 있습니다. 현재 설정을 유지합니다.`,4000,'danger');
    const action=kind==='skill'?'save':kind==='mcp'?'targets':'save-rule';
    savingTargets=true;
    try{
      const body={action,name:id,enabled,targets,sync};
      if(kind!=='rule'&&!await reviewVaultChange(kind,body))return;
      const r=await api('/api/vault/'+(kind==='rule'?'harness':kind),{method:'POST',requireOk:true,body});
      if(!r.state)throw Error();
      vaultState=r.state;
      paintVault();
      savedFeedback(sync?'적용 대상을 갱신했습니다.':'대상을 저장했습니다. CLI에 적용을 눌러 반영하세요.');
    }catch{toast('대상을 저장하지 못했습니다. 현재 설정을 다시 확인하세요.',4000,'danger');}
    finally{savingTargets=false;}
  }

  async function openCliInspectDrawer(cliKey) {
    if (typeof openDrawer !== 'function') return;
    const d = openDrawer({
      title: `${CLI_LABELS[cliKey] || cliKey} · 상세 및 공통 자원 가져오기`,
      bodyHTML: '<div class="empty">항목을 불러오는 중…</div>',
      footerHTML: '<button type="button" data-drw-close>닫기</button>',
      width: 640,
    });
    let cliData = null;
    let dTab = 'skills';
    let onlyUnvaulted = false;
    let importScope = 'none';

    const paintDrawer = () => {
      const drwBody = $('.drw-body', d);
      if (!drwBody || !cliData) return;
      const skills = (cliData.skills || []).filter((s) => !s.isForeignShared && (!onlyUnvaulted || !s.inVault || !s.isLinkedToVault));
      const mcps = (cliData.mcps || []).filter((m) => !m.isForeignShared && (!onlyUnvaulted || !m.inVault));
      const rules = cliData.rules || [];
      const h = cliData.harness || {};
      const unlinkedSkills = (cliData.skills || []).filter((s) => !s.isForeignShared && (!s.inVault || !s.isLinkedToVault)).map((s) => s.name);
      const unvaultedMcps = (cliData.mcps || []).filter((m) => !m.inVault).map((m) => m.name);

      const vaultSkillMap = new Map((vaultState?.skills || []).map((x) => [x.name, x]));
      const vaultMcpMap = new Map((vaultState?.mcps || []).map((x) => [x.name, x]));

      let listHtml = '';
      if (dTab === 'skills') {
        listHtml = skills.length ? skills.map((sk) => {
          const vs = vaultSkillMap.get(sk.name);
          const cliActive = !!(vs && vs.enabled && (vs.targets || []).includes(cliKey));
          const stBadge = sk.isLinkedToVault
            ? '<span class="badge c">링크 연결됨</span>'
            : sk.inVault
              ? '<span class="badge">공통에 등록됨</span>'
              : '<span class="badge lim">로컬 전용</span>';
          const btnLbl = sk.isLinkedToVault ? '적용 대상 변경' : 'Vault로 이동';
          return `<div class="v-row" style="align-items:flex-start">
            <div class="v-row-main">
              <div class="row" style="gap:6px;flex-wrap:wrap">
                <label class="v-en"><input type="checkbox" data-dc-chk="skill" value="${esc(sk.name)}" ${!sk.isLinkedToVault ? 'checked' : ''}><b>${esc(sk.name)}</b></label>
                ${stBadge}
              </div>
              ${sk.description ? `<div class="ums" style="margin:3px 0 0">${esc(sk.description)}</div>` : ''}
              <div class="ums mono" style="margin:2px 0 0;font-size:11px;word-break:break-all">${esc(sk.dir)}</div>
              ${sk.preview ? `<details style="margin-top:4px"><summary class="ums" style="cursor:pointer;margin:0">SKILL.md 내용 보기</summary><pre class="mdpre" style="margin-top:4px;max-height:180px;overflow:auto">${esc(sk.preview)}</pre></details>` : ''}
            </div>
            <div class="v-row-right">
              ${vs ? `<button type="button" class="sw ${cliActive ? 'on' : ''}" role="switch" aria-checked="${!!cliActive}" data-dc-cli-sw="skill" data-dc-id="${esc(sk.name)}" title="이 CLI에서 켜기/끄기"><i></i>${cliActive ? 'ON' : 'OFF'}</button>` : ''}
              <button type="button" class="btn-sm" data-dc-imp-skill="${esc(sk.name)}">${btnLbl}</button>
            </div>
          </div>`;
        }).join('') : '<div class="empty">표시할 스킬이 없습니다.</div>';
      } else if (dTab === 'mcp') {
        listHtml = mcps.length ? mcps.map((m) => {
          const vm = vaultMcpMap.get(m.name);
          const cliActive = !!(vm && vm.enabled && (vm.targets || []).includes(cliKey));
          const stBadge = m.inVault ? '<span class="badge c">공통에 등록됨</span>' : '<span class="badge lim">로컬 전용</span>';
          return `<div class="v-row">
            <div class="v-row-main">
              <div class="row" style="gap:6px;flex-wrap:wrap">
                <label class="v-en"><input type="checkbox" data-dc-chk="mcp" value="${esc(m.name)}" ${!m.inVault ? 'checked' : ''}><b>${esc(m.name)}</b></label>
                <span class="badge">${esc(String(m.transport || (m.command ? 'stdio' : m.url ? 'http' : '미지정')).toUpperCase())}</span>
                ${stBadge}
                ${m.cliOnly ? '<span class="badge">CLI 전용</span>' : ''}
              </div>
              <div class="ums mono" style="margin:2px 0 0">${esc(m.command||'HTTP')}</div>
            </div>
            <div class="v-row-right">
              ${vm ? `<button type="button" class="sw ${cliActive ? 'on' : ''}" role="switch" aria-checked="${!!cliActive}" data-dc-cli-sw="mcp" data-dc-id="${esc(m.name)}" title="이 CLI에서 켜기/끄기"><i></i>${cliActive ? 'ON' : 'OFF'}</button>` : ''}
              <button type="button" class="btn-sm" data-dc-imp-mcp="${esc(m.name)}">${m.inVault ? '대상 추가' : '가져오기'}</button>
            </div>
          </div>`;
        }).join('') : '<div class="empty">표시할 MCP 서버가 없습니다.</div>';
      } else {
        listHtml = `<div class="rcard" style="margin-bottom:10px">
          <div class="row" style="justify-content:space-between;gap:8px;flex-wrap:wrap">
            <div><b>전역 하네스 파일</b><div class="ums mono" style="margin:2px 0 0">${esc(h.path || '없음')}</div></div>
            ${h.hasCustomContent ? `<button type="button" class="primary btn-sm" id="dcImpHarness">${h.customImported ? '공통 지침에 반영됨' : 'shared.md로 가져오기'}</button>` : '<span class="badge">커스텀 지침 없음</span>'}
          </div>
          ${h.customContent ? `<pre class="mdpre" style="max-height:200px;overflow:auto;margin:6px 0 0">${esc(h.customContent)}</pre>` : '<div class="empty" style="padding:8px 0">공통 블록 외의 추가 하네스 내용이 없습니다.</div>'}
        </div>
        <div class="v-list">${rules.length ? rules.map((rl) => `<div class="v-row">
          <div class="v-row-main">
            <div class="row" style="gap:6px">
              <b>${esc(rl.name)}</b>
              <span class="badge ${rl.inVault ? 'c' : 'lim'}">${rl.inVault ? '공통에 등록됨' : '로컬 전용'}</span>
            </div>
            <pre class="mdpre" style="max-height:110px;overflow:auto;margin:4px 0 0">${esc(rl.preview || '')}</pre>
          </div>
          <div class="v-row-right">
            <button type="button" class="btn-sm" data-dc-imp-rule="${esc(rl.name)}">가져오기</button>
          </div>
        </div>`).join('') : '<div class="empty">개별 규칙 파일이 없습니다.</div>'}</div>`;
      }

      drwBody.innerHTML = `<div style="display:flex;flex-direction:column;gap:10px">
        <div class="row" style="justify-content:space-between;gap:8px;flex-wrap:wrap">
          <div class="seg" role="tablist">
            <button type="button" data-dc-tab="skills" class="${dTab === 'skills' ? 'on' : ''}">스킬 (${(cliData.skills || []).length})</button>
            <button type="button" data-dc-tab="mcp" class="${dTab === 'mcp' ? 'on' : ''}">MCP (${(cliData.mcps || []).length})</button>
            <button type="button" data-dc-tab="harness" class="${dTab === 'harness' ? 'on' : ''}">하네스 · 규칙</button>
          </div>
          <div class="row" style="gap:6px">
            ${dTab !== 'harness' ? `<button type="button" class="btn-sm" id="dcImpAll">미등록 전체 가져오기 (${unlinkedSkills.length + unvaultedMcps.length})</button><button type="button" class="primary btn-sm" id="dcImpSel">선택 항목 가져오기</button>` : ''}
          </div>
        </div>
        <div class="row" style="justify-content:space-between;gap:8px;flex-wrap:wrap;padding:6px 9px;border-radius:8px;background:var(--panel2)">
          <span class="ums" style="margin:0">가져온 뒤 적용 대상:</span>
          <div class="seg">
            <button type="button" data-dc-scope="none" class="${importScope === 'none' ? 'on' : ''}">가져오기만</button>
            <button type="button" data-dc-scope="only" class="${importScope === 'only' ? 'on' : ''}">선택한 CLI에만 적용</button>
            <button type="button" data-dc-scope="all" class="${importScope === 'all' ? 'on' : ''}">모든 CLI 공용</button>
          </div>
        </div>
        <div class="row" style="justify-content:space-between;gap:10px;flex-wrap:wrap">
          ${dTab === 'skills' ? '<span class="ums">스킬은 Vault로 이동하고, 적용한 CLI에서 Vault 원본을 참조합니다.</span>' : ''}
          <label class="v-en" style="font-size:12px"><input type="checkbox" id="dcUnvaultChk" ${onlyUnvaulted ? 'checked' : ''}><span>미등록 항목만 보기</span></label>
        </div>
        <div class="v-list">${listHtml}</div>
      </div>`;

      drwBody.querySelectorAll('[data-dc-cli-sw]').forEach(button => window.hubSakuga?.toggle(button));
      const runImport = async (payload) => {
        const targets = importScope === 'only' ? [cliKey] : ['claude', 'codex', 'agy'];
        const enabled = importScope !== 'none';
        const hasSkills = Boolean(payload.skills?.length);
        const sync = (hasSkills && enabled) || ((!hasSkills || payload.mcps?.length) && vaultState?.autoLoad !== false);
        const rows=(payload.skills||[]).map(name=>{
          const sk=cliData.skills.find(x=>x.name===name);
          const move=sk?.isLinkedToVault?'기존 링크 갱신':sk?.inVault?(sk.linkedSource?'기존 링크 해제':'이름 충돌 · 원본 백업'):sk?.linkedSource?'참조 원본 유지 · 기존 링크 해제':'원본 이동';
          return `${sk?.dir||name} · ${move}\n${clis.map(cli=>CLI_LABELS[cli]+' '+(enabled&&targets.includes(cli)?'연결':'미적용')).join(' · ')}`;
        });
        if(payload.mcps?.length)rows.push(`MCP · ${payload.mcps.join(', ')} · ${sync?'설정 동기화':'원본 유지'}`);
        if(payload.importHarness||payload.rules?.length)rows.push('기본 지침·규칙 · 원본 유지');
        if(!rows.length || !await confirmHubMessage(`CLI에서 가져오기 · ${vaultState.vaultDir}\n${rows.join('\n')}\n계속할까요?`))return;
        const res = await api('/api/vault/import', {
          method: 'POST',
          body: { cli: cliKey, targets, enabled, sync, ...payload },
        });
        if (res.error) return toast(res.error, 4000, 'danger');
        if (res.cliData) cliData = res.cliData;
        if (res.state) { vaultState = res.state; paintVault(); }
        paintDrawer();
        const parts = [];
        if (res.importedSkills) parts.push(`스킬 +${res.importedSkills}`);
        if (res.movedSkills) parts.push(`CLI 원본 이동 ${res.movedSkills}`);
        if (res.importedMcps) parts.push(`MCP +${res.importedMcps}`);
        if (res.importedRules) parts.push(`규칙 +${res.importedRules}`);
        if (res.importedHarness) parts.push('하네스 병합');
        toast(parts.length ? `공통 자원 이동 완료: ${parts.join(' · ')}` : '공통 자원 상태를 갱신했습니다');
      };

      $('#dcUnvaultChk', drwBody).onchange = (e) => { onlyUnvaulted = !!e.target.checked; paintDrawer(); };
      if ($('#dcImpSel', drwBody)) {
        $('#dcImpSel', drwBody).onclick = () => {
          const pickedSkills = [...drwBody.querySelectorAll('[data-dc-chk="skill"]:checked')].map((c) => c.value);
          const pickedMcps = [...drwBody.querySelectorAll('[data-dc-chk="mcp"]:checked')].map((c) => c.value);
          if (!pickedSkills.length && !pickedMcps.length) return toast('가져올 항목을 선택하세요', 2500);
          runImport({ skills: pickedSkills, mcps: pickedMcps });
        };
      }
      if ($('#dcImpAll', drwBody)) {
        $('#dcImpAll', drwBody).onclick = () => runImport({ skills: unlinkedSkills, mcps: unvaultedMcps });
      }
      if ($('#dcImpHarness', drwBody)) {
        $('#dcImpHarness', drwBody).onclick = () => runImport({ importHarness: true });
      }
      drwBody.onclick = async (e) => {
        const tb = e.target.closest('[data-dc-tab]');
        if (tb) { dTab = tb.dataset.dcTab; paintDrawer(); return; }
        const scb = e.target.closest('[data-dc-scope]');
        if (scb) { importScope = scb.dataset.dcScope; paintDrawer(); return; }
        const cliSw = e.target.closest('[data-dc-cli-sw]');
        if (cliSw) {
          const kind = cliSw.dataset.dcCliSw;
          const id = cliSw.dataset.dcId;
          const item = (kind === 'skill' ? vaultSkillMap : vaultMcpMap).get(id);
          if (!item) return;
          const curTgt = new Set(item.targets || []);
          let nextEnabled = item.enabled;
          if (curTgt.has(cliKey) && item.enabled) curTgt.delete(cliKey);
          else { curTgt.add(cliKey); nextEnabled = true; }
          await saveItemTargets(kind, id, nextEnabled, [...curTgt]);
          const ref = await api('/api/vault/cli?cli=' + encodeURIComponent(cliKey)).catch(() => null);
          if (ref?.cliData) cliData = ref.cliData;
          paintDrawer();
          return;
        }
        const skb = e.target.closest('[data-dc-imp-skill]');
        if (skb) { runImport({ skills: [skb.dataset.dcImpSkill] }); return; }
        const mcb = e.target.closest('[data-dc-imp-mcp]');
        if (mcb) { runImport({ mcps: [mcb.dataset.dcImpMcp] }); return; }
        const rlb = e.target.closest('[data-dc-imp-rule]');
        if (rlb) { runImport({ rules: [rlb.dataset.dcImpRule] }); }
      };
    };

    try {
      const r = await api('/api/vault/cli?cli=' + encodeURIComponent(cliKey));
      cliData = r.cliData;
      paintDrawer();
    } catch (e) {
      const drwBody = $('.drw-body', d);
      if (drwBody) drwBody.innerHTML = `<div class="empty">${esc(e.message)}</div>`;
    }
  }

  function bindSkillRunner(body) {
    const runnerSel = $('#vCheckRunner', body);
    if(!runnerSel)return;
    const form=$('#vCheckForm',body);
    const target=form.elements.cli,model=form.elements.model;
    const models=(replace=false)=>{
      const api=skillCheckEnv?.apis?.find(v=>target.value==='api:'+v.id);
      $('#vApiModels',form).innerHTML=(api?.models||[]).map(v=>`<option value="${esc(v)}"></option>`).join('');
      model.required=!!api;
      if(replace)model.value=api?.models?.[0]||'';
    };
    models();
    target.onchange=()=>{
      models(true);
      if(['api','cli'].includes(runnerSel.value))runnerSel.value=target.value.startsWith('api:')?'api':target.value?'cli':'local';
    };
    const saveEnvCfg = async (event) => {
      event.preventDefault();
      if(!form.reportValidity()){runnerSel.value=skillCheckEnv?.runner||'auto';return}
      const config=Object.fromEntries(new FormData(form));
      if(config.cli.startsWith('api:')){config.serverId=config.cli.slice(4);config.cli='local'}
      for(const k of ['lines','files','description','threshold'])config[k]=Number(config[k]);
      form.querySelector('button').disabled=true;
      const runner = runnerSel.value;
      runnerSel.disabled = true;
      try {
        const r = await api('/api/vault/skill-check/config', { method: 'POST', requireOk: true, body: { runner,...config } });
        if (r?.env) skillCheckEnv = r.env;
        else skillCheckEnv = { ...(skillCheckEnv || {}), runner };
        paintVault();
        vaultFeedback('검사 설정을 저장했습니다.');
      } catch (err) {
        toast(err.message || '검사기 설정을 저장하지 못했습니다.', 4000, 'danger');
        form.querySelector('button').disabled=false;
        runnerSel.disabled=false;
        runnerSel.value=skillCheckEnv?.runner||'auto';
      }
    };
    form.onsubmit=saveEnvCfg;
    runnerSel.onchange = event=>{
      const mode=runnerSel.value;
      if(mode==='api'||mode==='cli'){
        $('#vCheckSettings',body).open=true;
        const correct=mode==='api'?target.value.startsWith('api:'):!!target.value&&!target.value.startsWith('api:');
        if(!correct){
          target.value=mode==='api'?'api:'+skillCheckEnv.apis[0].id:
            ['codex','claude','agy'].find(id=>skillCheckEnv?.clis?.[id])||'codex';
          models(true);
        }
      }
      return saveEnvCfg(event);
    };
  }

  function paintVault() {
    const st = vaultState;
    const body = $('#vaultBody');
    if (!st || !body) return;
    const openSkill = $('details[data-v-skill][open]', body)?.dataset.vSkill;
    const focused = document.activeElement;
    const clis = st.clis || {};
    const skills = st.skills || [];
    const mcps = st.mcps || [];
    const rules = st.rules || [];

    hydrateBrokenSkillDescs(skills);

    const list=vaultTab==='mcp'?mcps:skills;
    const matches=(item,filter)=>{
      if(filter==='all')return true;
      if(filter==='vault')return matchesSourceFilter(item,'vault');
      if(filterMode==='target')return !!item.targets?.includes(filter);
      if(filterMode==='origin')return (item.sources||[item.source]).includes(filter);
      return matchesSourceFilter(item,filter);
    };
    const byQuery=item=>{
      if(!matches(item,sourceFilter))return false;
      if(statusFilter==='on'&&!item.enabled || statusFilter==='off'&&item.enabled)return false;
      if(statusFilter==='pending' && !Object.keys(CLI_LABELS).some(cli=>['이름 충돌','적용 실패','일부 연결','적용 대기','해제 대기'].includes(targetState(item,cli))))return false;
      return !skillQuery || `${item.name} ${item.command||''} ${resolvedSkillDesc(item)}`.toLowerCase().includes(skillQuery.trim().toLowerCase());
    };
    const filteredSkills=skills.filter(byQuery), filteredMcps=mcps.filter(byQuery);
    const sourceButton=(id,label)=>{
      const related=list.filter(i=>matches(i,id));
      return `<button type="button" data-vsrc="${id}" aria-pressed="${sourceFilter===id}" class="${sourceFilter===id?'on':''}">${label} ${related.length}</button>`;
    };
    const selected=list.filter(i=>matches(i,sourceFilter));
    const options=(map,val)=>Object.entries(map).map(([id,label])=>`<option value="${id}" ${id===val?'selected':''}>${label}</option>`).join('');
    const sourceStripHTML=`<div class="v-filter">
      <div class="seg" role="group" aria-label="공통 자원 필터">${sourceButton('all','전체')}${sourceButton('claude','Claude')}${sourceButton('codex','Codex')}${sourceButton('agy','AGY')}
      ${filterMode==='origin'?'':sourceButton('local','로컬 LLM')}${filterMode==='target'?'':sourceButton('vault','직접 추가')}</div>
      <div class="row">
        <select id="vScope" aria-label="필터 범위">${options({related:'관련 전체',origin:'출처',target:'적용 대상'},filterMode)}</select>
        <select id="vStatus" aria-label="적용 상태">${options({all:'모든 상태',on:'켜짐',off:'꺼짐',pending:'확인 필요'},statusFilter)}</select>
        <span role="status" class="ums">관련 ${selected.length} · 사용 중 ${selected.filter(i=>i.enabled && i.targets?.length && (!Object.hasOwn(CLI_LABELS,sourceFilter)||hasTarget(i,sourceFilter))).length} · 결과 ${vaultTab==='skills'?filteredSkills.length:filteredMcps.length}</span>
      </div></div>`;
    const cliSummary=c=>`${c.installed===true?'설치 확인':c.installed===false?'실행 파일 미확인':'확인 중'} · ${c.searchable===false?'경로 미설정':[
      c.scannedSkills!==false && Number.isFinite(c.skillsCount)?`스킬 ${c.skillsCount}`:'스킬 경로 미확인',
      c.scannedMcp!==false && Number.isFinite(c.mcpCount)?`MCP ${c.mcpCount}`:'MCP 경로 미확인'].join(' · ')}`;
    const search=`<input id="vSkillSearch" type="search" aria-label="공통 자원 검색" value="${esc(skillQuery)}" placeholder="이름 · 설명 검색">`;

    const cliCards = ['claude', 'codex', 'agy'].map((k) => {
      const c = clis[k] || {};
      return `<button type="button" class="h-stat v-cli-card" data-v-cli="${k}" title="스킬 · MCP · 하네스 목록 열기 및 가져오기">
        <div class="h-stat-lbl"><span>${agentIcon(k)} ${esc(c.label || k)}</span><span class="badge ${c.hasHarness ? 'c' : ''}">${c.hasHarness ? '지침 파일 있음' : '지침 미설정'}</span></div>
        <div class="ums">${esc(cliSummary(c))}</div>
        <div class="h-stat-sub mono" title="${esc(c.skillDir || '')}">${esc(c.skillDir || '')}</div>
        <div class="v-cli-hint">눌러서 보기 · 가져오기 ↗</div>
      </button>`;
    }).join('');

    let tabBody = '';
    if (vaultTab === 'skills') {
      const renderSkillRow = (sk) => {
        const descTxt = resolvedSkillDesc(sk);
        const targets = (sk.targets || []).map(cli => CLI_LABELS[cli]).filter(Boolean).join(' · ');
        return `<details class="v-row v-skill" name="vault-skill" data-v-skill="${esc(sk.name)}"${openSkill === sk.name ? ' open' : ''}>
        <summary><b>${esc(sk.name)}</b><span class="v-skill-meta">${sk.enabled ? esc(targets || '미적용') : 'OFF'}${!sk.hasSkillMd && sk.nestedCount > 0 ? ` · 하위 스킬 ${sk.nestedCount}개` : ''}</span></summary>
        ${descTxt ? `<p class="ums">${esc(descTxt)}</p>` : ''}
        <div class="ums">출처 · ${esc(sk.sources?.join(' · ')||'직접 추가')}</div>
        <div class="ums mono">${esc(sk.path||'')}</div>
        ${!sk.enabled?'<p class="ums">전체 꺼짐 · 선택한 모든 대상에서 사용하지 않습니다.</p>':''}
        <div class="v-row-right">
          <div class="v-tgts">${targetPillsHTML('skill',sk)}</div>
          ${switchHTML('skill', sk.name, sk.enabled)}
          ${sk.enabled&&(sk.hasSkillMd||sk.nestedCount>0)?'<button type="button" class="btn-sm" data-v-evaluate>스킬 검사</button>':''}
          ${sk.enabled&&sk.hasSkillMd&&skillCheckEnv?.cli?'<button type="button" class="btn-sm" data-ai-review>AI 검토</button><button type="button" class="btn-sm" data-ai-review="fix">AI 수정안 작성</button><button type="button" class="btn-sm" data-ai-review="auto-fix">자동 수정</button>':''}
          <button type="button" class="btn-sm" data-v-apply="${esc(sk.name)}">CLI에 적용</button>
          <button type="button" class="btn-sm" data-v-edit-skill="${esc(sk.name)}">${UI_ICO.edit} 수정</button>
          <button type="button" class="ghost icon-btn btn-sm" data-v-del="skill" data-v-id="${esc(sk.name)}" aria-label="${esc(`${sk.name} ${'삭제'}`)}" title="공통 자원에서 삭제">${UI_ICO.trash}</button>
        </div>
        <div data-ai-report role="status" hidden style="white-space:pre-wrap;overflow-wrap:anywhere"></div>
        <div data-skill-report role="status" hidden></div>
        ${sk.enabled?'<div data-batch-detail></div>':''}
      </details>`;
      };
      const env = skillCheckEnv;
      const ready=!!env?.skillevaluatorReady;
      const creator=env?.availableRunners?.includes('creator');
      const curRunner=['merged','creator','local','cli','api'].includes(env?.runner)||(env?.runner==='skillevaluator'&&ready)?env.runner:'auto';
      const aiLabel={cli:'CLI 검토 + 로컬',api:'API 검토 + 로컬'}[curRunner];
      const unavailable=curRunner==='api'&&!env?.apis?.some(v=>v.id===env.serverId)?'등록 API를 다시 선택하세요.':
        curRunner==='cli'&&!env?.clis?.[env.cli]?'선택한 CLI의 실행 파일을 확인하세요.':'';
      const readyBadge=!env?'<span class="badge">환경 확인 중…</span>':
        !env.ok?'<span class="badge lim">검사 환경 확인 실패</span>':
        unavailable?`<span class="badge lim">${unavailable}</span>`:
        aiLabel?`<span class="badge ok">${aiLabel} · 전송 전 확인</span>`:
        '<span class="badge ok">'+(curRunner==='merged'?'전체 병합 · 최저점':curRunner==='creator'?(creator?'Claude skill-creator + 로컬':'Claude 준비 필요'):ready&&curRunner!=='local'?'NVIDIA SkillEvaluator':'로컬 정적 규칙')+' 사용</span>';
      const rules=env?.rules||{};
      const settings=`<details class="v-row" id="vCheckSettings">
        <summary><b>검사 설정</b> · 정적 규칙 및 AI 검토</summary>
        <form id="vCheckForm" style="display:grid;gap:12px;min-width:0;margin-top:12px">
          <b>로컬 정적 규칙</b>
          <div class="row" style="flex-wrap:wrap;gap:12px">
            ${[['lines','최대 줄 수',500,10,5000],['files','최상위 파일 수 상한',20,1,500],['description','설명 최소 글자 수',12,1,200]].map(([key,label,value,min,max])=>
              `<label>${label} <input name="${key}" type="number" required min="${min}" max="${max}" value="${Number(rules[key]??value)}" style="width:6em"></label>`).join('')}
          </div>
          <span class="ums">로컬 검사에만 적용합니다. 시크릿·위험 명령·숨은 문자 검사는 항상 유지됩니다.</span>
          <span class="ums">전체 병합은 로컬과 skill-creator를 함께 채점하고 NVIDIA 점수와 비교합니다. 낮은 점수를 표시하며 누락된 검사는 별도로 알립니다.</span>
          <label>낮은 점수 기준 <input name="threshold" type="number" required min="1" max="100" style="width:5em" value="${Number(env?.threshold??80)}">점 미만</label>
          <b>CLI·API 검토 및 수정안 작성</b>
          <label>참고 스킬 <select name="guide" style="max-width:100%">
            <option value="">추가 기준 없음</option>
            ${skills.filter(x=>x.enabled&&x.hasSkillMd).map(x=>`<option value="${esc(x.name)}" ${env?.guide===x.name?'selected':''}>${esc(x.name)}</option>`).join('')}
          </select></label>
          <span class="ums">참고 스킬의 SKILL.md도 전송 미리보기에 포함됩니다. 수정안은 편집기에서 저장해야 적용됩니다.</span>
          <div class="row" style="flex-wrap:wrap;gap:10px">
            <label>검토 대상 <select name="cli" style="max-width:100%"><option value="">사용 안 함</option>
              ${['codex','claude','agy'].map(k=>`<option value="${k}" ${env?.cli===k?'selected':''}>${esc(CLI_LABELS[k])}${env?.clis?.[k]?'':' · 실행 파일 미확인'}</option>`).join('')}
              ${(env?.apis||[]).map(v=>`<option value="api:${esc(v.id)}" ${env.cli==='local'&&v.id===env.serverId?'selected':''}>API · ${esc(v.label||v.id)}</option>`).join('')}
            </select></label>
            <label>모델 <input name="model" maxlength="120" list="vApiModels" value="${esc(env?.model||'')}" placeholder="CLI 기본 모델" style="max-width:100%"></label>
            <datalist id="vApiModels"></datalist>
          </div>
          <label>추가 검토 지침<textarea name="instructions" rows="3" maxlength="1500" placeholder="예) 다른 지침과 충돌하는 부분을 찾아주세요." style="display:block;width:100%;box-sizing:border-box">${esc(env?.instructions||'')}</textarea></label>
          <span class="ums">일괄 검사는 로컬에서 실행됩니다. 스킬별로 전송 내용을 확인하고 승인하면 선택한 CLI 기본 계정 또는 등록 API로 검토를 요청합니다.</span>
          <div><button type="submit" class="primary btn-sm">검사 설정 저장</button></div>
        </form>
      </details>`;
      const envBar = `<div id="vCheckEnvBar" class="rcard row" style="flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:8px;padding:8px 10px">
        ${readyBadge}
        <label class="row" style="gap:6px;margin:0"><span class="ums" style="margin:0">검사기</span>
          <select id="vCheckRunner" aria-label="스킬 검사 실행기">
            <option value="merged"${curRunner==='merged'?' selected':''}>전체 병합 · 최저점</option>
            <option value="auto"${curRunner==='auto'?' selected':''}>자동</option>
            <option value="local"${curRunner==='local'?' selected':''}>로컬 정적 규칙</option>
            <option value="cli"${curRunner==='cli'?' selected':''}>CLI 검토 + 로컬</option>
            <option value="api"${curRunner==='api'?' selected':''}${env?.apis?.length?'':' disabled'}>API 검토 + 로컬${env?.apis?.length?'':' · 등록 필요'}</option>
            <option value="creator"${curRunner==='creator'?' selected':''}${creator?'':' disabled'}>Claude skill-creator + 로컬${creator?'':' · 준비 필요'}</option>
            <option value="skillevaluator"${curRunner==='skillevaluator'?' selected':''}${ready?'':' disabled'}>NVIDIA SkillEvaluator${ready?'':' · 준비 필요'}</option>
          </select></label>
          ${env?.ok&&!ready?`<small class="ums">오류 40 예방 · NVIDIA · ${esc(SKILL_CHECK_REASONS[env.reason]||'준비 필요')} · <code>npm --prefix hub run skill:setup</code></small>`:''}
          ${env?.ok&&!creator?'<small class="ums">Claude · 공식 skill-creator 검사 스크립트 버전과 Python·PyYAML을 확인하세요.</small>':''}
      </div>`;
      tabBody = `<div class="v-search">${search}
        <button type="button" class="primary btn-sm" id="vNewSkill">${UI_ICO.plus} 새 공통 스킬</button></div>
        ${envBar}${settings}
        <div class="row" style="flex-wrap:wrap">
          <button type="button" class="btn-sm" data-batch-start disabled>활성 스킬 일괄 검사</button>
          <span class="ums" role="status" data-batch-status>마지막 검사 이후 변경된 활성 스킬만 검사합니다.</span>
        </div>
        <details class="v-row v-quality" data-quality>
          <summary><b>스킬 점수와 수정 사항</b> <span class="ums" data-quality-count>일괄 검사 결과</span></summary>
          <label>검사 결과 <select aria-label="검사 결과 필터">
            <option value="all">전체 · 오류 우선</option><option value="errors">오류 또는 미완료</option>
            <option value="warnings">경고 있음</option>
            <option value="low">낮은 점수 · ${Number(env?.threshold??80)}점 미만</option>
          </select></label>
          <div data-results><p class="ums">활성 스킬 일괄 검사를 실행하면 여기에 결과가 표시됩니다.</p></div>
        </details>
        ${sourceStripHTML}
      ${filteredSkills.length ? renderGroupedBySource(filteredSkills, renderSkillRow) : '<div class="empty">표시할 스킬이 없습니다. 이전 설치를 사용했다면 경로 설정에서 기존 vault 폴더를 선택하세요. 처음이라면 CLI에서 가져오기를 선택하세요.</div>'}`;
    } else if (vaultTab === 'mcp') {
      const renderMcpRow = (m) => `<div class="v-row${m.enabled ? '' : ' off'}">
        <div class="v-row-main">
          <div class="row" style="gap:6px;flex-wrap:wrap">
            <b>${esc(m.name)}</b>
            <span class="badge">${esc(String(m.transport || (m.command ? 'stdio' : m.url ? 'http' : '미지정')).toUpperCase())}</span>
            ${m.sessionIsolation === 'shared-isolated' ? '<span class="badge ok">세션 격리형</span>' : m.sessionIsolation === 'shared' ? '<span class="badge c">공용 HTTP</span>' : ''}
            ${m.lazy ? '<span class="badge">Lazy</span>' : ''}
            ${m.source ? `<span class="badge">${esc(m.source)}</span>` : ''}
            ${m.cliOnly ? `<span class="badge lim">전용</span>` : ''}
          </div>
          <div class="ums mono" style="margin:2px 0 0">${esc(m.command||'HTTP')} · ${startLabels[mcpStart(m)]}</div>
          <div class="ums" role="status">${m.check?`${m.check.ok?'연결 확인':'연결 실패'} · ${esc(new Date(m.check.at).toLocaleString(uiLocale()))}`:'연결 검사 전'}</div>
        </div>
        <div class="v-row-right">
          <div class="v-tgts">${targetPillsHTML('mcp',m)}</div>
          ${switchHTML('mcp', m.name, m.enabled)}
          <button type="button" class="btn-sm" data-v-check="${esc(m.name)}">연결 검사</button>
          <button type="button" class="btn-sm" data-v-edit-mcp="${esc(m.name)}">${UI_ICO.edit} 수정</button>
          <button type="button" class="ghost icon-btn btn-sm" data-v-del="mcp" data-v-id="${esc(m.name)}" title="삭제">${UI_ICO.trash}</button>
        </div>
      </div>`;
      tabBody = `<div class="v-search">${search}
        <button type="button" class="primary btn-sm" id="vNewMcp">${UI_ICO.plus} MCP 추가</button></div>
        ${sourceStripHTML}
      ${filteredMcps.length ? renderGroupedBySource(filteredMcps, renderMcpRow) : '<div class="empty">표시할 MCP 서버가 없습니다.</div>'}`;
    } else {
      const order=[st.sharedHarness?.trim()?'기본 지침':'',...rules.filter(r=>hasTarget(r,harnessCli)).map(r=>r.name)].filter(Boolean);
      tabBody = `<div class="rcard v-rules" style="margin-bottom:12px">
        <div class="row"><b>기본 지침 ${st.sharedHarness?.trim()?1:0} + 규칙 ${rules.length}</b>
        <select id="vRuleCli" aria-label="적용 순서 확인">${options({claude:'Claude',codex:'Codex',agy:'AGY'},harnessCli)}</select></div>
        <div class="ums">${esc(order.join(' → ')||'지정된 지침 없음')}</div>
        <div class="ums mono">${esc(clis[harnessCli]?.harnessFile||({claude:'CLAUDE.md',codex:'AGENTS.md',agy:'GEMINI.md'})[harnessCli])}</div>
        <div class="row" style="justify-content:space-between;gap:8px">
          <label for="vSharedHarness"><b>기본 지침 (shared.md)</b></label>
          <button type="button" class="primary btn-sm" id="vSaveShared">공통 지침 저장</button>
        </div>
        <textarea id="vSharedHarness" rows="6" style="font-size:13px">${esc(sharedDrafts.get(st.vaultDir)??st.sharedHarness??'')}</textarea>
      </div>
      <div class="row" style="justify-content:space-between;gap:8px;margin-bottom:8px">
        <b>하네스 규칙 파일 (${rules.length}개)</b>
        <button type="button" class="btn-sm" id="vNewRule">${UI_ICO.plus} 규칙 추가</button>
      </div>
      <div class="v-list">${rules.length ? rules.map((r) => `<div class="v-row${r.enabled ? '' : ' off'}">
        <div class="v-row-main">
          <div class="row" style="gap:6px">
            <b>${esc(r.name)}</b>
            <span class="badge">${esc(r.source)}</span>
          </div>
          <div class="ums" style="margin:2px 0 0">${esc(String(r.content || '').replace(/\s+/g, ' ').slice(0, 120))}</div>
        </div>
        <div class="v-row-right">
          <div class="v-tgts">${targetPillsHTML('rule',r)}</div>
          ${switchHTML('rule', r.name, r.enabled)}
          <button type="button" class="btn-sm" data-v-edit-rule="${esc(r.name)}">${UI_ICO.edit} 수정</button>
          <button type="button" class="ghost icon-btn btn-sm" data-v-del="rule" data-v-id="${esc(r.name)}" title="삭제">${UI_ICO.trash}</button>
        </div>
      </div>`).join('') : '<div class="empty">수집된 추가 규칙 파일이 없습니다.</div>'}</div>`;
    }

    const cliMiniCards = ['claude', 'codex', 'agy'].map((k) => {
      const c = clis[k] || {};
      return `<button type="button" class="v-cli-mini" data-v-cli="${k}" title="스킬 · MCP · 하네스 목록 열기 및 가져오기">
        <div class="v-cli-mini-top"><span style="display:inline-flex;align-items:center;gap:5px">${agentIcon(k)} ${esc(CLI_LABELS[k] || k)}</span><span class="dot ${c.installed ? 'idle' : 'dead'}"></span></div>
        <div class="v-cli-mini-cnt">${esc(cliSummary(c))}</div>
      </button>`;
    }).join('');

    const settingsOpen = $('#vSettings', body)?.open ?? (!st.skills?.length&&!st.mcps?.length&&!st.rules?.length);
    const diagnosticsOpen = $('#vDiagnostics', body)?.open;
    const vaultTabButton = (id, label) => `<button type="button" role="tab" data-vtab="${id}" aria-selected="${vaultTab === id}" tabindex="${vaultTab === id ? 0 : -1}" class="${vaultTab === id ? 'on' : ''}">${label}</button>`;
    const failures=Object.entries(st.lastSyncSummary||{}).filter(([,v])=>v.failed);
    replaceTabbedContent(body, `<div class="vault-toolbar">
    <div class="seg v-tabs" role="tablist" data-keyboard-tabs aria-label="공통 자원">
      ${vaultTabButton('skills', `스킬 ${skills.length}`)}
      ${vaultTabButton('mcp', `MCP ${mcps.length}`)}
      ${vaultTabButton('harness', `지침·규칙 ${rules.length+(st.sharedHarness?.trim()?1:0)}`)}
    </div>
    <details id="vDiagnostics" class="v-settings v-diagnostics"${diagnosticsOpen ? ' open' : ''}>
    <summary>CLI 상태 · ${st.autoLoad===false?'수동 적용':'자동 적용'}</summary>
    <div class="v-top-band">
      <div class="v-diag-card">
        <div class="v-diag-hd">
          <span class="v-diag-title">공통 자원 배포 토폴로지</span>
          <span class="v-diag-sub">${st.autoLoad !== false ? (st.harnessPreview?'승인한 CLI에 저장 시 반영':'실행 시 자동 동기화 활성') : '수동 동기화 모드'}</span>
        </div>
        ${buildVaultTopologySVG(st)}
      </div>
      <div class="v-sync-card">
        <div class="row" style="justify-content:space-between;gap:8px">
          <b style="font-size:13px">CLI 설치 및 자원 현황</b>
          <div class="row" style="gap:6px">
            <button type="button" class="btn-sm" id="vGatherBtn" title="모든 CLI에서 미등록 스킬·MCP·규칙 수집">${UI_ICO.refresh} CLI에서 가져오기</button>
            <button type="button" class="primary btn-sm" id="vSyncAllBtn" title="CLI에 적용할 변경 사항 확인">${UI_ICO.swap} CLI에 적용</button>
          </div>
        </div>
        <div class="v-cli-mini-grid">${cliMiniCards}</div>
        <span class="ums">공통 연결을 포함한 스킬 폴더와 활성 MCP 설정 수입니다. 설치 여부는 CLI 실행 파일 기준입니다.</span>
        <label class="v-en" style="font-size:12px;color:var(--muted)">
          <input type="checkbox" id="vAutoLoadChk" ${st.autoLoad !== false ? 'checked' : ''}>
          <span>${st.harnessPreview?'저장할 때 스킬과 승인한 공통 지침 자동 반영':'허브에서 CLI 실행 시 공통 스킬 · MCP · 하네스 자동 로드'}</span>
        </label>
      </div>
    </div></details>
    <details id="vSettings" class="v-settings"${settingsOpen ? ' open' : ''}>
    <summary>${UI_ICO.settings || ''} 경로 설정</summary>
    <div class="rcard">
      <div class="row" style="justify-content:space-between;gap:10px;flex-wrap:wrap">
        <div style="min-width:0;flex:1">
          <div style="font-weight:700;font-size:13.5px">공통 자원 경로 (Shared Path)</div>
          <div class="mono ums" style="margin:3px 0 0;word-break:break-all">${esc(st.vaultDir)}</div>
        </div>
        <div class="row" style="gap:6px;flex-wrap:wrap">
          <button type="button" class="btn-sm" id="vPickDir">${UI_ICO.folder} 경로 변경</button>
          ${!IS_REMOTE ? `<button type="button" class="btn-sm" id="vOpenDir">${UI_ICO.external} 폴더 열기</button>` : ''}
        </div>
      </div>
      <div class="h-stats v-cli-grid">${cliCards}</div>
    </div>
    </details></div>
    ${failures.map(([k,v])=>`<div class="row v-retry" role="status">${esc(CLI_LABELS[k]||k)} 적용 실패 · ${esc(v.code)}
      <button class="btn-sm" data-v-retry="${esc(k)}">이 대상만 다시 적용</button></div>`).join('')}
    <output id="vFeedback" role="status" class="ums"></output>${tabBody}`);

    body.querySelectorAll('[data-v-sw]').forEach(button => window.hubSakuga?.toggle(button));
    if (openSkill && focused?.closest('details[data-v-skill]')?.dataset.vSkill === openSkill) {
      const row = $(`details[data-v-skill="${CSS.escape(openSkill)}"]`, body);
      const action = ['data-v-sw', 'data-v-tgt', 'data-v-tgt-cycle', 'data-v-edit-skill', 'data-v-del']
        .find(attr => focused.hasAttribute(attr));
      const cli = focused.dataset.cli;
      const control = action && row?.querySelector(`[${action}]${cli ? `[data-cli="${CSS.escape(cli)}"]` : ''}`);
      (control || row?.querySelector('summary'))?.focus({ preventScroll: true });
    }

    $('#vPickDir', body).onclick = () => {
      if (typeof openFolderPickerDialog !== 'function') return;
      openFolderPickerDialog(st.vaultDir, async (chosen) => {
        if(chosen===st.vaultDir || !await confirmHubMessage(`${st.vaultDir} → ${chosen}\n스킬·MCP·규칙의 공통 경로가 바뀝니다. 파일은 자동으로 이동하지 않습니다. 기존 CLI 링크를 확인하세요.`))return;
        const r = await api('/api/vault/dir', { method: 'POST', body: { vaultDir: chosen } });
        if (r.error) return toast(r.error, 4000, 'danger');
        vaultState = r.state;
        paintVault();
        toast('공통 자원 경로를 변경했습니다');
      });
    };
    const autoChk = $('#vAutoLoadChk', body);
    if (autoChk) {
      autoChk.onchange = async () => {
        const enabled=autoChk.checked;
        autoChk.disabled=true;
        try{
          const r=await api('/api/vault/autoload',{method:'POST',requireOk:true,body:{enabled}});
          if(!r.state)throw Error('자동 적용 설정을 저장하지 못했습니다.');
          vaultState=r.state;
          paintVault();
          toast(enabled?(r.state.harnessPreview?'승인한 CLI에 저장 시 자동으로 반영합니다.':'CLI 실행 시 공통 자원을 자동 로드합니다'):'자동 적용을 껐습니다.');
        }catch(err){autoChk.checked=!enabled;toast(err.message,4000,'danger');}
        finally{autoChk.disabled=false;}
      };
    }
    const openBtn = $('#vOpenDir', body);
    if (openBtn) openBtn.onclick = () => api('/api/vault/open-dir', { method: 'POST' });

    $('#vGatherBtn',body).onclick=()=>reviewGather().catch(()=>toast('가져올 항목을 확인하지 못했습니다.',4000,'danger'));
    $('#vSyncAllBtn',body).onclick=()=>reviewApply();

    const scope=$('#vScope',body),status=$('#vStatus',body);
    if(scope)scope.onchange=()=>{
      filterMode=scope.value;
      if((filterMode==='origin' && sourceFilter==='local')||(filterMode==='target'&&sourceFilter==='vault'))sourceFilter='all';
      paintVault();
    };
    if(status)status.onchange=()=>{statusFilter=status.value;paintVault();};
    const rule=$('#vRuleCli',body);
    if(rule)rule.onchange=()=>{harnessCli=rule.value;paintVault();};
    const shared=$('#vSharedHarness',body);
    if(shared)shared.oninput=()=>sharedDrafts.set(st.vaultDir,shared.value);
    const skillSearch = $('#vSkillSearch', body);
    if (skillSearch) {
      skillSearch.oninput = skillSearch.oncompositionend = (e) => {
        if (e.isComposing || e.currentTarget.value === skillQuery) return;
        const { value, selectionStart, selectionEnd } = e.currentTarget;
        skillQuery = value;
        paintVault();
        const search = $('#vSkillSearch', body);
        search.focus({ preventScroll: true });
        search.setSelectionRange(selectionStart, selectionEnd);
      };
    }
    if ($('#vNewSkill', body)) $('#vNewSkill', body).onclick = () => openSkillModal(null);
    if (vaultTab === 'skills' && !skillCheckEnv) void loadSkillCheckEnv();
    bindSkillRunner(body);
    if ($('[data-batch-start]',body)) bindSkillBatch(body,skills);
    if ($('#vNewMcp', body)) $('#vNewMcp', body).onclick = () => openMcpModal(null);
    if ($('#vNewRule', body)) $('#vNewRule', body).onclick = () => openRuleModal(null);
    if ($('#vSaveShared', body)) {
      $('#vSaveShared', body).onclick = async () => {
        const shared = $('#vSharedHarness', body).value;
        const r = await api('/api/vault/harness', { method: 'POST', body: { action: 'save-shared', shared, sync: vaultState?.autoLoad !== false } });
        if (r.error) return toast(r.error, 4000, 'danger');
        vaultState = r.state;
        sharedDrafts.delete(st.vaultDir);
        paintVault();savedFeedback('공통 하네스 지침을 저장했습니다');
      };
    }

    const findItem = (kind, id) => {
      const list = kind === 'skill' ? vaultState?.skills : kind === 'mcp' ? vaultState?.mcps : vaultState?.rules;
      return (list || []).find((x) => x.name === id) || null;
    };

    body.onclick = async (e) => {
      const ai=e.target.closest('[data-ai-review]');
      if(ai)return reviewSkill(ai,findItem);
      const evaluate=e.target.closest('[data-v-evaluate]');
      if(evaluate){
        const row=evaluate.closest('[data-v-skill]');
        const box=$('[data-skill-report]',row), name=row.dataset.vSkill;
        const security=evaluate.dataset.vEvaluate==='security';
        const start=$('[data-v-evaluate]',row);
        start.disabled=true;
        box.hidden=false;
        box.textContent=security?'보안 검사 중…':'품질과 CLI 호환성 검사 중…';
        try{
          const {check:c,reviewRequired}=await api('/api/vault/skill/check',{method:'POST',requireOk:true,body:{name,security}});
          box.innerHTML=skillReport(c,security);
          let badge=$('[data-batch-badge]',row);
          if(!badge){
            badge=document.createElement('span');
            badge.className='v-skill-meta';
            badge.dataset.batchBadge='';
            $('summary',row).append(badge);
          }
          badge.textContent=skillScore([{check:c}]);
          const review=$('[data-ai-review]',row);
          if(reviewRequired&&review&&!security)await reviewSkill(review,findItem);
        }catch(error){box.textContent=error.message;}
        finally{start.disabled=false;}
        return;
      }
      const test=e.target.closest('[data-v-check]');
      if(test){
        const name=test.dataset.vCheck;
        if(test.disabled)return;
        test.disabled=true;
        const call=(path,fields)=>api('/api/vault/mcp/'+path,{method:'POST',requireOk:true,body:{name,...fields}});
        try{
          let detail=`${name} · 등록한 명령을 실행하거나 HTTP 서버에 연결해 초기 응답을 검사합니다.`;
          let confirmation={};
          if(vaultState?.mcpCheckPreview===true){
            test.textContent='대상 확인 중…';
            const {preview}=await call('preview',{preview:true});
            if(!preview?.proof || !preview.label)throw Error();
            detail=`${name} · ${preview.label}\n이 대상의 초기 응답을 검사합니다.`;
            confirmation={confirmed:true,proof:preview.proof};
          }
          if(!test.isConnected||!await confirmHubMessage(detail+' 진행할까요?')||!test.isConnected)return;
          test.textContent='검사 중…';
          const r=await call('check',confirmation);
          const m=findItem('mcp',name);
          if(!r.check)throw Error();
          if(m&&test.isConnected){m.check=r.check;paintVault();}
        }catch{toast('연결을 검사하지 못했습니다. 등록 정보를 확인하세요.',4000,'danger');}
        finally{test.disabled=false;test.textContent='연결 검사';}
        return;
      }
      const retry=e.target.closest('[data-v-retry]');
      if(retry){
        const cli=retry.dataset.vRetry;
        return reviewApply([cli],st.lastSyncSummary[cli].onlySkills);
      }
      const apply=e.target.closest('[data-v-apply]');
      if(apply)return reviewApply(undefined,[apply.dataset.vApply]);
      const cliBtn = e.target.closest('[data-v-cli]');
      if (cliBtn) { openCliInspectDrawer(cliBtn.dataset.vCli); return; }
      const tb = e.target.closest('[data-vtab]');
      if (tb) {
        if(vaultTab!==tb.dataset.vtab)skillQuery='';
        vaultTab = tb.dataset.vtab;
        paintVault();
        return $(`[data-vtab="${vaultTab}"]`, body)?.focus({ preventScroll: true });
      }
      const sb = e.target.closest('[data-vsrc]');
      if (sb) {
        sourceFilter = sb.dataset.vsrc;
        paintVault();
        return $(`[data-vsrc="${sourceFilter}"]`, body)?.focus({ preventScroll: true });
      }

      const swBtn = e.target.closest('[data-v-sw]');
      if (swBtn) {
        const kind = swBtn.dataset.vSw;
        const id = swBtn.dataset.vId;
        const item = findItem(kind, id);
        if (!item) return;
        await saveItemTargets(kind, id, !item.enabled, item.targets || ['claude', 'codex', 'agy']);
        return;
      }

      const tgtBtn = e.target.closest('[data-v-tgt]');
      if (tgtBtn) {
        const kind = tgtBtn.dataset.vTgt;
        const id = tgtBtn.dataset.vId;
        const cli = tgtBtn.dataset.cli;
        const item = findItem(kind, id);
        if (!item) return;
        const set = new Set(item.targets || []);
        if (set.has(cli)) set.delete(cli); else set.add(cli);
        await saveItemTargets(kind, id, item.enabled, [...set]);
        return;
      }

      const cycBtn = e.target.closest('[data-v-tgt-cycle]');
      if (cycBtn) {
        const kind = cycBtn.dataset.vTgtCycle;
        const id = cycBtn.dataset.vId;
        const item = findItem(kind, id);
        if (!item) return;
        const all = ['claude', 'codex', 'agy'];
        const cur = item.targets || [];
        const srcCli=all.filter(c=>(item.sources||[item.source]).includes(c));
        const cliTargets=all.every(cli=>cur.includes(cli))?srcCli:all;
        const next = cur.includes('local') ? [...cliTargets, 'local'] : cliTargets;
        await saveItemTargets(kind, id, item.enabled, next);
        return;
      }

      const editSkill = e.target.closest('[data-v-edit-skill]');
      if (editSkill) {
        const sk = (vaultState?.skills || []).find((x) => x.name === editSkill.dataset.vEditSkill);
        if (sk) openSkillModal(sk);
        return;
      }
      const editMcp = e.target.closest('[data-v-edit-mcp]');
      if (editMcp) {
        const m = (vaultState?.mcps || []).find((x) => x.name === editMcp.dataset.vEditMcp);
        if (m) openMcpModal(m);
        return;
      }
      const editRule = e.target.closest('[data-v-edit-rule]');
      if (editRule) {
        const rl = (vaultState?.rules || []).find((x) => x.name === editRule.dataset.vEditRule);
        if (rl) openRuleModal(rl);
        return;
      }
      const del = e.target.closest('[data-v-del]');
      if (del) {
        const kind = del.dataset.vDel;
        const id = del.dataset.vId;
        if (!await confirmHubMessage(`"${id}" 항목을 공통 자원에서 삭제할까요?`)) return;
        const endpoint = kind === 'skill' ? '/api/vault/skill' : kind === 'mcp' ? '/api/vault/mcp' : '/api/vault/harness';
        const action = kind === 'rule' ? 'delete-rule' : 'delete';
        const r = await api(endpoint, { method: 'POST', body: { action, name: id, sync: vaultState?.autoLoad !== false } });
        if (r.error) return toast(r.error, 4000, 'danger');
        vaultState = r.state;
        paintVault();
        toast('공통 자원에서 삭제했습니다');
      }
    };
  }

  async function viewVault() {
    if (['skills', 'mcp'].includes(state.sel.tab)) vaultTab = state.sel.tab;
    const gen = viewGen;
    setBar('');
    $('#view').innerHTML = `<div class="sys-shell">${systemTopHTML('vault')}<div class="sys-body"><div class="page-wrap" id="vaultBody"><div class="empty">공통 자원 정보를 불러오는 중…</div></div></div></div>`;
    $('#view').onclick = (e) => {
      const st = e.target.closest('[data-systab]');
      if (st) return activateSystemTab(st);
    };
    try {
      vaultState = await api('/api/vault');
      if (gen !== viewGen) return;
      paintVault();
    } catch (e) {
      const b = $('#vaultBody');
      if (b) b.innerHTML = `<div class="empty">${esc(e.message)}</div>`;
    }
  }

  async function reviewSkill(ai,findItem){
    const row=ai.closest('[data-review-name],[data-v-skill]'),box=$('[data-ai-report]',row);
    const name=row.dataset.reviewName||row.dataset.vSkill,auto=ai.dataset.aiReview==='auto-fix',fix=auto||ai.dataset.aiReview==='fix';
    if(auto&&drafts.has(JSON.stringify([vaultState.vaultDir,'skill',name])))return toast('보관된 초안을 먼저 확인하세요.',4000,'warn');
    const lock=busy=>row.querySelectorAll('[data-ai-review]').forEach(b=>b.disabled=busy);
    const call=fields=>api('/api/vault/skill/review',{method:'POST',requireOk:true,body:{name,action:ai.dataset.aiReview||'review',hash:row.dataset.hash||undefined,...fields}});
    box.hidden=false;
    lock(true);
    box.textContent='전송 내용 확인 중…';
    try{
      const p=await call({preview:true});
      if(!p.proof||!p.preview)throw Error('미리보기를 확인하지 못했습니다.');
      box.innerHTML=`<b>${esc(p.target.label||p.target.serverId||p.target.agent)} · ${esc(p.target.model||'기본 모델')}</b>
        <p>아래 내용이 선택한 검토 서비스로 전송되며 사용량이 발생할 수 있습니다.</p>
        <pre style="max-height:16em;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere">${esc(p.preview)}</pre>
        ${auto?'<p>이 스킬의 원본과 수정안을 보안 포함 전체 병합으로 검사합니다. 점수가 오르고 경고가 늘지 않으며 검사를 통과하면 원본을 백업하고 공용 SKILL.md에 즉시 저장합니다. 연결된 CLI에도 반영됩니다.</p>':''}
        <button class="primary btn-sm" type="button">전송하고 ${auto?'자동 수정':fix?'수정안 작성':'검토'}</button> <button class="btn-sm" type="button">취소</button>`;
      const [send,cancel]=box.querySelectorAll('button');
      cancel.onclick=()=>{box.replaceChildren();box.hidden=true;lock(false);ai.focus()};
      send.onclick=async()=>{
        box.textContent=auto?'CLI 수정 및 재검사 중…':'AI 검토 중…';
        try{
          const r=await call({confirm:true,proof:p.proof,save:auto});
          if(auto){
            if(!r.check)throw Error('자동 수정 결과를 확인할 수 없습니다. 원본을 다시 확인하세요.');
            const result=r.saved?'자동 저장 완료':'저장 보류 · 검사 통과, 점수 상승, 경고 수 유지 또는 감소가 필요합니다.';
            box.textContent=`${result} · ${r.before??'—'} → ${r.check.score??'—'}점`;
            if(r.saved){
              descFixCache.delete(name);
              box.append(`\n원본 백업 · ${r.backup}\n기존 검사 목록은 일괄 검사로 갱신하세요.`);
              const parent=row.closest('[data-result],[data-v-skill]');
              const mark=document.createElement('span');
              mark.textContent=` · 자동 수정 후 ${r.check.score}점`;
              $('summary',parent)?.append(mark);
              return;
            }
            box.insertAdjacentHTML('beforeend',skillReport(r.check,true));
            box.append(r.answer||'');
          }else box.textContent=r.answer;
          if(fix&&typeof r.baseContent==='string'&&findItem('skill',name)){
            const edit=document.createElement('button');
            edit.type='button';edit.className='btn-sm';edit.textContent='수정안을 편집기에서 검토';
            edit.onclick=()=>openDocument('skill',findItem('skill',name),r);
            box.prepend(edit,document.createElement('br'));
          }
        }
        catch(err){box.textContent=err.message}
        finally{lock(false)}
      };
      send.focus();
    }catch(err){box.textContent=err.message;lock(false)}
  }

  function qualityPanel(body){
    const panel=$('[data-quality]',body),filter=$('select',panel),list=$('[data-results]',panel);
    let rows=[];
    const low=r=>Number.isFinite(r.check?.score)&&r.check.score<(skillCheckEnv?.threshold??80);
    const needsFix=r=>r.error||r.check?.status!=='passed'||r.check?.errors||r.check?.missing?.length;
    function draw(){
      const open=new Set([...list.querySelectorAll('details[open][data-result]')].map(e=>e.dataset.result));
      const selected=rows.filter(r=>filter.value==='low'?low(r):filter.value==='errors'?needsFix(r):
        filter.value==='warnings'?r.check?.warnings>0:true);
      selected.sort((a,b)=>Number(!!needsFix(b))-Number(!!needsFix(a))||
        (a.check?.score??101)-(b.check?.score??101)||a.name.localeCompare(b.name));
      list.innerHTML=selected.map(r=>{
        const title=r.group===r.name?r.name:r.group+' / '+r.name;
        return `<details data-result="${esc(title)}" ${open.has(title)?'open':''}>
          <summary><b>${esc(title)}</b> <span class="ums">${esc(skillScore([r]))}</span></summary>
          ${r.error?'<p class="v-retry">'+esc(r.error)+'</p>':skillReport(r.check,true)}
          ${(low(r)||(['cli','api'].includes(skillCheckEnv?.runner)&&r.check))&&panel.dataset.running!=='true'?skillCheckEnv?.cli?`<div data-review-name="${esc(r.path||r.name)}" data-hash="${esc(r.hash||'')}">
            <button type="button" class="btn-sm" data-ai-review>AI 검토</button>
            <button type="button" class="btn-sm" data-ai-review="fix">AI 수정안 작성</button>
            <button type="button" class="btn-sm" data-ai-review="auto-fix">자동 수정</button>
            <div data-ai-report role="status" hidden style="white-space:pre-wrap;overflow-wrap:anywhere"></div></div>`:
            '<p class="ums">검사 설정에서 검토 CLI를 선택하고 저장하세요.</p>':''}
        </details>`;
      }).join('')||'<p class="ums">해당하는 검사 결과가 없습니다.</p>';
    }
    filter.onchange=draw;
    return (next,running)=>{
      rows=next;
      panel.dataset.running=String(!!running);
      const count=rows.filter(needsFix).length;
      $('[data-quality-count]',panel).textContent=rows.length+'개 검사 · 낮은 점수 '+rows.filter(low).length+'개 · 오류 또는 미완료 '+count;
      draw();
    };
  }

  function bindSkillBatch(body,skills){
    const display=qualityPanel(body);
    const button=$('[data-batch-start]',body),status=$('[data-batch-status]',body);
    const enabled=new Set(skills.filter(s=>s.enabled).map(s=>s.name));
    async function update(start=false){
      if(!button.isConnected)return;
      button.disabled=true;
      if(start)status.textContent='활성 스킬의 파일을 비교하는 중…';
      try{
        const {job}=await api('/api/vault/skill/batch',{requireOk:true,...(start?{method:'POST',body:{}}:{})});
        if(!button.isConnected)return;
        button.disabled=!!job?.running||!enabled.size;
        if(!enabled.size){status.textContent='활성 스킬이 없습니다.';return;}
        if(!job)return;
        const rows=job.rows.filter(r=>enabled.has(r.group));
        display(rows,job.running);
        const reused=rows.filter(r=>r.skipped).length,failed=rows.filter(r=>r.error).length;
        const issues=rows.filter(r=>r.check && r.check.status!=='passed').length;
        const engLabel=job.runner==='merged'?'전체 병합':job.runner==='creator'?'Claude skill-creator + 로컬':job.runner==='local'?'로컬 정적 규칙':job.runner==='skillevaluator'?'SkillEvaluator':'';
        const fbNote=job.fallbackReason?' · 자동 선택':'';
        const phase=job.running?'검사 중 '+rows.length+'/'+(job.total||'…')+' '+(job.current||''):
          '마지막 검사 '+new Date(job.finished).toLocaleString();
        status.textContent=job.error||(engLabel?`[${engLabel}${fbNote}] `:'')+phase+' · 새 검사 '+(rows.length-reused-failed)+' · 동일 해시 '+reused+' · 확인 필요 '+issues+' · 실행 오류 '+failed;
        for(const el of body.querySelectorAll('[data-batch-detail]')){
          const row=el.closest('[data-v-skill]');
          const found=rows.filter(r=>r.group===row.dataset.vSkill);
          if(!found.length||el.dataset.version===job.started+':'+found.length)continue;
          el.dataset.version=job.started+':'+found.length;
          const badge=document.createElement('span');
          badge.className='v-skill-meta';
          badge.textContent=skillScore(found);
          row.querySelector('summary [data-batch-badge]')?.remove();
          badge.dataset.batchBadge='';
          $('summary',row).append(badge);
          el.innerHTML=found.map(r=>'<details><summary>'+esc(r.name)+' · '+
            (r.error?'실행 오류':(r.check.status==='passed'?'통과':'확인 필요')+' · '+(Number.isFinite(r.check.score)?r.check.score+'점':'점수 없음')+
             (r.skipped?' · 동일 해시':' · 검사 완료'))+'</summary>'+
            (r.error?esc(r.error):'<p class="ums">'+new Date(r.at).toLocaleString()+' · SHA-256 '+esc(r.hash.slice(0,12))+'…</p>'+skillReport(r.check,true))+'</details>').join('');
        }
        if(job.running)setTimeout(()=>update(),1500);
      }catch(e){button.disabled=false;status.textContent=e.message;}
    }
    button.onclick=()=>update(true);
    void update();
  }

  function skillAdvice(i){
    const specific=[
      [/dependencies/i,'필요한 도구와 설치 방법, 인증 설정을 적으세요.'],
      [/Limitations/i,'알려진 제약과 지원하지 않는 작업을 적으세요.'],
      [/troubleshooting/i,'문제별 증상과 원인, 해결 순서를 적으세요.'],
      [/examples?|code blocks/i,'입력과 기대 결과가 있는 사용 예시를 추가하세요.'],
      [/author/i,'metadata.author에 작성자나 팀을 적으세요.'],
      [/tags/i,'metadata.tags에 분류 태그를 추가하세요.'],
      [/boundary/i,'사용하지 않아야 하는 경우를 명시하세요.'],
      [/concise/i,'설명을 짧게 줄이고 세부 절차는 본문으로 옮기세요.'],
      [/forward slashes/i,'경로 구분자를 /로 통일하세요.'],
      [/third person/i,'스킬이 수행하는 작업을 주어로 설명하세요.'],
      [/scripts/i,'사용 가능한 스크립트와 실행 방법을 적으세요.']
    ];
    const fixes={
      yaml_syntax:'문서 상단 YAML의 들여쓰기, 따옴표와 콜론을 확인하세요.',
      body_heading:'메타데이터 다음에 # 제목을 추가하세요.',
      body_recommended_section:'사용 절차를 별도 섹션으로 정리하세요.',
      author_missing:'metadata.author에 작성자나 팀을 적으세요.',
      description_trigger:'설명 첫 60자에 언제 사용하는지 적으세요.',
      quality_reliability:'예상 오류와 복구 방법을 적으세요.',
      quality_discoverability:'스킬의 목적과 사용 조건을 구체적으로 적으세요.',
      quality_correctness:'실행 순서와 결과 확인 방법을 명시하세요.',
      unexpected_file:'추가 파일의 용도를 확인하고 알맞은 하위 폴더로 옮기세요.',
      unknown_field:'지원하지 않는 필드를 제거하거나 metadata로 옮기세요.',
      isolated_invisible_char:'보이지 않는 문자가 필요한지 확인하세요.',
      bom_marker:'UTF-8 BOM을 확인하고 불필요하면 제거하세요.',
      line_count:'긴 설명을 references/로 분리하세요.',
      manifest_size:'세부 자료를 분리해 SKILL.md 크기를 줄이세요.'
    };
    return Object.hasOwn(fixes,i.rule)
      ? specific.find(([pattern])=>pattern.test(i.hint))?.[1]||fixes[i.rule]
      : i.hint||'표시된 규칙과 해당 위치를 확인하세요.';
  }

  function skillScore(rows){
    const checks=rows.map(r=>r.check).filter(Boolean);
    const scores=checks.map(c=>c.score).filter(Number.isFinite);
    const sum=k=>checks.reduce((s,c)=>s+(Number(c[k])||0),0);
    if(!checks.length)return '검사 실행 오류';
    const score=scores.length?(scores.length>1?'최저 ':'')+Math.min(...scores)+'점':'점수 없음';
    return [score,'오류 '+sum('errors'),'경고 '+sum('warnings'),
      rows.length>checks.length?'실행 오류 '+(rows.length-checks.length):'',
      checks.some(c=>c.status==='incomplete'||c.missing?.length)?'검사 미완료':''].filter(Boolean).join(' · ');
  }

  function skillReport(c,hideSecurity){
    const status=({passed:'통과',failed:'실패',incomplete:'미완료'})[c.status]||c.status;
    const engine=c.engine==='merged'?'전체 병합':c.engine==='creator'?'Claude skill-creator + 로컬':c.engine==='local'?'로컬 정적 규칙':'NVIDIA SkillEvaluator';
    const fb=c.fallbackReason?` (${SKILL_CHECK_REASONS[c.fallbackReason]||c.fallbackReason} → 자동 전환)`:'';
    return `<p><b>${esc(engine)}${esc(fb)} · ${esc(status)}</b> · 품질 ${Number.isFinite(c.score)?c.score:'—'} / 100 ${Number.isFinite(c.score)?`<sakuga-rating hub inert aria-hidden="true" value="${Math.round(c.score/20)}"></sakuga-rating>`:''} · 오류 ${Number(c.errors)} · 경고 ${Number(c.warnings)}</p>
      <p class="ums">${esc(c.profiles.map(p=>p.name+' · '+(p.notes.join(', ')||'특이사항 없음')).join(' / '))}</p>
      ${c.missing.length?'<p>검사 누락 · '+esc(c.missing.join(', '))+'</p>':''}
      ${c.issues.length?'<b>수정 권장 사항</b><ul>'+c.issues.map(i=>{
        const level=({critical:'심각',high:'높음',medium:'보통',low:'낮음',info:'참고'})[i.level]||i.level;
        return '<li>'+esc(skillAdvice(i))+' <small class="ums">'+esc([level,i.rule,i.line&&i.line+'행'].filter(Boolean).join(' · '))+'</small></li>';
      }).join('')+'</ul>':''}
      <details><summary>검사 항목과 원문</summary>
      <p>${esc(c.checks.map(r=>r.name+' · '+r.status).join(' / '))}</p>
      <ul>${c.issues.map(i=>'<li>'+esc([i.level,i.rule,i.line&&i.line+'행',i.hint].filter(Boolean).join(' · '))+'</li>').join('')}</ul></details>
      ${hideSecurity?'':'<button type="button" class="ghost btn-sm" data-v-evaluate="security">보안 검사 포함해 다시 검사</button>'}`;
  }

  window.viewVault = viewVault;
})();
