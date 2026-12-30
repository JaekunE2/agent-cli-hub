'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),{createHash}=require('node:crypto');
module.exports=async({host,cwd,id,key,randomUUID})=>{
  const dir=cwd+'/data/preview-history/';
  fs.mkdirSync(dir,{recursive:true});
  const hash=createHash('sha256').update(JSON.stringify([fs.realpathSync(cwd),'','',null,id,'first',null])).digest('hex');
  const report=randomUUID(),other=randomUUID(),file=dir+report+'.json';
  fs.writeFileSync(dir+hash+'.json',JSON.stringify([{id:report,at:200},{id:other,at:100}]));
  fs.writeFileSync(file,JSON.stringify({key:hash,results:[{device:'mobile',passed:true}]}));
  const post=async(data,status=200)=>{
    const response=await host.api('preview',{method:'POST',headers:{'x-token':key,'content-type':'application/json'},
      body:JSON.stringify({project:id,task:'first',op:'history',...data})});
    a.equal(response.status,status,'preview '+data.op);
    return response.json();
  };
  const r=await post({});
  a(r.total===2&&r.reports[0].id===report);
  a.equal((await post({offset:1})).reports[0].id,other);
  a.equal((await post({op:'report',id:report})).results[0].device,'mobile');
  await post({task:'missing'},404);
  await post({op:'report',id:'../projects'},400);
  fs.writeFileSync(file,JSON.stringify({key:'another-project',results:[]}));
  await post({op:'report',id:report},409);
  console.log('PASS legacy preview keys, paging and ownership validation');
};
