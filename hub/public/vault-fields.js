'use strict';
function vaultMcpFields(form,server){
  const add=(group,key,value='')=>{
    const args=group==='args', known=key!==undefined;
    const row=document.createElement('div');
    row.className='v-pair';
    const label=args?'인자':group==='env'?'환경 변수':'HTTP 헤더';
    const nameLabel=label+' 이름', actionLabel=label+' 처리',valueLabel=label+' 값',placeholder='새 값';
    row.innerHTML=args?'<textarea rows="1" aria-label="인자 값" spellcheck="false"></textarea>':
      `<input aria-label="${nameLabel}" placeholder="KEY" ${known?'readonly':''}>
       ${known?`<select aria-label="${actionLabel}"><option value="keep">유지</option><option value="change">변경</option><option value="remove">제거</option></select>`:''}
       <input type="password" aria-label="${valueLabel}" placeholder="${placeholder}" autocomplete="new-password" ${known?'hidden':''}>`;
    const first=row.firstElementChild;
    first.value=args?value:key||'';
    if(args){
      const original=first.value;
      row.read=()=>first.value===original?value:first.value;
    }
    if(!known){
      row.insertAdjacentHTML('beforeend',`<button type="button" aria-label="${label} 제거" class="ghost btn-sm">제거</button>`);
      row.lastElementChild.onclick=()=>row.remove();
    }else{
      const select=row.querySelector('select');
      select.onchange=()=>row.lastElementChild.hidden=select.value!=='change';
    }
    form.querySelector(`[data-v-fields="${group}"]`).append(row);
    return first;
  };
  for(const arg of server?.args||[])add('args',undefined,arg);
  for(const k of ['env','headers'])for(const key of Object.keys(server?.[k]||{}))add(k,key);
  for(const b of form.querySelectorAll('[data-v-add]'))b.onclick=()=>add(b.dataset.vAdd).focus();
  const rows=k=>Array.from(form.querySelector(`[data-v-fields="${k}"]`).children);
  return http=>{
    const k=http?'headers':'env', pairs=Object.create(null), keep=[], seen=new Set();
    for(const row of rows(k)){
      const key=row.firstElementChild.value.trim();
      const action=row.querySelector('select')?.value;
      if(action==='remove')continue;
      if(!key || /[=\r\n]/.test(key) || seen.has(key)){
        row.firstElementChild.focus();
        throw Error('변수 이름과 중복을 확인하세요.');
      }
      seen.add(key);
      if(action==='keep')keep.push(key);
      else pairs[key]=row.querySelector('[type=password]').value;
    }
    return http?{headers:pairs,keepHeaders:keep}:{args:rows('args').map(r=>r.read()),env:pairs,keepEnv:keep};
  };
}
