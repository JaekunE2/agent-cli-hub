'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const fixture=require('./phase-fixture.cjs');
function seed(dir){
  const data=require('./memory-fixture.cjs')(dir);
  const f=path.join(dir,'data','project-collab.json');
  const collab=JSON.parse(fs.readFileSync(f,'utf8'));
  const r=collab.projects.demo.jointReviews[0];
  Object.assign(r,{status:'open',agreements:[],openIssues:[]});
  r.evidence[0].fromSessionId=data.a;
  fs.writeFileSync(f,JSON.stringify(collab));
  fs.writeFileSync(path.join(dir,'data','Hub Wiki','concepts','기존자료.md'),'# 사전검토\n\n기존회의 문서의 변경 검토');
  const bucket=path.join(dir,'data','project-wiki');
  fs.mkdirSync(bucket,{recursive:true});
  const key=require('node:crypto').createHash('sha256').update('demo').digest('hex');
  fs.writeFileSync(path.join(bucket,key+'.json'),JSON.stringify({id:'demo',note:'## 기존 프로젝트\n\n빌드 후 검증',
    noteAt:1,wiki:[],wikiVersions:[],wikiTrash:[]}));
  return data;
}
fixture(seed,async({open,data,post,server})=>{
  const api=async(route,b)=>{
    const r=b?await post(route,b):await server.api(route);
    a.equal(r.status,200,route+' '+(b?.action||'')+' '+r.status);
    return r.json();
  };
  for(const width of [1280,390]){
    let external=0;
    const p=await open(width,async page=>{
      page.on('request',r=>{
        const url=new URL(r.url());
        if(/^https?:$/.test(url.protocol)&&url.hostname!=='127.0.0.1')external++;
      });
      await page.addInitScript(()=>{
        window.captureCalls=0;
        if(navigator.mediaDevices)navigator.mediaDevices.getUserMedia=async()=>{window.captureCalls++;throw Error('No capture')};
      });
    },width===390);
    const fit=async()=>a.equal(await p.evaluate(()=>Math.max(document.documentElement.scrollWidth-innerWidth,
      ...[...document.querySelectorAll('.drw-body')].map(el=>el.scrollWidth-el.clientWidth))),0);
    const ctx={p,api,fit,width,data};
    await require('./wiki-existing-editor.cjs')(ctx);
    await require('./wiki-existing-sources.cjs')(ctx);
    a.equal(external,0);
    a.equal(await p.evaluate(()=>window.captureCalls),0);
    console.log('PASS native wiki and minutes, no microphone or external request',width);
  }
}).catch(e=>{console.error(e);process.exitCode=1});
