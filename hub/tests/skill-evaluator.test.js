'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const check=require('../vault-skill-check');
const report=require('../skill-report');

test('only saved names or bounded drafts are evaluated',async()=>{
  const vault={getState:()=>({skills:[]})};
  for(const name of ['..','a/b','C:\\anything','.. ','aux','.','missing'])
    await assert.rejects(check(vault,name));
  await assert.rejects(check(vault,'test',false,'x'.repeat(250001)));
});
test('summary preserves incomplete checks and harness effects without raw source',()=>{
  const c=report({overall_status:'incomplete',quality_summary:[{overall_score:92.5}],
    incomplete_scans:['scanner'],results:[{validator:'Harness Compatibility',
      success_details:[{metadata:{harnesses:['codex','claude-code']}}],
      findings:[{metadata:{harness:'codex',effect:'degraded'},line_content:'private'},
        {category:'SECURITY',message:'private',suggestion:'private'}]}]});
  assert.equal(c.status,'incomplete');
  assert.equal(c.score,92.5);
  assert.deepEqual(c.profiles[0].notes,['degraded']);
  assert.equal(JSON.stringify(c).includes('private'),false);
});

test('report keeps later errors without exposing the source',()=>{
  const findings=Array.from({length:13},(_,i)=>({category:'SCHEMA',check_name:'yaml_syntax',
    line_number:i+1,severity:i===12?'high':'low',suggestion:'Fix syntax',line_content:'private'}));
  const c=report({results:[{validator:'Schema',findings}]});
  assert.equal(c.issues.length,13);
  assert.equal(c.issues.at(-1).line,13);
  assert.equal(JSON.stringify(c).includes('private'),false);
});
