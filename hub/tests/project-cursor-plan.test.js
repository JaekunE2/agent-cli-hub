'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {generatePlan,generateSubtasks}=require('../project-plan');
const providers=require('../structured-providers');

test('Cursor runs in read-only plan mode, sends schema and user input over stdin, validates every result',async t=>{
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'cursor-plan-'));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  const script=path.join(cwd,'planner.cjs');
  fs.writeFileSync(script,`
    const assert=require('node:assert/strict');
    assert.deepEqual(process.argv.slice(2),['--print','--mode','plan','--output-format','json']);
    const text=require('node:fs').readFileSync(0,'utf8');
    assert.ok(text.includes('한글&%TEST%'));
    const schema=JSON.parse(text.trim().split('\\n').at(-1));
    const task=title=>({title,detail:'detail',kind:'dev',after:[],existingTaskId:'',checks:['verify']});
    const tasks=[task('시작'),task('마무리')];
    const data=schema.properties.intent?{intent:'plan',versionRequest:'',reply:'hi',tasks}:{tasks};
    if(process.env.TEST_INVALID)tasks[0].after=[2];
    console.log(JSON.stringify({type:'result',subtype:'success',result:JSON.stringify(data)}));
  `);
  t.mock.method(providers,'cursorLaunch',(_exe,dir,env,args)=>({cmd:process.execPath,args:[script,...args],ownedWorker:true}));
  const p={name:'Demo',goal:'한글&%TEST%',agent:'cursor',termIds:[],cwd,tasks:[]};
  const r=await generatePlan('cursor',p,cwd,process.env);
  assert.equal(r.tasks[0].title,'시작');
  const turn=await generatePlan('cursor',{...p,leaderHistory:[],existingPlan:{tasks:[]}},cwd,process.env);
  assert.equal(turn.intent,'plan');
  const subtasks=await generateSubtasks('cursor',{...p,tasks:r.tasks},r.tasks[0],cwd,process.env);
  assert.equal(subtasks.tasks[0].parentId,r.tasks[0].id);
  await assert.rejects(generatePlan('cursor',p,cwd,{...process.env,TEST_INVALID:'1'}),/선행 작업/);
});
