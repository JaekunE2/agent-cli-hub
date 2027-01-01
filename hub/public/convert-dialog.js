const tr=(ko,en)=>document.documentElement.lang==='en'?en:ko;
const types=new Map([['pdf','application/pdf'],['zip','application/zip'],['jpg','image/jpeg'],['png','image/png'],['webp','image/webp'],['txt','text/plain'],['md','text/markdown'],['csv','text/csv'],['json','application/json']]);

function destinations(select){
  const before=select.value;
  select.replaceChildren(new Option(tr('산출물을 저장할 세션 선택','Choose an output session'),''));
  const included=new Set();
  const view=sessionVisibility(projectRunVisibility(state.projects,state.terms),getSessionGroupsData());
  for(const t of state.terms){
    if(t.exited!==null||!t.sessionId||!t.cwd||!view.visibleTerm(t))continue;
    included.add(t.sessionId);
    select.add(new Option(termLabel(t)+' · '+base(t.cwd),t.sessionId));
  }
  for(const r of visibleRecentSessions()){
    if(r.structured||!r.cwd||included.has(r.sessionId))continue;
    select.add(new Option(sessionLabel(r)+' · '+base(r.cwd),r.sessionId));
  }
  select.value=before;
  if(select.selectedIndex<0)select.selectedIndex=0;
  if(select.length===1)select.options[0].text=tr('저장할 세션 없음 · 다운로드 가능','No sessions · use Download');
}

export function conversionOutput(content,{session='',term='',dialog,refresh}={}){
  const local=onHubFileHost()&&!window.HUB_RELAY_READONLY;
  const bar=document.createElement('div');
  bar.className='dlg-foot';
  bar.style.padding='6px 8px';
  const choose=tr('산출물을 저장할 세션','Output session');
  bar.innerHTML=`<span class="badge ok" data-conv-engine></span>
    ${!dialog&&local?`<select style="min-width:0;max-width:100%;flex:1 1 14em" aria-label="${choose}"></select>`:''}
    <button class="primary btn-sm" data-conv-save disabled>${tr('산출물에 사본 저장','Save a copy to outputs')}</button>
    <output style="flex-basis:100%;overflow-wrap:anywhere" class="ums" aria-live="polite"></output>`;
  content.after(bar);
  const save=bar.querySelector('button'),pick=bar.querySelector('select'),note=bar.querySelector('output');
  const close=dialog?.querySelector('[data-conv-close]');
  const badge=bar.querySelector('[data-conv-engine]');
  let active,result,saving=false;
  function update(){
    save.disabled=saving||!result||!(session||term||pick?.value);
  }
  if(pick){
    destinations(pick);
    pick.onfocus=()=>{destinations(pick);update()};
    pick.onchange=()=>{note.textContent='';update()};
  }
  if(dialog){
    close.onclick=()=>dialog.close();
    dialog.oncancel=e=>{if(saving)e.preventDefault()};
    dialog.onclose=()=>{active?.close();dialog.remove()};
  }else{
    const observer=new MutationObserver(()=>{
      if(!content.isConnected){observer.disconnect();active?.close()}
    });
    observer.observe(content.parentElement.parentElement,{childList:true});
  }
  save.onclick=async()=>{
    if(save.disabled||!result||saving)return;
    const {blob,ext,name}=result;
    const query=new URLSearchParams({session:session||pick?.value||'',term,name,ext});
    saving=save.disabled=content.inert=true;
    if(close)close.disabled=true;
    if(pick)pick.disabled=true;
    note.textContent=tr('저장 중…','Saving…');
    try{
      const res=await actionFetch('/api/artifacts/converted?'+query,{method:'POST',headers:{'x-token':TOKEN,'x-hub-convert':'1'},body:blob,redirect:'error'});
      const data=await res.json().catch(()=>null);
      if(!res.ok||!data?.ok)throw Error(data?.error);
      note.textContent=tr('세션 작업 폴더에 사본 저장 및 산출물 등록 완료 · ','Saved to the session folder and outputs · ')+base(data.path);
      result=null;
      refresh?.();
    }catch(err){
      note.textContent=err?.message||tr('저장 실패 · 다운로드로 보관하세요.','Save failed. Use download instead.');
    }finally{
      if(close)close.disabled=false;
      if(pick)pick.disabled=false;
      saving=content.inert=false;
      update();
    }
  };
  return (kind,files,status)=>{
    const original=files.length===1?files[0].name:'files';
    if(dialog){
      dialog.querySelector('h3').textContent='F_Converter'+(files.length?' · '+(files.length===1?original:files.length+tr('개',' files')):'');
      dialog.firstChild.style.width=kind==='jelly'?'96vw':'min(680px,96vw)';
    }
    badge.textContent=kind==='jelly'?'Open Jellykit':kind==='filee'?'Filee CLI':tr('내장 도구','Built-in');
    badge.className='badge '+(kind==='jelly'?'dormant':kind==='filee'?'c':'ok');
    active?.close();
    result=null;
    save.disabled=true;
    save.hidden=!local||kind==='jelly'||!!(dialog&&!session&&!term);
    if(pick){pick.hidden=save.hidden;destinations(pick)}
    note.textContent=save.hidden?(kind==='jelly'&&!status?.jelly?'':tr('결과는 다운로드로 보관하세요.','Use Download to keep your result.')):'';
    if(save.hidden)return;
    const {port1,port2}=new MessageChannel();
    active=port1;
    port1.onmessage=({data})=>{
      if(active!==port1||saving)return;
      result=null;
      save.disabled=true;
      note.textContent='';
      if(!data)return;
      const {blob,ext}=data;
      if(!(blob instanceof Blob)||!blob.size||(kind==='filee'?!/^\w{1,20}$/.test(ext):!types.has(ext)||types.get(ext)!==blob.type))return;
      if(blob.size>20971520){note.textContent=tr('20MB 초과 · 다운로드를 이용하세요.','Over 20MB · use download instead.');return}
      const name=original.split(/[\\/]/).pop().replace(/\.[^.]+$/,'').replace(/^\.+/,'').slice(0,60)||'result';
      result={blob,ext,name};
      note.textContent=tr('저장하면 세션 작업 폴더에 새 파일이 생깁니다.','Saving creates a new file in the session folder.');
      if(pick)destinations(pick);
      update();
    };
    return port2;
  };
}

export function openConversion(item,url,refresh,mount){
  const params=new URL(url,location.href).searchParams;
  const session=params.get('session')||'',term=params.get('term')||'';
  const dialog=document.createElement('dialog');
  dialog.className='dlg artifact-dialog';
  dialog.setAttribute('aria-label','F_Converter');
  dialog.innerHTML=`<div class="box" style="width:min(680px,96vw);height:90dvh;padding:12px">
    <div class="dlg-head"><h3 style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">F_Converter</h3><button class="ghost btn-sm" data-conv-close>${tr('닫기','Close')}</button></div>
    <div style="flex:1;min-height:0">${tr('준비 중…','Loading…')}</div></div>`;
  dialog.querySelector('h3').textContent+=' · '+item.name;
  document.body.append(dialog);
  dialog.showModal();
  const host=dialog.querySelector('.dlg-head').nextElementSibling;
  const bind=conversionOutput(host,{session,term,dialog,refresh});
  mount(host,{name:item.name,url},bind);
}
