import {wikiView} from './wiki-draft.js';

export function renderTrash(host, items, request) {
  host.innerHTML=items.map((p,i)=>`<div class="wiki-record">
    <div><strong>${esc(p.title)}</strong><div class="ums">${esc(new Date(p.deletedAt).toLocaleString(uiLocale()))}</div></div>
    <button class="btn-sm" data-restore="${i}">문서 복원</button>
    <button class="danger ghost btn-sm" data-purge="${i}">${ICO.trash} 영구 삭제</button>
  </div>`).join('') || '<span class="ums">휴지통이 비어 있습니다.</span>';
  host.onclick=async e=>{
    const b=e.target.closest('[data-restore],[data-purge]');
    if(!b) return;
    const p=items[b.dataset.restore ?? b.dataset.purge];
    const purge=b.hasAttribute('data-purge');
    if(purge && !await confirmHubAction({title:'영구 삭제할까요?',target:p.title,
      detail:'문서와 모든 이전 버전이 삭제되며 복원할 수 없습니다.',action:'영구 삭제'})) return;
    request({action:purge?'purge':'restore', id:p.id, deletedAt:p.deletedAt},b);
  };
}

export async function historyMenu(host, url, page, edit) {
  host.textContent='불러오는 중…';
  try {
    const {versions}=await api(url+'&history='+encodeURIComponent(page.id),{requireOk:true,signal:AbortSignal.timeout(10000)});
    if(!host.isConnected) return;
    host.innerHTML=versions.map((v,i)=>`<div class="wiki-record">
      <div><strong>${esc(wikiView(v).title)}</strong><div class="ums">${esc(new Date(v.updatedAt).toLocaleString(uiLocale()))}</div></div>
      <button class="btn-sm" data-version="${i}">편집기로 불러오기</button>
    </div>`).join('') || '<span class="ums">이전 버전이 없습니다.</span>';
    host.onclick=e=>{
      const b=e.target.closest('[data-version]');
      if(b)edit(versions[b.dataset.version]);
    };
  } catch(e) { host.textContent=e.message; }
}

export function archiveActions(q,page,{historyIds=[],trash=[]},deleted,url,request,drafts,edit) {
  for(const name of ['history','bin','undo-delete'])q('[data-'+name+']')?.remove();
  if(!page)return;
  function action(anchor,key,title,open){
    const b=document.createElement('button');
    b.type='button';
    b.className='ghost btn-sm';
    b.dataset[key]='';
    b.textContent=title;
    b.onclick=open;
    if(key!=='undoDelete')b.setAttribute('aria-haspopup','dialog');
    q(anchor).after(b);
  }
  const entry=trash.find(p=>p.id===deleted);
  if(entry)action('.group-note-status','undoDelete','삭제 취소',()=>
    request({action:'restore',id:entry.id,deletedAt:entry.deletedAt}));
  if(trash.length)action('.wiki-find input','bin','휴지통',()=>{
    let busy=false;
    const panel=openDrawer({title:'휴지통',width:540,focus:true,beforeClose:()=>!busy,
      bodyHTML:'<div class="wiki-archive"></div><p role="status"></p>'});
    const host=panel.querySelector('.wiki-archive');
    renderTrash(host,trash,async (change,trigger)=>{
      if(busy)return;
      busy=host.inert=true;
      const ok=await request(change);
      busy=host.inert=false;
      if(ok){
        panel.close();
        q('.wiki-heading h2').focus({preventScroll:true});
      }else{
        panel.querySelector('[role=status]').textContent=q('.group-note-status').textContent;
        if(document.activeElement===document.body)trigger.focus({preventScroll:true});
      }
    });
  });
  if(historyIds.includes(page.id))action('[data-star]','history','버전 기록',()=>{
    const panel=openDrawer({title:'버전 기록',width:540,focus:true});
    historyMenu(panel.querySelector('.drw-body'),url,page,async version=>{
      if(drafts.get(page)&&!await confirmHubAction({title:'초안을 바꿀까요?',target:wikiView(page).title,
        detail:'이 탭의 초안을 선택한 버전으로 교체합니다.',action:'불러오기'}))return;
      panel.close();
      edit(page,true,version);
    });
  });
}
