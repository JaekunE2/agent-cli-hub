'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
exports.cli=String.raw`const fs=require('fs');process.stdin.setRawMode(true);
process.stdin.on('data',b=>fs.appendFileSync('sent',b));
let prev='';
setInterval(()=>{
  if(!fs.existsSync('show'))return;
  const s=fs.readFileSync('show','utf8');
  if(s==='finish')process.exit();
  if(s&&s!==prev){process.stdout.write('\x1b[2J\x1b[H'+s);prev=s}
},30);
fs.writeFileSync('ready','');setTimeout(()=>process.exit(),14000)`;
exports.test=async f=>{
  const {api,id,scope,h,log,dir,wait}=f;
  const view=async()=>(await (await h.api('overview')).json()).terms[0];
  const show=text=>fs.writeFileSync(dir+'/show',text);
  const menu='Which option?\n› 1. Clear goal\n  2. Cancel\nEnter to select';
  const prompt=n=>'Would you like to run the following command?\n  $ mock '+n+
    '\n› 1. Yes, proceed\n  2. No\nPress enter to confirm or esc to cancel';
  const quick=(expectedApprovalId,key='enter')=>({id,...scope,keys:[key],expectedApprovalId});
  const send=async(body,status=200)=>api('send',body,status);
  try{
    show(menu);
    await wait(async()=>(await view()).responseKind==='selection');
    a.equal((await view()).stallReason.code,'selection');
    a.ok(!(await view()).quickApprovalId);
    a.equal((await send({id,...scope,text:'no',submit:true},409)).code,'INPUT_BLOCKED');
    show(prompt(1));
    await wait(async()=>!!(await view()).quickApprovalId);
    const row=await view();
    const old=row.quickApprovalId;
    a.ok(row.quickApprovalExpiresAt>Date.now()&&row.quickApprovalExpiresAt<=Date.now()+180000);
    a.equal((await view()).quickApprovalExpiresAt,row.quickApprovalExpiresAt);
    a.equal((await view()).stallReason.code,'approval');
    a.doesNotMatch(JSON.stringify((await view()).stallReason),/mock/);
    a.equal((await view()).quickApprovalId,old);
    show(prompt(2));
    await wait(async()=>{const k=(await view()).quickApprovalId;return k&&k!==old});
    const next=(await view()).quickApprovalId;
    for(const body of [quick(old),quick(next,'tab'),{...quick(next),text:'extra'}]){
      a.equal((await send(body,409)).code,'APPROVAL_CHANGED');
    }
    a.equal(log(),'');
    await send(quick(next));
    await send(quick(next),409);
    await wait(()=>log()==='\r');
    show(prompt(3).replace('Yes, proceed','Allow always'));
    await wait(async()=>(await view()).responseKind==='approval');
    a.ok(!(await view()).quickApprovalId);
    show(prompt(4));
    await wait(async()=>!!(await view()).quickApprovalId);
    await send(quick((await view()).quickApprovalId,'esc'));
    await wait(()=>log()==='\r\x1b');
    show(prompt(4)+'\nreturned\n›');
    await wait(async()=>(await f.host('buf?id='+id)).buf.includes('returned'));
    await wait(async()=>!(await view()).needsInput);
    await require('./native-approval-return.cjs')({...f,show,view,prompt});
    console.log('PASS selection, guarded Enter/Esc, stale and duplicate replies and clear prompt');
  }finally{show('finish')}
};
