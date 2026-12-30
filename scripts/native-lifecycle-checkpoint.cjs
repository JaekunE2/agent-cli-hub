'use strict';
const a=require('node:assert/strict');
const fs=require('node:fs');
const {DatabaseSync}=require('node:sqlite');
module.exports=async({dir,pty,h,saved})=>{
  const file=dir+'/data/terms-sleep-0.sqlite3';
  a.ok(fs.existsSync(file+'.initialized'));
  const db=new DatabaseSync(file,{readOnly:true});
  try{
    const {body}=db.prepare('SELECT body FROM checkpoint WHERE id=1').get();
    const data=JSON.parse(body);
    a.deepEqual(data.terms,saved());
    a.equal(data.termSeq,126);
    a.ok(Date.parse(data.savedAt)>0);
    a.doesNotMatch(body,/unsafe-original-prompt|envFlags|queuedChat|projectTask/);
  }finally{db.close()}
  const ask=hostPid=>({op:'checkpoint',hostPid,id:'checkpoint'});
  const live=await pty('lifecycle',ask(h.id.ptyPid));
  a.ok(live.hostStarted>0);
  a.deepEqual(live.terms.map(t=>t.id),['121']);
  a.ok(live.terms.every(t=>t.hibernation===true&&!t.meta));
  await pty('lifecycle',ask(h.id.ptyPid+1),409);
  const current={...saved()[0],id:'122',sessionId:require('node:crypto').randomUUID(),snapshotHost:live.hostStarted};
  await pty('lifecycle',{op:'restore',hostPid:h.id.ptyPid,id:'restore',term:[current]});
  const repeated=await pty('lifecycle',ask(h.id.ptyPid));
  a.deepEqual(repeated.terms,live.terms);
};
