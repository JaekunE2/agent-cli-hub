'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');

module.exports=async({file,cwd,get})=>{
  // Imported cards are paused. The legacy file has no worktreeIsolation flag.
  const at=1700000000000;
  const data={links:{},hidden:[],projects:['p1','p2'].map(id=>({
    id,name:'한글',cwd,revision:1,updatedAt:at,pausedAt:at,agent:'codex',autopilot:false,
    tasks:[{id:'a',title:'구현',stage:'planned',checks:['상세 확인'],writePaths:['src/한글']}]
  }))};
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const save=()=>fs.writeFileSync(file,JSON.stringify(data));
  save();

  const base=id=>({id,name:'한글',cwd,revision:1,updatedAt:at,pausedAt:at,agent:'codex',
    autopilot:false,termIds:[],sessionIds:[],sessionRuns:[],resources:[],versions:[]});
  const task={id:'a',title:'구현',stage:'planned',version:'',lastSessionId:'',termId:''};
  const summary=id=>({...base(id),summaryOnly:true,tasks:[task]});
  const detail=id=>({...base(id),goal:'',account:'',model:'',effort:'',autoCloseDoneTerms:false,
    worktreeIsolation:false,subChats:{},attempts:[],
    tokens:{total:{input:0,output:0,cacheRead:0,cacheWrite:0,total:0},
      byAgent:{},byTask:{},byVersion:{},rollupByTask:{},sessions:0,unmeasured:0},
    tasks:[{...task,detail:'',kind:'dev',role:'',agent:'',account:null,model:'',effort:'',parentId:'',
      autoExclude:false,reviewStatus:'',mergeCommit:'',mergeApprovalNote:'',reviewPaused:false,
      reviewNote:'',lastOutput:'',worktreePath:'',retryCount:0,after:[],checks:['상세 확인'],writePaths:['src/한글']}]});
  for(const [query,rows] of [
    ['',[detail('p1'),detail('p2')]],['?board=.',[summary('p1'),summary('p2')]],
    ['?board=',[detail('p1'),summary('p2')]],['?board=p2',[summary('p1'),detail('p2')]]
  ]){
    const r=await get(query);
    a.equal(r.capabilities.readOnly,false);
    a.deepEqual(r.projects,rows);
  }
  const first=await get('?board=p2&rows=1');
  a.ok(first.rowRevision);
  a.deepEqual(first.projects,[summary('p1'),detail('p2')]);
  a.deepEqual((await get('?board=p2&rows='+first.rowRevision)).projects,[0,1]);
  a.deepEqual(JSON.parse(fs.readFileSync(file,'utf8')),data);
  data.projects[0]={id:'p1',name:'한글',cwd,autopilot:true,agent:'claude',model:'example',
    tasks:[{...data.projects[0].tasks[0],stage:'doing',lastSessionId:'hidden',lastRun:{apiChatId:'hidden'}}]};
  data.links.p1={ids:['hidden','ok'],tasks:{hidden:'a',ok:'a'},subChats:{a:[{id:'c',text:'private'}]}};
  data.hidden=['hidden'];
  save();
  const changed=await get('?board=p2&rows='+first.rowRevision);
  a.equal(changed.rowBase,first.rowRevision);
  a.equal(changed.projects[0].agent,'claude');
  a.equal(changed.projects[1],1);
  a.ok(!JSON.stringify(changed.projects).includes('hidden'));
  return {data,save};
};
