'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({post,scope,cwd,host,key})=>{
  const setup=await post('setup',scope);
  if(!setup.record){
    await post('open',{...scope,record:true},501);
    return;
  }
  const {id,lease}=await post('open',{...scope,record:true,keep:true});
  const req={id,lease};
  let ended;
  try{
    const x=await post('check',{...req,value:'확인'});
    const y=await post('check',{...req,value:'확인'});
    a(x.report.passed&&y.report.passed);
    a.equal(x.report.videoId,id);
    await post('remove-report',{...scope,id:x.report.id},409);
  }finally{
    ended=await post('close',req);
  }
  a(ended.video);
  const file=cwd+'/data/preview-videos/'+id+'.webm';
  const rows=(await post('history',scope)).reports.filter(r=>r.videoId===id);
  a.equal(rows.length,2);a(rows.every(x=>x.video));
  const read=t=>host.api('preview',{method:'POST',headers:{'x-token':key,'content-type':'application/json'},
    body:JSON.stringify({...scope,task:t,op:'video',id})});
  a.equal((await read('other')).status,404);
  const r=await read(scope.task);
  a.equal(r.headers.get('content-type'),'video/webm');
  const bytes=Buffer.from(await r.arrayBuffer());
  a.equal(bytes.readUInt32BE(),0x1a45dfa3);a(bytes.length>1024);
  a.deepEqual(fs.readFileSync(file),bytes);
  await post('remove-report',{...scope,id:rows[0].id});a(fs.existsSync(file));
  await post('remove-report',{...scope,id:rows[1].id});a(!fs.existsSync(file));
  a.equal((await read(scope.task)).status,404);
  console.log('PASS local-only WebM capture, owner, shared report deletion and final removal');
};
