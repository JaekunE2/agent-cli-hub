'use strict';

function candidateRecorder(box,scope,current) {
  const form=box.form;
  const {entry,selector,expected}=form.elements;
  const panel=document.createElement('div');
  panel.innerHTML=`<div class="review-controls">
    <button type="button" data-record-steps class="btn-sm">화면에서 동작 기록</button>
    <button type="button" data-clear-steps class="ghost btn-sm">기록 제외</button>
    </div><ol class="ums" aria-live="polite"></ol>`;
  selector.closest('label').after(panel);
  const start=$('[data-record-steps]',panel), clear=$('[data-clear-steps]',panel);
  const list=$('ol',panel);
  let actions;
  function show(steps) {
    actions=steps;
    clear.hidden=!steps;
    entry.readOnly=!!steps;
    selector.closest('label').hidden=!!steps;
    list.hidden=!steps;
    list.replaceChildren(...(steps||[]).map(({type,selector})=>{
      const row=document.createElement('li');
      row.textContent=(type==='click'?'클릭':'테스트 값 입력')+' · '+selector;
      return row;
    }));
  }
  clear.onclick=()=>{show();start.focus();};
  start.onclick=()=>{
    if(!entry.reportValidity())return;
    openPreviewLab(scope,[],{entry:entry.value.trim(),expected:expected.value},record=>{
      entry.value=record.entry;
      selector.value='';
      expected.value=record.expected;
      show(record.actions);
    });
  };
  show(current?.actions);
  return ()=>actions ? {actions} : {selector:selector.value.trim()};
}

function previewStepButton(host,save,screen,send) {
  const check=$('[data-check]',host);
  const add=document.createElement('button');
  add.type='button';
  add.className='btn-sm';
  add.textContent=save?'이 동작으로 후보 검증':'기록한 동작 재생';
  add.onclick=()=>{
    if(!check.reportValidity())return;
    const value=$('input',check).value;
    if(save)send('recipe',{value});
    else send('check',{value,replay:screen.actions});
  };
  check.append(add);
}
