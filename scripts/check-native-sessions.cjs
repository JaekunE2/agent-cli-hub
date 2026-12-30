'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-sessions-'));
const key=require('node:crypto').randomUUID();
async function run(){
  const write=(name,body)=>fs.writeFileSync(path.join(dir,name),JSON.stringify(body));
  fs.writeFileSync(path.join(dir,'.token'),key);
  fs.mkdirSync(path.join(dir,'data'));
  write('data/projects.json',{projects:[{id:'wiki-project'}],hidden:['hidden-id']});
  write('session-groups.json',{version:1,groups:[{
    id:'legacy',name:'그룹',noteAt:11,note:'inline-secret',unrelated:'unrelated-secret'
  }],assignments:{'sid:legacy':'legacy'},groupOrders:{legacy:['sid:legacy']}});
  const h=await require('./native-server-fixture.cjs')(dir,key,null,null,true);
  try{
    const api=async(route,b,status=200,extra={})=>{
      const r=await h.api(route,{method:b?'POST':'GET',headers:{'content-type':'application/json',
        'x-token':key,...extra},body:b?JSON.stringify(b):undefined});
      const data=await r.json();
      a.equal(r.status,status,route+' '+(b?.action||'')+' '+(data.error||''));
      return data;
    };
    await require('./native-session-groups.cjs')({api,dir,write});
    await require('./native-session-wiki.cjs')({api,dir,write});
    if(!process.argv.includes('--group-only'))await require('./native-project-wiki.cjs')({api,dir,write});
    fs.writeFileSync(path.join(dir,'session-groups.json'),'{broken');
    await api('session-groups',{action:'create',name:'test'},503);
    a.equal(fs.readFileSync(path.join(dir,'session-groups.json'),'utf8'),'{broken');
    a.equal((await api('overview')).sessionGroups,undefined);
    console.log('PASS damaged group data is preserved');
  }finally{await h.stop(true)}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(dir,{recursive:true,force:true}));
