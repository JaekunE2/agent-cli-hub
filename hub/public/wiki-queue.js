'use strict';
async function wikiEnqueue(session,docs,agent,check){
  const sources=[];
  for(const [i,{title,text}] of docs.entries()){
    check();
    session.status('원문 확인 '+(i+1)+' / '+docs.length);
    const name=title.trim().normalize('NFC'),id='raw/'+name+'.md';
    const existing=session.pages.find(p=>p.id===id);
    const normalized=text.replace(/\r\n/g,'\n').replace(/^\uFEFF/,'');
    if(existing&&existing.text!==normalized)throw Error('이미 다른 원문이 있습니다. '+name);
    if(!existing)await session.call('save',{title:name,category:'raw',text});
    sources.push({id,normalized});
  }
  const state=await session.call('list');
  const refs=sources.map(({id,normalized})=>{
    const p=state.pages.find(p=>p.id===id);
    if(!p?.sourceHash||p.text!==normalized)throw Error('원문 변경 · 다시 확인하세요.');
    return {id,hash:p.sourceHash};
  });
  await session.call('jobs',{mode:'enqueue',agent,sources:refs});
  return refs[0].id;
}
function wikiQueue(host,call,jobs,reload){
  const box=document.createElement('details'),label=document.createElement('summary');
  const list=document.createElement('div');
  box.append(label,list);host.append(box);
  let timer,signature;
  async function update(extra){
    clearTimeout(timer);
    if(!box.isConnected)return;
    if(document.hidden&&!extra){timer=setTimeout(()=>update(),5000);return}
    try{render((await call('jobs',extra)).jobs)}
    catch(e){
      label.textContent=e.message;
      signature=null;
      if(!extra&&box.dataset.live)timer=setTimeout(()=>update(),10000);
    }
  }
  function render(rows){
    const pending=rows.filter(r=>['queued','running'].includes(r.state));
    if(pending.length)timer=setTimeout(()=>update(),2500);
    const next=JSON.stringify(rows);
    if(next===signature)return;
    signature=next;
    label.textContent='학습 대기열 · 진행 '+pending.length+' · 실패 '+rows.filter(r=>r.state==='failed').length;
    list.replaceChildren();
    for(const r of [...pending,...rows.filter(r=>!pending.includes(r)).reverse()]){
      const line=document.createElement('p');
      line.textContent=r.id.slice(4,-3)+' · '+r.agent+' · '+r.status+' ';
      if(r.state!=='done'){
        const b=document.createElement('button'),active=pending.includes(r);
        b.className='btn-sm';b.textContent=active?'중단':'재시도';
        b.disabled=active&&r.cancelled;
        b.onclick=()=>{b.disabled=true;update({mode:active?'cancel':'retry',key:r.key})};
        line.append(b);
      }
      list.append(line);
    }
    if(pending.length)box.dataset.live='1';
    else if(box.isConnected&&box.dataset.live){
      delete box.dataset.live;
      label.textContent+=' · 새로고침으로 반영';
      reload(undefined,'jobs');
    }
  }
  render(jobs);
}
