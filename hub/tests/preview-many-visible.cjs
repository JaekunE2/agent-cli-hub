'use strict';
const a=require('node:assert/strict'),wait=require('node:timers/promises').setTimeout;

module.exports=(p,sockets)=>{
  const live=()=>sockets.filter(s=>!s.ws.isClosed());
  async function connected(ids){
    const aligned=()=>live().map(s=>s.id).sort().join()===ids.join();
    for(let n=0;n<100&&!aligned();n++)await wait(30);
    if(!aligned())console.log('expected',ids,'connected',live().map(s=>s.id).sort(),
      'rendered',await p.evaluate(()=>minis.map(m=>m.id).sort()));
    a.deepEqual(live().map(s=>s.id).sort(),ids);
  }
  async function visible(desktop,required='',total=0){
    const viewport=p.viewportSize();
    const snapshot=await p.waitForFunction(({desktop,required,total,viewport})=>{
      if(innerWidth!==viewport.width||innerHeight!==viewport.height)return false;
      const view=document.querySelector('#view').getBoundingClientRect();
      const cards=[...document.querySelectorAll('#termsBody .card[data-term]')];
      const seen=cards.filter(card=>{
        const r=card.getBoundingClientRect();
        return r.top<view.bottom&&r.bottom>view.top&&r.left<view.right&&r.right>view.left;
      }).map(el=>el.dataset.term).sort();
      if(cards.length!==40||!seen.length||required&&!seen.includes(required))return false;
      // The app can still be sizing #view after window.innerHeight changes.
      if(total?seen.length!==total:seen.length===cards.length)return false;
      const active=minis.map(m=>m.id).sort();
      if(active.join()!==seen.join())return false;
      for(const m of minis){
        if(m.ws?.readyState!==1||!!m.term?.element?.isConnected!==desktop)return false;
        const expected='Ready '+m.id+'!';
        if(desktop){
          const b=m.term.buffer.active;
          if(!Array.from({length:b.length},(_,i)=>b.getLine(i)?.translateToString(true)).includes(expected))return false;
        }else if(!m.host.parentElement.querySelector('.mini-output').innerText.includes(expected))return false;
      }
      return {active,seen,renderers:document.querySelectorAll('#termsBody .xterm').length,tracked:themedTerminals.size};
    },{desktop,required,total,viewport});
    const {active,seen,renderers,tracked}=await snapshot.jsonValue();
    a.deepEqual(active,seen);
    a.equal(renderers,desktop?seen.length:0);
    a.equal(tracked,renderers);
    await connected(seen);
    a(live().every(s=>s.text===!desktop));
    return seen;
  }
  async function stopped(){
    a.equal(await p.evaluate(()=>minis.length+themedTerminals.size),0);
    await connected([]);
    a(sockets.length&&sockets.every(s=>s.ws.isClosed()));
  }
  return {visible,stopped};
};
