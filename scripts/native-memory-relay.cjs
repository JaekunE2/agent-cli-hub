'use strict';
const a=require('node:assert/strict');
module.exports=async({get,host,key,cwd})=>{
  if(process.argv.includes('--merge-only'))return require('./native-project-merge.cjs')({host,get,key,cwd});
  if(process.argv.includes('--requests-only'))return require('./native-project-requests.cjs').remote({host,get,key,cwd});
  if(process.argv.includes('--version-only'))return require('./native-project-version-git.cjs')({cwd,get,key,host});
  if(process.argv.includes('--leader-only'))return require('./native-project-leader-relay.cjs')({cwd,get,key});
  const library='/api/shared-library',memory='/api/project-memory';
  const post=async(b,code=200,path=library,role='full')=>{
    const r=await get(path,{},'POST',role,Buffer.from(JSON.stringify(b)).toString('base64'));
    a.equal(r.status,code,path+' '+(b.action||''));
    const raw=r.body.toString('utf8');
    a.ok(!raw.includes(key)&&!raw.includes('TEST_PRIVATE_FOLDER'));
    return JSON.parse(raw);
  };
  await post({action:'list'},403,library,'readonly');
  const {binding}=await post({action:'list'});
  a.ok(binding);
  const request=async body=>host.api('shared-library',{method:'POST',
    headers:{'x-token':key,'content-type':'application/json'},body:JSON.stringify({binding,...body})});
  const local=await request({action:'save',title:'기기 내 문서',text:'메모\nC:\\TEST_PRIVATE_FOLDER\\draft.md'});
  a.equal(local.status,200);
  const state=await post({action:'list'});
  a.equal(state.local,false);
  a.equal(state.root,undefined);
  a.equal(state.wikiImport,false);
  const doc=state.pages.find(p=>p.id==='기기 내 문서.md');
  a.match(doc.text,/비공개/);
  a.equal(doc.revision,undefined);
  for(const action of ['bind','vaults','inspect','recall','chunk','original','clip','ocr']){
    await post({action,binding},403);
  }
  await post({action:'list',cwd},403);
  const text='합성 자료 https://example.invalid/source';
  const {id}=await post({action:'save',title:'공용 문서',text,binding});
  a.equal(id,'공용 문서.md');
  a.equal((await post({action:'list'})).pages.find(p=>p.id===id)?.text,text);
  const status=await get(memory,{},'GET','full');
  a.equal(status.status,200);
  a.equal(JSON.parse(status.body.toString('utf8')).root,undefined);
  for(const action of ['location','list','rebuild','auto','relocate','prepare','search','daily']){
    await post({action,cwd},403,memory);
  }
  const base={agent:'codex',question:'',allowReadTools:false,redactSecrets:true,fast:true};
  await post(base,400,'/api/transcript/sidechat');
  await post({...base,allowReadTools:true},403,'/api/transcript/sidechat');
  await post(base,403,'/api/transcript/sidechat','readonly');
  console.log('PASS full wiki relay, roles, workspace and path boundaries');
};
