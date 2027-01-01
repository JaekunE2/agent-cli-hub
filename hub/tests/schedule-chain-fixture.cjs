'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
const sleep=require('node:timers/promises').setTimeout;
const {randomUUID}=require('node:crypto');
function seed(dir){
  const cwd=dir+'/app';
  fs.mkdirSync(cwd);
  const once=' & if not exist tried (echo first>tried & echo HTTP 429 quota limit private-marker 1>&2 & exit /b 1)';
  const actions=['collect','summary','verify'].map(id=>({id,label:id,kind:'command',
    cmd:'echo '+id+'>>starts.log'+(id==='summary'?once:id==='verify'?' & echo private-marker & exit /b 1':'')}));
  const app={id:'app',name:'Daily',type:'report',cwd,createdAt:Date.now(),settings:[],env:{},actions};
  fs.writeFileSync(dir+'/data/apps.json',JSON.stringify({apps:[app]}));
  return cwd;
}
async function chain({post,dir,data:cwd}){
  async function create(route,body){
    const r=await post('schedules'+route,body),v=await r.json();
    a.equal(r.status,201,v.error||v.code);
    return v;
  }
  const {item}=await create('',{name:'collect',target:{appId:'app',actionId:'collect'},
    trigger:{kind:'interval',everyMinutes:20}});
  const run=()=>create('/'+item.id+'/run',{revision:item.revision,requestId:randomUUID()});
  const runs=()=>JSON.parse(fs.readFileSync(dir+'/data/schedules.json','utf8')).runs.reverse();
  const starts=()=>fs.readFileSync(cwd+'/starts.log','utf8').trim().split(/\s+/);
  async function check(...expected){
    const until=Date.now()+20000;
    for(;;){
      const rows=runs();
      if((rows.length>=expected.length&&rows.every(r=>r.finishedAt))||Date.now()>=until){
        a.deepEqual(rows.map(r=>r.targetSnapshot.actionId),expected);
        a.deepEqual(rows.map(r=>r.status),expected.map((_,i)=>i===1||i===4?'failed':'succeeded'));
        a.deepEqual(starts(),expected);
        return rows;
      }
      await sleep(100);
    }
  }
  return {item,run,check};
}
async function follow(p,parent,name,touch){
  const selector='[data-schedule-action=follow][data-id="'+parent.id+'"]';
  const open=()=>touch?p.tap(selector):p.press(selector,'Enter');
  const field=n=>p.locator('.sch-editor [name='+n+']');
  await open();
  a.equal(await field('eventType').inputValue(),'succeeded');
  a.equal(await field('eventSource').inputValue(),parent.id);
  a.equal(await field('appId').inputValue(),'app');
  await p.keyboard.press('Escape');
  await field('name').waitFor({state:'detached'});
  await open();
  await field('name').fill(name);
  await field('appActionId').selectOption(name);
  await field('activate').check();
  const [r]=await Promise.all([
    p.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname==='/api/schedules'),
    p.click('[data-schedule-save]')]);
  a.equal(r.status(),201);
  const {item}=await r.json();
  a.equal(item.state,'active');
  a.equal(item.trigger.target,parent.id);
  return item;
}
module.exports={seed,chain,follow};
