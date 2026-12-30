'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
// Independent calendar oracle for the four cron fixtures below.
function nextSlot({kind,expression,timeZone},after){
  if(kind==='interval')return after+300000;
  const fmt=new Intl.DateTimeFormat('en-GB',{timeZone,month:'numeric',day:'numeric',
    weekday:'short',hourCycle:'h23',hour:'numeric',minute:'numeric'});
  const end=after+366*5*86400000;
  for(let t=after-after%60000+60000;t<end;t+=60000){
    const d=new Date(t);
    if(expression==='45 2 29 2 *'&&!(d.getUTCMonth()===1&&d.getUTCDate()>=28||
       d.getUTCMonth()===2&&d.getUTCDate()===1)){
      t+=86340000;continue;
    }
    const v=Object.fromEntries(fmt.formatToParts(d).map(p=>[p.type,p.value]));
    const hm=Number(v.hour)*60+Number(v.minute);
    if(expression.startsWith('*/17')?Number(v.minute)%17===0:
       expression==='30 1 * * 7'?hm===90&&v.weekday==='Sun':
       expression==='45 2 29 2 *'?hm===165&&+v.month===2&&+v.day===29:
       hm===1430&&(+v.day===13||v.weekday==='Fri'))return t;
  }
  throw Error('No expected slot: '+expression);
}
async function test(){
  const cwd=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'native-preview-'));
  const key=require('node:crypto').randomUUID();
  fs.writeFileSync(path.join(cwd,'.token'),key,{flag:'wx'});
  const start=require('./native-server-fixture.cjs');
  const side=await start(cwd,key,null,null,'side');
  try{
    const result=await side.api('schedules',{method:'POST',body:JSON.stringify({activate:true}),
      headers:{'content-type':'application/json','x-token':key}});
    assert.equal(result.status,503);
  }finally{await side.stop(true)}
  const server=await start(cwd,key);
  try{
    const preview=(trigger,headers={})=>server.api('schedules/preview',{method:'POST',
      headers:{'content-type':'application/json','x-token':key,...headers},body:JSON.stringify({trigger})});
    const interval={kind:'interval',everyMinutes:5};
    assert.equal((await preview(interval,{'x-token':'bad'})).status,401);
    assert.equal((await preview(interval,{'content-type':'text/plain'})).status,400);
    assert.equal((await preview({...interval,prompt:'x'})).status,400);
    assert.equal((await preview({...interval,everyMinutes:0})).status,400);
    assert.equal((await preview({kind:'event',event:'file',target:'\\\\remote\\work'})).status,400);
    assert.equal((await preview({kind:'cron',expression:'a'.repeat(66000)})).status,413);
    assert.deepEqual((await (await preview({kind:'event',event:'gpu'})).json()).nextRunAts,[]);
    const zones=['Asia/Seoul','Asia/Kathmandu','America/New_York','Australia/Lord_Howe','Europe/London','UTC'];
    const cases=zones.flatMap(timeZone=>['*/17 * * * *','30 1 * * 7','45 2 29 2 *','50 23 13 * 5']
      .map(expression=>({kind:'cron',timeZone,expression})));
    for(const trigger of [interval,...cases]){
      const r=await preview(trigger);
      assert.equal(r.status,200,JSON.stringify(trigger));
      const {now,nextRunAts}=await r.json();
      let cursor=Date.parse(now);
      const expected=Array.from({length:5},()=>new Date(cursor=nextSlot({...trigger,anchorAt:now},cursor)).toISOString());
      assert.deepEqual(nextRunAts,expected);
    }
    assert(!fs.existsSync(path.join(cwd,'data/schedules.json')));
    assert.equal((await preview(interval,{'x-forwarded-for':'192.0.2.1'})).status,403);
    await require('./check-schedule-read.cjs')(cwd,server,key);
    await require('./check-schedule-write.cjs')(cwd,server,key);
    await require('./check-schedule-socket.cjs')(cwd,server,key);
    console.log('Native list, detail, history and remote redaction passed');
    console.log('Native authenticated preview passed, 125 scheduled times matched calendar fixtures');
  }finally{
    await server.stop(true);
    fs.unlinkSync(path.join(cwd,'.token'));
    fs.rmdirSync(cwd);
  }
}
test().catch(e=>{console.error(e);process.exitCode=1});
