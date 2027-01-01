'use strict';
function memoryDay(request){
  const d=openDrawer({title:'일일 기억 요약',width:560,focus:true,bodyHTML:`
    <div class="ops-stack" style="overflow-wrap:anywhere">
      <label><input type="checkbox"> 이 프로젝트의 일일 요약 사용</label>
      <div class="row" style="flex-wrap:wrap">
        <input type="date" aria-label="요약 날짜">
        <button class="btn-sm" data-create>요약 만들기</button>
        <button class="btn-sm" data-cancel hidden>요약 취소</button>
      </div>
      <small>선택한 날짜의 결정·실패·해결을 정리합니다. 취소해도 원본 기억은 유지됩니다.</small>
      <p role="status"></p><div data-list></div>
    </div>`});
  const date=$('[type=date]',d),toggle=$('[type=checkbox]',d);
  const now=new Date();
  date.value=new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,10);
  const save=$('[data-create]',d),cancel=$('[data-cancel]',d),msg=$('[role=status]',d),list=$('[data-list]',d);
  const run=async op=>{
    list.replaceChildren();
    if(!date.value){msg.textContent='요약 날짜를 선택하세요.';return}
    msg.textContent='확인 중…';
    const fields=[date,toggle,save,cancel];
    fields.forEach(el=>el.disabled=true);
    try{
      const data=await request({action:'daily',date:date.value,op});
      toggle.checked=data.enabled;
      save.hidden=!data.enabled;
      cancel.hidden=!data.saved;
      msg.textContent=op==='cancel'?'요약 취소됨':!data.enabled?'비활성':data.duplicate?'기존 요약과 같습니다':data.items.length?'요약 '+data.items.length+'건':'저장된 요약이 없습니다.';
      for(const row of data.items){
        const p=document.createElement('p'),button=document.createElement('button');
        p.textContent=[row.category,new Date(row.at).toLocaleTimeString(),row.text].join(' · ')+' ';
        button.className='btn-sm';
        button.textContent='출처 확인';
        button.onclick=async()=>{
          button.disabled=true;
          try{
            const fresh=await request({action:'daily',op:'view',date:date.value});
            if(!button.isConnected)return;
            const item=fresh.items.find(i=>i.id===row.id);
            if(!item){list.replaceChildren();msg.textContent='자료가 변경되었거나 접근할 수 없습니다.';return}
            const source=openDrawer({title:'출처 · 프로젝트 기억',width:500,focus:true,
              bodyHTML:'<div style="overflow-wrap:anywhere"><p></p><small></small></div>'});
            $('p',source).textContent=item.text;
            $('small',source).textContent=item.id;
          }catch(e){msg.textContent=e.message}
          finally{button.disabled=false}
        };
        p.append(button);
        list.append(p);
      }
    }catch(e){msg.textContent=e.message;if(['enable','disable'].includes(op))toggle.checked=!toggle.checked}
    finally{fields.forEach(el=>el.disabled=false)}
  };
  toggle.onchange=()=>run(toggle.checked?'enable':'disable');
  date.onchange=()=>run('view');
  save.onclick=()=>run('create');
  cancel.onclick=()=>run('cancel');
  run('view');
}
