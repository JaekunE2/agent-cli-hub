'use strict';

function refinementIntent(text) {
  if(!text || text.length>2000 || /^\s*[/@]/.test(text) || !/기준|가져|적용|조합|합쳐|섞어/.test(text))return;
  const ids=[...text.matchAll(/(?:^|[^\d])(\d{1,2})\s*번/g)].map(m=>Number(m[1]));
  if(ids.length===2 && ids[0] && ids[1] && ids[0]!==ids[1])return ids;
}

function mountCandidateRefine(host,run,options,draft,submit,accounts) {
  if(run.applied)return;
  const rows=run.candidates;
  const passed=rows.filter(c=>c.state==='done' && c.check==='pass' && (!run.screen || c.screen?.passed));
  if(passed.length<2 || !options.length)return;
  const details=document.createElement('details');
  details.innerHTML=`<summary>원하는 부분만 조합</summary>
    <form class="schedule-form" data-refine>
      <label>기준 후보<select name="base" required></select></label>
      <label>참고 후보<select name="other" required></select></label>
      <label>조합할 부분<textarea name="instruction" maxlength="2000" rows="2" required placeholder="참고 후보의 입력창만 가져와"></textarea></label>
      <label>담당 에이전트<select name="agent" required></select></label>
      <label data-refine-account>계정<select name="account" required></select></label>
      <small>선택한 에이전트가 두 후보의 코드를 참고해 새 후보를 만듭니다. 검증 후 직접 적용하세요.</small>
      <button class="primary btn-sm">조합하고 검증</button>
    </form>`;
  const form=$('form',details);
  const {base,other,agent,instruction}=form.elements;
  const option=row=>new Option((rows.indexOf(row)+1)+'. '+row.label,row.id);
  for(const row of passed) base.add(option(row));
  for(const row of options)agent.add(new Option(row.label,row.id));
  const setAccount=candidateAccount($('[data-refine-account]',form),agent,options,accounts);
  const intent=refinementIntent(draft);
  if(intent){
    details.open=true;
    instruction.value=draft;
    base.value=rows[intent[0]-1]?.id || '';
  }
  base.onchange=()=>{
    other.replaceChildren(...passed.filter(r=>r.id!==base.value).map(option));
    const chosen=passed.find(c=>c.id===base.value);
    const id=chosen?.agentId;
    agent.value=options.some(o=>o.id===id)?id:'';
    setAccount(chosen?.accountId || 'default');
  };
  base.onchange();
  if(intent)other.value=rows[intent[1]-1]?.id || '';
  form.onsubmit=async e=>{
    e.preventDefault();
    const button=$('button',form);
    button.disabled=true;
    try {await submit({action:'refine',id:run.id,last:rows.at(-1).id,...Object.fromEntries(new FormData(form))});}
    finally {button.disabled=false;}
  };
  host.prepend(details);
}
