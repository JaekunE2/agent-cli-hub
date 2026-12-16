export function addSearch(find){
  const bar=document.querySelector('#bar');
  const toggle=document.createElement('button');
  toggle.textContent='찾기';
  toggle.style.marginLeft='0';
  const form=document.createElement('div');
  form.style.cssText='padding:8px;flex-wrap:wrap;gap:6px;align-items:center;display:none';
  form.innerHTML='<input type="search" aria-label="검색어" placeholder="검색어" style="min-width:0;flex:1;padding:8px"><button type="button" style="padding:8px">다음 찾기</button><output></output>';
  const field=form.querySelector('input');
  const label=form.querySelector('output');
  let term='',index=0;
  function show(on){
    toggle.setAttribute('aria-expanded',String(on));
    form.style.display=on?'flex':'none';
    if(on){field.focus();field.select()}
    else toggle.focus();
  }
  toggle.onclick=()=>show(form.style.display==='none');
  window.addEventListener('keydown',e=>{
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='f'){e.preventDefault();show(true)}
    if(e.key==='Escape'&&form.style.display!=='none'){e.preventDefault();show(false)}
  });
  const next=form.querySelector('button');
  field.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)next.click()};
  next.onclick=e=>{
    e.preventDefault();
    const q=field.value.toLowerCase();
    if(!q)return;
    if(term!==q)index=0;
    term=q;
    try{
      const count=find(q,index);
      label.textContent=count?((index%count)+1)+' / '+count:'일치 항목 없음';
      index=count?(index+1)%count:0;
    }catch{label.textContent='검색 범위를 확인하세요.'}
  };
  bar.append(toggle);
  bar.after(form);
}

export function findInText(root,q,i){
  const matches=[];
  for(const el of root.querySelectorAll('textarea,input:not([type])')){
    const text=el.value.toLowerCase();
    for(let start=0;start<text.length;){
      const pos=text.indexOf(q,start);
      if(pos<0)break;
      matches.push([el,pos]);
      start=pos+q.length;
    }
  }
  if(matches.length){
    const [el,pos]=matches[i%matches.length];
    el.focus();
    el.setSelectionRange(pos,pos+q.length);
    el.scrollIntoView({block:'nearest'});
  }
  return matches.length;
}
