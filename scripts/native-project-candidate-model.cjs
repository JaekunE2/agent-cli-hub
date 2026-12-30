'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async controls=>{
  const {api,cwd,dir}=controls;
  const calls=[];
  const fake=require('node:http').createServer(async(req,res)=>{
    let raw='';for await(const chunk of req)raw+=chunk;
    const msg=JSON.parse(raw).messages[0].content;
    calls.push(msg);
    const {direction,previousTest}=JSON.parse(msg.split('\n')[1]);
    const sign=direction==='second'?3:direction==='refine'?4:direction==='repair'&&!previousTest?0:2;
    const tasks=[{path:'example.cjs',content:'module.exports = '+sign+';\n'}];
    if(sign===3)tasks.push({path:'sample.json',content:'{"ok":true}\n'});
    if(direction==='escape')tasks.push({path:'../outside',content:'no'});
    if(direction==='tamper')tasks.push({path:'works.test.cjs',content:'no'});
    res.writeHead(200,{'content-type':'application/json'});
    res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({tasks})}}]}));
  });
  fake.listen(0,'127.0.0.1');
  await require('node:events').once(fake,'listening');
  try{
    const url='http://127.0.0.1:'+fake.address().port+'/v1';
    fs.writeFileSync(cwd+'/data/local-llm-servers.json',JSON.stringify([
      {id:'fixture',label:'test',url,protocol:'openai',models:['demo']}]));
    const {tests,options,accounts}=await api(null,200,'&tests=1');
    a.deepEqual(tests,['works.test.cjs']);
    a.ok(Array.isArray(accounts.codex));
    const agent=options.find(t=>t.cli==='local'&&t.model==='demo')?.id;
    a.equal(agent,JSON.stringify(['local','fixture','demo']));
    const start={action:'start',candidates:[agent,agent],path:tests[0],
      variants:[{direction:'first'},{direction:'second'}]};
    await api(start,403);
    a.equal(calls.length,0);
    const st=fs.statSync(dir,{bigint:true});
    const binding={path:dir,source:dir,key:process.platform==='win32'?dir.toLowerCase():dir,identity:st.dev+':'+st.ino};
    fs.writeFileSync(cwd+'/data/workspace-contexts.json',JSON.stringify({schemaVersion:1,
      trustedFolders:[{id:'trusted',binding}],sessionFolders:{},trustRevision:1}),{flag:'wx'});
    await require('./native-project-candidate-run.cjs')({...controls,calls,agent,start});
  }finally{fake.close()}
};
