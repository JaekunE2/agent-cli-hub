'use strict';
const crypto=require('node:crypto'),fs=require('node:fs'),a=require('node:assert/strict');
module.exports=(cwd,save,now)=>{
  const id='work-project',number='1.0.0',commit='a'.repeat(40);
  save('data/projects.json',{hidden:['excluded'],projects:[{
    id,name:'Local project',agent:'codex',cwd,updatedAt:now-1,
    tasks:[{id:'edit',title:'Apply',version:number}],
    versions:[{number,goal:'First',createdAt:now-100,completedCommit:commit}]
  }],links:{[id]:{attempts:[
    {taskId:'edit',sessionId:'included',agent:'codex',startedAt:now-40,endedAt:now-30,exitCode:1},
    {taskId:'edit',sessionId:'excluded',agent:'codex',startedAt:now-20,endedAt:now-10,exitCode:0}
  ]}}});
  fs.mkdirSync(cwd+'/data/project-releases',{recursive:true});
  const filename=crypto.createHash('sha256').update(id).digest('hex');
  save('data/project-releases/'+filename+'.json',{[number]:{commit,at:now-5}});
  return result=>{
    const list=result.rows.filter(r=>r.kind==='projects'&&r.id===id);
    a.deepEqual(list.map(r=>r.state),['projectUpdated','deployed','failed','versionCreated']);
    a.equal(list[2].action,'Apply');
    a.equal(list[2].at,now-30);
    a(!JSON.stringify(list).includes('excluded'));
  };
};

