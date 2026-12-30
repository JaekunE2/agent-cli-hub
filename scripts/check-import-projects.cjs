'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {transfer}=require('./native-import-fixture.cjs');
const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-project-import-'));
const src=path.join(root,'이전 설치'),dst=path.join(root,'target');
const project={id:'my-project',name:'한글',cwd:src,agent:'agy',archivedAt:1,
  autopilot:true,decisions:' 테스트 ',versions:[{number:'1.0.0',goal:' 이관 '}],
  tasks:[{id:'first',title:'설계',stage:'done'},
    {id:'p',title:'구현',writePaths:['한글/src'],version:'1.0.0',after:['first','child']},
    {id:'child',parentId:'p',title:'테스트',writePaths:['한글/src/x'.normalize('NFD')],checks:['확인']}]};
const file=path.join(src,'data/projects.json');
const save=obj=>fs.writeFileSync(file,JSON.stringify(obj));
try{
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.mkdirSync(dst);
  for(const edit of [
    p=>p.id='constructor',p=>p.tasks.push({...p.tasks[0]}),
    p=>p.tasks[0].after=['p'],p=>p.tasks[1].parentId='child',
    p=>p.tasks[2].writePaths=['한글/src2/x'],p=>p.tasks[1].writePaths=['../x'],
    p=>p.tasks[1].writePaths=['.env'],p=>p.tasks[2].checks=['동일','동일']
  ]){
    const p=structuredClone(project);
    edit(p);save([p]);
    assert.throws(()=>transfer(src,dst));
    assert.deepEqual(fs.readdirSync(dst),[]);
  }
  save([project]);
  transfer(src,dst);
  const actual=JSON.parse(fs.readFileSync(path.join(dst,'data/projects.json')));
  // Captured from the previous portable project format.
  const expected={"projects":[{"name":"한글","cwd":src,"goal":"","autopilot":false,"decisions":"테스트","autoCloseDoneTerms":false,"agent":"agy","account":"","model":"","effort":"","termIds":[],"versions":[{"number":"1.0.0","goal":"이관","createdAt":0,"baseCommit":"","completedCommit":""}],"tasks":[{"id":"first","title":"설계","detail":"","stage":"done","kind":"plan","role":"","agent":"","account":null,"model":"","effort":"","parentId":"","version":"","autoExclude":false,"reviewStatus":"","mergeCommit":"","mergeApprovalNote":"","reviewPaused":false,"reviewNote":"","lastOutput":"","lastSessionId":"","worktreePath":"","retryCount":0,"termId":"","after":[]},{"id":"p","title":"구현","detail":"","writePaths":["한글/src"],"stage":"planned","kind":"dev","role":"","agent":"","account":null,"model":"","effort":"","parentId":"","version":"1.0.0","autoExclude":false,"reviewStatus":"","mergeCommit":"","mergeApprovalNote":"","reviewPaused":false,"reviewNote":"","lastOutput":"","lastSessionId":"","worktreePath":"","retryCount":0,"termId":"","after":["first","child"]},{"id":"child","title":"테스트","detail":"","checks":["확인"],"writePaths":["한글/src/x"],"stage":"planned","kind":"test","role":"","agent":"","account":null,"model":"","effort":"","parentId":"p","prerequisites":["first"],"version":"1.0.0","autoExclude":false,"reviewStatus":"","mergeCommit":"","mergeApprovalNote":"","reviewPaused":false,"reviewNote":"","lastOutput":"","lastSessionId":"","worktreePath":"","retryCount":0,"termId":"","after":[]}],"id":"my-project","revision":1}],"links":{},"hidden":[]};
  for(const key of ['archivedAt','pausedAt','updatedAt']){
    assert(actual.projects[0][key]>0);
    expected.projects[0][key]=actual.projects[0][key];
  }
  assert.deepEqual(actual,expected);
  console.log('PASS portable project parity, paused automation, normalized ownership and dependencies');
}finally{fs.rmSync(root,{recursive:true,force:true})}
