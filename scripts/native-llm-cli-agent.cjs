'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
module.exports=async({calls,run,write,file,root,fail})=>{
  a.equal(await run('rules','edit','one\\ntwo'),'one\ntwo');
  a.equal(JSON.parse(await run('rules','--json')).rules,'one\ntwo\n');
  a.deepEqual(JSON.parse(await run('tools','list','--json')),[]);
  fs.mkdirSync(file('llm-tools/fixture'),{recursive:true});
  const tool={name:'fixture',language:'python',file:'main.py',
    description:'fixture',parameters:{type:'object',properties:{kind:{type:'string'}}}};
  const json='llm-tools/fixture/tool.json',code='llm-tools/fixture/main.py';
  write(json,JSON.stringify(tool));write(code,'# inert test fixture');
  a.equal(JSON.parse(await run('tools','show','fixture','--json')).approved,false);
  await run('tools','approve','fixture');
  const digest=crypto.createHash('sha256').update(JSON.stringify([tool.description,tool.parameters,'python',null]))
    .update('# inert test fixture').digest('hex').slice(0,16);
  a.equal(JSON.parse(fs.readFileSync(file(json))).approvedHash,digest);
  a.equal(JSON.parse(await run('tools','show','fixture','--json')).approved,true);
  await require('./native-llm-cli-review.cjs')({calls,root,run,file,fail});
  await require('./native-llm-cli-approved.cjs')({root,run,calls,file,write,fail,code,json});
  write(code,'# changed');
  a.equal(JSON.parse(await run('tools','show','fixture','--json')).approved,false);
  await fail('tools','show','..');
  const removed=JSON.parse(await run('tools','remove','fixture'));
  a.ok(fs.existsSync(file('llm-tools/'+removed.backup+'/main.py')));
  const opts=['--root',root,'--steps','3','--quiet'];
  a.equal(await run('agent','note.md',...opts),'공개😊');
  const request=calls.at(-1).body;
  a.match(request.messages[0].content,/one\ntwo/);
  a.equal(JSON.parse(request.messages.at(-1).content).text,'자료');
  a.equal(await run('agent','list',...opts),'공개😊');
  const files=calls.at(-1).body.messages.at(-1).content;
  a.match(files,/note\.md/);a.doesNotMatch(files,/config\.json/);
  await require('./native-llm-cli-workspace.cjs')({calls,root,run,write,file,fail});
  fs.linkSync(file('note.md'),file('hard.md'));
  for(const value of ['../note.md','hard.md','config.json','write'])await fail('agent',value,...opts);
  a.equal(fs.readFileSync(file('note.md'),'utf8'),'자료');
  await fail('agent','note.md',...opts,'--trust-new-tools');
  await fail('agent','note.md',...opts,'--allow-hub-actions');
};
