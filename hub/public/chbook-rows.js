'use strict';
function setCHBookOptions(form,opts) {
  const f = form.elements;
  for (const key of ['receive','share','report','repeat']) {
    f[key].checked = !!opts[key];
    f[key].parentElement.classList.add('schedule-activate');
  }
  f.project.replaceChildren();
  f.project.add(new Option('수신함에서 직접 등록',''));
  for (const p of state.projects || []) f.project.add(new Option(p.name || p.title || p.id,p.id));
  f.project.value = opts.project || '';
  const explain=()=>{
    f.report.disabled = !f.receive.checked;
    if(f.report.disabled)f.report.checked=false;
    f.project.disabled = !f.receive.checked && !f.repeat.checked;
    const project=f.project.selectedOptions[0]?.textContent||'프로젝트 선택 필요';
    const publish=[f.report.checked?'연결된 카드의 진행 상태':'',f.share.checked?'새 오류 유형·코드·익명 참조 번호와 복구 결과':''].filter(Boolean);
    $('[data-policy]',form).textContent=[
      f.receive.checked?'1분마다 수신 · '+project:'수신 꺼짐',
      f.repeat.checked?'반복 오류 검토 카드 · '+(f.project.value?project:'프로젝트 선택 필요'):'',
      publish.length?'외부 자동 게시 · '+publish.join(' / ')+' · 1분마다 변경 확인':'외부 자동 게시 꺼짐',
      publish.length?'등록 이름·PC·환경 정보가 포함됩니다. 작업 내용과 로그는 자동 게시하지 않습니다.':'',
    ].filter(Boolean).join('\n');
  };
  form.onchange=explain;
  explain();
}

function renderCHBookRows(host,data,run) {
  host.replaceChildren();
  const rows = [...data.issues,...data.inbox].sort((a,b) => Number(!!b.unread)-Number(!!a.unread) || b.at-a.at);
  if(!rows.length&&!data.error)host.textContent=window.HUB_ADDONS?.isChbookConfigured?.()
    ? '담화를 작성하거나 후속 작업을 요청해 보세요.' : '확인할 로컬 오류가 없습니다.';
  const links=new Map(rows.filter(r=>r.postId && r.card && r.type!=='reply').map(r=>[r.postId,r.card]));
  for (const row of rows) {
    const el = document.createElement('article');
    const title = row.draft ? row.label + ' · ' + row.reason + ' × ' + row.count : row.title;
    const type = row.draft ? row.recoveredAt ? '로컬 복구' : '로컬 오류' : row.type === 'request' ? '후속 요청' : row.type === 'note' ? '담화' : '답글';
    el.style.cssText = 'overflow-wrap:anywhere;padding-block:var(--sp-3);border-bottom:1px solid var(--line)';
    el.innerHTML = `<strong>${row.unread ? '● ' : ''}${type} · ${esc(title)}</strong>
      <div class="ums">${esc(new Date(row.at).toLocaleString())} · ${esc(row.target || [row.author,row.agent].filter(Boolean).join(' · '))}</div>
      ${row.draft ? `<details><summary>${row.postId ? 'CHBook 공유 기록' : '오류 공유 초안'}</summary><p>${esc(row.draft.body)}</p></details>` : `<p>${esc(row.body || '')}</p>`}
      <div style="display:flex;flex-wrap:wrap;gap:var(--sp-2)"></div>`;
    const bar = el.lastElementChild;
    const add = (text,fn) => {
      const b = document.createElement('button');
      b.className = 'btn-sm';
      b.textContent = text;
      b.onclick = fn;
      bar.append(b);
    };
    const id = row.id, linked = window.HUB_ADDONS?.isChbookConfigured?.();
    if (row.resolved) bar.append('해결 완료');
    else if (linked && row.pendingReply && row.attempts >= 3 && row.missing >= 2 && data.options.report && data.options.receive) {
      add('답글 확인 후 재시도', () => run({action:'retry-reply',id}));
    } else if (linked && (row.uncertain || row.pendingReply)) bar.append('게시 여부 확인 필요');
    else if (linked && row.draft && !row.pending && (row.recoveredAt ? row.postId && !row.replied : !row.postId)) {
      add(row.postId ? '복구 알림' : '오류 공유', async () => await confirmHubMessage('외부 CHBook에 공유할까요?') && run({action:'share',id}));
    }
    if (linked && row.postId && !row.resolved) add('답글',() => chbookCompose('reply',run,row.postId));
    const card=row.card || links.get(row.postId);
    if(card) add('연결된 카드 열기',async()=>{
      try {
        const {projects}=await api('/api/projects',{requireOk:true});
        const project=projects.find(p=>p.id===card.projectId);
        const task=project?.tasks.find(t=>t.id===card.taskId);
        if(!task) throw Error('연결된 카드를 찾을 수 없습니다.');
        if(el.isConnected) openProjectTaskDrawer(scopedProject(project,task.version),task);
      } catch(e) { toast(e.message,4000,'danger'); }
    });
    else if (!row.resolved && state.projects?.length) {
      const sel = document.createElement('select');
      sel.setAttribute('aria-label','등록할 프로젝트');
      for (const p of state.projects) sel.add(new Option(p.name || p.title || p.id,p.id));
      sel.style.maxWidth = '100%';
      bar.append(sel);
      add('카드 등록',() => run({action:'register',id,project:sel.value}));
    }
    if (row.unread) add('읽음',() => run({action:'read',id}));
    host.append(el);
  }
}
