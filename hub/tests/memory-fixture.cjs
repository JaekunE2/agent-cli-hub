'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
module.exports=dir=>{
  const cwd=path.join(dir,'demo'),other=cwd+'-outside',sessions=path.join(dir,'.codex','sessions');
  const [a,b,off,hidden,archived,foreign]=Array.from({length:6},()=>crypto.randomUUID());
  const wiki=path.join(dir,'data','Hub Wiki','concepts');
  for(const name of [cwd,other,sessions,wiki])fs.mkdirSync(name,{recursive:true});
  const write=(name,value)=>fs.writeFileSync(path.join(dir,name),JSON.stringify(value));
  const decision='배포 기준은 반드시 검토 후 적용하기로 했습니다.';
  function log(id,value,base=cwd){
    const row=(role,text)=>({type:'response_item',timestamp:new Date().toISOString(),payload:{
      type:'message',role,phase:role==='user'?undefined:'final_answer',
      content:[{type:role==='user'?'input_text':'output_text',text}]}});
    const lines=[{type:'session_meta',payload:{cwd:base,id}},row('user',value),row('assistant','테스트 확인 완료')];
    fs.writeFileSync(path.join(sessions,'rollout-'+id+'.jsonl'),lines.map(r=>JSON.stringify(r)).join('\n')+'\n');
  }
  for(const id of [a,b])log(id,decision);
  for(const id of [off,hidden,archived,foreign])log(id,'배포 기준 미허용',id===foreign?other:cwd);
  write('data/projects.json',{projects:[{id:'demo',name:'테스트',cwd,tasks:[]}],hidden:[hidden]});
  write('data/session-archive.json',[archived]);
  write('session-groups.json',{version:1,groups:[{id:'team',name:'개발',color:'blue',noteAt:Date.now(),
    note:'# 그룹 위키 본문\n\n## 검토 절차\n\n빌드 후 검증을 수행합니다.'}],assignments:{['sid:'+a]:'team'},groupOrders:{}});
  write('data/shared-library.json',{recall:true});
  write('data/project-collab.json',{version:1,projects:{demo:{jointReviews:[{id:'meeting',projectId:'demo',
    title:'배포 검토',evidence:[{id:'e1',at:Date.now(),summary:'회의 발언, GPU 메모리 부족',fromAgent:'codex'}]}]}}});
  fs.writeFileSync(path.join(wiki,'배포.md'),'# 배포 안내서\n공용 위키 승인 가이드\npassword=syntheticPrivateValue');
  const file=path.join(cwd,'검토.md');
  fs.writeFileSync(file,'[00:02:12] 장애 검토 회의 발언, 보고서 확정');
  const link=visible=>write('artifacts-store.json',{[a]:{pinned:[{path:file,addedAt:Date.now()}],hidden:visible?[]:[file]}});
  link(true);
  return {a,b,cwd,other,decision,off,file,link};
};
