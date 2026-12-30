'use strict';
const fs=require('node:fs'),os=require('node:os'),http=require('node:http');
const path=require('node:path'),a=require('node:assert/strict');
const exec=require('node:util').promisify(require('node:child_process').execFile);
const root=fs.mkdtempSync(path.join(os.tmpdir(),'native-llm-'));
const bin=path.resolve(process.argv[2]||'dist/native-target/debug/ccd.exe');
const calls=[];
const server=http.createServer(async(req,res)=>{
  a.equal(req.headers['x-token'],undefined);
  a.equal(req.headers.authorization,undefined);
  const chunks=[];
  for await(const data of req)chunks.push(data);
  const body=chunks.length?JSON.parse(Buffer.concat(chunks)):null;
  calls.push({url:req.url,body});
  require('./native-llm-cli-server.cjs')(req.url,body,calls,res);
});

(async()=>{
  try{
    await new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok));
    const url='http://127.0.0.1:'+server.address().port;
    const env={HUB_DIR:root,USERPROFILE:root,HOME:root,SystemRoot:process.env.SystemRoot};
    if(!env.SystemRoot)delete env.SystemRoot;
    const invoke=(args,input='')=>{
      const p=exec(bin,['llm',...args],{cwd:root,env,windowsHide:true});
      p.child.stdin.on('error',err=>{if(err.code!=='EPIPE')throw err});
      p.child.stdin.end(input);
      return p;
    };
    const run=async(...args)=>(await invoke(args)).stdout.trim();
    const file=name=>path.join(root,name);
    const write=(name,data)=>fs.writeFileSync(file(name),data);
    const fail=async(...args)=>a.rejects(invoke(args),e=>e.code===1&&e.stderr.length&&!e.stderr.includes('internal-only'));
    await fail('unconfigured');
    a.match(await run('models','--url',url),/● loaded\s+qwen4:test\s+1\.5GB/);
    write('config.json',JSON.stringify({llm:{url,model:'qwen4:test',fastModel:'quick'}}));
    const state={calls,invoke,run,write,file,root,fail};
    await require('./native-llm-cli-chat.cjs')(state);
    await require('./native-llm-cli-agent.cjs')(state);
    console.log('PASS native local LLM CLI, synthetic loopback');
  }finally{
    if(server.listening)await new Promise(ok=>server.close(ok));
    if(path.dirname(root)===os.tmpdir()&&path.basename(root).startsWith('native-llm-'))
      fs.rmSync(root,{recursive:true,force:true});
  }
})().catch(e=>{console.error(e.message);process.exitCode=1});
