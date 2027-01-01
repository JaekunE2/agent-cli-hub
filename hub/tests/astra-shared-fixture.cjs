'use strict';
const fs=require('node:fs'),path=require('node:path');
module.exports=function seed(dir){
  const parent=path.join(dir,'read-only');
  const root=path.join(dir,'data','Hub Wiki');
  for(const cat of ['concepts','raw','entities','comparisons','queries']){
    for(const base of [root,parent])fs.mkdirSync(path.join(base,cat),{recursive:true});
  }
  fs.writeFileSync(path.join(parent,'SCHEMA.md'),'sample');
  const note='배포 계획 · 점검 기준과 변경 사항';
  fs.writeFileSync(path.join(parent,'concepts','배포.md'),'---\ntitle: '+note+'\ntags: [테스트, 배포]\nconfidence: high\nsource: '+ '원문번호-'+'AB'.repeat(100)+'\n---\n\n배포 전 검토합니다.');
  fs.writeFileSync(path.join(root,'raw','일정.md'),'# 사전 검토 원문\n\n회의에서 합의한 검토 일정');
  for(let n=0;n<50;n++)fs.writeFileSync(path.join(root,'concepts',n+'.md'),'# 검토 절차 '+n+'\n\n안내');
  const main=path.join(root,'concepts','계획.md');
  fs.writeFileSync(main,'# '+note+'\n\n배포 전 점검과 검토 순서를 정리합니다.\n\n## 단계별 계획\n\n- 사전 검토\n- 환경 확인\n- 변경 사항 기록\n\n출처: [[raw/일정]]');
  fs.utimesSync(main,new Date(),new Date(Date.now()+3600000));
  const cwd=path.join(dir,'demo');
  fs.mkdirSync(cwd);
  fs.writeFileSync(path.join(dir,'data','projects.json'),JSON.stringify({projects:[{id:'demo',cwd,name:'검증',tasks:[]}]}));
  return {cwd,parent};
};

module.exports.isolate=async(p,parent)=>{
  await p.route('**/api/fs/dirs*',r=>r.fulfill({json:{current:parent,dirs:[]}}));
  await p.route('**/api/shared-library',r=>{
    const {action}=r.request().postDataJSON();
    const reply={jobs:{jobs:[]},ocr:{text:'합성 이미지'},clip:{type:'text/html',
      url:'https://sample.invalid/example',body:'<article>합성 원문</article>'}}[action];
    return reply?r.fulfill({json:reply}):r.continue();
  });
  await p.route('**/api/transcript/sidechat',r=>{
    const {question}=r.request().postDataJSON();
    const reply=question.includes('claims 각 문장')?'{"checks":[]}':
      question.includes('문서를 1~5개')?'{"pages":["concepts/통합.md"],"summary":"검토"}':
      question.includes('해당 주제의 최신 지식')?'합성 자료를 통합했습니다.':
      question.includes('문서 id를 최대')?'{"ids":["concepts/계획.md"]}':'배포 전 점검을 진행합니다. [[concepts/계획]]';
    return r.fulfill({json:{ok:true,reply}});
  });
  await p.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{
    writeText:async text=>window.testCopy=text
  }}));
};
