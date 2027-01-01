'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({request,search,dir,data})=>{
  a.ok(path.basename(dir).startsWith('hub-phase-'));
  const file=name=>path.join(dir,'data',name);
  const save=(name,obj)=>fs.writeFileSync(file(name),JSON.stringify(obj));
  const read=name=>JSON.parse(fs.readFileSync(file(name),'utf8'));
  const source=async(query,type)=>{
    const result=await search(query);
    const item=result.items.flatMap(v=>v.sources).find(v=>v.type===type);
    a.ok(item,type);return item.key;
  };
  const removed=async(query,sourceKey)=>{
    a.deepEqual(await search(query,{sourceKey}),{unavailable:true});
    a.equal((await search(query)).items.length,0);
  };
  const wiki=await source('공용 위키 승인','wiki');
  const name=file('Hub Wiki/concepts/token=syntheticHiddenName.md');
  fs.writeFileSync(name,'대상위키문서');
  a.equal((await search('대상위키문서')).items.length,0);
  await request('save',{text:'기각검토 token=syntheticHiddenName'});
  a.equal((await search('기각검토')).items.length,0);
  save('shared-library.json',{recall:false});
  await removed('공용 위키 승인',wiki);
  const meeting=await source('GPU 메모리 부족','meeting');
  const projects=read('projects.json');
  projects.projects[0].archivedAt=Date.now();
  save('projects.json',projects);
  await removed('GPU 메모리 부족',meeting);
  const chat=await source('배포 기준','chat');
  save('session-archive.json',[...read('session-archive.json'),data.a,data.b]);
  await removed('배포 기준',chat);
  console.log('PASS wiki opt-out, sensitive filename, token assignment, archived project and session source revocation');
};
