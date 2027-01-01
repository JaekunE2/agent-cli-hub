import {lineage,pageLink,indexHTML,outline,renderArticle} from './wiki-nav.js';
import {bodyHTML,footerHTML} from './wiki-layout.js';
import {wikiEditor} from './wiki-editor.js';
import {wikiDrafts,wikiView} from './wiki-draft.js';
import {archiveActions} from './wiki-archive.js';

export function showWiki(group,parent,project=false) {
  const composer=$('#view .chat-comp-host');
  const leader=()=>state.sel.kind==='projects' && state.sel.id===group.id && $('#projectLeaderInput');
  const canUse=()=>project?!!leader():parent===document.body && composer?.isConnected &&
    composer._noteGroup?.()?.id===group.id && composer.getClientRects().length;
  const url=(project?'/api/project-wiki?id=':'/api/session-groups/wiki?id=')+encodeURIComponent(group.id);
  const drafts=wikiDrafts((project?'project:':'')+group.id);
  let archive={};
  let pages=[],page,editing=false,saving=false;
  const d=openDrawer({title:group.name+(project?' · 프로젝트 위키':' · 그룹 위키'),width:1060,focus:true,parent,
    bodyHTML,footerHTML,beforeClose:leave,onClose:stopSearch});
  const q=s=>$(s,d);
  const layout=q('.wiki-layout'), menu=q('details'), search=q('input'), path=q('.wiki-path');
  const title=q('[data-title]'), owner=q('label select'), body=q('textarea'), article=q('article');
  const format=q('[data-format]'), add=q('[data-add]'), use=q('[data-note-use]'), mode=q('[data-note-mode]');
  if(project)use.textContent='메인 요청에 넣기';
  const save=q('[data-note-save]'), remove=q('[data-delete]'), status=q('[role=status]');
  const editor=wikiEditor(q,changed,()=>{
    if(!page.id||dirty())return toast('현재 문서를 저장한 뒤 하위 문서를 추가하세요.');
    create('');
  });
  const values=()=>({id:page.id,updatedAt:page.updatedAt,title:title.value,parent:owner.value,
    body:body.value,format:format.value});
  const dirty=()=>editing && (page.body!==body.value || page.title!==title.value ||
    (page.parent||'')!==owner.value || (page.format||'markdown')!==format.value || (!page.id && !!title.value));
  function leave() {
    if(saving&&page)return false;
    return !dirty()||drafts.put(page,values())||confirmHubAction({title:'편집을 취소할까요?',target:wikiView(values()).title,
      detail:'초안을 저장하지 못했습니다. 닫으면 변경 사항이 사라집니다.',action:'변경 버리기'});
  }
  function changed() {
    const unsaved=dirty();
    const kept=drafts.put(page,unsaved?values():null);
    q('[data-template]').disabled=!!body.value;
    save.disabled=saving || !unsaved || !title.value.trim() || body.value.length>20000;
    status.textContent=body.value.length>20000?'문서 본문은 20,000자 이내로 입력하세요.':
      !unsaved?'':kept?'이 탭에 초안 저장됨':'초안을 저장하지 못했습니다.';
  }
  const star=q('[data-star]'),toc=q('.wiki-toc'),links=q('[data-crosslink]');
  const storage='wiki-stars:'+url;
  const prefs={list:'all',folded:new Set(),stars:new Set()};
  try{prefs.stars=new Set(JSON.parse(localStorage.getItem(storage)))}catch{}
  function paintStar(){
    const on=prefs.stars.has(page.id);
    star.textContent=on?'★':'☆';
    star.setAttribute('aria-pressed',String(on));
    star.title=on?'즐겨찾기 해제':'즐겨찾기 추가';
  }
  star.onclick=()=>{
    const set=prefs.stars;
    if(set.has(page.id))set.delete(page.id);else set.add(page.id);
    try{localStorage.setItem(storage,JSON.stringify([...set]))}catch{status.textContent='이 창에서만 유지됩니다.'}
    paintStar();
    search.oninput();
  };
  function tree(matches) {
    q('nav').innerHTML=indexHTML(pages.map(wikiView),page.id,search.value,matches,prefs);
  }
  async function loadBody(next) {
    if(typeof next.body==='string')return true;
    if(saving)return false;
    saving=layout.inert=q('.drw-foot').inert=true;
    status.textContent='불러오는 중…';
    try {
      const result=await api(url+'&view=page&page='+encodeURIComponent(next.id),
        {requireOk:true,signal:AbortSignal.timeout(15000)});
      const doc=result.page || result.pages?.find(p=>p.id===next.id);
      if(doc?.id!==next.id || typeof doc.body!=='string')throw new Error('문서가 삭제되었습니다.');
      Object.assign(next,doc);
      status.textContent='';
      return d.isConnected;
    } catch(e) {
      status.textContent=e.message;
      return false;
    } finally {saving=layout.inert=q('.drw-foot').inert=false;}
  }
  async function view(next,edit=false,data=next,deleted) {
    if(next.body===undefined && !await loadBody(next))return;
    stopSearch();
    const firstView=!page;
    page=next;
    editing=edit;
    const home=page.id==='home';
    layout.hidden=mode.hidden=false;
    const mobile=matchMedia('(max-width: 680px)').matches;
    const pending=drafts.list().filter(item=>!edit || item.key!==(page.id||page.draftKey));
    if(firstView)menu.open=!mobile||pages.length>1||!!pending.length||!!archive.trash?.length;
    drafts.draw(q('.wiki-drafts'),pending,async item=>{if(await leave())resume(item)});
    archiveActions(q,edit?null:page,archive,deleted,url,request,drafts,view);
    if(mobile && (edit || !firstView))menu.open=false;
    q('summary').textContent='문서 목록 · '+pages.length;
    const libBtn=q('[data-library]');if(libBtn)libBtn.hidden=edit;
    const meta=q('[data-wiki-meta]');
    if(meta){
      const ts=!edit&&page.updatedAt?new Date(page.updatedAt).toLocaleString(uiLocale()):'';
      meta.textContent=ts?'수정 · '+ts:'';
      meta.hidden=!ts;
    }
    star.hidden=edit;
    paintStar();
    toc.replaceChildren();
    lineage(page,pages).slice(0,-1).forEach(p=>prefs.folded.delete(p.id));
    if(firstView||edit)search.value='';
    search.oninput();
    path.innerHTML=lineage(page,pages).slice(0,-1).map(p=>pageLink(wikiView(p))).join(' / ');
    const heading=q('.wiki-heading h2');
    heading.title=heading.textContent=wikiView(page).title;
    q('.wiki-heading').hidden=edit && !home;
    q('[data-fields]').hidden=!edit;
    title.hidden=q('label').hidden=home;
    article.hidden=edit;
    if(edit) {
      title.value=data.title;
      owner.replaceChildren(...pages.filter(p=>!lineage(p,pages).includes(page)).map(p=>new Option(wikiView(p).title,p.id)));
      owner.value=data.parent || '';
      if(!home && !owner.value)owner.value='home';
      links.replaceChildren(new Option('문서 연결',''),...pages.filter(p=>p.id!==page.id&&!/[\[\]]/.test(p.title)).map(p=>new Option(wikiView(p).title,p.title)));
      editor.load(data);
      changed();
    } else {
      renderArticle(article,page.body,pages,page,async(at,checked)=>{
        if(saving||editing||page!==next)return false;
        const scroller=q('.wiki-page'),top=scroller.scrollTop;
        const text=page.body.slice(0,at)+(checked?'x':' ')+page.body.slice(at+1);
        const ok=await request({action:'save',id:page.id,updatedAt:page.updatedAt,title:page.title,
          parent:page.parent||'',format:page.format||'markdown',body:text});
        if(ok)scroller.scrollTop=top;
        return !!ok;
      });
      article.beforeWikiNavigate=()=>!editing&&d.close();
      outline(toc,article);
      const stale=page.updatedAt>0 && Date.now()-page.updatedAt>=90*86400000;
      const related=document.createElement('section');
      related.className='wiki-related';
      if(stale)related.textContent='90일 이상 미수정 · '+new Date(page.updatedAt).toLocaleDateString(uiLocale());
      const link=(label,open)=>{
        const btn=document.createElement('button');
        btn.className='ghost btn-sm';
        btn.type='button';
        btn.textContent=label;
        btn.onclick=async()=>{if(!editing && await d.close()!==false)open()};
        related.append(btn);
      };
      if(project){
        for(const t of group.tasks||[]){
          if(related.childElementCount>=5)break;
          if(t.title?.length>=3 && (page.body||'').includes(t.title))
            link('↗ '+t.title,()=>openProjectTaskDrawer(group,t));
        }
      }
      if(related.textContent)article.append(related);
      if(!page.body)article.insertAdjacentHTML('afterbegin','<p class="ums">편집을 눌러 내용을 작성하거나 새 문서를 추가하세요.</p>');
      status.textContent='';
    }
    mode.textContent=edit?'편집 취소':'편집';
    if(!edit && drafts.get(page))mode.textContent='초안 이어쓰기';
    add.hidden=edit;
    add.textContent=home?'새 문서':'하위 문서 추가';
    remove.hidden=edit || home;
    save.hidden=!edit;
    use.hidden=edit || !page.body || !canUse();
    mode.classList.toggle('primary',!edit && use.hidden);
    q('.wiki-page').scrollTop=0;
    if(edit)home?editor.focus():title.focus();
    else if(!firstView&&!saving)heading.focus({preventScroll:true});
  }
  async function request(change) {
    if(saving)return;
    const trigger=document.activeElement;
    const inWiki=change&&d.contains(trigger);
    const task=trigger?.matches('.wk-check')?[...article.querySelectorAll('.wk-check')].indexOf(trigger):-1;
    let target=trigger;
    saving=layout.inert=true;
    q('.drw-foot').inert=true;
    if(page)status.textContent='저장 중…';
    try {
      const data=await api(url+'&view=index',{requireOk:true,signal:AbortSignal.timeout(15000),
        ...(change?{method:'POST',body:change}:{})});
      if(!d.isConnected)return;
      if(!data.pages?.length)throw new Error('허브 서버를 업데이트한 후 다시 열어 주세요.');
      if(change?.action==='save' && editing)drafts.put(page,null);
      archive={historyIds:data.historyIds,trash:data.trash};
      pages=data.pages;
      const deleted=change?.action==='delete'?change.id:undefined;
      await view(pages.find(p=>p.id===data.selected) || pages[0],false,undefined,deleted);
      if(change) {
        if(!project){
          const g=getSessionGroupsData().groups.find(g=>g.id===group.id);
          if(g)g.hasNote=!!pages[0].body || pages.length>1;
          renderSide();
        }
        status.textContent=change.action==='restore'?'문서를 복원했습니다.':
          change.action==='save'?'저장됨':'삭제됨';
        target=q('[data-undo-delete]') || (task>=0&&article.querySelectorAll('.wk-check')[task]) || q('.wiki-heading h2');
      }
      return true;
    } catch(e) { status.textContent=e.message; }
    finally {
      saving=layout.inert=q('.drw-foot').inert=false;
      if(inWiki && (document.activeElement===trigger || document.activeElement===document.body))
        target.focus({preventScroll:true});
    }
  }
  function create(name) {
    const base={title:'',parent:page.id,body:''};
    view(base,true,{...base,title:name});
  }
  async function resume(data){
    const current=pages.find(p=>p.id===data.id);
    if(current&&current.body===undefined&&!await loadBody(current))return;
    const stale=data.id&&(!current||data.updatedAt!==current.updatedAt);
    const base=current&&!stale?current:{title:'',body:'',parent:data.parent||'home',draftKey:data.key};
    await view(base,true,data);
    if(stale)status.textContent='원본이 바뀌어 새 문서로 열었습니다. 저장 전에 제목을 확인하세요.';
  }
  let searchTimer, controller;
  function stopSearch() {
    clearTimeout(searchTimer);
    controller?.abort();
  }
  search.oninput=()=>{
    stopSearch();
    tree();
    const key=search.value.trim();
    if(!key || !pages.some(p=>p.body===undefined))return;
    controller=new AbortController();
    const {signal}=controller;
    searchTimer=setTimeout(async()=>{
      try {
        const data=await api(url+'&view=search&q='+encodeURIComponent(key),{requireOk:true,signal});
        if(!signal.aborted)tree(data.matches);
      } catch(e) {
        if(!signal.aborted)status.textContent=e.message;
      }
    },250);
  };
  title.oninput=owner.onchange=changed;
  layout.onclick=async e=>{
    const filter=e.target.closest('[data-list]');
    if(filter){
      prefs.list=filter.dataset.list;
      for(const b of layout.querySelectorAll('[data-list]'))b.setAttribute('aria-pressed',String(b===filter));
      search.oninput();
      return;
    }
    const fold=e.target.closest('[data-fold]');
    if(fold){
      const id=fold.dataset.fold;
      if(!prefs.folded.delete(id))prefs.folded.add(id);
      tree();
      Array.from(layout.querySelectorAll('[data-fold]')).find(b=>b.dataset.fold===id)?.focus({preventScroll:true});
      return;
    }
    const btn=e.target.closest('[data-page],[data-create]');
    if(!btn)return;
    if(!await leave())return;
    if(btn.dataset.create)create(btn.dataset.create);
    else view(pages.find(p=>p.id===btn.dataset.page));
  };
  mode.onclick=async()=>{
    if(editing) {
      if(!dirty()||await drafts.discard(page,values()))view(page.id?page:pages.find(p=>p.id===page.parent)||pages[0]);
    } else {
      const draft=drafts.get(page);
      if(draft)resume(draft);else view(page,true);
    }
  };
  add.onclick=()=>create('');
  save.onclick=()=>q('.wk-editor').ariaBusy==='true'
    ?toast('첨부가 끝나면 저장하세요.'):request({action:'save',...values()});
  remove.onclick=async()=>{
    const current=page;
    if(pages.some(p=>p.parent===page.id)){
      status.textContent='하위 문서를 먼저 이동하거나 삭제하세요.';
      return;
    }
    const count=page.refs?.length ?? pages.filter(p=>p!==page && p.body?.toLowerCase().includes('[['+page.title.toLowerCase()+']]')).length;
    const detail=(count?'이 문서를 참조한 문서 · '+count+' · ':'')+'삭제하면 위키 목록에서 사라집니다.';
    if(await confirmHubAction({title:'문서를 삭제할까요?',target:page.title,detail,action:'삭제'}) && current===page)
      request({action:'delete',id:page.id,updatedAt:page.updatedAt});
  };
  d.onkeydown=e=>{
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!layout.hidden){
      e.preventDefault();menu.open=true;search.focus();search.select();return;
    }
    if((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==='s'){
      e.preventDefault();
      if(editing && !saving)save.click();
    }
  };
  bindWikiUse(d,group,()=>page,{project,leader,composer,canUse});
  if(project && state.features?.projectWikiV2)projectBackup(menu,url,status);
  request();
}

function bindWikiUse(d,group,current,{project,leader,composer,canUse}){
  const article=$('article',d);
  $('[data-library]',d).onclick=()=>{
    const page=current();
    let content=page.body;
    if(page.format==='html'){
      const copy=article.cloneNode(true);
      copy.querySelectorAll('.wiki-related').forEach(el=>el.remove());
      content=copy.textContent;
    }
    const draft={title:page.title,text:content?content+'\n\n출처: '+group.name+' / '+page.title:''};
    openSharedLibrary({draft,stage:canUse()?text=>insertEvidence(text):null});
  };
  function insertEvidence(text){
    if(!canUse()){toast('원래 대화를 다시 열어 주세요.');return false}
    if(project){
      const field=leader();
      const next=[field.value,text].filter(Boolean).join('\n\n');
      if(field.disabled||field.readOnly||(field.maxLength>0&&next.length>field.maxLength)){
        toast('요청 입력창 상태와 길이를 확인하세요.');return false;
      }
      if($('#projectLeaderPanel')?.hidden)$('#projectLeader')?.click();
      if(!field.getClientRects().length)$('[data-main-mode]')?.click();
      field.value=next;field.dispatchEvent(new Event('input',{bubbles:true}));
    }else composer._stageChatDraft(text,'');
    d.close(true);setSidebarOpen(false);
  }
  $('[data-note-use]',d).onclick=()=>{
    const page=current();
    if(!canUse())return toast(project?'프로젝트를 다시 열어 주세요.':'현재 세션이 이 그룹에 속하지 않습니다.');
    const related=article.querySelectorAll('.wiki-related');
    related.forEach(el=>el.hidden=true);
    const content=page.format==='html'?article.innerText:page.body;
    related.forEach(el=>el.hidden=false);
    if(project){
      const field=leader();
      const excerpt='[프로젝트 위키 · '+page.title+']\n'+content.split('\n').map(line=>'> '+line).join('\n');
      const next=[field.value,excerpt].filter(Boolean).join('\n\n');
      if(field.disabled || field.readOnly)return toast('현재 요청이 끝나면 다시 시도하세요.');
      if(next.length>field.maxLength)return toast('요청 길이를 초과합니다. 필요한 부분만 복사해 주세요.');
      if($('#projectLeaderPanel')?.hidden)$('#projectLeader')?.click();
      if(!field.getClientRects().length)$('[data-main-mode]')?.click();
      if(!field.isConnected || !field.getClientRects().length)return toast('메인 채팅을 먼저 열어 주세요.');
      field.value=next;
      field.dispatchEvent(new Event('input',{bubbles:true}));
      d.close(true);
      field.focus();
      return;
    }
    d.close(true);
    setSidebarOpen(false);
    composer._stageChatDraft('[그룹 위키 · '+group.name+' / '+page.title+']\n'+
      content.split('\n').map(line=>'> '+line).join('\n'),'');
  };
}

function projectBackup(menu,url,status){
    const tools=document.createElement('details');
    tools.innerHTML=`<summary>위키 내보내기</summary>
      <p class="ums">이력과 휴지통을 포함합니다. 첨부 원본은 이 Hub에 남으며 JSON에는 연결만 저장됩니다.</p>
      <button class="ghost btn-sm" type="button" data-export>JSON 저장</button>
    `;
    menu.append(tools);
    tools.querySelector('[data-export]').onclick=async()=>{
      try{
        const blob=await api(url+'&view=backup',{requireOk:true,responseAsBlob:true});
        const link=document.createElement('a');
        link.href=URL.createObjectURL(blob);
        link.download='project-wiki-'+new Date().toISOString().slice(0,10)+'.json';
        link.click();
        setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      }catch(e){status.textContent=e.message;}
    };
}
