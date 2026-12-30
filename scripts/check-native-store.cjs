'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-store-'));
const key=require('node:crypto').randomUUID(),file=dir+'/data/apps.json';
const store={version:1,apps:[{id:'saved',name:'보존',storeSource:{key:'team/hub',version:'1',digest:'d'}}],
  sources:[{repo:'team/kept'}]};
const rows={
  hub:{apps:[{repo:'team/hub',name:'Hub'},{repo:'team/draft',draft:true},{repo:dir}]},
  array:['team/array'],items:{items:[{repo:'team/items'}]},
  github:[{full_name:'Team/GitHub',name:'GitHub',topics:['local']}]
};
const http=require('node:http').createServer((q,res)=>{
  res.setHeader('content-type','application/json');
  res.end(JSON.stringify(rows[q.url.slice(1)]||{}));
});
async function run(){
  http.listen(0,'127.0.0.1');await require('node:events').once(http,'listening');
  const base='http://127.0.0.1:'+http.address().port+'/';
  fs.writeFileSync(dir+'/.token',key);fs.mkdirSync(dir+'/data');
  fs.writeFileSync(file,JSON.stringify(store));
  process.env.CCD_USAGE_DIR=path.join(dir,'ai-usage');
  process.env.CCD_APP_CATALOG_URL='';
  process.env.CCD_NATIVE_RELAY='0';
  process.env.NO_PROXY='127.0.0.1,localhost';
  const h=await require('./native-server-fixture.cjs')(dir,key,null,null,true);
  try{
    async function call(body,code=200,method=body?'POST':'GET',remote=false){
      const url='apps-store'+(body?'/source':remote?'/adapters':'');
      const r=await h.api(url,{method,headers:{'x-token':key,'content-type':'application/json',
        ...(remote?{'x-forwarded-for':'192.0.2.1'}:{})},body:JSON.stringify(body)});
      a.equal(r.status,code,method+' '+url+' '+(body?.adapter||''));
      return r.json();
    }
    if(process.argv.includes('--action-only')){
      await require('./native-store-action.cjs')({h,dir,key},process.argv.slice(process.argv.indexOf('--action-only')+1));
      return;
    }
    if(process.argv.includes('--app-only')){
      await require('./native-store-manage.cjs')({h,dir,key});
      await require('./native-store-runs.cjs')({h,dir,key});
      await require('./native-store-runtime.cjs')({h,dir,key,base,rows});
      console.log('PASS imported URL validation and cross-app run isolation');
      return;
    }
    if(process.argv.includes('--export-only')){
      await require('./native-store-export.cjs')({h,dir,key});
      console.log('PASS ZIP contents, progress, local save, non-overwrite and browser download');
      return;
    }
    a.equal((await h.api('apps-store',{headers:{}})).status,401);
    const read=()=>JSON.parse(fs.readFileSync(file));
    await require('./native-store-adapters.cjs')({h,rows,read,store,base,call});
    await require('./native-store-local.cjs')({h,dir,call});
    await require('./native-store-inspect.cjs')({h,dir,key});
    await require('./native-store-updates.cjs')({h,dir,key,base,rows});
    a.deepEqual(read().apps,store.apps);
    a.ok(read().sources.some(s=>s.repo==='team/kept'));
    if(process.argv.includes('--catalog-only')){
      await require('./native-store-package.cjs')({h,dir,key,call});
      console.log('PASS catalog sources, metadata, offline updates and local packages');
      return;
    }
    await require('./native-store-accounts.cjs')({h,dir,key});
    await require('./native-store-manage.cjs')({h,dir,key});
    await require('./native-store-export.cjs')({h,dir,key});
    await require('./native-store-outputs.cjs')({h,dir,key});
    await require('./native-store-runs.cjs')({h,dir,key});
    await require('./native-store-runtime.cjs')({h,dir,key,base,rows});
    await require('./native-store-action.cjs')({h,dir,key});
    await require('./native-store-package.cjs')({h,dir,key,call});
    await require('./native-store-setup.cjs')({h,dir,key,call});
    await require('./native-store-plugin.cjs')({h,dir,key,call});
    await require('./native-store-remove.cjs')({h,dir,key,call});
    console.log('PASS store adapters, preview, validation, persistence, local assets and removal');
  }finally{await h.stop(true)}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{
  http.close();fs.rmSync(dir,{recursive:true,force:true})
});
