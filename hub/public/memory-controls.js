'use strict';
function memoryLocation(view,cwd,refresh){
  const host=$('[data-vault]',view);
  host.innerHTML=`<details><summary>${cwd?'이 프로젝트':'기본'} 저장소 관리</summary>
    <p data-root style="overflow-wrap:anywhere"></p>
    <label><input type="checkbox" data-transfer checked> 기록과 설정 이전 (원본 보관)</label>
    <p class="muted">선택한 폴더의 Project Memory를 사용합니다. 연결을 해제해도 파일은 유지됩니다.</p>
    <div class="row" style="flex-wrap:wrap">
      <button data-change>경로 변경</button><button data-reset>기본 경로 복귀</button>
      <button data-disconnect>연결 해제</button>
    </div><small aria-live="polite"></small></details>`;
  const msg=$('small',host);
  const request=body=>api('/api/project-memory',{method:'POST',requireOk:true,body:{cwd,...body}});
  if(cwd&&!remoteHubReads&&typeof memorySearch==='function'){
    if(state.callDigest&&typeof memoryTranscripts==='function')view.transcripts=memoryTranscripts(view,cwd,request);
    memorySearch(view,body=>request({projectId:view.transcripts?.projectId,...body}));
    const save=$('[data-save]',view);
    if(save){
      const share=document.createElement('button');
      share.type='button';
      share.textContent='공용 위키로 복사…';
      share.dataset.memoryShare='';
      share.onclick=()=>{
        const input=$('textarea',view),text=input.value.trim();
        if(!text){input.focus();return toast('공유할 내용을 먼저 입력하세요.')}
        openSharedLibrary({draft:{text,title:''},editDraft:true});
      };
      save.parentElement.style.flexWrap='wrap';
      save.after(share);
    }
  }
  let current;
  async function load(){
    current=await request({action:'location'});
    $('[data-root]',host).textContent=current.root||'연결 해제됨';
    $('[data-disconnect]',host).hidden=!current.root;
    $('[data-reset]',host).hidden=!current.custom;
  }
  async function change(parent,reset=false){
    if(!current)return;
    const transfer=!!(current.root&&parent!==null&&$('[data-transfer]',host).checked);
    const target=reset?current.base:parent;
    if(!await confirmHubMessage((target?(transfer?'기록을 복사하고 검증 후 전환할까요?':'기록을 복사하지 않고 전환할까요?'):'저장소 연결을 해제할까요?')+'\n'+(target||current.root)))return;
    msg.textContent='처리 중…';
    try{
      const result=await request({action:'relocate',expected:current.root,parent,reset,transfer});
      await load();
      await refresh();
      msg.textContent=transfer?'이전 완료 · 기록 '+result.count+'개':'변경 완료';
    }catch(e){msg.textContent=e.message}
  }
  $('[data-change]',host).onclick=()=>openFolderPickerDialog('',p=>change(p));
  $('[data-reset]',host).onclick=()=>change(undefined,true);
  $('[data-disconnect]',host).onclick=()=>change(null);
  load().catch(()=>msg.textContent='저장소 관리 기능을 불러오지 못했습니다.');
}
