const tr=(ko,en)=>document.documentElement.lang==='en'?en:ko;
export async function launch(kind,host,files,port,quick,tools){
  const file=files[0];
  if(kind==='filee'||kind==='tools'){
    const {show,organize}=await import('./filee-panel.js');
    const release=kind==='tools'?organize(host,files,port,tools):show(host,files,port,quick,tools);
    if(!host.isConnected)return release();
    const observer=new MutationObserver(()=>{
      if(!host.isConnected){observer.disconnect();release()}
    });
    observer.observe(document.body,{childList:true,subtree:true});
    return;
  }
  const {origin}=await api('/api/converter-kit?op=jelly',{requireOk:true});
  if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)||!host.isConnected)throw Error();
  const bar=document.createElement('div');
  bar.className='row';
  bar.style.cssText='padding:8px;gap:6px;flex-wrap:wrap';
  const current=document.createElement('button');
  current.hidden=true;
  current.className='btn-sm ghost';
  const area=document.createElement('div');
  area.style.cssText=host.style.cssText;
  host.replaceChildren(bar,area);
  const ext=file?.name.split('.').pop().toLowerCase();
  let state;
  const valid=id=>typeof id==='string'&&/^[a-z0-9-]+\/[a-z0-9-]+$/.test(id);
  function history(key,id,enabled=true){
    const name='f-converter.'+key;
    let list=[];
    try{
      list=JSON.parse(localStorage.getItem(name)||'[]').filter(valid);
      if(id!==undefined){
        list=id?list.filter(k=>k!==id):[];
        if(id&&enabled)list.unshift(id);
        if(key==='recent')list=list.slice(0,12);
        localStorage.setItem(name,JSON.stringify(list));
      }
    }catch{}
    return list;
  }
  const shortcuts=files.length===1?(groups.find(([types])=>types.split(' ').includes(ext))?.[2]||[]).filter(([id])=>id!=='pdf/merge-pdf'):[];
  for(const [path,label,en] of shortcuts)add(path,tr(label,en));
  const matched=bar.childElementCount;
  add('',tr('전체 도구','All tools'));
  if(file&&matched)bar.firstChild.click();
  else bar.lastChild.click();
  bar.append(current);
  function showCurrent(id,title){
    current.hidden=!id;
    if(!id)return;
    const paint=list=>{
      const active=list.includes(id);
      current.textContent=(active?'★':'☆')+(shortcuts.some(([key])=>key===id)?'':' '+title);
      current.style.cssText='max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:36px';
      current.ariaPressed=String(active);
      current.title=tr(title+' 즐겨찾기 '+(active?'해제':'추가'),(active?'Remove from favorites: ':'Add to favorites: ')+title);
      current.setAttribute('aria-label',current.title);
    };
    paint(history('favorites'));
    current.onclick=()=>paint(history('favorites',id,current.ariaPressed!=='true'));
  }
  function add(path,label){
    const btn=document.createElement('button');
    btn.textContent=label;
    btn.className='btn-sm ghost';
    bar.append(btn);
    btn.onclick=()=>{
      if(path&&btn.ariaPressed==='true')return;
      for(const b of bar.children){
        b.ariaPressed=String(b===btn);
        b.className='btn-sm '+(b===btn?'primary':'ghost');
      }
      area.style.padding='0';
      const frame=document.createElement('iframe');
      frame.title=path?label:'Open Jellykit';
      frame.className='hub-ded-frame';
      frame.referrerPolicy='no-referrer';
      frame.sandbox='allow-scripts allow-same-origin allow-downloads allow-forms allow-modals allow-popups';
      let tool=path;
      bar.style.display=file||tool?'flex':'none';
      showCurrent(tool,label);
      if(tool)history('recent',path);
      frame.src=origin+'/'+(path?path+'/#hub':'hub-tools/');
      frame.onload=()=>{
        if(!frame.isConnected)return;
        const css=getComputedStyle(document.documentElement);
        const theme=['--text','--bg','--muted','--panel','--accent','--line-strong'].map(k=>[k,css.getPropertyValue(k)]);
        if(!tool){
          const {port1,port2}=new MessageChannel();
          port1.onmessage=({data})=>{
            if(!frame.isConnected||tool||!data)return;
            if(data.op==='clear')return history('recent',null);
            if(!valid(data.id))return;
            if(data.op==='favorite')return history('favorites',data.id,data.enabled);
            if(data.op!=='open')return;
            state=data;
            tool=data.id;
            showCurrent(tool,data.name);
            history('recent',tool);
            port1.close();
            bar.style.display='flex';
            frame.src=origin+'/'+tool+'/#hub';
          };
          frame.contentWindow.postMessage({theme,state,inputs:files.map(f=>({type:f.type,ext:f.name.split('.').pop().toLowerCase(),size:f.size})),lang:document.documentElement.lang,recent:history('recent'),favorites:history('favorites')},origin,[port2]);
          return;
        }
        if(!file)return;
        const send=e=>{
          if(!frame.isConnected||e.origin!==origin||e.source!==frame.contentWindow||e.data!=='kit-ready')return;
          window.removeEventListener('message',send);
          frame.contentWindow.postMessage(files.length===1?file:files,origin);
        };
        window.addEventListener('message',send,{signal:AbortSignal.timeout(30000)});
      };
      area.replaceChildren(frame);
    };
  }
}

export const groups=[
  ['jpg jpeg png webp gif bmp avif tif tiff heic ico','이미지',[
    ['image/image-resizer','크기 조절','Resize'],['image/image-cropper','자르기','Crop'],['image/image-compressor','압축','Compress']]],
  ['pdf','PDF',[['pdf/merge-pdf','합치기','Merge'],['pdf/split-pdf','분할','Split'],['pdf/crop-pdf','여백 자르기','Crop margins']]],
  ['mp4 mov webm mkv avi','영상',[['media/trim-video','구간 자르기','Trim'],['media/resize-video','해상도 변경','Resize']]],
  ['mp3 m4a wav ogg flac aac','음성',[['media/audio-trimmer','구간 자르기','Trim']]],
  ['csv tsv json','데이터',[['data/csv-json-converter','CSV ↔ JSON','CSV ↔ JSON']]]
];

export function tabs(view,status,quick,file,bind,sourceBar){
  view.style.cssText+=';display:flex;flex-direction:column;min-width:0;overflow:hidden';
  view.replaceChildren();
  let files=[],canQuick,small;
  const init=sourceBar(view,file,next=>{
    files=next;
    small=files.reduce((n,f)=>n+f.size,0)<=33554432;
    canQuick=small&&files.every(f=>/\.(jpe?g|png|webp|bmp|pdf)$/i.test(f.name));
    buttons.tools.disabled=!small;
    buttons.quick.disabled=!canQuick&&!status.filee&&!small;
    buttons.jelly.disabled=false;
    const multi=files.length>1;
    const docs=files.some(f=>/\.(csv|txt|json|md|log)$/i.test(f.name));
    const kind=small&&(docs||multi&&!canQuick||multi&&files.every(f=>/\.pdf$/i.test(f.name)))?'tools':
      canQuick?'quick':status.filee?'filee':'tools';
    render(kind);
  });
  const bar=view.firstElementChild;
  const check=document.createElement('button');
  check.type='button';
  check.className='btn-sm ghost';
  check.dataset.converterHealth='';
  check.textContent=tr('앱 상태 확인','Check app');
  const report=document.createElement('output');
  report.className='ums';
  report.setAttribute('aria-live','polite');
  bar.append(check,report);
  check.onclick=async()=>{
    check.disabled=true;
    report.textContent=tr('확인 중…','Checking…');
    try{
      const data=await api('/api/converter-kit?op=health',{requireOk:true,signal:AbortSignal.timeout(15000)});
      if(data.busy){report.textContent=tr('다른 점검이 진행 중입니다.','Another check is running.');return}
      const issues=[];
      if(!data.organize)issues.push(tr('내장 도구 오류','Built-in tools failed'));
      for(const [key,name] of [['filee','Filee'],['jelly','Jellykit']]){
        const code=data[key];
        if(code!=='ok')issues.push(name+' '+(code==='missing'?tr('미설치','not installed'):
          code==='local'?tr('PC에서 확인','check on PC'):tr('응답 오류','failed')));
      }
      report.textContent=issues.length?tr('확인 필요 · ','Check required · ')+issues.join(' · '):
        tr('정상 · 변환·정리·편집 도구가 응답했습니다.','Ready · Conversion, organization and editing tools responded.');
    }catch{
      report.textContent=tr('점검 실패 · 허브 연결을 확인하고 다시 시도하세요.','Check failed. Verify your Hub connection and retry.');
    }finally{check.disabled=false}
  };
  const row=document.createElement('div'),rail=document.createElement('nav'),buttons={};
  const body=document.createElement('div');
  const flex='flex:1;min-width:0;min-height:0;display:flex;flex-direction:column;overflow:auto';
  row.style.cssText='display:flex;flex:1;min-height:0';
  rail.style.cssText='display:flex;flex-direction:column;gap:6px;padding:4px;border-right:1px solid var(--line-strong)';
  body.style.cssText=flex;
  row.append(rail,body);
  view.append(row);
  for(const [key,label] of [['quick',tr('변환','Convert')],['tools',tr('정리','Organize')],['jelly',tr('편집','Edit')]]){
    const b=document.createElement('button');
    b.dataset.task=key;
    b.textContent=label;
    b.style.cssText='padding:12px 6px;min-height:44px';
    if(key==='jelly'&&!status.jelly)b.title=tr('Open Jellykit 미설치 · 대체 도구 안내 보기','Open Jellykit not installed · view fallback');
    b.onclick=()=>{if(b.ariaPressed!=='true')render(key==='quick'&&!canQuick?(status.filee?'filee':'quick'):key)};
    buttons[key]=b;
    rail.append(b);
  }
  function showFallback(host,title,desc){
    const box=document.createElement('div');
    box.style.cssText='padding:14px;display:flex;flex-direction:column;gap:10px;align-items:flex-start';
    box.innerHTML=`<span class="badge warn">△ ${tr('외부 엔진 미설치','External engine not installed')}</span>
      <strong>${title}</strong>
      <p class="ums" style="margin:0">${desc}</p>
      <div class="row" style="gap:6px;flex-wrap:wrap">
        <button type="button" class="primary btn-sm" data-fb="tools">${tr('내장 정리 도구 열기','Open built-in Organize')}</button>
        <button type="button" class="btn-sm ghost" data-fb="quick">${tr('기본 이미지·PDF 변환','Basic Image/PDF Convert')}</button>
      </div>`;
    box.querySelector('[data-fb="tools"]').onclick=()=>render('tools');
    box.querySelector('[data-fb="quick"]').onclick=()=>render('quick');
    host.replaceChildren(box);
  }
  async function render(kind){
    const active=kind==='filee'?'quick':kind;
    for(const [key,b] of Object.entries(buttons)){
      b.className='btn-sm '+(active===key?'primary':'ghost');
      b.ariaPressed=String(active===key);
      b.title=key==='jelly'&&!status.jelly
        ? tr('Open Jellykit 미설치 · 내장 도구로 대체 가능','Open Jellykit not installed · fallback available')
        : (b.disabled?tr('현재 선택으로 사용할 수 없습니다.','Unavailable for this selection'):b.textContent);
    }
    const port=bind?.(kind,files,status);
    body.replaceChildren();
    if(buttons[active].disabled){
      body.textContent=tr('32MB 이하로 선택하세요.','Select up to 32MB.');
      return;
    }
    if(kind==='jelly'&&(!status.jelly||!small)){
      showFallback(
        body,
        !status.jelly?tr('Open Jellykit이 설치되지 않았습니다','Open Jellykit is not installed'):tr('32MB 이하 파일만 편집할 수 있습니다','Only files up to 32MB can be edited'),
        !status.jelly
          ? tr('편집기는 선택형 외부 엔진(허브 PC 전용)입니다. 내장 JS/Rust 정리·이미지·PDF 변환 도구는 설치 없이 바로 사용할 수 있습니다.','The editor is an optional external engine (Hub PC only). Built-in JS/Rust organize and image/PDF tools work immediately.')
          : tr('파일 크기를 줄이거나 나누어 선택하세요.','Select fewer or smaller files.')
      );
      return;
    }
    if(kind==='quick'&&!canQuick&&!status.filee){
      showFallback(
        body,
        tr('Filee CLI 미설치 · 기본 변환 형식 외 파일','Filee CLI not installed · unsupported format for basic converter'),
        tr('기본 내장 변환기는 이미지(JPG/PNG/WebP/BMP)와 PDF를 지원합니다. 다른 형식은 Filee CLI를 설치하거나 내장 정리 도구를 이용해 주세요.','Built-in conversion supports images (JPG/PNG/WebP/BMP) and PDF. Install Filee CLI for other formats or use built-in Organize.')
      );
      return;
    }
    if(active==='quick'&&canQuick&&status.filee){
      const swap=document.createElement('button');
      swap.className='ghost btn-sm';
      swap.dataset.task='filee';
      swap.textContent=kind==='quick'?tr('다른 형식으로 변환 →','More formats →'):tr('← 이미지·PDF 변환','← Images & PDF');
      swap.onclick=()=>render(kind==='quick'?'filee':'quick');
      body.append(swap);
    }
    const host=document.createElement('div');
    host.style.cssText=flex;
    body.append(host);
    host.textContent=tr('도구 준비 중…','Loading tools…');
    try{
      if(kind==='quick'||kind==='tools'&&!status.organize)await quick(host,files,port,kind==='tools'?'panel':'start');
      else await launch(kind,host,files,port,quick,status.organize);
    }catch{host.textContent=tr('도구를 열 수 없습니다. 허브 연결을 확인하세요.','Check your Hub connection.')}
  }
  init();
}
