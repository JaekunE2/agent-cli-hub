'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const state={calls:[],release:null};
const fake=require('../../scripts/native-structured-fake.cjs')(state);
async function seed(dir){
  fake.listen(0,'127.0.0.1');await require('node:events').once(fake,'listening');
  const url='http://127.0.0.1:'+fake.address().port+'/v1';
  const cwd=path.join(dir,'work');
  fs.mkdirSync(cwd,{recursive:true});
  fs.mkdirSync(path.join(dir,'data'),{recursive:true});
  fs.writeFileSync(path.join(dir,'data/local-llm-servers.json'),JSON.stringify([
    {id:'fixture',label:'test',url,protocol:'openai',models:['gpt-oss']}]));
  return {cwd};
}
async function test({open,post,data:{cwd},errors}){
  const send=async(b,status)=>{
    const r=await post('structured-chat',b);
    a.equal(r.status,status,b.action);return r.json();
  };
  const live=process.platform==='win32'&&process.env.CCD_TEST_REGISTERED_APPCONTAINER==='1';
  for(const width of [1280,390]){
    const page=await open(width,undefined,live&&width===390);
    const check=async selector=>a.ok(await page.evaluate(selector=>{
      const el=document.querySelector(selector);
      return el&&el.scrollWidth<=el.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth+1;
    },selector),'Overflow '+selector+' '+width);
    const create={action:'create',agent:'local',account:'gpt-oss',serverId:'fixture',cwd};
    const {id}=await send(create,201);
    const {settingsRevision}=await send({...create,id,action:'configure',revision:0,allowHostCommands:true},200);
    const text='tool:|run_command|'+JSON.stringify({command:process.execPath,args:['review-only.cjs']});
    await send({id,action:'send',text,settingsRevision,revision:0},202);
    await require('./isolation/approval.cjs')(page,id,check);
    await require('./isolation/settings.cjs')(page,check);
    if(live){
      await require('./isolation/registered.cjs')({page,send,create,state,check,width});
    }
    await require('./isolation/quick.cjs')(page,check);
    await require('./isolation/checkpoint.cjs')(page,check);
    await require('./isolation/range.cjs')(page);
    a.deepEqual(errors,[]);
    console.log('PASS',width,'local command, reconnect, delegation, sandbox settings, PTY expiry, single-file selection, hunk undo, keyboard, overflow and console');
  }
}
require('./phase-fixture.cjs')(seed,test).catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fake.close());
