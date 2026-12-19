'use strict';

function candidateScreenForm(form,current,setup,scope) {
  const box=document.createElement('fieldset');
  box.className='schedule-form';
  box.innerHTML=`<label class="schedule-activate"><input name="withScreen" type="checkbox"> PC·모바일 화면 자동 검증</label>
    <div hidden class="schedule-form">
      <label>시작 HTML 파일<input name="entry" value="index.html" maxlength="260"></label>
      <label>클릭할 요소 (선택)<input name="selector" placeholder="button#save" maxlength="300"></label>
      <label>기대 문구<input name="expected" maxlength="200"></label>
      <small>화면만 검사하려면 공통 테스트 파일을 비우세요. 두 화면을 이 PC에 저장합니다.</small>
    </div>`;
  form.querySelector('[type=submit]').before(box);
  const f=form.elements;
  const update=()=>{
    const on=f.withScreen.checked;
    $('div',box).hidden=!on;
    f.path.required=!on;
    f.entry.required=f.expected.required=on;
    for(const field of [f.entry,f.expected,f.selector]) field.disabled=!on;
  };
  if(setup?.ready===false) {
    showPreviewSetup(box,setup);
    f.withScreen.disabled=true;
  } else if(current || !f.path.value) {
    f.withScreen.checked=true;
    for(const field of ['entry','selector','expected']) if(current)f[field].value=current[field];
  }
  const recipe=candidateRecorder(box,scope,current);
  f.withScreen.onchange=update;
  update();
  return ()=>f.withScreen.checked ? {screen:{entry:f.entry.value.trim(),...recipe(),expected:f.expected.value.trim()}} : {};
}

function candidateScreens(host,scope,run) {
  const grid=document.createElement('div');
  grid.className='preview-lab candidate-screens';
  host.prepend(grid);
  grid.dataset.device='desktop';
  const bar=document.createElement('div');
  bar.className='review-controls';
  grid.before(bar);
  for(const [key,title] of [['desktop','PC'],['mobile','모바일']]){
    const button=document.createElement('button');
    button.type='button';
    button.className='btn-sm';
    button.textContent=title;
    button.dataset.screenDevice=key;
    button.setAttribute('aria-pressed',String(key===grid.dataset.device));
    button.onclick=()=>{
      grid.dataset.device=key;
      for(const b of bar.children) b.setAttribute('aria-pressed',String(b===button));
    };
    bar.append(button);
  }
  for (const c of run.candidates) {
    if(!c.screen)continue;
    const group=document.createElement('section');
    group.innerHTML='<h3></h3><div class="views"></div>';
    $('h3',group).textContent=(run.candidates.indexOf(c)+1)+'. '+c.label+' · '+c.screen.devices.map(d=>
      (d.device==='mobile'?'모바일':'PC')+' '+(d.passed?'통과':'실패')).join(' / ');
    const views=$('.views',group);
    views.textContent='불러오는 중…';
    grid.append(group);
    previewRequest({...scope,candidate:c.id,op:'report',id:c.screen.id}).then(data=>{
      views.replaceChildren(...data.results.map(row=>{
        const figure=previewFigure({...row,label:row.device==='mobile'?'모바일':'PC'});
        figure.dataset.screen=row.device;
        return figure;
      }));
    }).catch(e=>{views.textContent=e.message;});
  }
}
