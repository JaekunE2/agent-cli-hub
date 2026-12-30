'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
module.exports=async({cwd,pty,check,until})=>{
  const id='926',sessionId='test-approval';
  const term=await pty('/spawn',{cmd:process.execPath,args:['-e',require('./native-approval.cjs').cli],
    cwd,id,meta:{agent:'codex',sessionId,cwd,status:'idle'}});
  const show=s=>fs.writeFileSync(cwd+'/show',s);
  const view=async role=>(await check(role,'GET','/api/overview',200)).terms.find(t=>t.id===id);
  const prompt='Would you like to run the following command?\n  $ mock\n› 1. Allow once\n  2. No\nEnter to confirm · Esc to deny';
  const log=()=>fs.existsSync(cwd+'/sent')?fs.readFileSync(cwd+'/sent','utf8'):'';
  try{
    show(prompt);
    await until(async()=>!!(await view('full')).quickApprovalId);
    const readonly=await view('readonly');
    a.equal(readonly.responseKind,'approval');
    a.ok(!readonly.quickApprovalId);
    const request=async(role,k,status)=>check(role,'POST','/api/term/send',status,
      {id,expectedStartedAt:term.startedAt,expectedSessionId:sessionId,expectedApprovalId:k,keys:['esc']});
    const old=(await view('full')).quickApprovalId;
    await request('readonly',old,403);
    a.equal(log(),'');
    await pty('/write',{id,data:'x'});
    await request('full',old,409);
    await until(()=>log()==='x');
    show(prompt.replace('mock','new mock'));
    await until(async()=>!!(await view('full')).quickApprovalId);
    const next=(await view('full')).quickApprovalId;
    a.notEqual(next,old);
    await request('full',next,200);
    await request('full',next,409);
    await until(()=>log()==='x\x1b');
    console.log('PASS relay hides actionable approval for viewers and rejects interrupted or replayed actions');
  }finally{
    show('finish');
    await until(async()=>(await pty('/info')).terms.find(t=>t.id===id)?.exited!=null);
  }
};
