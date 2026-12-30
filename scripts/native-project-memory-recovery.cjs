'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createHash,randomUUID}=require('node:crypto');
module.exports=async({host,key,root})=>{
  const request=async body=>{
    const response=await host.api('shared-library',{method:'POST',headers:{'x-token':key,
      'content-type':'application/json'},body:JSON.stringify(body)});
    a.equal(response.status,200);
    return response.json();
  };
  const {binding}=await request({action:'list'});
  const data=path.join(root,'data'),wiki=path.join(data,'Hub Wiki');
  const journal=path.join(data,'wiki-pending-'+binding+'.json');
  const interrupted='합성 데이터 중간 작성';
  const after=createHash('sha256').update(interrupted).digest('hex');
  const name='concepts/interrupted.md',other='concepts/preserved.md';
  fs.writeFileSync(path.join(wiki,name),interrupted);
  fs.writeFileSync(path.join(wiki,other),'별도로 편집한 내용');
  fs.writeFileSync(journal,JSON.stringify([{id:name,old:Buffer.from('수정 이전').toString('base64'),after},
    {id:other,old:null,after}]));
  await request({action:'list'});
  a.equal(fs.readFileSync(path.join(wiki,name),'utf8'),'수정 이전');
  a.equal(fs.readFileSync(path.join(wiki,other),'utf8'),'별도로 편집한 내용');
  a.ok(!fs.existsSync(journal));
  const job={key:randomUUID(),id:'raw/missing.md',hash:'0'.repeat(64),state:'queued',agent:'codex',binding};
  fs.writeFileSync(path.join(data,'wiki-jobs.json'),JSON.stringify([job]));
  const api=async mode=>(await request({action:'jobs',binding,key:job.key,mode})).jobs[0].state;
  a.equal(await api('cancel'),'cancelled');
  a.equal(await api('retry'),'queued');
  let state;
  for(let i=0;i<60;i++){
    state=await api();
    if(state==='failed')break;
    await new Promise(ok=>setTimeout(ok,45));
  }
  a.equal(state,'failed');
};
