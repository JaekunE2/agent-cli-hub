'use strict';
const fs=require('node:fs'),path=require('node:path');
const script='node_modules/typescript/bin/tsc';
const args=i=>[i===11?'regular.cjs':script,String(i)];
// Run only these synthetic Node scripts. No package manager, real compiler or external server.
const source=[
  "const i=Number(process.argv[2]);",
  "const error='private-fixture/'+i+'/code.ts('+i+',1): error TS2322: synthetic-private';",
  "console.error('Bearer '+'k'.repeat(28));",
  "if(i!==9){console.error(error);console.log(error)}",
  "if(i<=2)console.log('error TS2307: Cannot find module demo');",
  "if(i===1)console.log('error LNK1104: cannot open file');",
  "if(i===2)console.log('MSBUILD : error MSB1001: config file');",
  "process.exitCode=i===10?0:2;"
].join('\n');

module.exports=()=>{
  const state={args,results:[],limit:1};
  state.fake=require('node:http').createServer(async(req,res)=>{
    if(req.url==='/api/show'&&req.method==='POST')return res.end(JSON.stringify({thinking:{values:['low','high']}}));
    if(req.url!=='/v1/chat/completions'||req.method!=='POST'){res.writeHead(404);return res.end()}
    let body='';req.setEncoding('utf8');for await(const s of req)body+=s;
    const last=JSON.parse(body).messages.at(-1);
    if(last.role==='tool'){
      const [raw,...lines]=last.content.split('\n');
      const {ok,exitCode,stderr}=JSON.parse(raw);
      state.results.push({ok,exitCode,hint:lines.join('\n'),masked:stderr.includes('REDACTED')});
    }
    const i=state.results.length+1;
    const fn={name:'run_command',arguments:JSON.stringify({command:process.execPath,args:args(i)})};
    const delta=i>state.limit?{content:'complete'}:{
      tool_calls:[{index:0,id:'attempt-'+i,type:'function',function:fn}]};
    res.writeHead(200,{'content-type':'text/event-stream'});
    res.end('data: '+JSON.stringify({choices:[{delta}]})+'\r\n\r\ndata: [DONE]\r\n\r\n');
  });
  state.seed=async dir=>{
    const cwd=path.join(dir,'private-fixture');
    fs.mkdirSync(path.dirname(path.join(cwd,script)),{recursive:true});
    for(const name of [script,'regular.cjs'])fs.writeFileSync(path.join(cwd,name),source,{flag:'wx'});
    state.fake.listen(0,'127.0.0.1');
    await require('node:events').once(state.fake,'listening');
    const url='http://127.0.0.1:'+state.fake.address().port;
    fs.writeFileSync(dir+'/data/local-llm-servers.json',JSON.stringify([
      {id:'fixture',label:'fixture',url,models:['gpt-oss']}]));
    return cwd;
  };
  return state;
};
