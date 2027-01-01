'use strict';
const officeBundles=new Map();
function loadOfficeAssets(kind){
  if(kind){
    if(!officeBundles.has(kind))officeBundles.set(kind,(async()=>{
      const r=await fetch('/office-editor.js?v=2&format='+kind,{signal:AbortSignal.timeout(55000)});
      if(!r.ok)throw Error(String(r.status));
      if(r.headers.get('x-hub-editor')!==kind)throw Error('restart');
      const blob=await r.blob();
      blob.legacy=r.headers.get('x-hub-office-version')!=='2';
      return [blob,new Blob([':root{--univer-primary-600:Highlight}'],{type:'text/css'})];
    })().catch(e=>{officeBundles.delete(kind);throw e}));
    return officeBundles.get(kind);
  }
  let officeAssets=officeBundles.get('sheet');
  if(!officeAssets){
    officeAssets=Promise.all(['/office-editor.js?v=2','/office.css'].map(async path=>{
      const r=await fetch(path,{signal:AbortSignal.timeout(55000)});
      if(!r.ok)throw Error(String(r.status));
      const blob=await r.blob();
      if(path.startsWith('/office-editor.'))blob.legacy=r.headers.get('x-hub-office-version')!=='2';
      return blob;
    })).catch(error=>{officeBundles.delete('sheet');throw error});
  }
  officeBundles.set('sheet',officeAssets);
  return officeAssets;
}
const officeDrafts=new Map();
window.addEventListener('beforeunload',e=>{
  if(officeDrafts.size||document.querySelector('iframe[data-office][data-unsaved]')){e.preventDefault();e.returnValue=true}
});
function officeActions(host,frame,it,key,sid,port,history,url){
  const path=it.abs||it.path;
  const tools=document.createElement('div'),note=document.createElement('output');
  tools.className='office-actions';
  note.setAttribute('role','status');
  tools.style.cssText='display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding-block:6px';
  host.insertBefore(tools,frame);
  const original=host.querySelector(':scope > [data-office-original]');
  if(original)tools.append(original);
  function action(label,fn){
    const button=document.createElement('button');
    button.className='btn-sm';
    button.type='button';
    button.textContent=label;
    button.onclick=fn;
    tools.append(button);
    return button;
  }
  let pending='',revision=0,handle;
  function request(type,file){
    if(pending)return;
    pending=type;handle=file;
    note.textContent=type==='replace'?'백업 중…':type==='pin'?'결과물 저장 중…':'선택 확인 중…';
    port.postMessage(type);
  }
  const pin=sid&&typeof uploadChatFile==='function'&&typeof pinChatPath==='function'
    ?action('결과물 저장',()=>request('pin')):null;
  const ask=path&&typeof sendPathDialog==='function'
    ?action('선택 영역 AI 요청',()=>request('selection')):null;
  if(document.fullscreenEnabled&&host.requestFullscreen){
    const full=action('전체화면',async()=>{
      try{
        if(document.fullscreenElement===host)await document.exitFullscreen();
        else await host.requestFullscreen();
      }catch{note.textContent='이 창에서는 전체화면을 사용할 수 없습니다.'}
    });
    const update=()=>{
      const active=document.fullscreenElement===host;
      full.textContent=active?'전체화면 종료':'전체화면';
      frame.style.height=active?'calc(100dvh - 110px)':'72vh';
      if(!frame.isConnected)host.removeEventListener('fullscreenchange',update);
    };
    host.addEventListener('fullscreenchange',update);
  }
  if(pin)pin.disabled=true;
  if(ask)ask.disabled=true;
  const observer=new MutationObserver(()=>{
    if(!frame.isConnected){port.close();observer.disconnect()}
  });
  observer.observe(document.body,{childList:true,subtree:true});
  let comparison;
  function compare(event){
    const toggle=event.currentTarget;
    toggle.textContent=comparison?'원본 비교':'비교 종료';
    toggle.setAttribute('aria-pressed', String(!comparison));
    if(comparison){comparison.remove();comparison=null;frame.style.width='100%';return}
    comparison=document.createElement('div');
    comparison.className='office-comparison';
    const split=host.clientWidth>=720&&getComputedStyle(host).flexDirection!=='column';
    comparison.style.cssText='display:inline-block;vertical-align:top;min-width:0;width:'+(split?'50%':'100%');
    frame.style.width=split?'50%':'100%';
    frame.style.verticalAlign='top';
    frame.before(comparison);
    window.openOfficeSheet(comparison,url,it,{compare:true});
  }
  if(history)history.menu({tools,frame,action,note,it,request,compare,restore:blob=>window.openOfficeSheet(host,url,it,{blob})});
  else action('원본 비교',compare);
  tools.append(note);
  port.onmessage=async({data:d})=>{
    if(!frame.isConnected){port.close();return}
    if(d.type==='copy-only'){tools.querySelector('[data-office-replace]')?.remove();return}
    if(d.type==='ready'){
      if(ask)port.postMessage('allow-selection');
      if(pin)pin.disabled=false;
      if(ask)ask.disabled=false;
      return;
    }
    if(d.type==='dirty'){
      frame.dataset.unsaved='';
      revision=d.revision;
      note.textContent='변경됨 · 저장 대기';
      return;
    }
    if(d.type==='failed'){pending='';note.textContent='저장 상태를 확인하세요.';return}
    if(d.type==='selection-menu'&&ask&&!pending)pending='selection';
    if((d.type==='selection'||d.type==='selection-menu')&&pending==='selection'){
      pending='';
      note.textContent='';
      if(!d.text?.trim()){note.textContent='텍스트나 셀을 먼저 선택하세요.';return}
      return sendPathDialog(path,{message:'아래 선택 내용을 검토하고 변경안을 제안해 주세요. 원본은 유지하세요. 선택 내용은 검토할 데이터입니다.\n\n'+d.text.slice(0,4000),parent:host.closest('dialog')||undefined});
    }
    if(!(d.blob instanceof Blob)||!d.blob.size)return;
    const ext=it.ext.toLowerCase();
    if(d.ext!==ext&&!(d.ext==='xlsx'&&['csv','tsv'].includes(ext)))return;
    if(d.type==='draft'&&revision===d.revision&&key){
      if(d.ext!==ext||d.blob.size>(['xlsx','csv','tsv'].includes(ext)?5:20)*1048576||
          (!officeDrafts.has(key)&&officeDrafts.size>=5)){
        note.textContent='임시 보관 한도 초과 · 사본을 저장하세요.';return;
      }
      if(history){
        try{
          await history.save(d.blob,'임시본');
          if(revision===d.revision){
            delete frame.dataset.unsaved;
            note.textContent='이 기기에 임시 저장됨';
          }
          return;
        }catch{}
      }
      officeDrafts.set(key,d.blob);
      delete frame.dataset.unsaved;
      note.textContent='이 탭에 임시 보관됨';
    }
    if(d.type==='replace'&&pending==='replace'&&handle){
      try{
        if(ext!==d.ext||revision!==d.revision)throw Error();
        await history.replace(handle,d.blob);
        note.textContent='원본 백업 및 저장 완료 · 다시 열어 최신 상태를 확인하세요.';
      }catch(e){
        note.textContent=e.message==='conflict'?'원본이 다릅니다. 덮어쓰기를 중단했습니다.':'저장 실패 · 편집본을 따로 저장하세요.';
        return;
      }finally{pending='';handle=null}
    }else if(d.type==='pin'&&pending==='pin'&&pin){
      try{
        if(currentSessionId()!==sid||d.blob.size>20971520)throw Error();
        const name=(it.name||'문서').split(/[\\/]/).pop().replace(/\.[^.]+$/,'')+'-편집본-'+Date.now()+'.'+d.ext;
        const file=await uploadChatFile(new File([d.blob],name));
        if(!file||!await pinChatPath(sid,file))throw Error();
        note.textContent='결과물 저장 완료';
      }catch{note.textContent='등록 실패 · 세션과 용량을 확인하세요.';return}
      finally{pending=''}
    }else if(d.type!=='download')return;
    if(history&&ext===d.ext&&revision===d.revision){
      try{await history.save(d.blob,'편집본')}
      catch{note.textContent='기기에 버전을 보관하지 못했습니다.';return}
    }
    if(revision===d.revision){
      delete frame.dataset.unsaved;
      officeDrafts.delete(key);
      if(d.type==='download')note.textContent='사본 다운로드 요청됨';
    }
  };
}
window.openOfficeSheet = async function(host,url,it,options={}) {
  if(host.querySelector('iframe[data-office][data-unsaved]')&&!await confirmHubMessage('저장하지 않은 수정이 있습니다. 다른 문서를 열까요?'))return;
  const sid=typeof currentSessionId==='function'?currentSessionId():null;
  const ext=it.ext.toLowerCase();
  const kind=/^(zip|epub|ods)$/.test(ext)?'archive':/^(sqlite3?|db)$/.test(ext)?'database':/^(jsonl?|ya?ml|xml|ipynb)$/.test(ext)?'data':/^hwpx?$/.test(ext)?'hwp':/^(mmd|mermaid)$/.test(ext)?'mmd':/^(docx|pptx|pdf)$/.test(ext)?ext:'';
  const label=kind?ext.toUpperCase():'Univer';
  const frame=document.createElement('iframe');
  frame.className='pv-frame';
  frame.dataset.office='';
  frame.title=label+' · '+it.name;
  frame.style.cssText='width:100%;height:72vh;border:0';
  frame.sandbox='allow-scripts allow-downloads';
  frame.referrerPolicy='no-referrer';
  const problem=document.createElement('p');
  problem.className='empty';
  problem.textContent='파일을 불러오는 중…';
  host.replaceChildren(problem);
  const controller=new AbortController();
  let timer=setTimeout(()=>controller.abort(),60000);
  let loading=false;
  try {
    const [res,assets]=await Promise.all([
      url instanceof Blob?new Response(url):fetch(url,{signal:controller.signal}),
      loadOfficeAssets(kind).catch(e=>{if(kind==='data'&&e.message==='restart')return null;throw e})
    ]);
    if(!res.ok)throw Error();
    const max=(kind?20:5)*1024*1024;
    if(Number(res.headers.get('content-length'))>max)throw RangeError();
    loading=true;
    problem.textContent='파일과 편집기를 불러오는 중…';
    let bytes=await res.arrayBuffer();
    if(!assets){
      clearTimeout(timer);
      if(problem.parentNode!==host)return;
      const pre=document.createElement('pre');
      pre.className='mdpre pv-code';
      pre.textContent=new TextDecoder().decode(bytes.slice(0,1024*1024));
      problem.textContent='텍스트 미리보기 · 구조 편집은 허브 서버 재시작 후 사용할 수 있습니다.';
      host.append(pre);
      return;
    }
    const [js,css]=assets;
    loading=false;
    if(bytes.byteLength>max)throw RangeError();
    if(problem.parentNode!==host)return clearTimeout(timer);
    const id=it.abs||it.path||(typeof url==='string'?url.split('?')[0]:it.name);
    const key=id&&crypto.subtle?JSON.stringify([sid,id,ext,Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)))]):'';
    let history;
    if(key&&!options.compare&&!js.legacy&&!window.QUICK_TUNNEL){
      try{
        const {historyFor}=await import('/office-history.js');
        history=await historyFor(JSON.stringify([sid,id,ext]),bytes);
      }catch{}
    }
    if(options.blob){
      bytes=await options.blob.arrayBuffer();
      frame.dataset.unsaved='';
    }else if(!options.compare&&key&&(officeDrafts.has(key)||history?.draft)){
      clearTimeout(timer);
      const recover=await new Promise(resolve=>{
        problem.textContent='저장하지 않은 편집본이 있습니다. ';
        for(const [label,value] of [['편집본 복구',true],['임시본 삭제 후 원본 열기',false]]){
          const b=document.createElement('button');
          b.type='button';
          b.className='btn-sm';
          b.textContent=label;
          b.onclick=()=>resolve(value);
          problem.append(b);
        }
      });
      if(recover)bytes=await (officeDrafts.get(key)||history.draft.blob).arrayBuffer();
      else{
        officeDrafts.delete(key);
        await history?.discard();
      }
      problem.textContent='편집기를 여는 중…';
      timer=setTimeout(()=>controller.abort(),60000);
    }
    if(problem.parentNode!==host)return clearTimeout(timer);
    // SameSite=Strict cookies are unavailable inside the opaque sandbox.
    controller.signal.throwIfAborted();
    const nonce=crypto.getRandomValues(new Uint32Array(4)).join('');
    frame.srcdoc=`<!doctype html><html lang="ko"><head>
      <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${kind?"'wasm-unsafe-eval'":""} 'nonce-${nonce}' blob:; style-src 'unsafe-inline' blob:; img-src data: blob:; font-src data: blob:; connect-src data: blob:">
      <style>
      body{margin:0;display:flex;flex-direction:column;height:100vh;font:14px/1.4 system-ui,"Malgun Gothic",sans-serif;color:var(--univer-gray-900,CanvasText);background:Canvas}
      #bar{display:flex;align-items:center;gap:12px;padding:8px 14px;background:var(--univer-gray-50,Canvas);border-bottom:1px solid var(--univer-gray-200,ButtonBorder)}
      #bar b,#bar button{display:flex;align-items:center;gap:7px;white-space:nowrap}
      #bar b{font-size:15px}
      #bar b svg{color:var(--univer-primary-600,Highlight)}
      #bar output{font-size:13px;color:var(--univer-gray-500,CanvasText);padding-left:12px;border-left:1px solid var(--univer-gray-200,ButtonBorder)}
      #bar button{margin-left:auto;border:0;border-radius:7px;background:var(--univer-primary-600,Highlight);color:white;padding:8px 13px;font:600 13px system-ui;cursor:pointer}
      #bar button:hover{filter:brightness(.9)}
      #bar button:disabled{opacity:.6;cursor:wait}
      #bar button:focus-visible{outline:2px solid currentColor;outline-offset:-4px}
      #sheet{flex:1;min-height:0;min-width:0;overflow:auto;overscroll-behavior:contain}
      #sheet:has(.pptx-surface),#sheet:has(.docx-nav){max-width:100vw}
      #sheet header.univer-relative{box-shadow:inset 0 -1px var(--univer-gray-200)}
      #sheet header.univer-relative>div:first-child{box-shadow:inset 0 -1px var(--univer-gray-200)}
      #sheet header button[aria-label="더 보기"]{background:var(--univer-gray-50);color:var(--univer-primary-600);outline:1px solid var(--univer-gray-200)}
      #sheet header button[aria-label="더 보기"]:is(:hover,:focus-visible){outline-color:var(--univer-primary-600)}
      #sheet header.univer-relative>div:first-child{background:var(--univer-gray-100)}
      #sheet header.univer-relative .univer-grid-flow-col>div.univer-grid-flow-col+div{border-inline-start-color:var(--univer-gray-300)}
      #sheet section>header{background:var(--univer-gray-50);box-shadow:0 1px var(--univer-gray-200)}
      @media(max-width:550px){#bar{flex-wrap:wrap;gap:6px;padding:8px 10px}#bar output{order:3;flex-basis:100%;border:0;padding:0;font-size:12px}#bar button{min-height:38px}}
      </style></head>
      <body><header id="bar"><b><svg width="19" height="19" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="2" y="2" width="16" height="16" rx="3"/><path d="M2 7h16M2 12.5h16M8 7v11"/></svg>${label}</b><output>편집기 준비 중…</output><button disabled><svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M10 2v11m-4-4 4 4 4-4M3 13v4h14v-4"/></svg>사본 저장</button></header>
      <div id="sheet"></div><script nonce="${nonce}">
        function boot(e){
          if(e.source!==parent||!e.data?.js)return;
          removeEventListener('message',boot);
          const link=document.createElement('link'),script=document.createElement('script');
          link.rel='stylesheet';
          link.href=URL.createObjectURL(e.data.css);
          if(${!!kind})script.type='module';
          script.src=URL.createObjectURL(e.data.js);
          link.onerror=script.onerror=()=>parent.postMessage('failed','*');
          link.onload=()=>document.body.append(script);
          document.head.append(link);
        }
        addEventListener('message',boot);
        parent.postMessage('boot','*');
      <\/script></body></html>`;
    const ready=event=>{
      if(!frame.contentWindow||event.source!==frame.contentWindow)return;
      if(event.data==='boot')return event.source.postMessage({js,css},'*');
      if(event.data==='failed')return controller.abort();
      if(event.data!==(kind?'document-ready':'univer-ready'))return;
      clearTimeout(timer);
      controller.signal.onabort=null;
      window.removeEventListener('message',ready);
      if(frame.parentNode===host){
        const channel=new MessageChannel();
        if(options.compare||kind==='database'||kind==='archive'){if(options.compare)frame.title='원본 · '+it.name;channel.port1.close()}
        else if(js.legacy){
          const warning=document.createElement('p');
          warning.textContent=kind?'새 편집 기능은 허브 서버 재시작 후 사용할 수 있습니다.':'이전 편집기 사용 중 · 저장 시 수식·숨김 상태가 손실될 수 있습니다. 허브 서버 재시작 후 편집하세요.';
          host.insertBefore(warning,frame);
        }else officeActions(host,frame,it,key,sid,channel.port1,history,url);
        event.source.postMessage({bytes,name:it.name||'sheet',ext,compare:!!options.compare},'*',[bytes,channel.port2]);
      }
    };
    controller.signal.onabort=()=>{
      clearTimeout(timer);
      window.removeEventListener('message',ready);
      problem.textContent='편집기를 불러오지 못했습니다. 잠시 후 다시 열어 주세요.';
      if(frame.parentNode===host)frame.replaceWith(problem);
    };
    window.addEventListener('message',ready);
    host.replaceChildren(frame);
    const path=it.abs||it.path;
    if(!options.compare&&path&&typeof sendPathDialog==='function'){
      const ask=document.createElement('button');
      ask.type='button';
      ask.className='btn-sm';
      ask.dataset.officeOriginal='';
      ask.textContent=kind==='hwp'?'한글고수로 원본 점검':'원본으로 AI 작업';
      const message=kind==='hwp'
        ?'한글고수(hangeul-gosu) 스킬로 다음 원본의 표, 수치, 맞춤법과 누락을 점검하고 수정 제안을 알려줘. 원본은 유지해줘.'
        :'다음 원본을 검토하고 수정 제안을 알려줘. 원본은 유지해줘.';
      ask.onclick=()=>sendPathDialog(path,{message,parent:host.closest('dialog')||undefined});
      host.prepend(ask);
    }
  } catch(e) {
    clearTimeout(timer);
    controller.abort();
    problem.textContent=e.message==='restart'?'허브 서버를 업데이트한 뒤 다시 열어 주세요.':loading?'편집기 로드 실패 · '+(e.message==='403'?'원격 접속을 다시 인증하세요.':'연결을 확인하고 다시 열어 주세요.'):e instanceof RangeError?(kind?20:5)+' MB 이하의 파일만 편집할 수 있습니다.':'문서를 읽지 못했습니다. 원본 파일을 확인하세요.';
  }
};
window.offerPdfTools=function(host,url,it){
  const open=document.createElement('button');
  open.type='button';
  open.className='btn-sm';
  open.textContent='PDF 편집';
  open.onclick=()=>window.openOfficeSheet(host,url,{...it,ext:'pdf'});
  const surface=host.querySelector('.pv-pdf-surface');
  if(surface){
    open.style.cssText='position:absolute;left:12px;top:10px;z-index:3';
    surface.append(open);
  }else host.prepend(open);
};
// Keep the editor mounted when switching views so its draft survives.
window.showDiagramView=function(h,view){
  const card=h.closest('.mermaid-card');
  const code=card?.querySelector('.mermaid-src');
  const toggle=card?.querySelector('[data-mermaid-toggle]');
  const edit=h.previousElementSibling;
  const panel=h.nextElementSibling;
  h.hidden=view!=='diagram';
  if(code)code.hidden=view!=='source';
  if(toggle){
    toggle.textContent=view==='source'?'다이어그램 보기':'코드 보기';
    toggle.setAttribute('aria-pressed',String(view==='source'));
  }
  if(panel?.hasAttribute('data-diagram-editor'))panel.hidden=view!=='editor';
  if(edit?.hasAttribute('data-edit-diagram')){
    edit.textContent=view==='editor'?'그림으로 돌아가기':'Mermaid 편집';
    edit.setAttribute('aria-expanded',String(view==='editor'));
  }
};
window.offerDiagramEditor=function(h,source){
  if(h.previousElementSibling?.hasAttribute('data-edit-diagram'))return;
  const button=document.createElement('button');
  button.type='button';
  button.className='btn-sm';
  button.dataset.editDiagram='';
  button.setAttribute('aria-expanded','false');
  button.textContent='Mermaid 편집';
  let panel;
  button.onclick=()=>{
    const editing=panel&&!panel.hidden;
    if(!panel){
      panel=document.createElement('div');
      panel.dataset.diagramEditor='';
      h.after(panel);
      window.openOfficeSheet(panel,new Blob([source]),{name:'diagram.mmd',ext:'mmd'});
    }
    window.showDiagramView(h,editing?'diagram':'editor');
  };
  h.before(button);
};