'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
exports.seed=dir=>{
  const cwd=path.join(dir,'workspace');
  const wiki=path.join(dir,'data','project-wiki');
  fs.mkdirSync(cwd);
  fs.mkdirSync(wiki,{recursive:true});
  const write=(file,data)=>fs.writeFileSync(path.join(dir,file),JSON.stringify(data));
  const note='## 작업 기준\n\n표와 그림을 포함한 확인 문서입니다.';
  const noteAt=Date.now();
  write('data/projects.json',{projects:[{id:'demo',name:'프로젝트',cwd,tasks:[]}],hidden:[]});
  write('session-groups.json',{version:1,groups:[{id:'team',name:'개발',color:'blue',note,noteAt}],
    assignments:{},groupOrders:{}});
  const key=crypto.createHash('sha256').update('demo').digest('hex');
  write('data/project-wiki/'+key+'.json',{id:'demo',note,noteAt,wiki:[],wikiVersions:[],wikiTrash:[]});
};
exports.body=async p=>{
  const image=await p.evaluate(async()=>{
    const canvas=document.createElement('canvas');
    canvas.width=480;canvas.height=144;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='aliceblue';ctx.fillRect(0,0,480,144);
    ctx.fillStyle='slateblue';
    for(const [i,h] of [60,86,106,68,42,76].entries())ctx.fillRect(i*75+22,127-h,54,h);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve));
    return (await import('/wiki-media.js')).upload(new File([blob],'주간 처리량.png',{type:'image/png'}));
  });
  return ['# 배포 검토','## 확인 절차','- [ ] 수동 확인\n- [x] 변경 검토',
    '| 항목 | 상태 | 기준 |\n| --- | --- | --- |\n| 절차 | 배포 후보 | 검증 통과 |\n| 결과 | 확인 필요 | IntegrationQA |',
    '> 배포 승인 전에 결과를 점검합니다.',image,'---',
    '[문서 보기]('+new URL(p.url()).origin+'/guide)','1. 문서 열기\n2. 내용 확인','- 수정\n- 배포',
    '한글과 English가 붙은 긴 이름입니다. '+'ProjectComponentReview절차'.repeat(12),
    '\x60\x60\x60js\nconst x = "'+'check'.repeat(38)+'";\n'+'// 검토\n'.repeat(10)+'\x60\x60\x60',
    '::토글 세부 항목 | 단계별 점검','::안내 검증이 끝나면 배포합니다.',
    '::카드 작업 메모 | 후속 단계','::탭 개발 | 적용 | 검증 | 점검 완료',
    '::단 계획 | 검토','::차트 시작 30 | 완료 70','::수식 x^2 + y^2 = z^2',
    '::연결 projects | demo | 프로젝트','::목차'].join('\n\n');
};
