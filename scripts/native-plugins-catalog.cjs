'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),path=require('node:path');
module.exports=async(dir,api)=>{
  for(const [id,apiVersion,ccd] of [['unknown',4,'>=1'],['future',1,'>=9999'],['requests',1,'>=1'],['local-addon',1,'>=1']]){
    const dest=path.join(dir,'local','plugins',id);
    fs.mkdirSync(dest,{recursive:true});
    const manifest={id,name:'untrusted-fixture',secret:'untrusted-fixture',server:'server.js',
      requires:{ccd},apiVersion};
    fs.writeFileSync(path.join(dest,'plugin.json'),JSON.stringify(manifest));
  }
  const listed=await api(null,200,{},{} ,'plugins');
  const find=id=>listed.plugins.find(p=>p.id===id);
  a.ok(find('requests').enabled);a.ok(find('requests').localOverrideError);
  a.equal(listed.plugins.filter(p=>p.id==='requests').length,1);
  for(const id of ['gpt-rotation','remote-gpu','delta-hub'])a.ok(find(id).cliOnly);
  for(const id of ['unknown','future']){
    a.equal(find(id).enabled,false);a.equal(find(id).compatible,false);
  }
  a.equal(find('local-addon').compatible,true);a.equal(find('local-addon').enabled,false);
  a.doesNotMatch(JSON.stringify(listed),/untrusted-fixture|server\.js/);
  const other=await api(null,200,{}, {'x-real-ip':'192.0.2.1'},'plugins');
  a.ok(!other.plugins.some(p=>p.local||p.localOverrideError));
};
