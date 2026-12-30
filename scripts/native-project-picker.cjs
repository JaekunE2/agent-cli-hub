'use strict';
// Fixed mock that receives input only through the fixture's isolated stdin.
const fs=require('node:fs'),a=require('node:assert/strict');
const root=process.env.USERPROFILE;
a.ok(root.includes('native-launch-')&&process.cwd().includes('hub-select-'));
a.equal(process.env.ACH_TERM_ID,undefined);
const schema=JSON.parse(fs.readFileSync('schema.json'));
a.deepEqual(schema.properties.tasks.items.properties.execution.enum,['test-choice@high']);
const prompt=fs.readFileSync(0,'utf8');
a.match(prompt,/check only/);
fs.appendFileSync(root+'/picks','pick\n');
const execution=prompt.includes('bad-choice')?'unknown@ultra':'test-choice@high';
fs.writeFileSync('output.json',JSON.stringify({tasks:[{execution,selectionReason:'검증에 필요한 추론 강도'}]}));
