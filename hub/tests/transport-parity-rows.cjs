'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({p,width,id,codex,msg})=>{
  const sid=id(width),file=codex(width);
  let first,bad=false,delta=false,recovered=false,corrupt=false;
  await p.route('**/api/transcript?*',async r=>{
    first ||= Date.now();
    const reply=await r.fetch();
    const json=await reply.json(),q=new URL(r.request().url()).searchParams;
    if(json.messages?.[0]===0)delta=true;
    if(!json.rowBase&&!q.has('rows')&&corrupt)recovered=true;
    if(bad&&json.rowBase){
      bad=false;corrupt=true;
      json.rowBase='expired';
      json.messages=[99];
    }
    if(!q.has('ifTag'))await new Promise(resolve=>setTimeout(resolve,320));
    await r.fulfill({response:reply,json});
  });
  const {reads,feed}=await require('./transport-parity-term.cjs')(p,sid);
  const check=i=>feed.getByText('합성 응답 '+i,{exact:true}).first().waitFor();
  await check(1);
  const gap=Math.abs(reads[0]-first);
  a.ok(gap<220,'parallel request gap '+gap);
  await p.evaluate(async()=>{state.terms[0].title='local';await refreshOverview()});
  a.equal(await p.evaluate(()=>state.terms[0].title),'합성 터미널');
  for(const i of [2,3]){
    bad=i===3;
    fs.appendFileSync(file,msg('합성 응답 '+i));
    await feed.evaluate(el=>el._triggerPoll());
    await check(i);
    a.equal(await feed.getByText('작업 요청',{exact:true}).count(),1);
    a.equal(await feed.getByText('합성 응답 1',{exact:true}).count(),1);
  }
  a.ok(delta&&corrupt&&recovered&&!bad,'delta and full snapshot fallback');
  console.log('parallel request gap ms',gap);
};
