'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
module.exports=async function check(file,route,send,state){
  const item=state.schedules[0];
  const at=item.createdAt;
  item.state='active';
  item.nextRunAt=at;
  state.runs=['running','queued'].map(status=>({scheduleId:item.id,id:require('node:crypto').randomUUID(),
    trigger:'manual',slotAt:at,createdAt:at,status}));
  fs.writeFileSync(file,JSON.stringify(state));
  const current=()=>JSON.parse(fs.readFileSync(file,'utf8'));
  assert.equal((await send('POST',route+'/pause',{revision:2})).status,200);
  assert.equal(current().runs[0].status,'running');
  assert.equal(current().runs[1].status,'cancelled');
  assert.equal(current().runs[1].reason,'PAUSED');
  assert.equal((await send('POST',route+'/pause',{revision:3})).status,200);
  assert.equal(current().seq,3);
  // Native delivery can become uncertain after a restart. Keep its confirmation reachable.
  const legacy=fs.readFileSync(file);
  const native=JSON.parse(legacy);
  native.runs[0].nativeDelivery=true;
  fs.writeFileSync(file,JSON.stringify(native));
  const pending=await send('DELETE',route,{revision:3});
  assert.equal(pending.status,409);
  assert.equal((await pending.json()).code,'SCHEDULE_IN_FLIGHT');
  assert.deepEqual(current(),native);
  fs.writeFileSync(file,legacy);
  assert.equal((await send('DELETE',route,{revision:3})).status,200);
  assert.equal(current().schedules[0].state,'archived');
  assert.equal(current().runs[0].status,'running');
  assert.equal((await send('PATCH',route,{revision:4,name:'x'})).status,409);
  const intact=fs.readFileSync(file);
  fs.writeFileSync(file,'{');
  assert.equal((await send('DELETE',route,{revision:4})).status,503);
  assert.equal(fs.readFileSync(file,'utf8'),'{');
  fs.writeFileSync(file,intact);
};
