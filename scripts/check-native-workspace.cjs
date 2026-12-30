'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const delay=require('node:timers/promises').setTimeout;
async function cases({dir,work,sub,post,h,key,relay}){
  async function call(url,method='GET',b,status=200,extra={}){
    const headers={'x-token':key,'content-type':'application/json',...extra};
    const r=await h.api(url,{method,headers,body:JSON.stringify(b)});
    const data=await r.json();
    a.equal(r.status,status,method+' '+url+' '+(data.error||data.code||r.status));
    return data;
  }
  await require('./native-workspace-settings.cjs')({work,sub,dir,call});
  const folders={primaryCwd:work,referenceDirs:[work,sub,sub]};
  a.equal((await post({cwd:work,folders},409)).code,'FOLDERS_UNSUPPORTED');
  a.equal((await post({cwd:work,folders,skipPermissions:true},409)).code,'FOLDERS_PERMISSION_BYPASS');
  a.equal((await post({cwd:sub,folders},409)).code,'WORKSPACE_MISMATCH');
  const term=await post({kind:'cursor',cwd:work,folders});
  const proof=path.join(work,'applied.json');
  for(let n=0;n<80&&!fs.existsSync(proof);n++)await delay(35);
  a.deepEqual(JSON.parse(fs.readFileSync(proof,'utf8')),[sub]);
  const name='term:'+term.id,route='sessions/'+encodeURIComponent(name)+'/folders';
  const row=await call(route);
  a.deepEqual(row.referenceDirs,[sub]);
  a.equal(row.applied.method,'env');a.equal(row.applied.revision,1);
  await require('./native-workspace-hooks.cjs')({call,term,dir,h,key,relay});
  const next=await call(route,'PUT',{primaryCwd:sub,referenceDirs:[work],revision:1});
  a.equal(next.revision,2);a.equal(next.primaryCwd,sub);a.equal(next.applied.primaryCwd,work);
  const t=(await call('overview')).terms.find(v=>v.id===term.id);
  a.equal(t.folderContext?.hasPendingChanges,true);
  a.equal(t.cwd,work);
  const shared=await relay('full',{},200,'/api/'+route,'GET');
  a.deepEqual(shared,{sessionKey:name,revision:2,managed:true,referenceCount:1,trustState:'trusted',hasPendingChanges:true});
  await call(route,'PUT',{...folders,revision:1},409);
  a.equal(fs.readFileSync(path.join(sub,'note.md'),'utf8'),'local changes');
  console.log('PASS local folder identity, managed launch, pending edits, private relay summary and existing Git changes');
}
cases.seed=({dir})=>fs.writeFileSync(dir+'/cursor-agent.cmd','@echo off\r\n"'+process.execPath+
  '" -e "require(\'fs\').writeFileSync(\'applied.json\',process.env.HUB_REFERENCE_DIRS_JSON);setTimeout(()=>{},6400)"\r\n');
cases.relay=true;
require('./check-native-session-isolation.cjs')(cases);
