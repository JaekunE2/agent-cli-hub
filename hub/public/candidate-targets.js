'use strict';

function candidateAccount(label,agent,options,accounts) {
  const select=$('select',label);
  const change=(saved)=>{
    const cli=options.find(o=>o.id===agent.value)?.cli;
    const available=accounts[cli]||[];
    const selected=saved || (cli===select.dataset.cli && select.value) || 'default';
    select.dataset.cli=cli || '';
    select.replaceChildren(new Option('기본 계정','default'));
    for(const a of available)select.add(new Option(a.label,a.id));
    select.value=selected;
    label.hidden=!available.length && selected==='default';
    select.disabled=label.hidden;
    if(!select.value)select.add(new Option('계정을 다시 선택하세요.','',true,true));
  };
  agent.addEventListener('change',()=>change());
  change();
  return change;
}

function candidateTargets(form,options,accounts) {
  const panel=document.createElement('details');
  panel.innerHTML='<summary>후보별 계정과 추가 지시</summary>';
  form.elements.third.closest('label').after(panel);
  const read=['first','second','third'].map((key,i)=>{
    const agent=form.elements[key];
    const block=document.createElement('fieldset');
    block.innerHTML=`<legend></legend>
      <label>계정<select required></select></label>
      <label>추가 지시<input maxlength="500" placeholder="예: 모바일에서는 한 열로 배치"></label>`;
    panel.append(block);
    const label=$('label',block);
    candidateAccount(label,agent,options,accounts);
    const update=()=>{
      block.hidden=!agent.value;
      $('legend',block).textContent=(i+1)+'. '+(agent.selectedOptions[0]?.text || '');
    };
    agent.addEventListener('change',update);
    update();
    return ()=>agent.value?{account:$('select',block).value,direction:$('input',block).value.trim()}:null;
  });
  form.addEventListener('change',()=>{
    const values=['first','second','third'].map(k=>form.elements[k].value).filter(Boolean);
    if(values.length>new Set(values).size)panel.open=true;
  });
  return ()=>read.map(fn=>fn()).filter(Boolean);
}
