'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
module.exports=(p,dir)=>{
  const file=path.join(dir,'research/state.json');
  fs.writeFileSync(file,'\uFEFF'+fs.readFileSync(file,'utf8'));
  let calls=0;
  const final=p.updateState(dir,state=>{
    if(!calls++)p.updateState(dir,other=>{other.iteration=7});
    state.status='waiting';
  });
  assert.equal(calls,2);
  assert.equal(final.iteration,7);
  assert.equal(final.status,'waiting');
  assert.deepEqual(p.readState(dir),final);
  assert.throws(()=>p.updateState(dir,()=>{throw Error('abort')}));
  assert.deepEqual(p.readState(dir),final);
  p.appendInbox(dir,'  테스트  ','대시보드');
  assert.match(fs.readFileSync(path.join(dir,'research/INBOX.md'),'utf8'),/ · 대시보드 \(unread\)\n테스트\n$/);
};
