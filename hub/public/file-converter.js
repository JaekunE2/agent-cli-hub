(() => {
  const extensions=['jpg','jpeg','png','webp','bmp','pdf'];
  const app={id:'f-converter',name:'F_Converter',builtin:true,description:document.documentElement.lang==='en'?'Convert, organize and edit files':'파일 변환, 문서 정리 및 편집'};
  function sourceBar(view,initial,update){
    const en=document.documentElement.lang==='en';
    const bar=document.createElement('div');
    bar.style.cssText='padding:8px;display:flex;gap:6px;flex-wrap:wrap;align-items:center';
    bar.innerHTML=`<input hidden type="file" multiple aria-label="${en?'Source files':'원본 파일'}">
      <button class="ghost" style="flex:1;min-width:0;min-height:44px;border:1px dashed var(--accent);overflow-wrap:anywhere"></button>
      <button class="btn-sm ghost">${en?'Clear':'비우기'}</button>
      <div style="width:100%;display:flex;gap:4px;flex-wrap:wrap;max-height:12vh;overflow:auto"></div>
      <output aria-live="polite" class="ums"></output>`;
    const [input,add,clear,list,note]=bar.children;
    const zone=document.createElement('sakuga-dropzone');
    zone.setAttribute('hub','');
    add.replaceWith(zone);
    zone.append(add);
    view.append(bar);
    let files=initial?[initial]:[];
    function change(next,auto=true){
      if(next.length>40||next.reduce((n,f)=>n+f.size,0)>134217728){
        note.textContent=en?'Up to 40 files and 128 MB total.':'최대 40개, 합계 128MB까지 가능합니다.';
        return;
      }
      files=next;
      note.textContent='';
      clear.hidden=list.hidden=!files.length;
      list.style.display=files.length?'flex':'none';
      add.textContent=files.length?(en?files.length+' files · Add files':files.length+'개 선택 · 파일 추가'):
        (en?'Drop files here or browse':'파일을 여기에 놓거나 선택하세요');
      list.replaceChildren(...files.map((f,i)=>{
        const b=document.createElement('button');
        b.className='ghost btn-sm';
        b.style.cssText='max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
        b.textContent=f.name+' ×';
        b.title=(en?'Remove ':'제거 · ')+f.name;
        b.onclick=()=>change(files.filter((_,j)=>j!==i));
        return b;
      }));
      update(files,auto);
    }
    add.onclick=()=>input.click();
    input.onchange=()=>{if(input.files.length)change([...files,...input.files]);input.value=''};
    clear.onclick=()=>change([]);
    view.addEventListener('converter-files',e=>{if(e.detail.length)change([...files,...e.detail])});
    const drop=view.closest('.hub-ded-wrap')||view;
    drop.ondragover=e=>{
      if(!e.dataTransfer.types.includes('Files'))return;
      e.preventDefault();e.stopPropagation();
      add.classList.add('primary');
    };
    drop.ondragleave=e=>{if(!drop.contains(e.relatedTarget))add.classList.remove('primary')};
    drop.ondrop=e=>{
      e.stopPropagation();e.preventDefault();
      add.classList.remove('primary');
      if(e.dataTransfer.files.length)change([...files,...e.dataTransfer.files]);
    };
    return ()=>change(files);
  }
  const actions=[{label:app.name,extensions:[...extensions,'csv','json','md','txt','log'],open}];
  const status=api('/api/converter-kit?op=status').catch(()=>({}));
  status.then(tools=>{
    if(tools?.filee||tools?.jelly)actions[0].extensions=['*'];
  });
  window.hubConvert={app,builtin:true,accepts:item=>actions[0].extensions.some(ext=>ext==='*'||ext===item.name?.split('.').pop().toLowerCase()),open};
  async function open(item,url,refresh){
    const {openConversion}=await import('./convert-dialog.js');
    openConversion(item,url,refresh,async(host,source,bind)=>{
      try{await display(host,await input(source),bind)}
      catch{host.textContent='파일을 열 수 없습니다. 32MB 이하의 산출물을 선택하세요.'}
    });
  }
  async function input({name,url}) {
    const src = new URL(url,location.href);
    if(src.origin!==location.origin || src.pathname!==new URL(hubAuthUrl('/api/artifact-file'),location.href).pathname) throw Error();
    const res=await actionFetch(src,{redirect:'error',signal:AbortSignal.timeout(30000)});
    if(!res.ok || Number(res.headers.get('content-length'))>32*1024*1024) throw Error();
    const blob=await res.blob();
    if(blob.size>32*1024*1024)throw Error();
    return new File([blob],name,{type:blob.type});
  }
  async function convert(){
    setBar('<h2>F_Converter</h2>');
    const view=document.querySelector('#view');
    view.innerHTML='<div class="hub-ded-wrap"><div style="flex:1;min-height:0"><p class="ums">변환 도구 준비 중…</p></div></div>';
    const host=view.firstChild.firstChild;
    const {conversionOutput}=await import('./convert-dialog.js');
    if(host.isConnected)await display(host,null,conversionOutput(host));
  }
  async function display(host,file,bind){
    const tools=await status.catch(()=>({}));
    if(!host.isConnected)return;
    const enabled={...(tools||{}),builtin:true};
    const {tabs}=await import('./converter-suite.js');
    tabs(host,enabled,mount,file,bind,sourceBar);
  }
  async function mount(host,file,port,mode='start'){
    try{
      const [js]=await loadOfficeAssets('convert');
      if(!host.isConnected)return;
      const frame=document.createElement('iframe');
      frame.className='hub-ded-frame';
      const lang=document.documentElement.lang==='en'?'en':'ko';
      frame.title=lang==='en'?'File converter':'파일 변환';
      frame.sandbox='allow-scripts allow-downloads';
      const theme=getComputedStyle(document.documentElement);
      const nonce=crypto.getRandomValues(new Uint32Array(4)).join('');
      const colors=['--bg','--text','--accent','--muted','--line-strong','--panel','--accent-fill','--on-accent'].map(k=>[k,theme.getPropertyValue(k)]);
      frame.onload=()=>{
        frame.onload=null;
        const {port1,port2}=new MessageChannel();
        port1.onmessage=({data})=>{
          if(!frame.isConnected||!Array.isArray(data)||!data.every(f=>f instanceof File))return;
          frame.dispatchEvent(new CustomEvent('converter-files',{bubbles:true,detail:data}));
        };
        frame.contentWindow.postMessage({js,file,colors,mode,drop:port2},'*',port?[port,port2]:[port2]);
      };
      frame.srcdoc=`<!doctype html><html lang="${lang}"><meta charset="utf-8">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}' blob:; style-src 'unsafe-inline'; img-src blob: data:; connect-src blob: data:; base-uri 'none'">
        <body><script nonce="${nonce}">
        onmessage=async e=>{
          if(e.source!==parent||!e.data?.js)return;
          onmessage=null;
          for(const [k,v] of e.data.colors)if(v)document.documentElement.style.setProperty(k,v);
          try{(await import(URL.createObjectURL(e.data.js)))[e.data.mode](e.data.file,e.data.drop===e.ports[0]?null:e.ports[0],e.data.drop)}
          catch{document.body.textContent='변환 도구를 열 수 없습니다.'}
        }
        </script>`;
      host.replaceChildren(frame);
    }catch{
      host.textContent=file?'파일을 열 수 없습니다. 32MB 이하의 산출물을 선택하세요.':'변환 도구를 불러오지 못했습니다. 허브 연결을 확인하세요.';
    }
  }
  HubPlugins.register({id:'convert',nav:[{key:'convert',label:app.name,icon:'⇆'}],views:{convert},
    artifactActions:actions,
    open(key){if(key!=='convert')return false;select({kind:key});return true}
  });
})();
