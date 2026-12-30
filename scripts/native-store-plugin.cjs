'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
module.exports=async({h,dir,key,call})=>{
  const repo=path.join(dir,'plugin-demo'),plugin=path.join(repo,'extension');
  fs.mkdirSync(plugin,{recursive:true});
  const app={id:'plugapp',version:'1',name:'Plugin',hubPlugin:'extension',settings:[
    {key:'ROOT',default:'{{APP_DIR}}'},{key:'COLOR',default:'red'}]};
  const write=(id,apiVersion=1)=>{
    fs.writeFileSync(path.join(repo,'app.json'),JSON.stringify(app));
    fs.writeFileSync(path.join(plugin,'plugin.json'),JSON.stringify({id,apiVersion}));
  };
  write('demo-one');
  await call({source:repo});
  const entry=(await call()).entries.find(e=>e.repo===repo);
  const post=async(body={},code=200)=>{
    const r=await h.api('apps-store/package',{method:'POST',headers:{'x-token':key,'content-type':'application/json'},
      body:JSON.stringify({key:entry.key,...body})});
    const result=await r.json();
    a.equal(r.status,code,result.error||'plugin API');
    return result.package;
  };
  const local=path.join(dir,'local/plugins');
  const dest=id=>path.join(local,id),first=dest('demo-one'),second=dest('demo-two');
  const install=async update=>post({digest:(await post({update})).digest,settings:{COLOR:'blue'},update});
  const {id}=await install(false);
  const read=()=>JSON.parse(fs.readFileSync(path.join(dir,'data/apps.json'))).apps.find(x=>x.id===id);
  const check=folder=>{
    a.equal(fs.readFileSync(path.join(folder,'.store-app'),'utf8'),id);
    a.deepEqual(JSON.parse(fs.readFileSync(path.join(folder,'settings.json'))),{ROOT:read().cwd,COLOR:'blue'});
  };
  check(first);
  const update=async(body,status)=>{
    const r=await h.api('apps/'+id,{method:'PUT',headers:{'x-token':key,'content-type':'application/json'},
      body:JSON.stringify(body)});
    a.equal(r.status,status);
    return r.json();
  };
  await update({cwd:dir},400);
  const saved=await update({settingValues:{COLOR:'green',UNDECLARED:'ignored'}},200);
  a.equal(saved.restartRequired,true);
  a.equal(read().env.UNDECLARED,undefined);
  a.equal(read().env.COLOR,'green');
  const config=path.join(first,'settings.json');
  const before=fs.readFileSync(config);
  a.equal(JSON.parse(before).COLOR,'green');
  fs.writeFileSync(config,'{}');
  await update({settingValues:{COLOR:'blue'}},409);
  a.equal(read().env.COLOR,'green');
  fs.writeFileSync(config,before);
  app.version='2';write('demo-one');
  await install(true);
  check(first);
  write('demo-two',99);
  await post({update:true},400);
  write('demo-two');
  fs.mkdirSync(second);
  fs.writeFileSync(path.join(second,'.store-app'),'different-app');
  await post({update:true},400);
  check(first);
  a.equal(fs.readFileSync(path.join(second,'.store-app'),'utf8'),'different-app');
  write('demo-three');
  await install(true);
  a.ok(!fs.existsSync(first));
  check(dest('demo-three'));
  delete app.hubPlugin;
  write('demo-three');
  await install(true);
  a.ok(!fs.existsSync(dest('demo-three')));
  a.equal(read().hubPlugin,'');
  console.log('PASS store plugin settings, owner collision, replacement, ID change and removal');
};
