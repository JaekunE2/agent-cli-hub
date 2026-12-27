'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { agyBackgroundTasks } = require('../agy-background-tasks');

test('AGY scheduled follow-up does not keep a completed reply busy', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agy-reply-'));
  t.after(() => fs.rmSync(dir, {recursive:true,force:true}));
  const file = path.join(dir, 'transcript.jsonl');
  const events = [
    {type:'PLANNER_RESPONSE',step_index:168,tool_calls:[
      {name:'schedule',args:{Prompt:'check later'}},
      {name:'run_command',args:{CommandLine:'test'}}
    ]},
    ...[169,170].map(step_index=>({type:'GENERIC',step_index,status:'RUNNING',
      content:'Tool is running as a background task with task id: abc/task-'+step_index+'\nTask Description: shortened'})),
    {type:'PLANNER_RESPONSE',step_index:171,status:'DONE',content:'Final reply'}
  ];
  fs.writeFileSync(file,events.map(e=>JSON.stringify(e)).join('\n')+'\n');
  const active=()=>agyBackgroundTasks(file,'abc').filter(x=>!x.daemon && x.status==='running').map(x=>x.id);
  assert.deepEqual(active(),['agy-task:task-170']);
  fs.appendFileSync(file,JSON.stringify({type:'SYSTEM_MESSAGE',
    content:'[Message] sender=abc/task-170 priority=HIGH content=Task id "abc/task-170" finished with result:\nCommand exited with code 0.'})+'\n');
  assert.deepEqual(active(),[]);
  assert.equal(agyBackgroundTasks(file,'abc')[0].tool,'schedule');
});
