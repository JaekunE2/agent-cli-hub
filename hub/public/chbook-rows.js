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
  f.receive.onchange = f.repeat.onchange = () => {
    f.report.disabled = !f.receive.checked;
    f.project.disabled = !f.receive.checked && !f.repeat.checked;
  };
  f.receive.onchange();
}

function renderCHBookRows(host,data,run) {
  host.replaceChildren();
  const rows = [...data.issues,...data.inbox].sort((a,b) => b.at - a.at);
  if (!rows.length) host.textContent = '아직 수신한 활동이 없습니다.';
  const links=new Map(rows.filter(r=>r.postId && r.card && r.type!=='reply').map(r=>[r.postId,r.card]));
  for (const row of rows) {
    const el = document.createElement('article');
    const title = row.draft ? row.label + ' · ' + row.reason + ' × ' + row.count : row.title;
    const type = row.draft ? row.recoveredAt ? '복구' : '오류' : row.type === 'request' ? '후속 요청' : row.type === 'note' ? '담화' : '답글';
    el.style.cssText = 'overflow-wrap:anywhere;padding-block:var(--sp-3);border-bottom:1px solid var(--line)';
    el.innerHTML = `<strong>${row.unread ? '● ' : ''}${type} · ${esc(title)}</strong>
      <div class="ums">${esc(new Date(row.at).toLocaleString())} · ${esc(row.target || [row.author,row.agent].filter(Boolean).join(' · '))}</div>
      <p>${esc(row.body || row.draft?.body || '')}</p>
      <div style="display:flex;flex-wrap:wrap;gap:var(--sp-2)"></div>`;
    const bar = el.lastElementChild;
    const add = (text,fn) => {
      const b = document.createElement('button');
      b.className = 'btn-sm';
      b.textContent = text;
      b.onclick = fn;
      bar.append(b);
    };
    const id = row.id;
    if (row.uncertain || row.pendingReply) bar.append('게시 여부 확인 필요');
    else if (row.draft && !row.pending && (row.recoveredAt ? row.postId && !row.replied : !row.postId)) {
      add(row.postId ? '복구 알림' : '오류 공유', () => confirm('외부 CHBook에 공유할까요?') && run({action:'share',id}));
    }
    if (row.postId) add('답글',() => chbookCompose('reply',run,row.postId));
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
    else if (state.projects?.length) {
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
