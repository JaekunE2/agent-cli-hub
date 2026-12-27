'use strict';
window.hubCommitFiles=async function(detail,cwd,hash,merge) {
  const host=document.createElement('div');
  detail.append(host);
  const load=opts=>api('/api/git/commit-files?'+new URLSearchParams({cwd,hash,...opts}),{requireOk:true});
  host.textContent='변경 파일 확인 중…';
  try {
    const {files}=await load({});
    if (!host.isConnected) return;
    host.innerHTML='<strong>'+esc(merge?'첫 부모 기준 변경':'변경 파일')+' · '+files.length+'</strong><div class="pg-commit-files"></div><pre hidden tabindex="0"></pre>';
    const rows=host.querySelector('div'), patch=host.querySelector('pre');
    let selected;
    rows.onclick=async e=>{
      const item=e.target.closest('button');
      if (!item) return;
      const file=files[Number(item.dataset.index)].path;
      selected?.setAttribute('aria-pressed','false');
      selected=item===selected?null:item;
      patch.hidden=!selected;
      if (!selected) return;
      item.setAttribute('aria-pressed','true');
      patch.textContent='불러오는 중…';
      try {
        const result=await load({file});
        if (selected!==item || !patch.isConnected) return;
        patch.textContent=result.patch+(result.truncated?'\n…':'');
        patch.scrollTop=0;
        patch.scrollIntoView({block:'nearest'});
      } catch (err) { if (selected===item) patch.textContent=err.message; }
    };
    function paint(n) {
      rows.innerHTML=files.slice(0,n).map((f,i)=>'<button class="btn-sm ghost" type="button" data-index="'+i+'" aria-pressed="false"><code>'+esc(f.status)+'</code> <span>'+esc(f.path)+'</span>'+hubLineCounts(f)+'</button>').join('');
      if (n<files.length) {
        const more=document.createElement('button');
        more.type='button';
        more.className='btn-sm';
        more.textContent='더 보기';
        more.onclick=e=>{e.stopPropagation();paint(n+80);};
        rows.append(more);
      }
    }
    paint(80);
  } catch(err) { host.textContent=err.message; }
};
