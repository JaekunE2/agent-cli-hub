'use strict';
function mountCandidateCombine(host,run,submit) {
  const passing=run.candidates.filter(row=>!row.combined && row.check==='pass' && row.state==='done');
  if (passing.length<2 || run.applied) return;
  const details=document.createElement('details');
  details.innerHTML=`<summary>후보끼리 파일 조합</summary>
    <form class="schedule-form">
      <label>기준 후보<select name="base"></select></label>
      <label>파일을 가져올 후보<select name="other"></select></label>
      <fieldset><legend>가져올 변경</legend><div></div></fieldset>
      <small>선택한 파일의 추가·교체·삭제를 새 후보에서 검증합니다.</small>
      <button class="btn-sm" disabled>조합하고 다시 테스트</button>
    </form>`;
  const form=$('form',details), {base,other}=form.elements;
  const button=$('button',form);
  const group=$('fieldset div',form);
  const changed=()=>{
    group.replaceChildren();
    button.disabled=true;
    const row=passing.find(c=>c.id===other.value);
    for(const file of row.files) {
      const label=document.createElement('label');
      label.className='schedule-activate';
      const check=document.createElement('input');
      check.type='checkbox';
      check.name='file';
      check.value=file;
      label.append(check,file);
      group.append(label);
    }
    if(row.fileCount>row.files.length) group.append('처음 '+row.files.length+'개 파일만 표시합니다.');
  };
  for(const row of passing) base.add(new Option(row.label,row.id));
  base.onchange=()=>{
    other.replaceChildren();
    for(const row of passing) if(row.id!==base.value) other.add(new Option(row.label,row.id));
    changed();
  };
  other.onchange=changed;
  group.onchange=()=>button.disabled=!$('input:checked',group);
  form.onsubmit=async e=>{
    e.preventDefault();
    button.disabled=true;
    try {await submit({action:'combine',id:run.id,base:base.value,other:other.value,files:new FormData(form).getAll('file')});}
    finally {button.disabled=false;}
  };
  base.onchange();
  host.prepend(details);
}
