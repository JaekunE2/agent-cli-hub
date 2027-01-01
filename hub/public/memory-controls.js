'use strict';
function bindWikiLearning(policy,wiki,request,run,refresh,status){
  const picker=$('select',policy), en=document.documentElement.lang==='en';
  const {binding,defaultAgent,defaultIncludeRequests}=wiki;
  const hasPolicy=typeof wiki.inherit==='boolean';
  const scope=both=>both?(en?'Request + reply':'요청과 답변'):(en?'Reply only':'답변만');
  if(hasPolicy){
    const option=picker.querySelector('[value=inherit]')||new Option('','inherit');
    const label=defaultAgent?defaultAgent+' · '+scope(defaultIncludeRequests):(en?'Off':'꺼짐');
    option.textContent=(en?'Global':'전역 설정 따르기')+' · '+label;
    if(!option.parentNode)picker.prepend(option);
  }else picker.querySelector('[value=""]').textContent='프로젝트 설정 해제';
  const current=wiki.effectiveAgent??wiki.agent;
  picker.value=wiki.inherit?'inherit':current?(wiki.includeRequest?'turn-':'')+current:'';
  policy.hidden=false;
  picker.onchange=()=>run(async()=>{
    const agent=picker.value.replace(/^turn-/,'');
    const inherit=agent==='inherit', target=inherit?defaultAgent:agent;
    const includeRequest=inherit?defaultIncludeRequests:picker.value.startsWith('turn-');
    try{
      if(agent){
        const question=target?(en
          ? 'Share new summaries with all Hub users and send them to '+target+'? '+scope(includeRequest)+'.'
          : '자동 기억을 켠 세션의 새 요약을 모든 허브 사용자와 공유하고 '+target+'에 보낼까요? ('+scope(includeRequest)+')')
          :(en?'Follow future changes to the global sharing setting?':'앞으로 전역 설정이 바뀌면 이 프로젝트도 함께 공유할까요?');
        if(!await confirmHubMessage(question)){status.textContent='변경을 취소했습니다.';return}
      }
      const result=await request('wiki-learning',{binding,agent,includeRequest,defaultAgent,defaultIncludeRequests});
      status.textContent=(result.effectiveAgent??result.agent)?'자동 학습 설정을 저장했습니다.':'자동 학습을 껐습니다. 이미 등록된 작업은 대기열에서 중단할 수 있습니다.';
    }finally{await refresh()}
  });
}

function bindMemorySkills(view,request,enabled){
  const button=$('[data-skill-learning]',view);
  button.hidden=enabled!==true||remoteHubReads||typeof openMemorySkills!=='function';
  button.onclick=()=>openMemorySkills(request,async drawer=>{
    if(($('textarea',view).value||$('[data-next]',view).value)&&
      !await confirmHubMessage('입력한 기록과 다음 작업을 버리고 Vault로 이동할까요?'))return;
    drawer.close();
    view.close();
    select({kind:'vault',tab:'skills'});
  });
}

function renderMemorySkills(view,{items,projectEnabled,vaultReady}){
  const mode=$('[data-skill-mode]',view);
  mode.options[1].disabled=!projectEnabled;
  mode.options[2].disabled=!projectEnabled||!vaultReady;
  $('[data-hint]',view).textContent=!projectEnabled?'학습을 시작하려면 프로젝트 자동 기억을 켜세요.':
    !vaultReady?'스킬 등록을 위해 Vault 연결을 확인하세요.':'';
  const source={session:'세션',browser:'브라우저 검증',project:'프로젝트'};
  const state={draft:'검토 대기',active:'등록됨',blocked:'등록 보류',disabled:'비활성'};
  $('ul',view).innerHTML=items.map(r=>{
    const id=esc(r.id),title=esc(r.title);
    const cli={codex:'Codex',claude:'Claude',agy:'AGY'}[r.agent]||r.agent;
    const button=(op,label,disabled=false)=>`<button type="button" data-id="${id}" data-skill-${op}="${id}"
      value="${op}" aria-label="${label} · ${title}" style="min-height:var(--sp-10)" ${disabled?'disabled':''}>${label}</button>`;
    const pending=r.status==='draft'||r.status==='blocked';
    const unit=document.documentElement.lang==='en'?(r.steps===1?' step':' steps'):'단계';
    return `<li class="drw-sec" style="border-top:1px solid var(--line);padding-block:var(--sp-3)">
      <div class="row" style="align-items:baseline;flex-wrap:wrap">
        <strong style="min-width:0;flex:1 1 11em">${title}</strong>
        <time class="ums" style="white-space:nowrap">${new Date(r.createdAt).toLocaleDateString(document.documentElement.lang)}</time>
      </div>
      <span class="ums">${state[r.status]} · ${esc(cli)} · ${source[r.source]} · ${esc(r.steps)}${unit}</span>
      ${r.reason?'<small>'+esc(r.reason)+'</small>':''}
      <div class="row" style="flex-wrap:wrap">${button('preview','미리보기')}
      ${pending?button('install','등록',!vaultReady)+button('dismiss','삭제'):''}</div></li>`;
  }).join('')||'<li class="ums">아직 학습한 스킬이 없습니다.</li>';
}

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
