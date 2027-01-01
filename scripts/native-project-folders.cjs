'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({h,cwd,key})=>{
  const root=fs.mkdtempSync(path.join(cwd,'browse-'));
  const headers={'x-token':key,'content-type':'application/json'};
  const list=(folder,extra={})=>h.api('fs/dirs?path='+encodeURIComponent(folder),{headers:{...headers,...extra}});
  const create=(name,parent=root,extra={})=>h.api('fs/mkdir',{method:'POST',headers:{...headers,...extra},body:JSON.stringify({parent,name})});
  if(process.argv.includes('--folders-only')){
    const base=path.dirname(cwd),internal=path.join(base,'projects');
    const preview=await list(path.join(internal,'첫 프로젝트'));
    assert.equal(preview.status,200);
    const {current,targetInfo}=await preview.json();
    assert.equal(current,base);
    assert.equal(targetInfo.exists,false);
    assert.equal(targetInfo.isInternal,true);
    assert.equal(fs.existsSync(internal),false);
    for(const dir of [path.join(base,'other'),path.join(internal,'nested')]){
      assert.equal((await list(path.join(dir,'missing'))).status,400);
    }
  }
  const folder=path.join(root,'한글');
  assert.equal((await create('한글')).status,200);
  assert(fs.statSync(folder).isDirectory());
  fs.writeFileSync(path.join(folder,'package.json'),'');
  const top=await (await list(root)).json();
  const entry=top.dirs.find(d=>d.name==='한글');
  assert(entry&&entry.path===folder&&entry.markers.includes('Node.js'));
  assert.equal((await (await list(folder)).json()).info.isExistingProject,true);
  const missing=await (await list(path.join(folder,'missing'))).json();
  assert.equal(missing.current,folder);
  assert.equal(missing.targetInfo.exists,false);
  for(const bad of ['../bad','CON','a/b'])assert.equal((await create(bad)).status,400);
  assert.equal((await list('relative')).status,400);
  assert.equal((await h.api('fs/dirs',{headers:{}})).status,401);
  assert.equal((await h.api('fs/pick-dir',{method:'POST',headers,body:JSON.stringify({path:'../bad'})})).status,400);
  assert.equal((await h.api('fs/pick-dir',{method:'POST',headers,body:JSON.stringify({fallbackDir:'../bad'})})).status,400);
  fs.writeFileSync(path.join(folder,'.env'),'');
  fs.writeFileSync(path.join(folder,'credentials.json'),'');
  assert.deepEqual((await (await list(folder)).json()).files,['package.json']);
  const proxy={'x-forwarded-for':'10.0.0.2'};
  assert.equal((await list(root,proxy)).status,403);
  assert.equal((await create('proxy-blocked',root,proxy)).status,403);
  assert.equal((await h.api('fs/pick-dir',{method:'POST',headers:{...headers,...proxy},body:JSON.stringify({path:root})})).status,403);
  const openDir=(body,extra={})=>h.api('fs/open-dir',{method:'POST',headers:{...headers,...extra},body:JSON.stringify(body)});
  assert.equal((await openDir({path:path.join(folder,'missing')})).status,404);
  assert.equal((await openDir({path:'relative'})).status,404);
  assert.equal((await openDir({path:folder},{'x-real-ip':'192.0.2.1'})).status,403);
  const openDirRes=await openDir({path:folder,dryRun:true});
  assert.equal(openDirRes.status,200);
  assert.deepEqual(await openDirRes.json(),{ok:true,path:folder});
  const pkgFile=path.join(folder,'package.json');
  const openFileRes=await openDir({path:pkgFile,dryRun:true});
  assert.equal(openFileRes.status,200);
  assert.deepEqual(await openFileRes.json(),{ok:true,path:pkgFile});
  console.log('PASS project folder browse, markers, validation and local-only guard');
};
