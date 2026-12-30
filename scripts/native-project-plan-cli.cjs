'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
const root=process.env.USERPROFILE;
a.ok(root.includes('native-launch-')&&process.cwd().includes('hub-select-'));
a.equal(process.env.ACH_TERM_ID,undefined);
const schema=JSON.parse(fs.readFileSync('schema.json')).properties.tasks;
const prompt=fs.readFileSync(0,'utf8');
a.match(prompt,/Plan only/);
if(prompt.includes('focus-fixture')){
  const data=JSON.parse(prompt.split('\n').at(-1));
  a.equal(data.files[0],'src/session.rs');
  a.ok(data.files.includes('src/parallel.rs')&&data.files.includes('tests/parallel.spec.ts'));
  a.doesNotMatch(prompt,/SECRET_CONTENT_NOT_FOR_PLANNING|private-key\.js|secret\.ts|target\/|data\/hidden|\.token/);
}
a.ok(!prompt.includes(fs.readFileSync(root+'/.token','utf8')));
fs.appendFileSync(root+'/plans','plan\n');
const sub=schema.minItems===2;
const row=(title,after)=>({
  title,detail:'check only',kind:'dev',after,writePaths:['src/a.js'],checks:['읽기 검증'],
  ...(schema.items.properties.execution&&{execution:'test-choice@high',selectionReason:'테스트 중요도'}),
  ...(schema.items.properties.existingTaskId&&{existingTaskId:''}),
  apiExecution:{agent:'local',model:'discard'},account:'discard'
});
const tasks=[row('설계',[])];
if(schema.maxItems>1)tasks.push(row(sub?'하위 구현':'구현',[1]));
if(prompt.includes('invalid-path'))tasks[0].writePaths=['../outside'];
if(prompt.includes('wrong-order'))tasks[0].after=[2];
setTimeout(()=>fs.writeFileSync('output.json',JSON.stringify({tasks})),130);
