const tr=(ko,en)=>document.documentElement.lang==='en'?en:ko;
export function show(host,files,port,mount){
  host.style.cssText='overflow:auto;width:min(600px,100%);margin:auto;padding:1rem;box-sizing:border-box';
  host.innerHTML=`<h3>${tr('파일 형식 변환','Change file format')}</h3>
    <p class="ums">${tr('선택한 파일은 허브 PC에서 처리합니다. 신뢰할 수 있는 파일만 선택하세요. 최대 128MB','Files are processed on the Hub PC. Choose trusted files only, up to 128MB.')}</p>
    <input type="file" aria-label="${tr('변환할 파일','Source file')}" style="max-width:100%">
    <p style="overflow-wrap:anywhere"></p>
    <div class="row" style="flex-wrap:wrap;gap:8px">
      <input type="search" aria-label="${tr('형식 검색','Filter formats')}" placeholder="${tr('형식 검색','Filter formats')}" style="max-width:9rem" disabled>
      <select aria-label="${tr('저장 형식','Save as')}" style="min-width:9rem" disabled></select>
      <button class="primary" disabled>${tr('변환하기','Convert')}</button>
      <a class="btnlike" hidden download>${tr('다운로드','Download')}</a>
    </div><p aria-live="polite"></p><details hidden><summary>${tr('추가 엔진이 필요한 형식','Formats requiring extra engines')}</summary><p></p></details>`;
  const [pick,name,search,to,go,link,note,more]=host.querySelectorAll('input,p:not(.ums),select,button,a,details');
  const exts=files.map(extension);
  function clear(){
    if(link.href)URL.revokeObjectURL(link.href);
    link.removeAttribute('href');
    link.hidden=true;
    port?.postMessage(null);
  }
  function extension(f){
    const filename=f.name.toLowerCase();
    const parts=filename.split('.');
    const aliases={'tar.gz':'tgz','tar.bz':'tbz','tar.bz2':'tbz2','tar.xz':'txz','tar.lz':'tlz',
      'tar.z':'tz','tar.zst':'tzst','kepub.epub':'kepub','tar.7z':'tar.7z'};
    return (parts.length>2&&aliases[parts.slice(-2).join('.')])||parts.at(-1);
  }
  async function load(){
    search.disabled=true;
    if(!files.length)return;
    note.textContent=tr('변환 형식 확인 중…','Checking formats…');
    name.textContent=files.length===1?files[0].name:files.length+tr('개 일괄 변환 · ZIP으로 저장',' files · download as ZIP');
    try{
      let r;
      for(const ext of new Set(exts)){
        if(!host.isConnected)return;
        const next=await api('/api/converter-kit?op=targets&ext='+encodeURIComponent(ext),{requireOk:true});
        if(!next?.targets)throw Error();
        r=r?{targets:r.targets.filter(t=>next.targets.includes(t))}:next;
        if(!r.targets.length)break;
      }
      search.disabled=!r.targets.length;
      search.oninput=()=>{
        clear();
        const keys=r.targets.filter(k=>k.toLowerCase().includes(search.value.trim().toLowerCase()));
        to.replaceChildren(...keys.map(k=>new Option(k.toUpperCase(),k)));
        go.disabled=to.disabled=!keys.length;
        note.textContent=keys.length+' / '+r.targets.length+tr('개 형식',' formats');
      };
      search.oninput();
      const extra=Object.entries(r.needsEngines||{});
      more.hidden=!extra.length;
      more.lastChild.textContent=extra.map(([k,v])=>k+' ('+v.join(', ')+')').join(' · ');
      note.textContent=to.length?to.length+tr('개 형식 사용 가능',' formats available'):tr('사용 가능한 형식이 없습니다.','No formats available.');
      go.disabled=to.disabled=!to.length;
    }catch{note.textContent=exts.includes('tar.7z')?tr('TAR.7Z 지원 여부를 확인하세요. 허브 서버 업데이트가 필요할 수 있습니다.','Check TAR.7Z support or update the Hub server.'):tr('지원 형식을 찾을 수 없습니다.','Cannot find supported formats.')}
  }
  pick.remove();
  to.onchange=()=>{clear();note.textContent=''};
  go.onclick=async()=>{
    clear();
    search.disabled=pick.disabled=to.disabled=go.disabled=true;
    try{
      const {blob,ext}=await convertAll(host,files,exts,to.value,note,mount);
      if(!host.isConnected)return;
      link.href=URL.createObjectURL(blob);
      link.download=files.length>1?'converted.zip':files[0].name.replace(/\.[^.]+$/,'')+'-converted.'+ext;
      link.hidden=false;
      note.textContent=tr('변환 완료 · ','Conversion complete · ')+ext.toUpperCase();
      port?.postMessage({blob,ext});
    }catch(e){note.textContent=/^(?:Filee|다른 변환)/.test(e.message)?e.message:tr('변환 실패 · 파일을 확인하세요.','Conversion failed. Check the file.')}
    finally{search.disabled=pick.disabled=to.disabled=go.disabled=false}
  };
  load();
  return clear;
}

async function convertAll(host,files,exts,to,note,mount){
  const results=[];
  let size=0;
  for(const [i,src] of files.entries()){
    if(!host.isConnected)throw Error();
    note.textContent=tr('허브 PC에서 변환 중 ','Converting on Hub PC ')+(i+1)+' / '+files.length;
    const q=new URLSearchParams({op:'run',ext:exts[i],to});
    const r=await actionFetch('/api/converter-kit?'+q,{method:'POST',headers:{'x-token':TOKEN,'x-hub-convert':'1'},body:src,redirect:'error'});
    if(!r.ok)throw Error((await r.json()).error);
    const blob=await r.blob(),ext=r.headers.get('x-output-format');
    if(!blob.size||!/^\w{1,20}$/.test(ext))throw Error();
    if(files.length===1)return {blob,ext};
    if((size+=blob.size)>134217728)throw Error('Filee · '+tr('결과 합계 128MB 초과','Results exceed 128MB'));
    results.push(new File([blob],src.name.replace(/\.[^.]+$/,'')+'.'+ext));
  }
  const stage=document.createElement('div');
  stage.hidden=true;
  host.append(stage);
  const {port1,port2}=new MessageChannel();
  try{
    const result=new Promise((ok,no)=>{
      port1.onmessage=e=>e.data instanceof Blob?ok(e.data):no(Error());
      AbortSignal.timeout(30000).onabort=()=>no(Error());
    });
    await mount(stage,results,port2,'bundle');
    return {blob:await result,ext:'zip'};
  }finally{port1.close();stage.remove()}
}
