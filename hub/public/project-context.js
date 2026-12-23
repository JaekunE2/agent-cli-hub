'use strict';
window.showProjectContext=function(view,data) {
  const box=view.querySelector('[data-project-context]');
  if(!box) return;
  const group=document.createElement('details');
  const head=document.createElement('summary');
  head.textContent='프로젝트 세션 · '+data.sessions.length;
  group.append(head);
  group.open=!!data.overlaps.length;
  for(const s of data.sessions) {
    const term=state.terms.find(t=>String(t.id)===String(s.id));
    const item=document.createElement('div');
    const label=document.createElement(term?'button':'b');
    label.textContent=term?s.label+' · '+termLabel(term)+' · '+termStatusMeta(term).label:s.label;
    if(term) {
      label.type='button';label.className='btn-sm ghost';
      label.style.cssText='max-width:100%;white-space:normal;height:auto';
      label.onclick=()=>{
        if(!state.terms.some(t=>t.id===term.id&&t.startedAt===term.startedAt))return;
        box.closest('.drw-backdrop').close();
        select({kind:'term',id:term.id});
      };
    }
    item.append(label);
    for(const file of s.files) {
      const row=document.createElement('div');
      const clash=data.overlaps.find(f=>f.path===file);
      if(clash)row.style.color='var(--danger)';
      row.textContent=clash?'동시 편집 주의 · '+file+' · '+clash.agents.join(', '):file;
      item.append(row);
    }
    group.append(item);
  }
  group.append('최근 15분 편집 기록');
  box.replaceChildren(group);
};
window.openProjectContext=async function(term){
  const d=openDrawer({title:'프로젝트 상황과 영향',focus:true,width:600,bodyHTML:
    '<section style="overflow-wrap:anywhere;line-height:1.7"><div data-project-context>확인 중…</div><div data-impact></div></section>'});
  window.projectImpact(d,term.cwd);
  try{
    const data=await api('/api/session/edit-overlaps?'+new URLSearchParams({cwd:term.cwd,context:'1'}),{requireOk:true});
    if(!d.isConnected)return;
    window.showProjectContext(d,data);
    d.querySelector('details').open=true;
  }catch{ d.querySelector('[data-project-context]').textContent='세션 확인 실패'; }
};
