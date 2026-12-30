'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
const receipt='badc0ffe'.repeat(4);
async function done(query){
  for(let i=0;i<100;i++){
    const r=await query();
    if(r.status===200&&r.body.done)return r.body;
    a.equal(r.status,202);
    await new Promise(r=>setTimeout(r,80));
  }
  a.fail('Project receipt not completed');
}
exports.local=async({post,h,key,work,card,overview,wait})=>{
  const {project:p}=await post('',{name:'receipts',agent:'codex',cwd:work,termIds:[],tasks:[card('a',{writePaths:[]})]});
  const body={projectId:p.id,taskId:'a'},path='/start?receipt='+receipt;
  const query=async()=>{
    const r=await h.api('projects'+path+'&lookup=1',{method:'POST',headers:{'x-token':key,'content-type':'application/json'},body:'{}'});
    return {status:r.status,body:await r.json()};
  };
  a.equal((await query()).status,404);
  a.equal((await post(path,body,202)).done,false);
  await post(path,{...body,taskId:'b'},409);
  const {result,status}=await done(query);
  a.equal(status,200);
  a.equal((await post(path,body)).result.id,result.id);
  await wait(()=>fs.existsSync(work+'/'+result.id+'.inputs'));
  a.equal(fs.readFileSync(work+'/'+result.id+'.inputs','utf8').trim().split('\n').length,1);
  a.equal((await overview()).terms.length,1);
  console.log('PASS original turn once after delayed lookup, lost receipt, retry and changed body');
};
exports.remote=async({get,host,key,cwd})=>{
  const path='/api/projects/improvement';
  const create=await host.api('projects',{method:'POST',headers:{'x-token':key,'content-type':'application/json'},
    body:JSON.stringify({name:'relay-improve',cwd,agent:'codex',termIds:[],tasks:[],planFirst:true})});
  a.equal(create.status,200);
  const projectId=(await create.json()).project.id;
  const send=(body,role='full')=>get(path,{},'POST',role,Buffer.from(JSON.stringify({
    prompt:'relay request',action:'register',requestId:receipt,projectId,...body})).toString('base64'));
  a.equal((await send({},'readonly')).status,403);
  a.equal((await send({cwd:'forged'})).status,400);
  const item=await send({});
  a.equal(item.status,200);
  a.equal(JSON.parse(item.body).state,'registered');
  a.ok(!item.body.includes(key)&&!item.body.includes('digest'));
  a.equal((await send({prompt:'changed'})).status,409);
  for(const op of ['leader','plan','start','subtasks']){
    const path='/api/projects/'+op+'?receipt='+receipt;
    const req=async(extra,body={},role='full')=>{
      const r=await get(path+extra,{},'POST',role,Buffer.from(JSON.stringify(body)).toString('base64'));
      return {status:r.status,body:JSON.parse(r.body)};
    };
    a.equal((await req('&lookup=1')).status,404);
    a.equal((await req('x')).status,400);
    a.equal((await req('')).status,202);
    a.equal((await req('',{different:true})).status,409);
    const result=await done(()=>req('&lookup=1'));
    a.ok(result.status>=400&&result.status<500);
    a.ok(!JSON.stringify(result).includes(key));
    a.equal((await req('&lookup=1',{},'readonly')).status,403);
    const local=await host.api(path.slice(5)+'&lookup=1',{method:'POST',
      headers:{'x-token':key,'content-type':'application/json'},body:'{}'});
    a.equal(local.status,404);
  }
  console.log('PASS full relay receipts, local isolation and read-only denial');
};
