'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
module.exports=async({api,dir,hash,b,log})=>{
  const pending=request=>{
    const file=dir+'/data/terminal-receipts/'+hash(request.deliveryId)+'.json';
    fs.writeFileSync(file,JSON.stringify({hash:hash(JSON.stringify(request,Object.keys(request).sort()))}));
    return file;
  };
  const file=pending(b);
  const receiptDigest=hash('receipt-v1:'+JSON.parse(fs.readFileSync(file,'utf8')).hash);
  const compact={deliveryId:b.deliveryId,receiptDigest};
  a.equal((await api('delivery?poll=1',{...compact,receiptDigest:'f'.repeat(64)},409)).code,'DELIVERY_CONFLICT');
  const recovered=await api('delivery?poll=1',compact);
  a.ok(recovered.ok&&recovered.replayed);
  a.ok(JSON.parse(fs.readFileSync(file,'utf8')).result.ok);
  pending(b);
  const replay=await api('send',b);
  a.equal(replay.replayed,true);
  a.ok(JSON.parse(fs.readFileSync(file,'utf8')).result.ok);
  const unsent={...b,text:'DO-NOT-SEND',deliveryId:require('node:crypto').randomUUID()};
  const missing=pending(unsent);
  const absent=hash('receipt-v1:'+JSON.parse(fs.readFileSync(missing,'utf8')).hash);
  a.equal((await api('delivery?poll=1',{deliveryId:unsent.deliveryId,receiptDigest:absent},409)).code,'DELIVERY_UNKNOWN');
  a.equal((await api('send',unsent,409)).code,'DELIVERY_UNKNOWN');
  a.ok(!JSON.parse(fs.readFileSync(missing,'utf8')).result);
  a.equal(log().split('TEST-한글').length,2);
  a.ok(!log().includes('DO-NOT-SEND'));
  console.log('PASS interrupted receipt recovery and no blind resend');
};
