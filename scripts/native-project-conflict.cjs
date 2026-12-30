'use strict';
const a=require('node:assert/strict');
module.exports=async({h,post,work,card,wait})=>{
  const tasks=[
    card('clash',{writePaths:['sRC/lib']}),
    card('before',{writePaths:[]}),
    card('parent',{after:['before'],writePaths:[]}),
    card('child',{parentId:'parent',writePaths:[]})
  ];
  const {project}=await post('',{name:'공유 작업 폴더',agent:'codex',cwd:work,termIds:[],tasks});
  const start=taskId=>post('/start',{projectId:project.id,taskId},409);
  a.match((await start('clash')).error,/검토 중인 경로/);
  a.match((await start('child')).error,/선행 작업/);
  const p=(await (await h.api('projects?board='+project.id)).json()).projects.find(p=>p.id===project.id);
  a.equal(p.termIds.length,0);
  a.equal(p.fileRuns,undefined);
  const {project:r}=await post('',{name:'상위 작업 정리',agent:'codex',cwd:work,termIds:[],autopilot:true,
    tasks:[card('top',{writePaths:[],kind:'dev'}),card('item',{parentId:'top',stage:'done',writePaths:[]})]});
  const board=async()=>(await (await h.api('projects?board='+r.id)).json()).projects.find(p=>p.id===r.id);
  await wait(async()=>(await board()).tasks[0].stage==='review');
  const result=await (await h.api('projects/task-result?projectId='+r.id+'&taskId=top')).json();
  a.equal(result.responseReceived,true);
  a.match(result.output,/card item/);
  a.deepEqual((await board()).termIds,[]);
  console.log('PASS parent rollup uses completed child results without opening a terminal');
  console.log('PASS cross-project path conflicts and parent prerequisites before workspace capture');
};
