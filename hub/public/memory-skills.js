'use strict';
function openMemorySkills(request,vault){
  const scope='이 프로젝트에서 새로 마친 작업과 두 화면 크기에서 모두 통과한 Hub 브라우저 검증이 대상입니다. 식별 정보를 뺀 절차만 이 PC에 저장합니다.';
  const impact='등록하면 Vault와 해당 CLI(Codex, Claude, AGY)의 기존 홈에 저장되어 다른 프로젝트에서도 사용할 수 있습니다. 권한을 바꾸거나 명령을 실행하지 않습니다.';
  const d=openDrawer({title:'스킬 자동 학습',width:540,focus:true,bodyHTML:`
    <fieldset disabled class="drw-sec" style="padding:0;margin:0;border:0;min-width:0;overflow-wrap:anywhere">
      <label>학습 방식
        <select data-skill-mode style="width:100%;min-height:var(--sp-10)">
          <option value="off">꺼짐</option><option value="draft">검토 후 등록</option><option value="auto">자동 등록</option>
        </select>
      </label>
      <small data-hint></small>
      <div class="ums">${scope} 세션별 자동 기억 설정이 우선합니다.</div>
      <div class="ums">${impact}</div>
      <ul role="list" style="padding:0;margin:var(--sp-2) 0;font-variant-numeric:tabular-nums"></ul>
    </fieldset>`,footerHTML:`
    <small role="status" data-skill-status style="flex:1 1 10em"></small>
    <button data-skill-refresh>새로고침</button><button data-skill-vault>Vault에서 관리</button>`});
  const q=s=>$(s,d),mode=q('select'),box=q('fieldset'),status=q('[data-skill-status]');
  const refresh=q('[data-skill-refresh]'),manage=q('[data-skill-vault]');
  let data;
  async function run(op,el){
    if(refresh.disabled)return;
    const id=el.dataset.id,choice=mode.value,list=q('ul');
    const index=[...list.children].indexOf(el.closest('li'));
    refresh.disabled=manage.disabled=box.disabled=true;
    status.textContent='처리 중…';
    try{
      const item=id&&data.items.find(r=>r.id===id);
      const write=op&&op!=='preview';
      if(write&&(item||choice!=='off')){
        const action=op==='set'?mode.selectedOptions[0].textContent:el.textContent;
        const detail=op==='dismiss'?'이 후보를 삭제할까요?':scope+' '+impact;
        if(!await confirmHubAction({title:item?.title||'스킬 자동 학습',action,detail})){
          status.textContent='변경을 취소했습니다.';
          return;
        }
      }
      const result=await request('auto-skills',op?{op,id,revision:data.revision,
        mode:op==='set'?choice:undefined,confirmed:write||undefined}:{});
      if(!d.isConnected)return;
      status.textContent=write?'저장했습니다.':'';
      if(item&&op==='preview'){
        if(!result.content)throw Error();
        await confirmHubAction({title:item.title,detail:result.content,action:'닫기',infoOnly:true});
        return;
      }
      if(!Array.isArray(result.items)||typeof result.revision!=='string')throw Error();
      renderMemorySkills(d,result);
      data=result;
    }catch{status.textContent='스킬 정보를 확인하지 못했습니다. 새로고침 후 다시 시도하세요.'}
    finally{
      refresh.disabled=manage.disabled=false;
      box.disabled=!data;
      if(data)mode.value=data.mode;
      const next=el.isConnected?el:list.children[Math.min(index,list.childElementCount-1)]?.querySelector('button');
      if(d.isConnected)(data?next||mode:refresh).focus();
    }
  }
  mode.onchange=()=>run('set',mode);
  q('ul').onclick=e=>{const b=e.target.closest('button');if(b)run(b.value,b)};
  manage.onclick=()=>vault(d);
  refresh.onclick=()=>run('',refresh);
  run('',mode);
}
