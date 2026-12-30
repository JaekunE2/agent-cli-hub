const tr=(ko,en)=>document.documentElement.lang==='en'?en:ko;
export function openConversion(item,url,refresh,mount){
  const params=new URL(url,location.href).searchParams;
  const session=params.get('session')||'',term=params.get('term')||'';
  const dialog=document.createElement('dialog');
  dialog.className='dlg artifact-dialog';
  dialog.setAttribute('aria-label','F_Converter');
  dialog.innerHTML=`<div class="box" style="width:min(680px,96vw);height:90dvh;padding:12px">
    <div class="dlg-head"><h3 style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">F_Converter</h3><span class="badge ok" data-conv-engine>${tr('내장 도구','Built-in')}</span><button class="ghost btn-sm" data-conv-close>${tr('닫기','Close')}</button></div>
    <div style="flex:1;min-height:0">${tr('준비 중…','Loading…')}</div>
    <div class="dlg-foot"><output class="sp" aria-live="polite"></output>
    <button class="primary btn-sm" data-conv-save disabled>${tr('산출물에 사본 저장','Save a copy to outputs')}</button></div></div>`;
  dialog.querySelector('h3').textContent+=' · '+item.name;
  const close=dialog.querySelector('[data-conv-close]');
  const save=dialog.querySelector('[data-conv-save]');
  const engineBadge=dialog.querySelector('[data-conv-engine]');
  const note=dialog.querySelector('output');
  let result,saving=false,active;
  let base=item.name;
  function bind(kind,files){
    base=files.length===1?files[0].name:'files';
    dialog.querySelector('h3').textContent='F_Converter'+(files.length?' · '+(files.length===1?base:files.length+tr('개',' files')):'');
    if(engineBadge){
      const meta=kind==='jelly'?['badge dormant','Open Jellykit']:kind==='filee'?['badge c','Filee CLI']:['badge ok',tr('✓ 내장 도구','✓ Built-in')];
      engineBadge.className=meta[0];
      engineBadge.textContent=meta[1];
    }
    active?.close();
    const {port1,port2}=new MessageChannel();
    active=port1;
    result=null;
    save.disabled=true;
    note.textContent=kind==='jelly'?tr('외부 편집기 결과는 다운로드를 이용해 주세요.','Use download for external editor output.'):'';
    dialog.firstChild.style.width=kind==='jelly'?'96vw':'min(680px,96vw)';
    save.hidden=kind==='jelly'||!(session||term);
    port1.onmessage=({data})=>{
      if(active!==port1)return;
      result=null;
      save.disabled=true;
      if(saving||save.hidden)return;
      note.textContent='';
      if(!data)return;
      const {blob,ext}=data;
      const types=new Map([['pdf','application/pdf'],['zip','application/zip'],['jpg','image/jpeg'],['png','image/png'],['webp','image/webp'],['txt','text/plain'],['md','text/markdown'],['csv','text/csv'],['json','application/json']]);
      if(!(blob instanceof Blob)||!blob.size||(kind==='filee'?!/^\w{1,20}$/.test(ext):types.get(ext)!==blob.type))return;
      if(blob.size>20971520){note.textContent=tr('20MB 초과 · 다운로드를 이용하세요.','Over 20MB · use download instead.');return}
      result={blob,ext};
      save.disabled=false;
    };
    return port2;
  }
  save.onclick=async()=>{
    if(!result||saving)return;
    saving=save.disabled=close.disabled=true;
    const content=dialog.querySelector('.dlg-head').nextElementSibling;
    content.inert=true;
    const {blob,ext}=result;
    const name=base.split(/[\\/]/).pop().replace(/\.[^.]+$/,'').slice(0,90);
    note.textContent=tr('저장 중…','Saving…');
    try{
      const path=await uploadChatFile(new File([blob],name+'-변환-'+Date.now()+'.'+ext));
      if(!path)throw Error();
      await api('/api/artifacts/add',{method:'POST',body:{session,term,path},requireOk:true});
      note.textContent=tr('산출물에 사본을 저장했습니다.','Copy saved to outputs.');
      result=null;
      refresh?.();
    }catch(err){
      note.textContent=err?.message||tr('저장 실패 · 다운로드로 보관하세요.','Save failed. Use download instead.');
      save.disabled=false;
    }finally{content.inert=saving=close.disabled=false}
  };
  close.onclick=()=>dialog.close();
  dialog.oncancel=e=>{if(saving)e.preventDefault()};
  dialog.onclose=()=>{active?.close();dialog.remove()};
  document.body.append(dialog);
  dialog.showModal();
  mount(dialog.querySelector('.dlg-head').nextElementSibling,{name:item.name,url},bind);
}
