'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
module.exports=async({file,act,call,overview,patch,task})=>{
  const alerts=async(remote=false)=>(await overview(remote)).attention.filter(r=>['chbook','hub-issue'].includes(r.kind));
  const [inbox]=await alerts();
  a.equal(inbox.event,task.id);
  a.equal(inbox.reason,'확인할 활동 2건');
  a.equal(inbox.ackId.length,64);
  a.deepEqual(await alerts(true),[]);
  const data=JSON.parse(fs.readFileSync(file,'utf8'));
  data.issues=[{id:'test-issue',kind:'project',openedAt:150,count:2,label:'작업',agent:'codex',
    key:'local',reason:'D:\\private\\fixture',unread:true}];
  fs.writeFileSync(file,JSON.stringify(data));
  const local=(await alerts()).find(r=>r.kind==='hub-issue');
  a.equal(local.at,150);
  const id=data.issues[0].id;
  await act('share',{id},400);
  const saved=(await call('activity')).issues[0];
  a.ok(!saved.pending&&!saved.uncertain);
  await act('read',{id});
  a.equal((await alerts()).length,1);
  await call('config',{...patch,adapter:{...patch.adapter,replies:'/alt'}});
  a.deepEqual(await alerts(),[]);
  await call('config',patch);
  a.equal((await alerts())[0].ackId,inbox.ackId);
  console.log('PASS local CHBook alerts, board isolation, validation and recovery');
};
