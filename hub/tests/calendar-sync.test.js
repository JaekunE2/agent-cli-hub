'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), os=require('node:os');
const calendar=require('../calendar');

test('Calendar displays external sources without exporting or removing their copies',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cal-sync-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=name=>path.join(dir,name);
  const write=(name,data)=>fs.writeFileSync(file(name),JSON.stringify(data));
  write('gcal-token.json',{access_token:'fixture',expires_at:Date.now()+900000,refresh_token:'fixture',calendarId:'hub'});
  fs.writeFileSync(file('todo.md'),'# Demo\n');
  const config={calendar:{todo:file('todo.md'),events:file('events.json'),secretsDir:dir}};
  const cal=calendar({config,sources:()=>[{id:'extra',events:()=>[{kind:'extra',title:'Private',id:'x:1',date:'2099-01-01'}]}]});
  const writes=[];
  t.mock.method(global,'fetch',async(url,{method,body}={})=>{
    if(url==='https://example.invalid/test')return new Response('BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:1\nDTSTART;VALUE=DATE:20990101\nSUMMARY:Private\nEND:VEVENT\nEND:VCALENDAR');
    if(method!=='GET')writes.push([method,body&&JSON.parse(body).summary]);
    return Response.json({items:['ms:aaaa','x:1'].map(hubId=>({id:hubId,extendedProperties:{private:{hubId}}}))});
  });
  let result;
  await cal.handle('/api/calendar/ms/connect',null,{method:'POST'},async()=>({url:'https://example.invalid/test'}),(_,r)=>{result=r;});
  assert.equal(result.count,1);
  const event={date:'2099-01-01',title:'Local'};
  cal.upsertEvent(event);
  assert.throws(()=>cal.upsertEvent({...event,date:'2099-02-29'}));
  assert.throws(()=>cal.upsertEvent({...event,time:'10:00',end:'10:00'}));
  assert.throws(()=>cal.upsertEvent({...event,end:'20:00'}));
  assert.throws(()=>cal.upsertEvent({...event,time:'24:01'}));
  assert.equal((await cal.sync()).ok,true);
  assert.deepEqual(writes,[['POST','Local']]);
  fs.writeFileSync(file('events.json'),'{');
  assert.equal((await cal.sync()).ok,false);
  assert.equal(writes.length,1);
});
