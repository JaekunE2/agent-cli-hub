'use strict';
// Synthetic CLI responses for the isolated Rust planner. No user files or network.
const fs=require('node:fs');
const raw=fs.readFileSync(0,'utf8');
const {goal,subtasks}=JSON.parse(raw.split('\n')[1]);
fs.appendFileSync(__dirname+'/plans.jsonl',JSON.stringify({goal,subtasks})+'\n');
const first={title:'Proposed design',detail:'Read',kind:'dev',after:[],writePaths:[],checks:['Check result']};
const second={...first,title:'Inspect details',after:[1]};
const reply=raw.includes('Act as the project lead.')
  ?{intent:'answer',reply:'Ready',tasks:[],versionRequest:''}
  :{tasks:subtasks?[first,second]:[first]};
fs.writeFileSync('output.json',JSON.stringify(reply));
