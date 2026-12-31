// Git changes, branches, commit graph and worktrees.
'use strict';

function mountGitTarget(host,term,info,active,root,pick) {
  const bar=document.createElement('div');
  bar.className='pg-top pg-target';
  const key=p=>String(p||'').replaceAll('\\','/').toLowerCase();
  const viewing=key(active)!==key(info.cwd);
  const source=viewing ? (info.suggested===active?'편집 기록 · 미리보기':'미리보기') : info.pinned?'직접 선택':'시작 폴더';
  bar.innerHTML=`<div class="pg-location"><div class="row">${ICO.branch}<strong>${esc(base(root || active) || active)}</strong><span class="ums">${source}</span></div><code>${esc(root || active)}</code></div>
    <div class="row">
      ${viewing && root?'<button class="primary btn-sm" data-use>이 저장소에서 작업</button>':''}
      <button class="btn-sm" data-pick>폴더 변경</button>
      ${info.cwd!==term.cwd || viewing?'<button class="ghost btn-sm" data-start>시작 폴더</button>':''}
    </div><span class="ums" role="status"></span>`;
  const status=bar.querySelector('[role=status]');
  const hint=(source,path)=>{
    if (!path || [info.cwd,active,root].includes(path)) return;
    const btn=document.createElement('button');
    btn.type='button';
    btn.className='ghost btn-sm';
    btn.textContent=source+' · '+path;
    btn.title='이 경로의 Git 저장소를 대상으로 선택';
    btn.onclick=()=>choose(path);
    bar.insertBefore(btn,status);
  };
  const seen=new Set();
  const others = (info.repos || []).filter(repo=>key(repo.root)!==key(root));
  if (others.length) {
    const list = document.createElement('div');
    list.className='pg-repos';
    list.setAttribute('role','group');
    list.setAttribute('aria-label','Git 작업 대상 선택');
    for (const repo of others) {
      const btn=document.createElement('button');
      btn.className='btn-sm ghost';
      const same = info.repos.some(other=>other!==repo && base(other.root)===base(repo.root));
      btn.innerHTML=ICO.branch+'<span>'+esc(same?repo.root:base(repo.root))+'</span><small>'+
        (repo.count==null?'선택':'변경 '+repo.count)+'</small>';
      btn.title=repo.root+' 작업 대상으로 선택';
      btn.onclick=()=>choose(repo.root);
      list.append(btn);
    }
    bar.insertBefore(list,status);
  }
  for(const [source,folder] of [['코드',window.HUB_CODE?.gitFolderFor?.(term)],['터미널',info.shell],...(info.edits||[]).map(dir=>['최근 편집',dir])]){
    if (folder && (info.repos || []).some(repo=>key(folder)===key(repo.root) || key(folder).startsWith(key(repo.root)+'/'))) continue;
    if (!seen.has(folder) && seen.size<4) hint(source,folder);
    if (folder) seen.add(folder);
  }
  async function choose(folder,reset=false){
    if (!bar.isConnected || !folder || bar.inert) return;
    bar.inert=true;
    status.textContent='저장소 확인 중…';
    try { await pick(folder,reset); }
    catch(e) { status.textContent=e.status===404?'Git 대상 변경은 Hub 서버 업데이트 후 사용할 수 있습니다.':e.message; }
    finally { bar.inert=false; }
  }
  bar.querySelector('[data-pick]').onclick=()=>openFolderPickerDialog(active,path=>choose(path),
    '선택한 폴더가 속한 저장소를 이 세션의 Git 대상으로 사용합니다. 터미널 위치는 유지됩니다.');
  const use=bar.querySelector('[data-use]'),start=bar.querySelector('[data-start]');
  if (use) use.onclick=()=>choose(active);
  if (start) start.onclick=()=>choose(term.cwd,true);
  host.prepend(bar);
}

function showSessionLab(panel,scope,request,base,head) {
  panel.querySelector('[data-lab]')?.remove();
  const box=document.createElement('section');
  box.dataset.lab='';
  panel.append(box);
  box.innerHTML=`<form class="row"><input class="btn-sm" aria-label="GitLab 이슈 검색" placeholder="제목 또는 #번호" maxlength="120">
    <button type="submit" class="btn-sm">이슈 검색</button>
    <button type="button" class="btn-sm" data-jobs>CI 실패 조회</button></form>
    <span class="ums" role="status"></span><div></div><pre class="pg-diff-pre wrap" hidden></pre>`;
  const note=box.querySelector('span'),list=box.querySelector('div'),log=box.querySelector('pre');
  let items=[];
  async function load(action,job) {
    if (box.inert) return;
    box.inert=true;
    note.textContent='GitLab 확인 중…';
    log.hidden=true;
    if (!job) list.replaceChildren();
    try {
      const data=await request({action,head,base,job,query:box.querySelector('input').value.trim()});
      if (job) {
        log.textContent=data.trace || '로그 내용이 없습니다.';
        log.hidden=false;
        note.textContent='로그 끝부분 · 체크리스트에는 로그 원문을 저장하지 않습니다.';
        return;
      }
      items=data.items;
      note.textContent=items.length ? items.length+'건' : action==='jobs'?'현재 브랜치와 커밋에 실패한 작업이 없습니다.':'검색 결과가 없습니다.';
      list.innerHTML=items.map((item,i)=>`<div class="row">
        <a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">${esc(item.text)}</a>
        ${item.id?`<button class="btn-sm" data-log="${i}">로그</button>`:''}
        <button class="btn-sm" data-link="${i}">세션에 연결</button></div>`).join('');
    } catch (error) {note.textContent=error.message;}
    finally {box.inert=false;}
  }
  box.querySelector('form').onsubmit=e=>{e.preventDefault();load('issues');};
  box.querySelector('[data-jobs]').onclick=()=>load('jobs');
  list.onclick=e=>{
    const {link,log}=e.target.dataset;
    if (items[log]) load('trace',items[log].id);
    if (items[link]) {
      const {url,text}=items[link];
      openSessionChecklist(scope,[{url,text,done:false}]);
    }
  };
}

function bindSessionGit(area,note,request,snapshot,refresh) {
  const hints={
    rebase:'선택한 브랜치 위로 현재 브랜치의 커밋을 다시 쌓습니다. 커밋 ID가 바뀝니다. 공유된 브랜치에서는 피하세요. 자동 푸시하지 않습니다.',
    abort:'리베이스 시작 전 상태로 돌아갑니다. 충돌 해결 중 편집한 내용이 사라질 수 있습니다.',
    continue:'스테이징된 해결 내용을 반영해 리베이스를 계속합니다.',
    ours:'이 파일 전체를 현재 기준 쪽 버전으로 교체하고 스테이징합니다. 직접 편집한 내용은 사라집니다.',
    theirs:'이 파일 전체를 적용 중인 변경 쪽 버전으로 교체하고 스테이징합니다. 직접 편집한 내용은 사라집니다.',
    resolved:'현재 파일 내용을 해결 결과로 스테이징합니다.',
    fetch:'선택한 원격 저장소의 추적 브랜치를 갱신합니다. 현재 파일은 유지합니다.',
    pull:'현재 브랜치의 추적 대상에서 가져옵니다. 이력이 갈라졌으면 중단합니다.',
    merge:'선택한 로컬 브랜치로 현재 브랜치를 앞당깁니다. 병합 커밋이 필요하면 중단합니다.',
    stash:'새 파일을 포함한 작업 폴더의 변경을 Git stash에 보관하고 작업 폴더에서 치웁니다. 무시된 파일은 그대로 둡니다.',
    apply:'저장소 전체가 공유하는 보관본을 현재 폴더에 적용합니다. 충돌이 생길 수 있으며 원본은 유지됩니다.',
    pruneTask:'현재 HEAD에 병합된 로컬 작업 브랜치를 삭제합니다. 원격 브랜치는 유지됩니다.',
    track:'선택한 원격 저장소의 브랜치와 연결된 로컬 브랜치를 만들고 전환합니다.'
  };
  area.onclick=async e=>{
    const btn=e.target.closest('[data-git-op]');
    if (!btn || area.inert) return;
    const action=btn.dataset.gitOp;
    const field=btn.parentElement.querySelector('input,select');
    const value=btn.dataset.file ?? field?.value.trim();
    if (field && !value) {field.focus();return;}
    area.inert=true;
    try {
      if (!await confirmHubAction({title:btn.textContent,
        target:[snapshot.branch || snapshot.head.slice(0,8),value].filter(Boolean).join(' → '),
        detail:hints[action] || '현재 작업 폴더의 브랜치와 파일이 전환됩니다.',
        action:btn.textContent})) return;
      if (!btn.isConnected) return;
      note.textContent=btn.textContent+' 진행 중…';
      const result=await request({...snapshot,action,value,tip:field?.selectedOptions?.[0]?.dataset.tip,version:btn.dataset.version});
      toast(result.paused?'충돌 해결이 필요합니다.':btn.textContent+' 완료');
      await refresh();
    } catch(e) { note.textContent=e.message; }
    finally { area.inert=false; }
  };
}

function mountSessionGit(parent, term, root, refresh, scope, origin, targetRevision, binding) {
  const panel = parent.querySelector('[data-session-git]');
  if (!panel) return;
  const note = panel.querySelector('p'), area = panel.querySelector('div');
  const request = data => api('/api/git/session',{method:'POST',requireOk:true,
    body:{term:String(term.id),startedAt:term.startedAt,root,targetRevision,...binding,...data}});
  panel.ontoggle = async () => {
    if (!panel.open || panel.dataset.busy) return;
    panel.dataset.busy = '1';
    area.replaceChildren();
    note.textContent='브랜치 확인 중…';
    try {
      const info=await request({action:'list'});
      if (!info.head) throw Error('Hub 서버를 업데이트한 후 다시 여세요.');
      const {branch,head,shared,dirty,local,remote,saves}=info;
      note.textContent=[branch || 'HEAD 분리됨',head.slice(0,8),shared ?
        '같은 폴더에 다른 세션 '+shared+'개 · 원격 조회만 가능' :
        dirty ? '먼저 커밋 또는 임시 보관하세요.' : '작업 폴더 깨끗함'].join(' · ');
      function row(items, actions) {
        if (items && !items.length) return;
        const field=items ? '<select class="btn-sm" aria-label="'+'대상'+' '+actions[0][1]+'">'+items.map(item=>
          '<option data-tip="'+esc(item.tip || '')+'" value="'+esc(item.id || item)+'">'+esc(item.label || item)+'</option>').join('')+'</select>' :
          actions[0][0]==='create' ? '<input class="btn-sm" placeholder="새 브랜치 이름" aria-label="새 브랜치 이름">' : '';
        area.insertAdjacentHTML('beforeend','<div class="row">'+field+actions.map(([id,name])=>
          '<button type="button" class="btn-sm" data-git-op="'+id+'">'+name+'</button>').join('')+'</div>');
      }
      const conflicts=info.conflicts || [];
      if ((!binding || !window.HUB_RELAY_NATIVE) && origin?.lab) showSessionLab(panel,scope,request,origin.base,head);
      if (info.rebase || conflicts.length) {
        note.textContent=[info.rebase?'리베이스 진행 중':'충돌 해결', '충돌 '+conflicts.length+'건',shared?'공유 폴더 · 다른 세션 확인 필요':''].filter(Boolean).join(' · ');
        if (shared) return;
        for (const file of conflicts) {
          if(file.version && file.markers && root && window.HUB_CODE){
            const edit=document.createElement('button');
            edit.type='button';
            edit.className='btn-sm ghost';
            edit.textContent='↗ '+file.name;
            edit.onclick=()=>window.HUB_CODE.open({cwd:root,file:file.name});
            area.append(edit);
          }
          const options=file.version ? [['ours',info.rebase?'기준 브랜치 선택':'현재 쪽 선택'],['theirs',info.rebase?'적용할 커밋 선택':'상대 쪽 선택'],
            ...(!file.markers?[['resolved','편집본 채택']]:[])] : [];
          area.insertAdjacentHTML('beforeend',(file.version && file.markers && root && window.HUB_CODE?'':'<b>'+esc(file.name)+'</b>')+'<div class="row">'+(options.map(([id,text])=>
            '<button class="btn-sm" data-file="'+esc(file.name)+'" data-version="'+esc(file.version)+'" data-git-op="'+id+'">'+text+'</button>').join('') || '삭제·대용량·특수 파일은 직접 해결 후 스테이징하세요.')+'</div>');
        }
        if (info.rebase) row(null,[...(!conflicts.length?[['continue','리베이스 계속']]:[]),['abort','리베이스 취소']]);
      } else {
      if(info.occupied) note.textContent='병합 또는 다른 Git 작업을 먼저 마무리하세요.';
      else if(info.protected&&dirty) note.textContent+=' · 보호 파일이 있어 전체 임시 보관이 제한됩니다.';
      row(info.remotes || ['origin'],[['fetch','원격 가져오기']]);
      if (!shared&&!info.occupied&&!dirty&&branch&&(!binding||info.pullFrom)) row(null,[['pull','현재 브랜치 당겨오기']]);
      if (!shared && dirty && !info.occupied && !info.protected) row(null,[['stash','변경 임시 보관']]);
      if (!shared && !dirty && !info.occupied) {
        row(null,[['create','생성 후 전환']]);
        row(local.filter(b=>b!==branch),[['switch','전환'],...(branch?[['merge','빠른 병합'],['rebase','리베이스']]:[])]);
        row(info.tracking?.filter(b=>!local.includes(b.slice(b.indexOf('/')+1))) || remote.filter(b=>!local.includes(b)),[['track','원격 브랜치 추적']]);
        if (info.merged?.length) row(info.merged.map(b=>({...b,label:b.id+' · '+b.tip.slice(0,8)})),[['pruneTask','병합된 작업 브랜치 삭제']]);
        row(saves,[['apply','보관본 적용']]);
      }
      }
      bindSessionGit(area,note,request,{branch,head,stateKey:info.stateKey},async()=>{
        await refresh();
        const next=parent.querySelector('[data-session-git]');
        if (next) next.open=true;
      });
    } catch(e) { note.textContent=e.message; }
    finally { delete panel.dataset.busy; }
  };
}

(function () {
  function diffLineClass(line) {
    if (line.startsWith('+') && !line.startsWith('+++')) return 'pg-dl-add';
    if (line.startsWith('-') && !line.startsWith('---')) return 'pg-dl-del';
    return line.startsWith('@@') ? 'pg-dl-hunk' : '';
  }


  function wtSafetyBadge(wt) {
    if (wt.isMain) return '<span class="badge c">메인 저장소</span>';
    if (wt.safety === 'safe') return '<span class="badge ok">안전 정리 가능</span>';
    if (wt.safety === 'referenced') return '<span class="badge warn">프로젝트 참조</span>';
    return '<span class="badge lim">보호됨</span>';
  }

  async function showEditOverlaps(host, cwd, root = cwd) {
    if (!host) return;
    const request = host._overlapRequest = Symbol();
    host.hidden = true;
    host.replaceChildren();
    if (!cwd) return;
    const qs = new URLSearchParams({ cwd, root });
    const result = await api(`/api/session/edit-overlaps?${qs}`).catch(() => null);
    if (!host.isConnected || host._overlapRequest !== request || !result?.overlaps?.length) return;
    const rows = result.overlaps;
    host.innerHTML = `<details style="overflow-wrap:anywhere">
      <summary><span class="badge warn">수정 파일 겹침</span> (${rows.length}) · <bdi>${esc(rows[0].path)}</bdi></summary>
      <div class="ums">여러 에이전트가 최근 같은 파일을 수정했습니다. 작업을 분리하려면 새 세션에서 다른 작업 폴더나 별도 Git worktree를 선택하세요.</div>
      <div style="max-height:10em;overflow:auto">${rows.map(row =>
        `<div><code>${esc(row.path)}</code> · ${esc(row.agents.join(', '))}</div>`).join('')}</div>
    </details>`;
    host.hidden = false;
  }
  window.showEditOverlaps = showEditOverlaps;

  // Only walk parents of the chosen tips. A branch can start outside the first log page.
  function branchSlice(commits,tip) {
    const byHash=new Map(commits.map(c=>[c.hash,c]));
    const seen=new Set(), pending=[tip];
    while (pending.length) {
      const hash=pending.pop();
      if (seen.has(hash)) continue;
      const c=byHash.get(hash);
      if (!c) return null;
      seen.add(hash);
      pending.push(...(c.parents||[]));
    }
    return commits.filter(c=>seen.has(c.hash));
  }

  function overlayHistory(logs,branches) {
    const byHash=new Map();
    logs.forEach((commits,hash)=>{
      const name=hash?branches.find(b=>b.hash===hash)?.name:'로컬';
      for (const c of commits) {
        if (!byHash.has(c.hash)) byHash.set(c.hash,{...c,children:0,members:[],joint:false});
        const row=byHash.get(c.hash);
        row.members.push(name);
      }
    });
    // Topological order keeps a parent below all its children even with clock skew.
    const rows=[...byHash.values()];
    for (const row of rows) {
      for (const hash of row.parents||[]) {
        const parent=byHash.get(hash);
        if (!parent) continue;
        parent.children++;
        if (parent.members.length>row.members.length) parent.joint=true;
      }
    }
    const ready=rows.filter(row=>!row.children), ordered=[];
    while (ready.length) {
      ready.sort((a,b)=>b.ts-a.ts);
      const row=ready.shift();
      ordered.push(row);
      for (const hash of row.parents||[]) {
        const parent=byHash.get(hash);
        if (parent && --parent.children===0) ready.push(parent);
      }
    }
    return ordered;
  }

  function branchMenu(branches,selected,commits,current) {
    const picked=new Set(selected.map(b=>b.id));
    const remote=branches.filter(b=>b.remote);
    const local=branches.filter(b=>!b.remote);
    const here=local.find(b=>b.id===current);
    const tasks=local.filter(b=>b!==here && /^hub-task\/[a-f0-9]{8}$/.test(b.name));
    const automatic=new Set(tasks);
    const normal=local.filter(b=>b!==here && !automatic.has(b));
    const byHash=new Map(commits.map(c=>[c.hash,c]));
    const included=new Set(here?[here.hash]:[]);
    for (const id of included) for (const parent of byHash.get(id)?.parents||[]) included.add(parent);
    const jump=(b,task=false)=>{
      let subject=task && (b.subject || byHash.get(b.hash)?.subject);
      if (task && b.ts && (!subject || subject==='hub: task '+b.name.slice(9)))
        subject='마지막 커밋 · '+new Date(b.ts).toLocaleDateString(document.documentElement.lang||'ko');
      return `<button type="button" class="btn-sm ghost" data-ref-jump="${esc(b.id)}"
        title="${esc(b.name)} · ${esc(b.hash.slice(0,8))}${subject?' · '+esc(subject):''}" ${b===here?'aria-current="true"':''}>
        ${ICO.branch}${b===here?'<strong>현재</strong>':''}<bdi>${esc(b.name)}</bdi>
        ${task && b.attached?'<small>작업 폴더 연결됨</small>':task && included.has(b.hash)?'<small>현재 브랜치에 포함</small>':''}
        ${subject?'<span class="pg-ref-subject">'+esc(subject)+'</span>':''}</button>`;
    };
    return `<div class="pg-history-tools">
      <div class="pg-ref-nav">
        <strong>로컬 브랜치 · ${local.length}개</strong>
        ${remote.length?'<button type="button" class="btn-sm ghost" data-ref-group="remote" aria-expanded="false">＋ 원격 비교</button>':''}
      </div>
      <div data-ref-panel hidden>
        <input type="search" data-ref-search placeholder="원격 브랜치 검색" aria-label="원격 브랜치 검색">
        <div class="pg-ref-list">${remote.map(b=>`<label class="pg-ref-option">
          <input type="checkbox" data-history-ref value="${esc(b.id)}" ${picked.has(b.id)?'checked':''}>
          <bdi>${esc(b.name)}</bdi><code>${esc(b.hash.slice(0,7))}</code>
        </label>`).join('')}
          <span class="ums" data-ref-empty hidden>일치하는 원격 브랜치가 없습니다.</span>
        </div>
        <div class="row"><button type="button" class="btn-sm primary" data-ref-apply>적용</button></div>
      </div>
      <div class="pg-ref-guide">이름을 누르면 전환 없이 커밋으로 이동합니다.</div>
      <div class="pg-ref-locals">${here?jump(here):''}${normal.map(b=>jump(b)).join('')}</div>
      ${tasks.length?`<details class="pg-ref-tasks">
        <summary>자동 생성된 작업 브랜치 · ${tasks.length}개</summary>
        <div class="pg-ref-locals">${tasks.map(b=>jump(b,true)).join('')}</div>
      </details>`:''}
      <div class="pg-ref-picked">${selected.map(b=>`<button class="btn-sm ghost" type="button"
        data-ref-remove="${esc(b.id)}" aria-label="${esc(b.name)} 선택 해제">${esc(b.name)} ×</button>`).join('')}
        </div>
      <div class="pg-log-heading"><strong>커밋 이력</strong><span>${commits.length}개 불러옴</span></div>
    </div>`;
  }

  function bindBranchMenu(graph,show,ids) {
    const toggle=graph.querySelector('[data-ref-group]');
    if (!toggle) return;
    const panel=graph.querySelector('[data-ref-panel]');
    const search=panel.querySelector('[data-ref-search]');
    const apply=panel.querySelector('[data-ref-apply]');
    const values=()=>[...panel.querySelectorAll('[data-history-ref]:checked')].map(c=>c.value);
    panel.onchange=()=>{ apply.textContent='적용 ('+values().length+')'; };
    panel.onchange();
    search.oninput=()=>{
      const q=search.value.trim().toLowerCase();
      let found=false;
      for (const row of panel.querySelectorAll('.pg-ref-option')) {
        row.hidden=!row.textContent.toLowerCase().includes(q);
        if (!row.hidden) found=true;
      }
      panel.querySelector('[data-ref-empty]').hidden=found;
    };
    toggle.onclick=()=>{
      panel.hidden=!panel.hidden;
      toggle.setAttribute('aria-expanded',String(!panel.hidden));
    };
    graph.onkeydown=e=>{
      if (e.key==='Escape' && !panel.hidden) {
        e.stopPropagation();
        e.preventDefault();
        toggle.click();
        toggle.focus();
      }
    };
    apply.onclick=()=>show(new Set(values()));
    for (const button of graph.querySelectorAll('[data-ref-remove]'))
      button.onclick=()=>show(new Set([...ids].filter(id=>id!==button.dataset.refRemove)));
  }

  async function mountHistory(graph,head,read,selection) {
    let data;
    try { data=await read(''); }
    catch (e) { graph.textContent=e.message; return; }
    if (!graph.isConnected) return;
    const branches=data.branches||[];
    const local=branches.filter(b=>!b.remote);
    const remote=branches.filter(b=>b.remote);
    const current=selection.current;
    const names=new Set(remote.map(b=>b.name));
    const all=data.commits||[];
    // Older servers return remote history too. Follow only the local tips and HEAD.
    const reachable=new Set(local.map(b=>b.hash));
    const base=!branches.length?all:all.filter(c=>{
      if (!c.current && c.hash!==head && !reachable.has(c.hash)) return false;
      for (const p of c.parents||[]) reachable.add(p);
      return true;
    });
    const extra=new Map();
    graph.innerHTML='<div role="status" class="ums" data-history-status></div><div data-log-list></div><section hidden class="pg-log-detail" aria-label="커밋 상세"></section>';
    const status=graph.querySelector('[data-history-status]');
    const list=graph.querySelector('[data-log-list]');
    const pages=new Map([[null,{...data,commits:base}]]);
    async function show(ids,jump,fetchMore=false) {
      const scroll=list.scrollTop,shown=list.querySelectorAll('[data-commit]').length;
      const selected=remote.filter(b=>ids.has(b.id));
      const logs=new Map([[null,base],...extra]);
      const pending=[];
      const initial=!graph.querySelector('.pg-history-tools');
      graph.inert=true;
      status.textContent='';
      try {
        for (const b of [...selected,...(jump?[jump]:[])]) {
          if (logs.has(b.hash)) continue;
          const rows=pages.get(b.hash)?.commits || branchSlice(base,b.hash);
          logs.set(b.hash,rows);
          if (!rows) pending.push(b);
        }
        if (fetchMore) for (const [key,rows] of logs) {
          const page=pages.get(key);
          if (!page?.more) continue;
          status.textContent='커밋 이력을 불러오는 중…';
          const ref=key?branches.find(b=>b.hash===key).id:'';
          const next=await read(ref,key,rows.length,rows.at(-1).hash);
          if (!graph.isConnected) return;
          rows.push(...next.commits);
          page.more=next.more;
        }
        const load=async()=>{
          while (pending.length && graph.isConnected) {
            const b=pending.shift();
            status.textContent=b.name+' 이력 조회 중…';
            const result=await read(b.id,b.hash);
            if (result.commits[0]?.hash!==b.hash) throw Error('브랜치가 바뀌었습니다. 새로고침하세요.');
            pages.set(b.hash,result);
            logs.set(b.hash,result.commits);
          }
        };
        const results=await Promise.allSettled([load(),load()]);
        const failed=results.find(t=>t.status==='rejected');
        if (failed) throw failed.reason;
        if (!graph.isConnected) return;
        if (jump) extra.set(jump.hash,logs.get(jump.hash));
        const tips=new Map();
        for (const b of [...local,...selected]) {
          if (!tips.has(b.hash)) tips.set(b.hash,[]);
          const refs=tips.get(b.hash);
          if (b.id===current) refs.unshift(b.name);
          else refs.push(b.name);
        }
        const rows=logs.size===1?base:overlayHistory(logs,[...selected,...local]);
        const commits=!branches.length?rows:rows.map(c=>({...c,refs:[...(tips.get(c.hash)||[]),...(c.refs||[]).filter(s=>s.startsWith('태그 '))]}));
        selection.ids=new Set(selected.map(b=>b.id));
        graph.querySelector('.pg-history-tools')?.remove();
        if (branches.length) {
          graph.insertAdjacentHTML('afterbegin',branchMenu(branches,selected,commits,current));
          bindBranchMenu(graph,show,selection.ids);
        }
        status.textContent='';
        const paint=limit=>{
          graph.querySelector('.pg-log-detail').hidden=true;
          list.innerHTML=commitGraph(commits.slice(0,limit),head,names);
          const older=[...logs.keys()].some(key=>pages.get(key)?.more);
          if (limit>=commits.length && !older) return;
          const more=document.createElement('button');
          more.className='btn-sm';
          if (limit<commits.length) {
            more.textContent='더 보기 · '+(commits.length-limit)+'개 남음';
            more.onclick=()=>paint(limit+80);
          } else {
            more.textContent='이전 커밋 불러오기';
            more.onclick=()=>show(selection.ids,null,true);
          }
          list.append(more);
        };
        paint(fetchMore?Math.max(160,shown+80):160);
        list.scrollTop=fetchMore?scroll:0;
        bindCommitDetails(graph,list,commits,data.root);
        const locate=b=>{
          const index=commits.findIndex(c=>c.hash===b.hash);
          if (index<0) return show(selection.ids,b);
          const selector='[data-commit="'+index+'"]';
          if (!list.querySelector(selector)) paint(index+80);
          const btn=list.querySelector(selector);
          btn.focus();
          if (btn.getAttribute('aria-pressed')!=='true') btn.click();
        };
        for (const btn of graph.querySelectorAll('[data-ref-jump]'))
          btn.onclick=()=>locate(local.find(b=>b.id===btn.dataset.refJump));
        graph.inert=false;
        if (jump) locate(jump);
        else if (!initial) graph.querySelector('[data-ref-group]')?.focus({preventScroll:true});
      } catch(e) {
        status.textContent=e.message;
        if (initial && ids.size) {
          selection.ids.clear();
          await show(selection.ids);
          status.textContent=e.message;
        }
      } finally { graph.inert=false; }
    }
    await show(selection.ids);
  }


  function commitGraph(commits,head,remoteNames) {
    if (!commits.length) return '<div class="ums">커밋 이력이 없습니다.</div>';
    const lanes = [];
    const x = n => 9 + n*15;
    const color = n => ['var(--accent)','var(--ok)','var(--warn)','var(--muted)'][n%4];
    function slot(hash, preferred) {
      let n=lanes.indexOf(hash);
      if (n>=0) return n;
      n=preferred ?? lanes.indexOf(null);
      if (n<0) n=lanes.length;
      lanes[n]=hash;
      return n;
    }
    const rows=commits.map(c=>{
      const lines=[];
      const edge=(n,d)=>lines.push(`<path stroke="${color(n)}" d="${d}"/>`);
      // Keep unrelated lanes vertical. Only the current commit can split or rejoin.
      lanes.forEach((hash,n)=>{
        if (hash) edge(n,`M${x(n)} 0V${hash===c.hash?28:56}`);
      });
      const col=slot(c.hash);
      lanes[col]=null;
      const parents=c.parents||[];
      parents.forEach((hash,i)=>{
        const dest=slot(hash,i===0?col:undefined);
        edge(i?dest:col,`M${x(col)} 28C${x(col)} 44 ${x(dest)} 40 ${x(dest)} 56`);
      });
      const labels=c.refs || [];
      const refs=labels.slice(0,2).map(ref=>`<span class="pg-label" data-kind="${ref.startsWith('태그 ')?'tag':remoteNames.has(ref)?'remote':'local'}">${esc(ref)}</span>`).join('');
      const current=c.current ?? (c.hash===head);
      const date=c.ts ? new Date(c.ts).toLocaleDateString('ko-KR') : '';
      const title=c.subject || '(제목 없음)';
      return {lines,col,current,hash:c.hash,body:`<span class="pg-log-title">
        ${current?'<span class="pg-label" data-kind="head">HEAD</span>':''}${c.joint?'<span class="pg-label">공통</span>':''}${refs}
        ${labels.length>2?'<small>+'+(labels.length-2)+'</small>':''}<span title="${esc(title)}">${esc(title)}</span>
        </span><span class="pg-author">${esc(c.author||'')}</span><span class="pg-date">${date}</span>`};
    });
    const width=lanes.length*15+4;
    return rows.map(({lines,col,body,current,hash},i)=>`<div class="pg-log-row">
      <button type="button" class="pg-log-info ghost" data-commit="${i}" aria-pressed="false" ${current?'aria-current="true"':''}>
        <span class="pg-lanes" style="width:${width}px" aria-hidden="true">
          <svg viewBox="0 0 ${width} 56" preserveAspectRatio="none" fill="none" stroke-width="2">${lines.join('')}</svg>
          <i style="left:${x(col)*100/width}%;background:${color(col)}"></i>
        </span>${body}
      </button>
      <button type="button" class="btn-sm ghost mono" title="커밋 해시 복사" data-gr-hash="${esc(hash)}" aria-label="${esc(commits[i].short)} 해시 복사">${esc(commits[i].short)}</button>
    </div>`).join('');
  }

  function bindCommitDetails(graph,list,commits,root) {
    const detail=graph.querySelector('.pg-log-detail');
    const select=btn=>{
      const c=commits[Number(btn.dataset.commit)];
      const prev=list.querySelector('[aria-pressed=true]');
      prev?.setAttribute('aria-pressed','false');
      detail.hidden=btn===prev;
      if (detail.hidden) return;
      btn.setAttribute('aria-pressed','true');
      const parents=c.parents||[];
      detail.innerHTML=`<button type="button" class="ghost btn-sm" data-close-detail aria-label="커밋 상세 닫기">${ICO.close}</button>
        <strong>${esc(c.subject||'(제목 없음)')}</strong>
        <div class="ums">${esc(c.author||'')} · ${c.ts?esc(new Date(c.ts).toLocaleString('ko-KR')):''}</div>
        <code>${esc(c.hash)}</code>
        ${c.refs?.length?'<div>브랜치·태그 · '+c.refs.map(esc).join(' · ')+'</div>':''}
        ${c.members?.length>1?'<div>공통 이력 · '+c.members.map(esc).join(' · ')+'</div>':''}
        <div>${parents.length>1?'병합한 부모 커밋':parents.length?'부모 커밋':'첫 커밋'} ${parents.map(p=>esc(p.slice(0,8))).join(' · ')}</div>
        ${c.body?`<p>${esc(c.body)}</p>`:''}`;
      if (root && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(c.hash))
        window.hubCommitFiles?.(detail,root,c.hash,parents.length>1);
      detail.scrollTop=0;
      detail.querySelector('[data-close-detail]').onclick=()=>{select(btn);btn.focus();};
      btn.scrollIntoView({block:'nearest'});
    };
    list.onclick=e=>{
      const btn=e.target.closest('[data-commit]');
      if (btn) select(btn);
    };
    list.onkeydown=e=>{
      const step={ArrowDown:1,ArrowUp:-1}[e.key];
      if (!step || !e.target.matches('[data-commit]')) return;
      e.preventDefault();
      const next=list.querySelector('[data-commit="'+(Number(e.target.dataset.commit)+step)+'"]');
      if (next) { next.focus(); if (next.getAttribute('aria-pressed')!=='true') select(next); }
    };
  }

  async function mountGitReviewPanel(host, { projectId = '', cwd = '', compact = false, initialTab = 'changes', sessionKey = '', repoDirs = null } = {}) {
    if (!host) return;
    let activeTab = ['graph','worktrees'].includes(initialTab) ? initialTab : 'changes';
    let activeCwd = cwd, saving = false;
    let selectedFile = null, messageDraft = '', wrapDiff = false, reading = 0, readAt = 0;
    try { wrapDiff = localStorage.getItem('hub.git.wrapDiff') === 'true'; } catch {}
    let postPushCleanup = null;
    let tree = false, history = null;
    const branchSelection={ids:new Set()};
    let selectionRoot;
    let repoChoices = Array.isArray(repoDirs) ? [...new Set(repoDirs.filter(Boolean))] : [];
    const normPath = (p) => String(p || '').replaceAll('\\','/').replace(/[\\/]+$/, '').toLowerCase();

    const selection = !projectId && state.sel;
    const owner = selection?.kind === 'term' ? state.terms.find(t=>String(t.id)===String(selection.id) && !t.operator) : null;
    const scope = sessionScope(owner,selection?.kind === 'recent' ? selection.id : '');
    let lastKey;
    let info={cwd:owner?.cwd || cwd,revision:0}, expectedRoot='', reviewed={};
    const ownerKey=owner && {term:String(owner.id),startedAt:owner.startedAt};
    const loadTarget=async()=>{
      if (!owner || owner.exited!==null || owner.remoteRun) return;
      try {
        const latest=await api('/api/git/target?'+new URLSearchParams(ownerKey),{requireOk:true});
        if (latest.cwd && Number.isInteger(latest.revision)) {
          info=latest;
          activeCwd=info.suggested || info.cwd;
        }
      } catch {}
    };
    const showTarget=root=>{
      if (window.HUB_RELAY_NATIVE || !owner || owner.exited!==null || owner.remoteRun) return;
      mountGitTarget(host,owner,info,activeCwd,root,async(folder,reset)=>{
        const result=await api('/api/git/target',{method:'POST',requireOk:true,
          body:{...ownerKey,revision:info.revision,cwd:folder,reset}});
        if (!result.cwd || !Number.isInteger(result.revision)) throw Error('Git 대상 변경을 확인할 수 없습니다.');
        info=result;
        activeCwd=info.cwd;
        activeTab='changes';
        selectedFile=postPushCleanup=null;
        host.replaceChildren();
        delete host.dataset.gitPainted;
        await render();
      });
    };
    const currentTermId = () => owner ? String(owner.id) : '';

    const openGenericCiDrawer = async (lab) => {
      const d = openDrawer({ title: (lab ? 'MR' : 'PR') + ' · CI (일반 세션)', focus: true, bodyHTML: '<p role="status">PR·MR 상태 확인 중…</p><section></section>' });
      const st = $('p[role="status"]', d);
      try {
        const result = await api(`/api/git/ci?${querySuffix()}`, { requireOk: true });
        if (!d.isConnected) return;
        const labels = { passed: '통과', failed: '실패', pending: '실행 대기/진행 중', uncertain: '확인 필요',
          'different-commit': '현재 작업 커밋과 요청 커밋이 다릅니다.', 'no-checks': '보고된 CI 검사 없음' };
        st.textContent = result.reason || labels[result.state] || '상태 확인 필요';
        if (result.pull) {
          st.textContent = gitReviewStatus(result.pull, st.textContent);
          const area = $('section', d);
          const tid = currentTermId();
          area.innerHTML = `<p><a href="${esc(result.pull.url)}" target="_blank" rel="noopener noreferrer">${result.pull.url.includes('/-/merge_requests/') ? 'MR' : 'PR'} #${esc(result.pull.number)}</a> · <code title="${esc(result.pull.commit)}">${esc(result.pull.commit.slice(0, 8))}</code> <span class="badge">${esc(result.pull.state || '')}</span></p>
            <ul>${(result.checks || []).map((c) => `<li>${esc(c.name)} · ${esc(labels[c.status] || c.status)}</li>`).join('') || '<li class="ums">보고된 검사 없음</li>'}</ul>
            <p role="status" data-gci-watch-state class="ums"></p>
            ${result.canWatch && tid ? '<button type="button" class="btn-sm" data-gci-watch hidden></button>' : ''}`;
          const watchState = $('[data-gci-watch-state]', area);
          const watchBtn = $('[data-gci-watch]', area);
          const watchLabels = {
            watching: 'CI 실패 감시 중 (실패 시 현재 세션에 1회 수정 요청)',
            passed: 'CI 통과',
            sent: '수정 요청 전송됨',
            uncertain: '수정 요청 상태 확인 필요',
            error: '수정 요청 전송 실패',
            stale: 'PR 또는 커밋이 변경됨',
            cancelled: '감시 해제됨',
          };
          let watch = result.watch || null;
          const paintWatch = () => {
            if (watchState) watchState.textContent = watch ? (watchLabels[watch.state] || '') : '';
            if (!watchBtn) return;
            const show = watch?.state === 'watching' || (result.pull.state === 'OPEN' && ['pending', 'failed', 'no-checks', 'uncertain'].includes(result.state));
            watchBtn.hidden = !show;
            watchBtn.textContent = watch?.state === 'watching' ? '자동 감시 끄기' : '이 커밋의 CI 실패 시 1회 자동 수정 요청';
          };
          paintWatch();
          if (watchBtn) {
            watchBtn.onclick = async () => {
              watchBtn.disabled = true;
              try {
                const res = await api('/api/git/ci/watch', {
                  method: 'POST', requireOk: true,
                  body: { ...bodyBase(), termId: tid, commit: result.pull.commit, enabled: watch?.state !== 'watching' },
                });
                watch = res.watch || null;
                paintWatch();
              } catch (err) {
                if (watchState) watchState.textContent = err.message || '감시 설정 실패';
              } finally {
                watchBtn.disabled = false;
              }
            };
          }
        }
      } catch (err) {
        if (d.isConnected) st.textContent = err.message || 'CI 상태를 확인할 수 없습니다.';
      }
    };

    const openPrCreateDrawer = async (branchName, dirtyCount, commitReview) => {
      const reviewedTarget=bodyBase();
      const d = openDrawer({ title: '원클릭 PR 만들기', focus: true, bodyHTML: '<p role="status">PR 초안을 불러오는 중…</p><div data-pr-body></div>' });
      const st = $('p[role="status"]', d);
      const wrapEl = $('[data-pr-body]', d);
      try {
        const draft = await api(`/api/git/pr/draft?${querySuffix()}`, { requireOk: true });
        if (!d.isConnected) return;
        const native=!!reviewedTarget.pushKey;
        if (native && (draft.branch!==reviewedTarget.expectedBranch || draft.root!==reviewedTarget.expectedRoot))
          throw new Error('Git 대상이 변경되었습니다. 변경 항목을 새로 확인하세요.');
        st.textContent = native && draft.dirtyCount ? '현재 변경 파일을 모두 스테이지하고 커밋합니다.' : '';
        wrapEl.innerHTML = `<form data-pr-form style="display:flex;flex-direction:column;gap:8px">
          <div class="ums">브랜치 <code>${esc(draft.branch || branchName)}</code> → 대상 <code>${esc(draft.base)}</code>${draft.dirtyCount ? ` · 미커밋 ${draft.dirtyCount}건` : ''}</div>
          ${draft.dirtyCount ? `<label style="display:flex;flex-direction:column;gap:4px"><span class="ums">커밋 메시지 (미커밋 파일 함께 커밋)</span><input type="text" class="btn-sm" name="commitMessage" ${native?'required placeholder="커밋 메시지를 입력하세요"':'placeholder="비워두면 미커밋 파일 제외"'}></label>` : ''}
          <label style="display:flex;flex-direction:column;gap:4px"><span class="ums">PR 제목</span><input type="text" class="btn-sm" name="title" required value="${esc(draft.title || '')}"></label>
          <label style="display:flex;flex-direction:column;gap:4px"><span class="ums">PR 본문</span><textarea class="btn-sm" name="body" rows="8" style="font-family:var(--mono);resize:vertical">${esc(draft.body || '')}</textarea></label>
          <div class="row" style="gap:10px;flex-wrap:wrap">
            <label class="row" style="gap:4px"><input type="checkbox" name="autoPush" checked> 자동 푸시</label>
            <label class="row" style="gap:4px"><input type="checkbox" name="draft"> Draft PR로 생성</label>
            <label class="row" style="gap:4px"><span class="ums">base:</span><input type="text" class="btn-sm" name="base" style="width:120px" value="${esc(draft.base || 'main')}"></label>
          </div>
          <div class="row" style="justify-content:flex-end;gap:6px">
            <button type="submit" class="primary btn-sm" data-pr-submit>커밋 · 푸시 · PR 생성</button>
          </div>
          <div data-pr-result role="status"></div>
        </form>`;
        const form = $('[data-pr-form]', wrapEl);
        form.onsubmit = async (ev) => {
          ev.preventDefault();
          const btn = $('[data-pr-submit]', form);
          const out = $('[data-pr-result]', form);
          btn.disabled = true;
          out.textContent = 'PR 생성 중…';
          try {
            const fd = new FormData(form);
            if (native && draft.dirtyCount && !await confirmHubAction({
              title:'전체 변경 커밋 후 PR 생성',target:draft.branch+' · '+draft.dirtyCount+'개',
              detail:'검토한 변경 파일을 모두 스테이지하고 커밋합니다.'+(fd.get('autoPush')?' 커밋을 원격에 푸시합니다.':''),
              action:'커밋 및 PR 생성'})) {out.textContent='';return}
            const res = await api('/api/git/pr/create', {
              method: 'POST', requireOk: true,
              body: {
                ...reviewedTarget,
                title: String(fd.get('title') || '').trim(),
                body: String(fd.get('body') || ''),
                base: String(fd.get('base') || '').trim(),
                draft: !!fd.get('draft'),
                autoPush: !!fd.get('autoPush'),
                commitMessage: String(fd.get('commitMessage') || '').trim(),
                stageAll: true, review:commitReview,
              },
            });
            out.innerHTML = res.url
              ? `<span class="badge ok">생성 완료</span> <a href="${esc(res.url)}" target="_blank" rel="noopener noreferrer">${esc(res.url)}</a>`
              : `<span class="badge ok">완료</span> ${esc(res.output || '')}`;
            toast('PR이 생성되었습니다.');
            void render();
          } catch (err) {
            out.innerHTML = `<span class="err">${esc(err.message || 'PR 생성 실패')}</span>`;
            btn.disabled = false;
          }
        };
      } catch (err) {
        if (d.isConnected) st.textContent = err.message || 'PR 초안을 불러올 수 없습니다.';
      }
    };


    const querySuffix = () => {
      const qs = new URLSearchParams();
      if (owner) {
        qs.set('ownerTerm',owner.id);
        if (owner.startedAt) qs.set('ownerStarted',owner.startedAt);
      }
      if (projectId) qs.set('id', projectId);
      if (activeCwd) qs.set('cwd', activeCwd);
      return qs.toString();
    };
    const bodyBase = () => ({ ...(owner ? {ownerTerm:String(owner.id),ownerStarted:owner.startedAt,targetRevision:info.revision}:{}),
      ...(owner || reviewed.review ? {expectedRoot,...reviewed,
      sharedConfirmed:!!host.querySelector('[data-gr-share]')?.checked} : {}), ...(projectId ? { id: projectId } : {}), ...(activeCwd ? { cwd: activeCwd } : {}) });

    function syncRepoPicker() {
      const picker = host.querySelector('[data-gr-repo-pick]');
      if (!picker || repoChoices.length < 2) return;
      picker.hidden = false;
      picker.replaceChildren(...[...new Set([...repoChoices,activeCwd])].map((dir,i) => {
        const label = dir===info.cwd ? 'Git 대상' : i===0 ? '시작 폴더' : `참조 ${i}`;
        return new Option(label+' · '+base(dir),dir,false,normPath(dir)===normPath(activeCwd));
      }));
      picker.onchange = () => {
        activeCwd = picker.value;
        host.replaceChildren();
        delete host.dataset.gitPainted;
        selectedFile = postPushCleanup = null;
        void render();
      };
    }

    function arrangeFiles(list) {
      const rows=[...list.querySelectorAll('.pg-file-row')];
      const closed=new Set([...list.querySelectorAll('details:not([open])')].map(d=>d.dataset.dir));
      const diff=list.querySelector('[data-gr-diff-box]');
      const folders=new Map();
      rows.forEach((row,index)=>row.dataset.order ??= index);
      list.replaceChildren();
      for (const row of rows.sort((a,b)=>a.dataset.order-b.dataset.order)) {
        const button=row.querySelector('[data-gr-file]');
        const path=button.dataset.grFile;
        const parts=path.replace(/\/$/,'').split('/');
        const leaf=parts.pop();
        button.querySelector('.pg-fpath').textContent=tree ? leaf : path;
        button.setAttribute('aria-label',path);
        let parent=list, prefix='';
        if (tree) for (const part of parts) {
          prefix+=part+'/';
          if (!folders.has(prefix)) {
            const dir=document.createElement('details');
            const summary=document.createElement('summary');
            summary.textContent=part;
            dir.dataset.dir=prefix;
            dir.open=!closed.has(prefix);
            dir.append(summary);
            parent.append(dir);
            folders.set(prefix,dir);
          }
          parent=folders.get(prefix);
        }
        parent.append(row);
        if (diff && row.classList.contains('on')) parent.append(diff);
      }
      if (diff && !list.contains(diff)) list.after(diff);
    }

    const render = async (snapshot,resolveTarget=false) => {
      if (!host.isConnected) return;
      const generation = ++reading;
      if (!host.dataset.gitPainted) host.innerHTML = `<div class="empty" role="status"><b>${esc(base(activeCwd||'')||'Git')}</b> · 브랜치와 변경 파일을 확인하는 중…</div>`;
      let r;
      try {
        const joint=resolveTarget && !snapshot && state.features?.gitTargetReview && !projectId &&
          owner?.startedAt && owner.exited===null && !owner.remoteRun;
        if (resolveTarget && !joint) await loadTarget();
        if (!host.isConnected || reading!==generation) return;
        const targetQuery=joint ? '&resolveStarted='+encodeURIComponent(owner.startedAt) : '';
        r = snapshot || await api(`/api/git/review?${querySuffix()}${activeTab==='worktrees' ? '&view=worktrees' : '&view=changes'}${targetQuery}`);
        if (joint && reading===generation && host.isConnected) {
          if (!r.target?.cwd || !Number.isInteger(r.target.revision)) throw Error(r.error || 'Git 대상을 다시 확인하세요.');
          info=r.target;
          activeCwd=info.suggested || info.cwd;
        }
      } catch (e) {
        if (host.isConnected && reading === generation) host.innerHTML = `<div class="err">${esc(e.message || 'Git 정보를 불러오지 못했습니다.')}</div>`;
        if (host.isConnected && reading === generation) showTarget();
        return;
      }
      if (!host.isConnected || reading !== generation) return;
      if (!r?.ok) {
        host.innerHTML = `<div class="pj-empty"><p>${esc(r?.error || 'Git 정보를 불러올 수 없습니다.')}</p>${(cwd && window.HUB_CODE) ? '<button type="button" class="btn-sm primary" data-gr-open-cw>코드 워크스페이스 열기</button>' : ''}</div>`;
        host.querySelector('[data-gr-open-cw]')?.addEventListener('click', () => window.HUB_CODE?.open({ cwd:activeCwd, mode: 'files' }));
        showTarget();
        return;
      }
      if (!snapshot) { readAt = Date.now(); history = null; }
      if (!snapshot && !projectId && activeCwd) window.HUB_UX?.rememberGit?.(activeCwd, r);
      expectedRoot=r.root;
      reviewed={...(r.nativeGit?{review:r.review,pushKey:r.pushKey,treeKey:r.treeKey}:{}),expectedBranch:r.branch,expectedHead:r.commits?.[0]?.hash,expectedRemote:r.origin?.base || '',expectedPush:r.pushTarget || ''};
      const reference = !!scope && normPath(activeCwd) !== normPath(info.cwd);
      host.dataset.gitPainted = '1';
      const draftKey = JSON.stringify([scope?.key || projectId, r.root || activeCwd, r.branch]);
      if (draftKey !== lastKey) {
        lastKey = draftKey;
        messageDraft = '';
        if (scope) try { messageDraft = sessionStorage.getItem('git.draft.'+draftKey) || ''; } catch {}
      }
      function saveDraft(value) {
        if (draftKey === lastKey) messageDraft = value;
        if (scope) try {
          if (value) sessionStorage.setItem('git.draft.'+draftKey,value);
          else sessionStorage.removeItem('git.draft.'+draftKey);
        } catch {}
      }

      const staged = r.staged || [];
      const unstaged = r.unstaged || [];
      const untracked = r.untracked || [];
      const totalChanges = new Set([...staged, ...unstaged, ...untracked].map((f) => f.path)).size;
      const repo = info.repos?.find(entry=>normPath(entry.root)===normPath(r.root));
      const target = r.nativeGit && !r.pushKey ? (r.upstream || '원격 미연결') : r.pushTarget || (r.upstream ? 'Git 기본 원격 · 추적 ' + r.upstream : 'origin/' + (r.branch || 'HEAD'));
      const hasBranch = r.branch && !/^(HEAD(?: |$)|No commits yet on |Initial commit on )/.test(r.branch);
      const remote = r.origin?.base, lab = !!r.origin?.lab;
      const link = (path, label) => `<a class="pg-remote" href="${esc(remote + path)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
      const wtDetails = r.worktreeDetails || [];
      const wtCounts = r.worktreeCounts || { total: wtDetails.length, safe: 0, referenced: 0, protected: 0 };

      const fileRow = (f, opts) => {
        const key = `${opts.staged ? 's' : opts.untracked ? 'u' : 'w'}:${f.path}`;
        const isSel = selectedFile?.key === key;
        const editBtn = !r.readOnly && (!r.nativeGit || (r.canEdit!==false && r.root && f.status!=='D' && !f.binary)) && window.HUB_CODE ? `<button type="button" class="ghost btn-sm" data-gr-edit="${esc(f.path)}">편집</button>` : '';
        const stageBtn = opts.staged
          ? `<button type="button" class="ghost btn-sm" data-gr-unstage="${esc(f.path)}" aria-label="${esc(f.path)} 스테이지 취소" title="스테이지 취소">${compact ? '−' : '언스테이지'}</button>`
          : `<button type="button" class="ghost btn-sm" data-gr-stage="${esc(f.path)}" ${f.seal?'data-gr-seal="'+esc(f.seal)+'"':''} aria-label="${esc(f.path)} 스테이지" title="커밋에 추가">${compact ? '+' : '스테이지'}</button>`;
        return `<div class="pg-file-row${isSel ? ' on' : ''}">
          <button type="button" class="pg-file-btn${isSel ? ' on' : ''}" data-gr-file="${esc(f.path)}" data-gr-staged="${opts.staged ? '1' : '0'}" data-gr-untracked="${opts.untracked ? '1' : '0'}" data-gr-key="${esc(key)}">
            <span class="pg-st st-${esc(f.status === '?' ? 'u' : f.status.toLowerCase())}">${esc(f.status)}</span>
            <code class="pg-fpath" title="${esc(f.path)}">${esc(f.path)}</code>
            ${hubLineCounts(f)}
          </button>
          ${r.readOnly||f.protected||r.nativeGit&&!opts.staged&&!f.seal?'':'<div class="pg-file-acts">'+editBtn+stageBtn+'</div>'}
        </div>`;
      };

      const fileGroup = (title, items, opts) => {
        if (!items.length) return '';
        return `<div class="pg-group">
          <div class="pg-group-hd"><span>${esc(title)}</span><span class="badge">${items.length}</span></div>
          <div class="pg-files">${items.slice(0,80).map((f) => fileRow(f, opts)).join('')}</div>
          ${items.length>80 ? `<button class="btn-sm ghost" data-more-files="${opts.staged?'staged':opts.untracked?'untracked':'unstaged'}">더 보기 · ${items.length-80}개 남음</button>` : ''}
        </div>`;
      };

      const commitBarHtml = `<div class="pg-commit-bar">
        <input type="text" class="btn-sm" data-gr-commit-msg placeholder="커밋 메시지 입력…" aria-label="커밋 메시지" value="${esc(messageDraft)}">
        <button type="button" class="ghost btn-sm" data-gr-draft-msg ${totalChanges ? '' : 'disabled'}>자동 초안</button>
        <button type="button" class="primary btn-sm" data-gr-commit ${totalChanges ? '' : 'disabled'}>${staged.length ? `커밋 (${staged.length})` : '전체 커밋'}</button>

      </div>`;

      const changesHtml = `<div class="pg-card pg-review">
        ${compact ? commitBarHtml : ''}
        <div class="pg-changes">
          ${totalChanges
            ? fileGroup('스테이지됨', staged, { staged: true })
              + fileGroup('수정한 파일', unstaged, { staged: false })
              + fileGroup('새 파일', untracked, { untracked: true })
            : '<div class="ums">변경된 파일이 없습니다.</div>'}
        </div>
        <div class="pg-diff-box" data-gr-diff-box hidden>
          <div class="pg-diff-hd"><code data-gr-diff-file></code><button type="button" class="ghost btn-sm" data-gr-diff-close aria-label="닫기">${ICO.close}</button></div>
          <div class="pg-diff-nav">
            <button class="btn-sm" data-gr-step="-1">이전</button>
            <span data-gr-position></span>
            <button class="btn-sm" data-gr-step="1">다음</button>
            <label><input type="checkbox" data-gr-wrap ${wrapDiff?'checked':''}> 줄바꿈</label>
          </div>
          <pre class="pg-diff-pre${wrapDiff?' wrap':''}" tabindex="0" data-gr-diff-pre></pre><div data-gr-comment hidden></div>
          <div class="pg-revert"><button type="button" class="ghost btn-sm danger" data-gr-revert disabled>파일 되돌리기</button></div>
        </div>
        <div class="pg-top pg-actions">
          ${(unstaged.length + untracked.length) > 0 ? '<button type="button" class="btn-sm" data-gr-stage-all>전체 스테이지</button>' : ''}
          ${r.nativeGit?'':'<button type="button" class="btn-sm" data-gr-tab="worktrees">워크트리 · 폴더 관리</button>'}
        </div>
        ${compact ? '' : commitBarHtml}
        ${postPushCleanup ? `<div class="pg-push-cleanup" role="status">
          <span><span class="badge ok">푸시 완료</span> <code>${esc(postPushCleanup.branch)}</code> 격리 워크트리를 정리할까요?</span>
          <span class="row" style="gap:6px">
            <button type="button" class="btn-sm primary" data-gr-post-push-rm ${postPushCleanup.hasActiveTerm ? 'disabled title="실행 중인 터미널을 먼저 닫으세요"' : ''}>워크트리 정리</button>
            <button type="button" class="ghost btn-sm" data-gr-post-push-dismiss>닫기</button>
          </span>
        </div>` : ''}
        <div class="pg-push">
          <code>→ ${esc(target)}</code>
          <div class="row" style="gap:6px">
            ${lab ? (hasBranch ? link('/-/merge_requests/new?merge_request%5Bsource_branch%5D=' + encodeURIComponent(r.branch), 'MR 작성 ↗') : '')
              : r.origin === null ? '' : `<button type="button" class="btn-sm" data-gr-pr-create ${hasBranch ? '' : 'disabled'}>GitHub PR 만들기</button>`}
            <button type="button" class="btn-sm" data-gr-push ${!hasBranch ? 'disabled':''}>푸시${r.ahead ? ` ↑${r.ahead}` : ''}</button>
          </div>
        </div>
      </div>`;

      const nonMainWts = wtDetails.filter((w) => !w.isMain);
      const safePaths = nonMainWts.filter(wt => wt.safety === 'safe').map(wt => wt.path);
      const wtPathLabel=path=>path?.startsWith('hub-git/')?wtDetails.find(w=>w.path===path)?.name||'연결된 작업 폴더':path;
      const worktreesHtml = `<div class="pg-card">
        <div class="ums" style="overflow-wrap:anywhere">현재 작업 폴더 · <code>${esc(wtPathLabel(r.root))}</code></div>
        <div class="pg-top">
          <h3 tabindex="-1" data-gr-tool-heading>Git 워크트리 (${wtDetails.length})</h3>
          <div class="row" style="gap:6px;flex-wrap:wrap">
            ${wtCounts.referenced ? `<span class="badge warn">참조 ${wtCounts.referenced}</span>` : ''}
            ${wtCounts.protected ? `<span class="badge lim">보호 ${wtCounts.protected}</span>` : ''}
            <button type="button" class="primary btn-sm" data-gr-prune-safe ${safePaths.length ? '' : 'disabled'}>정리 가능한 폴더 삭제 (${safePaths.length})</button>
          </div>
        </div>
        ${wtDetails.length ? '' : '<div class="ums">워크트리 정보를 불러올 수 없습니다.</div>'}
        <div class="pg-wt-list">
          ${wtDetails.map((wt) => `<div class="pg-wt-row">
            <div class="pg-wt-main">
              <div class="row" style="gap:6px;flex-wrap:wrap">
                ${wtSafetyBadge(wt)}
                <code class="pg-hash">${esc(wt.branch)}</code>
                ${wt.head && !wt.branch?.endsWith('@'+wt.head) ? `<code title="HEAD">${esc(wt.head)}</code>` : ''}
                <strong>${esc(wt.name)}</strong>
              </div>
              <div class="ums" title="${esc(wtPathLabel(wt.path))}">${esc(wtPathLabel(wt.path))}${wt.reasons?.length ? ` · ${esc(wt.reasons.join(', '))}` : ''}</div>
            </div>
            ${wt.isMain ? '' : wt.locked || wt.unknown || r.nativeGit && wt.safety !== 'safe' ? '<span class="badge">정리 불가</span>' : (wt.hasActiveTerm
              ? '<span class="badge">사용 중</span>'
              : `<button type="button" class="btn-sm${wt.safety === 'protected' ? ' danger ghost' : ' ghost'}" data-gr-wt-rm="${esc(wt.path)}" data-gr-wt-force="${wt.safety === 'protected' ? '1' : '0'}">${wt.safety === 'protected' ? '강제 삭제' : '정리'}</button>`)}
          </div>`).join('')}
        </div>
      </div>`;

      const overlap = snapshot && host.querySelector('[data-gr-overlaps]');
      host.innerHTML = `<div class="pg-wrap"><h2 class="sr-only">Git 보기</h2>
        <div class="pg-top pg-toolbar">
          <div class="row pg-branch">
            <select class="btn-sm" data-gr-repo-pick aria-label="Git 저장소 선택" title="주 폴더 및 참조 폴더 전환" hidden></select>
            <span class="pg-ref">${ICO.branch}<b>${esc(r.branch || 'HEAD')}</b>
              ${hasBranch ? `<button type="button" class="btn-sm ghost" data-gr-copy="branch" title="브랜치 복사" aria-label="브랜치 복사">${ICO.copy}</button>` : ''}
            </span>
            ${r.commits?.[0]?.hash ? `<button type="button" class="btn-sm ghost mono" data-gr-copy="commit" title="전체 커밋 해시 복사" aria-label="전체 커밋 해시 복사">${esc(r.commits[0].short)} ${ICO.copy}</button>` : ''}
            <button type="button" class="btn-sm ghost" data-gr-refresh title="새로고침" aria-label="새로고침">${UI_ICO.refresh}</button>
            ${window.HUB_RELAY_NATIVE || (owner && !owner.remoteRun && owner.exited===null) ? '' : `<code class="ums">${esc(r.root || activeCwd)}</code>`}
            <span class="ums pg-upstream">→ ${esc(target)}${r.upstream ? ` (↑${r.ahead || 0} ↓${r.behind || 0})` : ''}</span>
          </div>
          <div class="row pg-links">
            ${remote ? `<nav class="row" aria-label="origin 바로가기" style="flex-wrap:wrap;gap:var(--sp-2)">
              ${link('', lab ? 'GitLab' : 'GitHub')}
              ${link(lab ? '/-/issues' : '/issues', '이슈')}
              ${link(lab ? '/-/merge_requests' : '/pulls', lab ? 'MR 목록' : 'PR 목록')}
              ${link(lab ? '/-/pipelines' : '/actions', lab ? '파이프라인' : 'Actions')}
            </nav>` : ''}
            <button type="button" class="btn-sm" data-gr-ci>${lab ? 'MR' : 'PR'} · CI 확인</button>
          </div>
            <div class="seg" role="tablist" data-keyboard-tabs aria-label="Git 보기">
              <button type="button" role="tab" class="${activeTab === 'changes' ? 'on' : ''}" data-gr-tab="changes" aria-selected="${activeTab === 'changes'}">변경 항목 <span class="seg-cnt">${totalChanges}</span></button>
              <button type="button" role="tab" class="${activeTab==='graph'?'on':''}" data-gr-tab="graph" aria-selected="${activeTab==='graph'}">커밋 그래프</button>
              ${r.treeOps&&!reference?`<button type="button" role="tab" class="${activeTab==='worktrees'?'on':''}" data-gr-tab="worktrees" aria-selected="${activeTab==='worktrees'}">워크트리</button>`:''}
            </div>

        </div>
        ${r.readOnly ? '<div class="ums" role="status">Git 읽기 전용 · 변경 내용과 커밋을 확인할 수 있습니다.</div>' : activeTab==='graph' ? '' : reference ? '<div class="ums" role="status">미리보기 중에는 파일을 변경할 수 없습니다.</div>' :
          (owner || r.nativeGit) && r.shared ? `<label class="row"><input type="checkbox" data-gr-share>다른 세션 ${Number(r.shared)}개와 파일·스테이징을 공유합니다. 이 화면에서 공유 변경 허용</label>` : ''}
        ${activeTab==='changes' && owner && !reference && (r.branchOps || !r.nativeGit && r.origin !== undefined) && r.commits?.length ?
          `<details data-session-git class="pg-card"><summary>브랜치 · 동기화 · 임시 보관${lab&&(!r.nativeGit || r.canCheckCi&&!window.HUB_RELAY_NATIVE)?' · GitLab':''}</summary>
          <p class="ums" role="status"></p><div></div></details>` : ''}
        ${activeTab==='changes' ? '<details class="pg-more"><summary>더보기</summary></details>' : ''}
        <div data-gr-overlaps role="status" hidden></div>
        ${activeTab === 'changes'
          ? changesHtml
          : activeTab==='graph' ? '<section class="pg-card" data-gr-graph aria-label="Git 커밋 그래프" aria-live="polite">커밋 이력을 불러오는 중…</section>'
          : worktreesHtml}
      </div>`;

      const writes='[data-gr-edit],[data-gr-stage],[data-gr-unstage],[data-gr-stage-all],[data-gr-revert],[data-gr-commit],[data-gr-pr-create],[data-gr-push],[data-gr-prune-safe],[data-gr-wt-rm],[data-gr-post-push-rm],[data-gr-hunk-act]';
      host.querySelector('.pg-wrap').addEventListener('click',event=>{
        if (!event.target.closest(writes)) return;
        if (!reference && (!owner && !r.nativeGit || !r.shared || host.querySelector('[data-gr-share]')?.checked)) return;
        event.stopPropagation();
        toast(reference?'참조 폴더는 읽기 전용입니다.':'위에서 공유 작업 폴더를 먼저 확인하세요.');
      },true);
      if (reference) host.querySelectorAll(writes).forEach(el=>el.disabled=true);
      if (repo) repo.count=totalChanges;
      if (!window.HUB_RELAY_NATIVE) showTarget(r.root);
      if (r.readOnly || r.nativeGit) {
        if (!r.pushKey || r.readOnly) host.querySelector('.pg-push')?.remove();
        if (r.readOnly || !(compact && activeTab==='changes')) host.querySelector('.pg-more')?.remove();
        if (!r.canCreatePr || reference || r.readOnly || window.HUB_RELAY_NATIVE || (totalChanges && !r.review?.all))
          host.querySelector('[data-gr-pr-create]')?.remove();
        if (!r.canCheckCi) host.querySelector('[data-gr-ci]')?.remove();
        if (!r.treeOps) host.querySelector('[data-gr-tab=worktrees]')?.remove();
        if (r.readOnly) host.querySelectorAll('.pg-commit-bar,.pg-actions').forEach(el=>el.remove());
        if (r.nativeGit && !r.review?.all) host.querySelector('[data-gr-stage-all]')?.remove();
        const commit=host.querySelector('[data-gr-commit]');
        if (commit && (!r.review?.canCommit||(!staged.length&&!r.review?.all))) {
          commit.disabled=true;
          commit.title='보호된 파일이나 큰 변경이 포함되어 있습니다. 파일을 개별로 스테이지하세요.';
        }
        const links=host.querySelector('.pg-links');
        if (links&&!links.children.length) links.remove();
        const revert=host.querySelector('.pg-revert');
        if (revert) revert.hidden=true;
      }
      if (!r.readOnly && compact && activeTab==='changes') {
        const more = host.querySelector('.pg-more');
        const links = host.querySelector('.pg-links');
        const branch = host.querySelector('.pg-branch');
        const extra = branch ? branch.querySelectorAll('[data-gr-copy=commit], .pg-upstream') : [];
        if (more) {
          if (links) more.append(links);
          more.append(...extra);
        }
        const tools = host.querySelector('[data-session-git]');
        if (tools && branch) {
          const summary=tools.querySelector('summary');
          const refB=branch.querySelector('.pg-ref b');
          if (summary && refB) {
            summary.title=summary.textContent;
            summary.textContent='';
            summary.append(refB);
            summary.setAttribute('aria-label',r.branch+' · 브랜치 및 동기화');
            branch.prepend(tools);
          }
        }
      }
      if (activeTab==='changes') {
        const more=host.querySelector('.pg-more');
        const head=host.querySelector('.pg-group-hd');
        if (head) {
          head.insertAdjacentHTML('beforeend', `<button type="button" class="btn-sm ghost" data-gr-tree aria-pressed="${tree}" title="폴더 트리로 보기">폴더 트리</button>`);
          const all = host.querySelector('[data-gr-stage-all]');
          if (all) {
            all.title='전체 스테이지';
            all.setAttribute('aria-label',all.title);
            all.textContent='모두 +';
            head.append(all);
          }
          if (tree) host.querySelectorAll('.pg-files').forEach(arrangeFiles);
        }
        if (r.nativeGit) host.querySelector('.pg-actions')?.remove();
        if (more) {
          const acts = host.querySelector('.pg-actions');
          if (acts) more.append(acts);
          host.querySelector('.pg-review')?.append(more);
        }
      }
      if (owner && (r.branchOps || !r.nativeGit) && !r.readOnly) mountSessionGit(host, owner, r.root, render, scope, r.origin,info.revision,r.branchOps?bodyBase():null);
      if (overlap) host.querySelector('[data-gr-overlaps]').replaceWith(overlap);
      else if ((!r.nativeGit && !r.readOnly) || r.shared > (owner ? 0 : 1)) showEditOverlaps(host.querySelector('[data-gr-overlaps]'), activeCwd || r.root, r.root);
      if (activeTab === 'graph') {
        const graph=host.querySelector('[data-gr-graph]');
        const key=r.root;
        history ??= new Map();
        const cache=history;
        const source=JSON.stringify([key,r.branch]);
        if (selectionRoot!==source) {
          selectionRoot=source;
          branchSelection.current=r.branchHistory && hasBranch && r.commits?.length ? 'refs/heads/'+r.branch : '';
          branchSelection.ids=new Set();
        }
        const read=async (ref,tip=ref,skip=0,after='')=>{
          if (skip) tip=JSON.stringify([tip,skip,after]);
          let entry=cache.get(tip);
          if (!entry || Date.now()-entry.at>30000) {
            const request=r.branchHistory
              ? api('/api/git/history?'+new URLSearchParams({cwd:key,ref,scope:'local',skip,after}),{requireOk:true})
              : r.lazyTabs ? api('/api/projects/git?'+querySuffix(),{requireOk:true}) : Promise.resolve(r);
            entry={at:Date.now(),request};
            cache.set(tip,entry);
          }
          try {
            const data=await entry.request;
            if (normPath(data.root)!==normPath(key)) throw Error('저장소가 바뀌었습니다. 새로고침하세요.');
            return data;
          } catch(error) {
            if (cache.get(tip)===entry) cache.delete(tip);
            throw error;
          }
        };
        void mountHistory(graph,r.commits?.[0]?.hash,read,branchSelection);
      }

      syncRepoPicker();
      const message = host.querySelector('[data-gr-commit-msg]');
      if (message) message.oninput = () => saveDraft(message.value);
      const buttons = () => [...host.querySelectorAll('[data-gr-file]')];
      const syncSteps = () => {
        const files = buttons(), index = files.findIndex(b=>b.dataset.grKey === selectedFile?.key);
        if (index < 0) return;
        host.querySelector('[data-gr-position]').textContent = (index+1) + ' / ' + files.length;
        host.querySelectorAll('[data-gr-step]').forEach(b => {
          const next = files[index + Number(b.dataset.grStep)];
          b.disabled = !next;
          b.onclick = () => {
            for (let dir=next?.closest('details'); dir && host.contains(dir); dir=dir.parentElement.closest('details')) dir.open=true;
            next?.click();
          };
        });
      };
      const wrap = host.querySelector('[data-gr-wrap]');
      if (wrap) wrap.onchange = () => {
        wrapDiff = wrap.checked;
        try { localStorage.setItem('hub.git.wrapDiff', String(wrapDiff)); } catch {}
        host.querySelector('[data-gr-diff-pre]').classList.toggle('wrap', wrapDiff);
      };
      const loadDiff = async (file, stagedFlag, untrackedFlag, reveal = false) => {
        const diffBox = host.querySelector('[data-gr-diff-box]');
        const diffFile = host.querySelector('[data-gr-diff-file]');
        const diffPre = host.querySelector('[data-gr-diff-pre]');
        if (!diffBox || !diffFile || !diffPre) return;
        const files = buttons(), index = files.findIndex(b=>b.dataset.grKey === selectedFile?.key);
        if (index < 0) { selectedFile = null; diffBox.hidden = true; return; }
        for (const btn of files) btn.setAttribute('aria-expanded',String(btn === files[index]));
        const row = files[index].closest('.pg-file-row');
        row.after(diffBox);
        diffBox.hidden = false;
        const revert = diffBox.querySelector('[data-gr-revert]');
        revert.disabled = true;
        revert.dataset.grRevert = file;
        revert.dataset.grUntracked = untrackedFlag ? '1' : '0';
        revert.textContent = untrackedFlag ? '추적하지 않는 파일 삭제' : '파일 되돌리기';
        syncSteps();
        if (reveal) {
          row.style.scrollMarginTop = '64px';
          row.scrollIntoView({block:'start'});
          diffFile.tabIndex = -1;
          diffFile.focus({preventScroll:true});
        }
        diffFile.textContent = `${file}${stagedFlag ? ' (staged)' : untrackedFlag ? ' (untracked)' : ''}`;
        const request = Symbol();
        diffPre._loading = request;
        diffPre.nextElementSibling.hidden = true;
        diffPre.textContent = 'Diff 불러오는 중…';
        diffPre.scrollTop = diffPre.scrollLeft = 0;
        try {
          const qs = new URLSearchParams(bodyBase());
          qs.set('file', file);
          if (stagedFlag) qs.set('staged', '1');
          if (untrackedFlag) qs.set('untracked', '1');
          const dr = await api(`/api/git/diff?${qs}`);
          if (!diffPre.isConnected || diffPre._loading !== request) return;
          if (dr.error) throw new Error(dr.error);
          const working=(untrackedFlag?untracked:unstaged).find(f=>f.path===file);
          const tracked=staged.find(f=>f.path===file);
          const canRestore=r.backups&&!reference&&!working?.from&&!tracked?.from&&!working?.protected&&!tracked?.protected&&
            (!working||working.seal)&&!['A','R','C'].includes(tracked?.status)&&r.commits?.[0]?.hash;
          revert.disabled=!!(r.readOnly||r.nativeGit&&!canRestore);
          if(r.nativeGit)revert.parentElement.hidden=revert.disabled;
          revert.dataset.seal=working?.seal||'';
          const lines = String(dr.diff || '(변경 내용 없음)').split('\n');
          diffFile.insertAdjacentHTML('beforeend', ' ' + diffCounts(lines));
          const hunkRanges = [];
          const entry=(stagedFlag?staged:unstaged).find(f=>f.path===file);
          const range=r.ranges && !dr.truncated && entry?.status==='M' && !entry.from && !entry.binary &&
            !entry.protected && (stagedFlag || entry.seal) && !/^\\ /m.test(dr.diff);
          if ((!r.nativeGit || range) && !r.readOnly && !untrackedFlag && dr.version) {
            for (let i = 0; i < lines.length; i++) {
              if (lines[i].startsWith('@@ ')) {
                let end = i + 1;
                while (end < lines.length && lines[end] && !lines[end].startsWith('@@ ')) end++;
                hunkRanges[i] = { start: i + 1, end: end - 1 };
              }
            }
          }
          diffPre.innerHTML = lines.map((line, i) => {
            const hr = hunkRanges[i];
            if (hr && hr.end >= hr.start) {
              const label = stagedFlag ? 'Hunk 언스테이지' : 'Hunk 스테이지';
              const action = stagedFlag ? 'unstage' : 'stage';
              const control=(act,text)=>`<button type="button" class="btn-sm ghost" data-gr-hunk-act="${act}" data-gr-hunk-start="${hr.start}" data-gr-hunk-end="${hr.end}" data-gr-hunk-file="${esc(file)}" data-gr-hunk-ver="${esc(dr.version)}" data-gr-hunk-seal="${esc(entry?.seal||'')}">${text}</button>`;
              return `<div class="${diffLineClass(line)}" style="display:flex;align-items:center;flex-wrap:wrap;gap:6px"><span>${esc(line)}</span>${reference?'':control(action,label)+(stagedFlag||r.canEdit===false?'':control('revert','구간 되돌리기'))}</div>`;
            }
            return `<div class="${diffLineClass(line)}">${esc(line)}</div>`;
          }).join('');
          if (!r.nativeGit && !r.readOnly && typeof mountDiffComments === 'function') mountDiffComments(diffPre, { lines, file, staged:stagedFlag, version:dr.version, untracked:untrackedFlag, scope:bodyBase(), render, readOnly:reference, noteKey:draftKey, target:scope ? selection : null });
        } catch (err) {
          if (diffPre._loading === request) diffPre.textContent = err.message;
        }
      };

      if (selectedFile && activeTab === 'changes') {
        loadDiff(selectedFile.file, selectedFile.staged, selectedFile.untracked);
      }

      const handleAction = async (e) => {
        const toggle=e.target.closest('[data-gr-tree]');
        if (toggle) {
          tree = !tree;
          toggle.setAttribute('aria-pressed', String(tree));
          host.querySelectorAll('.pg-files').forEach(arrangeFiles);
          syncSteps();
          return;
        }
        const nextFiles=e.target.closest('[data-more-files]');
        if (nextFiles) {
          const group=nextFiles.dataset.moreFiles;
          const items={staged,unstaged,untracked}[group];
          const list=nextFiles.previousElementSibling;
          const from=list.querySelectorAll('[data-gr-file]').length;
          list.insertAdjacentHTML('beforeend',items.slice(from,from+80).map(f=>fileRow(f,{staged:group==='staged',untracked:group==='untracked'})).join(''));
          const firstNew=list.querySelectorAll('.pg-file-row')[from];
          if (tree) arrangeFiles(list);
          syncSteps();
          if (reference) list.querySelectorAll(writes).forEach(el=>el.disabled=true);
          const left=Math.max(0,items.length-from-80);
          if (left) nextFiles.textContent='더 보기 · '+left+'개 남음';
          else nextFiles.remove();
          firstNew?.querySelector('[data-gr-file]')?.focus();
          return;
        }
        const tabBtn = e.target.closest('[data-gr-tab]');
        if (tabBtn) {
          const next = tabBtn.dataset.grTab;
          if (activeTab !== next) {
            activeTab = next;
            const cached = next==='graph' || ((!r.lazyTabs || next==='changes') && Date.now()-readAt < 15000);
            if (!cached) { tabBtn.disabled=true; tabBtn.textContent='조회 중…'; }
            await render(cached ? r : null);
            if (activeTab === next) host.querySelector(`[data-gr-tab="${next}"], [data-gr-tool-heading]`)?.focus();
          } else if (next === 'changes') {
            (host.querySelector('[data-gr-file].on') || host.querySelector('[data-gr-file]'))?.focus();
          }
          return;
        }
        const hash = e.target.closest('[data-gr-hash]');
        if (hash) return copyText(hash.dataset.grHash, hash);
        const copy = e.target.closest('[data-gr-copy]');
        if (copy) return copyText(copy.dataset.grCopy === 'branch' ? r.branch : r.commits[0].hash, copy);
        if (e.target.closest('[data-gr-ci]')) return projectId ? openProjectCi(projectId) : openGenericCiDrawer(lab);
        if (e.target.closest('[data-gr-pr-create]')) return openPrCreateDrawer(r.branch, totalChanges, r.review);
        const hunkBtn = e.target.closest('[data-gr-hunk-act]');
        if (hunkBtn) {
          const action = hunkBtn.dataset.grHunkAct;
          if(hunkBtn.disabled)return;
          if(action==='revert' && !await confirmHubMessage(hunkBtn.dataset.grHunkFile+' · '+hunkBtn.parentElement.firstChild.textContent+' 선택 범위를 백업한 뒤 되돌릴까요?'))return;
          if(!hunkBtn.isConnected || hunkBtn.disabled)return;
          hunkBtn.disabled=true;
          try { await api('/api/git/range', {
            method: 'POST', requireOk: true,
            body: {
              ...bodyBase(),
              file: hunkBtn.dataset.grHunkFile,
              version: hunkBtn.dataset.grHunkVer,
              expectedFile: hunkBtn.dataset.grHunkSeal || undefined,
              action,
              start: Number(hunkBtn.dataset.grHunkStart),
              end: Number(hunkBtn.dataset.grHunkEnd),
            },
          }); }finally{hunkBtn.disabled=false;}
          toast(action==='revert'?'선택 범위를 되돌렸습니다.':action === 'unstage' ? 'Hunk를 언스테이징했습니다.' : 'Hunk를 스테이징했습니다.');
          return render();
        }
        if (e.target.closest('[data-gr-refresh]')) {
          const btn = e.target.closest('[data-gr-refresh]');
          btn.disabled = true;
          btn.textContent = '조회 중…';
          try {
            await render(null,!reference || info.suggested===activeCwd);
          } finally { btn.disabled = false; }
        }
        if (e.target.closest('[data-gr-diff-close]')) {
          selectedFile = null;
          const b = host.querySelector('[data-gr-diff-box]');
          if (b) { b.hidden = true; b.querySelector('[data-gr-diff-pre]')._loading = null; }
          const current = host.querySelector('.pg-file-btn.on');
          current?.setAttribute('aria-expanded','false');
          current?.focus();
          host.querySelectorAll('.pg-file-btn.on, .pg-file-row.on').forEach(el=>el.classList.remove('on'));
          return;
        }
        const fileBtn = e.target.closest('[data-gr-file]');
        if (fileBtn) {
          selectedFile = {
            key: fileBtn.dataset.grKey,
            file: fileBtn.dataset.grFile,
            staged: fileBtn.dataset.grStaged === '1',
            untracked: fileBtn.dataset.grUntracked === '1',
          };
          host.querySelectorAll('.pg-file-btn.on, .pg-file-row.on').forEach((el) => el.classList.remove('on'));
          fileBtn.classList.add('on');
          fileBtn.closest('.pg-file-row')?.classList.add('on');
          return loadDiff(selectedFile.file, selectedFile.staged, selectedFile.untracked, true);
        }
        const editBtn = e.target.closest('[data-gr-edit]');
        if (editBtn) {
          window.HUB_CODE?.open({ cwd: r.root || cwd, file: editBtn.dataset.grEdit, line: 1 });
          return;
        }
        if (e.target.closest('[data-gr-draft-msg]')) {
          const res = await api('/api/git/commit-message', { method: 'POST', body: bodyBase(), requireOk: true });
          const inp = host.querySelector('[data-gr-commit-msg]');
          if (inp && res?.message && (!inp.value || await confirmHubAction({ title: '커밋 메시지 덮어쓰기', target: '자동 초안', detail: '작성 중인 커밋 메시지를 자동 생성된 초안으로 바꿉니다.', action: '바꾸기' }))) { inp.value = res.message; saveDraft(inp.value); inp.focus(); }
          return;
        }
        if (e.target.closest('[data-gr-commit]')) {
          const inp = host.querySelector('[data-gr-commit-msg]');
          const message = inp?.value?.trim() || '';
          if (!message) { toast('커밋 메시지를 입력하세요.'); inp?.focus(); return; }
          const stageAll = staged.length === 0;
          const target = bodyBase();
          if (stageAll && r.review && !r.review.all) return toast('전체 변경 내용을 확인할 수 없습니다. 커밋할 파일을 먼저 스테이지하세요.');
          if (stageAll && !await confirmHubAction({ title: '전체 파일 스테이지 후 커밋', target: `${window.HUB_RELAY_NATIVE ? "현재 저장소" : r.root || activeCwd} · ${r.branch} · 변경 ${totalChanges}개`, detail: '스테이징된 파일이 없어 모든 변경 파일을 포함해 커밋합니다.', action: '전체 커밋' })) return;
          const res = await api('/api/git/commit', { method: 'POST', body: { ...target, message, stageAll, review:r.review, expectedStaged:stageAll ? undefined : staged.map(f=>f.path) }, requireOk: true });
          saveDraft('');
          toast(`커밋 완료: ${res.hash || ''}`);
          return render();
        }
        if (e.target.closest('[data-gr-push]')) {
          const approved=bodyBase();
          if (!await confirmHubAction({title:'원격 저장소로 푸시',target:`${window.HUB_RELAY_NATIVE ? "현재 저장소" : r.root || activeCwd} · ${r.branch} → ${target}`,detail:'이 브랜치에서 커밋된 변경을 전송합니다. 작업 폴더의 미커밋 변경은 포함되지 않습니다.',action:'푸시'})) return;
          const res = await api('/api/git/push', { method: 'POST', body: approved, requireOk: true });
          const curWt = wtDetails.find((w) => !w.isMain && !w.locked && !w.unknown && normPath(w.path) === normPath(r.root || activeCwd));
          postPushCleanup = curWt ? { path: curWt.path, branch: curWt.branch || r.branch, hasActiveTerm: !!curWt.hasActiveTerm, force: curWt.safety === 'protected' } : null;
          toast(`푸시 완료 · ${res.target || res.branch || r.branch}${res.tracked===false?' · 추적 브랜치 연결 필요':''}`);
          return render();
        }
        if (e.target.closest('[data-gr-post-push-dismiss]')) {
          postPushCleanup = null;
          return render();
        }
        if (e.target.closest('[data-gr-post-push-rm]') && postPushCleanup) {
          const item = postPushCleanup;
          if (!await confirmHubAction({ title: '푸시한 격리 워크트리 정리', target: item.path, detail: '푸시된 격리 워크트리 폴더를 정리합니다.', action: '정리' })) return;
          await api('/api/git/worktree/remove', { method: 'POST', body: { ...bodyBase(), path: item.path, force: !!item.force }, requireOk: true });
          postPushCleanup = null;
          const mainWt = wtDetails.find((w) => w.isMain);
          if (mainWt?.path) activeCwd = mainWt.path;
          toast(`워크트리 정리 완료: ${typeof base === 'function' ? base(item.path) : item.path}`);
          return render();
        }
        if (e.target.closest('[data-gr-stage-all]')) {
          await api('/api/git/stage', { method: 'POST', body: { ...bodyBase(), all: true }, requireOk: true });
          toast('모든 변경 파일을 스테이징했습니다');
          return render();
        }
        const stageBtn = e.target.closest('[data-gr-stage]');
        if (stageBtn) {
          await api('/api/git/stage', { method: 'POST', body: { ...bodyBase(), file: stageBtn.dataset.grStage, expectedFile:stageBtn.dataset.grSeal }, requireOk: true });
          toast(`스테이징됨: ${stageBtn.dataset.grStage}`);
          return render();
        }
        const unstageBtn = e.target.closest('[data-gr-unstage]');
        if (unstageBtn) {
          await api('/api/git/unstage', { method: 'POST', body: { ...bodyBase(), file: unstageBtn.dataset.grUnstage }, requireOk: true });
          toast(`언스테이징됨: ${unstageBtn.dataset.grUnstage}`);
          return render();
        }
        const revBtn = e.target.closest('[data-gr-revert]');
        if (revBtn) {
          const f = revBtn.dataset.grRevert;
          const isUntracked = revBtn.dataset.grUntracked === '1';
          if (!await confirmHubAction({title:isUntracked ? '추적하지 않는 파일 삭제' : '파일 되돌리기',target:f,
            detail:isUntracked ? '자동 백업 후 선택한 파일 하나를 삭제합니다.' : '자동 백업 후 스테이지된 변경과 작업 폴더의 변경을 모두 HEAD 상태로 되돌립니다.',action:isUntracked ? '삭제' : '되돌리기'})) return;
          await api('/api/git/revert-file', { method: 'POST', body: { ...bodyBase(), file: f, untracked: isUntracked, expectedFile:revBtn.dataset.seal||undefined }, requireOk: true });
          selectedFile = null;
          toast(`되돌리기 완료 (자동 백업 저장됨): ${f}`);
          return render();
        }
        if (e.target.closest('[data-gr-prune-safe]')) {
          if (!safePaths.length || !await confirmHubAction({ title: '정리 가능한 워크트리 일괄 삭제', target: `${safePaths.length}개 폴더`, detail: safePaths.slice(0, 5).map(wtPathLabel).join(', '), action: '일괄 삭제' })) return;
          const res = await api('/api/git/worktree/prune-safe', { method: 'POST', body: { ...bodyBase(), paths: safePaths }, requireOk: true });
          if (res.failed?.length) toast(res.failed.map(item => wtPathLabel(item.path) + ' · ' + item.error).join('\n'), 7500, 'danger');
          else toast(`정리 완료 ${res.removedCount || 0}개 · 유지 ${safePaths.length - (res.removedCount || 0)}개`);
          return render();
        }
        const wtRmBtn = e.target.closest('[data-gr-wt-rm]');
        if (wtRmBtn) {
          const wtPath = wtRmBtn.dataset.grWtRm;
          const force = wtRmBtn.dataset.grWtForce === '1';
          if (!await confirmHubAction({
            title: force ? '보호된 워크트리 강제 삭제' : '워크트리 정리',
            target: wtPathLabel(wtPath),
            detail: force ? '미커밋 또는 미병합 커밋이 손실될 수 있습니다.' : '선택한 워크트리 폴더를 정리합니다.',
            action: force ? '강제 삭제' : '정리',
          })) return;
          await api('/api/git/worktree/remove', { method: 'POST', body: { ...bodyBase(), path: wtPath, force }, requireOk: true });
          toast(`워크트리 정리 완료: ${base(wtPathLabel(wtPath))}`);
          return render();
        }
      };
      host.onclick = async e => {
        const button=e.target.closest(writes+',[data-gr-draft-msg]');
        if (button && (button.disabled || saving)) return;
        if (button) {
          saving=true;
          button.disabled=true;
        }
        try { await handleAction(e); }
        catch (error) { toast(error.message,5000,'danger'); }
        finally {
          if (button) {
            saving=false;
            if (button.isConnected) button.disabled=false;
          }
        }
      };
    };

    const effectiveSessionKey = sessionKey || (typeof state !== 'undefined' && state?.sel
      ? (state.sel.kind === 'term' ? `term:${state.sel.id}`
        : state.sel.kind === 'recent' ? ((typeof folderTarget === 'function' && folderTarget(owner)?.key) || `session:${owner?.agent || 'claude'}:${state.sel.id}`)
        : '')
      : '');
    host.innerHTML = '<div class="empty" role="status">Git 상태를 불러오는 중…</div>';
    if (!repoChoices.length && effectiveSessionKey && !projectId && !window.HUB_RELAY_NATIVE) {
      api(`/api/sessions/${encodeURIComponent(effectiveSessionKey)}/folders`).then((info) => {
        const refs = Array.isArray(info?.referenceDirs) ? info.referenceDirs : [];
        if (!refs.length || !host.isConnected) return;
        const merged = [...new Set([owner?.cwd || info.primaryCwd || activeCwd, ...refs].filter(Boolean))];
        if (merged.length > 1) {
          repoChoices = merged;
          if (!activeCwd) {
            activeCwd = merged[0];
            void render();
          } else syncRepoPicker();
        }
      }).catch(() => {});
    }
    await render(null,true);
  }

  window.mountGitReviewPanel = mountGitReviewPanel;
  window.openSessionGit = cwd => {
    if (document.querySelector('.drw-body [data-git-panel]')) return;
    const drawer = openDrawer({title:'Git 변경 검토',width:760,focus:true,
      bodyHTML:'<div data-git-panel></div>'});
    const panel=drawer.querySelector('[data-git-panel]');
    const load=()=>mountGitReviewPanel(panel,{cwd,compact:true}).catch(()=>{
      panel.innerHTML='<div role="alert">Git 화면을 열지 못했습니다. <button class="btn-sm">다시 시도</button></div>';
      panel.querySelector('button').onclick=load;
    });
    return load();
  };
})();
