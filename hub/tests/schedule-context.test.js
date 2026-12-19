'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {scheduleContext}=require('../schedule-context');
const project={id:'p', name:'Demo',cwd:__dirname,versions:[{number:'1'},{number:'2'}],
  tasks:[{id:'t',title:'Login',prompt:'verify',version:'2'}]};
const projects={list:()=>[project]};

test('Scheduled tasks pass the selected card and reference paths to each runner',()=>{
  for(const cli of ['local','agy','codex','claude']){
    const target={cli,projectId:'p',taskId:'t',version:'2',referenceDirs:[__dirname]};
    const result=scheduleContext(target,projects);
    assert.deepEqual(result.validRefs,[__dirname]);
    assert.match(result.taskText,/v2 .*Login.*\nverify$/);
    assert.throws(()=>scheduleContext({...target,version:'1'},projects),{code:'TARGET_MISSING'});
    assert.throws(()=>scheduleContext({...target,referenceDirs:[__dirname,__filename]},projects),/참조 폴더 2/);
  }
});
