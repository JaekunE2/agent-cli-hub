'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fixture=require('./console-delivery-fixture');
const digest=text=>require('node:crypto').createHash('sha256').update(text).digest('hex');
function compact(body,scope='console:'){
  const hash=digest(scope+JSON.stringify(body,Object.keys(body).sort()));
  return {deliveryId:body.deliveryId,receiptDigest:digest('receipt-v1:'+scope+hash)};
}

test('short receipt checks report pending without waiting for Enter or allowing a second send',{timeout:3500},async t=>{
  const f=fixture();
  t.after(f.close);
  const start=Promise.withResolvers(),end=Promise.withResolvers();
  f.hub.sleep=()=>{start.resolve();return end.promise};
  const input={...f.body,text:'한글 😀'.repeat(5000)};
  const poll='/api/console/delivery?poll=1', query=compact(input);
  const send=f.request(input);
  await start.promise;
  try {
    for(const body of [input,query]){
      const result=await f.request(body,poll);
      assert.deepEqual(result,{status:202,ok:false,code:'DELIVERY_PENDING'});
    }
    assert.equal(f.hub.terminalRequestCount(),1);
    assert.equal((await f.request(compact({...input,text:'other'}),poll)).code,'DELIVERY_CONFLICT');
    assert.equal((await f.request(query,'/api/term/delivery?poll=1')).code,'DELIVERY_CONFLICT');
    assert.equal((await f.request(query)).status,409);
    assert.equal(f.actions.length,1);
  }finally{end.resolve()}
  assert.ok((await send).ok);
  assert.deepEqual((await f.request(query,poll,f.make())),{status:200,ok:true,replayed:true});
  assert.equal((await f.request({...query,extra:true},poll)).status,409);
  assert.equal((await f.request({...query,receiptDigest:'invalid'},poll)).status,409);
  assert.equal((await f.request(query,'/api/console/delivery')).status,409);
  assert.equal(f.actions.length,2);
});
