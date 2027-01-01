'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
exports.capture=page=>page.addInitScript(()=>{
  window.ready=[];
  window.WebSocket=class extends WebSocket{
    constructor(...args){
      super(...args);
      if(new URL(this.url).pathname!=='/ws/schedules')return;
      window.fixtureSchedule=this;
      this.addEventListener('message',event=>{
        const value=JSON.parse(event.data);
        if(value.type==='schedules.ready')window.ready.push(value.seq);
      });
    }
  };
});
exports.test=async(p,{dir,server,data:{id}},revision)=>{
  const action=name=>p.locator('[data-schedule-action='+name+']');
  await action('resume').waitFor();
  for(const key of ['resume','run'])a.ok(await action(key).isDisabled(),key);
  const en=process.env.ACH_LANG==='en';
  await p.getByText(en?'The schedule runner is unavailable.':'스케줄 실행기를 사용할 수 없습니다.',{exact:true}).waitFor();
  await p.waitForFunction(()=>window.ready.length===1);
  const name='Updated while offline '+revision;
  const previous=p.waitForResponse(r=>r.url().endsWith('/api/schedules'));
  await p.evaluate(()=>window.fixtureSchedule.close());
  await previous;
  const res=await server.api('schedules/'+id,{method:'PATCH',body:JSON.stringify({revision,name}),
    headers:{'x-token':fs.readFileSync(dir+'/.token','utf8'),'content-type':'application/json'}});
  a.equal(res.status,200,(await res.json()).code||'update');
  await p.waitForFunction(()=>window.ready.length>=2);
  a.deepEqual(await p.evaluate(()=>window.ready),[revision,revision+1]);
  await p.locator('.schedule-card h3').filter({hasText:name}).waitFor();
  for(const key of ['resume','run'])a.ok(await action(key).isDisabled(),key);
};
