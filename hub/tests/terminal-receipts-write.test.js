'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {terminalReceipts}=require('../terminal-receipts');

function fixture(t,launch=false) {
  const base=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-receipt-write-'));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const input={id:'3',deliveryId:'test_receipt_write',text:'demo text'};
  return {base,input,receive:terminalReceipts(base,launch)};
}

for(const launch of [false,true])test('accepted '+(launch?'launch':'message')+' survives a locked receipt',async t=>{
  const {base,input,receive}=fixture(t,launch);
  const rename=fs.renameSync;
  let locked=true;
  const write=t.mock.method(fs,'renameSync',(src,dest)=>{
    if (locked && dest.startsWith(base+path.sep)) throw Object.assign(Error('busy'),{code:'EBUSY'});
    return rename(src,dest);
  });
  const result=launch?{ok:true,id:'34',startedAt:555}:{ok:true,queued:true,queueId:'queued-2'};
  let deliveries=0;
  const send=()=>receive(input,()=>{
    deliveries++;
    return [200,{...result,submittedText:input.text}];
  });
  const [one,two]=await Promise.all([send(),send()]);
  assert.equal(one[0],200);
  assert.deepEqual(two,one);
  assert.ok(write.mock.callCount());
  assert.equal((await receive({...input,text:'other'},assert.fail))[1].code,'DELIVERY_CONFLICT');
  const replay=[200,{...result,replayed:true}];
  assert.deepEqual(await send(),replay);
  assert.equal(deliveries,1);
  assert.equal((await terminalReceipts(base,launch)(input,assert.fail))[1].code,'DELIVERY_UNKNOWN');
  locked=false;
  assert.deepEqual(await receive(input),replay);
  assert.deepEqual(await terminalReceipts(base,launch)(input,assert.fail),replay);
  const file=write.mock.calls.at(-1).arguments[1];
  assert.equal(fs.readFileSync(file,'utf8').includes(input.text),false);
});

test('a transient lock heals without a second client request',async t=>{
  const {base,input,receive}=fixture(t);
  const rename=fs.renameSync;
  let attempts=0;
  t.mock.method(fs,'renameSync',(src,dest)=>{
    if(dest.startsWith(base+path.sep) && !attempts++)throw Object.assign(Error('busy'),{code:'EBUSY'});
    return rename(src,dest);
  });
  await receive(input,()=>[200,{ok:true}]);
  await new Promise(resolve=>setTimeout(resolve,1100));
  assert.equal(attempts,2);
  assert.deepEqual(await terminalReceipts(base)(input,assert.fail),[200,{ok:true,replayed:true}]);
});

test('failed initial reservation still prevents delivery',async t=>{
  const {base,input,receive}=fixture(t);
  fs.writeFileSync(path.join(base,'data'),'busy');
  assert.equal((await receive(input,assert.fail))[1].code,'RECEIPT_STORAGE');
});
