'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const hash=(...s)=>s.reduce((h,t)=>h.update(t),require('node:crypto').createHash('sha256')).digest('hex');
module.exports=async({api,dir,state})=>{
  const root=path.join(dir,'vault-batch');
  fs.mkdirSync(root);
  const route=(k='',body=null,query={},status=200)=>api(body,status,query,{},'vault'+k);
  const post=(k,b,status=200)=>route('/'+k,b,{},status);
  await post('dir',{vaultDir:root});
  await post('skill',{name:'draft',action:'save',content:'---\nname: draft\ndescription: fixture\n---\n',
    targets:['local'],createOnly:true,sync:false});
  const cache=path.join(dir,'data','skill-checks',hash(root));
  fs.mkdirSync(cache,{recursive:true});
  const body=fs.readFileSync(path.join(root,'skills','draft','SKILL.md'));
  const row={hash:hash(JSON.stringify(['SKILL.md',body.length]),body),at:Date.now(),
    check:{status:'passed',score:87,errors:0,warnings:0,missing:[],checks:[],profiles:[],issues:[]}};
  fs.writeFileSync(path.join(cache,hash('1.5.0-basic-v2:draft')+'.json'),JSON.stringify(row));
  const poll=async()=>{
    for(let i=0;i<300;i++){
      const {job}=await route('/skill/batch');
      if(!job.running)return job;
      await new Promise(resolve=>setTimeout(resolve,24));
    }
    a.fail('batch did not finish');
  };
  a.equal((await route('/skill/batch')).job,null);
  a.ok((await post('skill/batch',{},202)).job.running);
  const first=await poll();
  a.equal(first.total,1);
  a.equal(first.runner,'local');
  a.equal(first.fallbackReason,'uvx_missing');
  a.equal(first.rows[0].check.engine,'local');
  a.notEqual(first.rows[0].check.score,87,'NVIDIA cache must never substitute for a local check');
  a.equal(first.rows[0].skipped,undefined);
  fs.appendFileSync(path.join(root,'skills','draft','SKILL.md'),'\nchange');
  await post('skill/batch',{},202);
  const second=await poll();
  a.equal(second.rows[0].skipped,undefined);
  a.equal(second.rows[0].error,undefined);
  a.equal(second.rows[0].check.engine,'local');
  const file=path.join(root,'skills','draft','SKILL.md');
  fs.writeFileSync(file,body);
  await post('skill/batch',{},202);
  const recovered=await poll();
  a.equal(recovered.rows[0].check.score,first.rows[0].check.score);
  a.equal(recovered.rows[0].skipped,undefined);
  a.equal(recovered.rows[0].error,undefined);
  await post('skill/batch',{},202);
  a.equal((await poll()).rows[0].skipped,true);
  await require('./native-vault-runners.cjs')({root,post,route,state,poll});
};
