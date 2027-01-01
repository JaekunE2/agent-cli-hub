'use strict';
const fs=require('node:fs');
function plan(dir,prompt){
  const {goal,size,name,existing,decisions}=JSON.parse(prompt.split('\n')[1]);
  const history=JSON.parse(prompt.split('Earlier conversation: ')[1]?.split('\n')[0]||'[]');
  fs.appendFileSync(dir+'/plans.jsonl',JSON.stringify({goal,size,name,existing,decisions,history})+'\n');
  const task=(title,after=[])=>({title,detail:'Verify result',kind:'dev',after,existingTaskId:'',writePaths:[],
    ...(size==='detailed'?{checks:['Check reset','Check zero results']}:{})});
  if(!prompt.includes('Act as the project lead.'))return {tasks:[{...task('Proposed design'),detail:'Before coding'}]};
  const answer={intent:'run',reply:'Work split',versionRequest:'',tasks:[task('Search fix'),task('Mobile check',[1])]};
  switch(goal){
    case 'Plan only':return {...answer,intent:'plan',reply:'Plan summary',tasks:[task('Proposed card')]};
    case 'How is it going?':return {...answer,intent:'answer',reply:'Progress summary',tasks:[]};
    case 'Start the existing manual card':return {...answer,tasks:[{...task('Manual card'),existingTaskId:'manual'}]};
    case 'Plan upgrading to 2.0.0':
    case 'Upgrade to 2.0.0 and update health behavior':
      return {...answer,intent:goal.startsWith('Plan')?'plan':'run',versionRequest:'2.0.0',tasks:[task('Update health display')]};
    case 'Create next version only':return {...answer,versionRequest:'next',tasks:[]};
    default:return answer;
  }
}
if(require.main===module)fs.writeFileSync('output.json',JSON.stringify(plan(__dirname,fs.readFileSync(0,'utf8'))));
module.exports=plan;
