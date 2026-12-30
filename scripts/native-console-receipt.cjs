'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
module.exports=async({dir,h,api,hash},key)=>{
  const deliveryId=randomUUID(),body={deliveryId,text:'한글'.repeat(3000),pid:456,submit:true};
  const saved=hash('console:'+JSON.stringify(body,Object.keys(body).sort()));
  const compact={deliveryId,receiptDigest:hash('receipt-v1:console:'+saved)};
  const query=async(data,status=200,poll=true)=>{
    const r=await h.api('console/delivery'+(poll?'?poll=1':''),{method:'POST',
      headers:{'x-token':key,'content-type':'application/json'},body:JSON.stringify(data)});
    a.equal(r.status,status);
    return r.json();
  };
  fs.mkdirSync(dir+'/data/terminal-receipts',{recursive:true});
  const file=dir+'/data/terminal-receipts/'+hash(deliveryId)+'.json';
  a.equal((await query(compact,409)).code,'DELIVERY_MISSING');
  a.equal(fs.existsSync(file),false);
  fs.writeFileSync(file,JSON.stringify({hash:saved}));
  a.equal((await query(body,409)).code,'DELIVERY_UNKNOWN');
  fs.writeFileSync(file,JSON.stringify({hash:saved,result:{ok:true,immediate:true,text:'private'}}));
  a.deepEqual(await query(compact),{ok:true,replayed:true,immediate:true});
  a.equal((await query(body,200,false)).replayed,true);
  a.equal((await query(compact,409,false)).code,'INVALID_RECEIPT');
  a.equal((await query({...body,pid:457},409)).code,'DELIVERY_CONFLICT');
  a.equal((await api('delivery?poll=1',compact,409)).code,'DELIVERY_CONFLICT');
  a.equal((await api('delivery',body,409)).code,'DELIVERY_CONFLICT');
};
