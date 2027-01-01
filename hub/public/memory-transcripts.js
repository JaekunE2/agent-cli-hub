'use strict';
function memoryTranscripts(view,cwd,request){
  const session=$('[data-session]',view),mode=$('[data-mode]',view);
  const current=state.projects.find(p=>p.id===state.sel?.id&&p.cwd===cwd&&!p.archivedAt);
  const box=document.createElement('details');
  box.dataset.transcripts='';
  box.innerHTML='<summary>기존 녹취 연결</summary><div class="ops-stack">'+
    '<small>선택한 세션에 연결한 녹취만 이 프로젝트 통합 검색에 포함됩니다. 녹음이나 자동 회상은 하지 않습니다.</small>'+
    '<label>녹취 날짜 <input type="date" data-transcript-date></label>'+
    '<label>기존 녹취 파일명 (.txt)<input data-transcript-name autocomplete="off" spellcheck="false" maxlength="230" style="width:100%;min-width:0"></label>'+
    '<button class="btn-sm" data-transcript-add disabled>녹취 연결</button>'+
    '<small aria-live="polite"></small><div data-links></div></div>';
  session.closest('.row').after(box);
  const add=$('[data-transcript-add]',box),name=$('[data-transcript-name]',box);
  const list=$('[data-links]',box),msg=$('[aria-live]',box);
  const call=(op,data)=>request({action:'transcript-link',op,projectId:current?.id,sessionId:session.value,...data});
  let projectId,generation=0;
  async function load(){
    const seq=++generation;
    projectId=undefined;
    add.disabled=true;
    list.replaceChildren();
    msg.textContent='';
    if(!box.open)return;
    if(!session.value){msg.textContent='먼저 세션을 선택하세요.';return}
    try{
      msg.textContent='확인 중…';
      const data=await call('list');
      if(seq!==generation)return;
      if(!data.available){msg.textContent='녹취 파일과 프로젝트·세션 권한을 확인하세요.';return}
      projectId=data.projectId;
      add.disabled=false;
      msg.textContent=data.partial?'일부 자료만 확인':data.links.length?'':'연결된 녹취가 없습니다.';
      for(const row of data.links){
        const btn=document.createElement('button');
        btn.className='btn-sm';
        btn.dataset.transcriptRemove='';
        btn.textContent=[row.date,row.id.slice(0,8),'연결 해제'].join(' · ');
        btn.onclick=()=>remove(row.id,session.value,projectId);
        list.append(btn);
      }
    }catch(e){if(seq===generation)msg.textContent=e.message}
  }
  async function remove(id,sessionId,projectId,clear){
    if(!await confirmHubMessage('이 녹취의 검색 연결을 해제할까요? 원본 파일은 유지됩니다.'))return;
    try{await call('remove',{id,sessionId,projectId})}
    catch(e){toast(e.message)}
    await (clear||load)();
  }
  add.onclick=async()=>{
    if(!session.value||!projectId)return load();
    const date=$('[data-transcript-date]',box).value;
    if(!date||!name.value.endsWith('.txt')){msg.textContent='날짜와 .txt 파일명을 입력하세요.';return}
    const seq=generation;
    if(!await confirmHubMessage('해당 녹취를 이 프로젝트의 로컬 검색에 연결할까요? 외부 전송이나 자동 공유는 하지 않습니다.')||seq!==generation)return;
    add.disabled=true;
    try{
      await call('add',{date,name:name.value,consent:true,projectId});
      name.value='';
      await load();
    }catch(e){if(seq===generation){msg.textContent=e.message;add.disabled=false}}
  };
  box.ontoggle=load;
  session.addEventListener('change',()=>{name.value='';load()});
  mode.addEventListener('change',load);
  return {call,load,remove,projectId:current?.id};
}
