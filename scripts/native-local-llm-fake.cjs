'use strict';
const names=['read_file','search','write_file','apply_patch','run_command','verify'];
const args=[
  {file_path:'sample.txt',head:null},{pattern:'amber',directory:' '},{path:'sample.txt',text:'amber\n'},
  {diff:'*** Begin Patch\n*** Update File: sample.txt\n@@\n-amber\n+blue\n*** End Patch'},
  {executable:'node',arguments:['--version'],script:null},
];
module.exports=state=>require('node:http').createServer(async(q,r)=>{
  const json=v=>r.end(JSON.stringify(v));
  if(q.url==='/api/tags')return json({models:[{name:'local'},{name:'local'},{name:'m-cloud'}]});
  if(q.url==='/v1/models')return json({data:[
    {id:'qwen/qwen4:9b',max_model_len:16000},{id:'gpt-oss'},{id:'gemma-4'}]});
  if(q.url==='/redirect/api/tags'){
    r.writeHead(302,{location:'/api/tags'});return r.end();
  }
  if(q.url==='/api/show')return json({thinking:{values:[false,true,'high','high','unknown']}});
  if(q.url!=='/v1/chat/completions'){r.writeHead(404);return r.end()}
  let data='';q.setEncoding('utf8');for await(const chunk of q)data+=chunk;
  const index=state.calls.length%6;
  state.calls.push(JSON.parse(data));
  if(state.http){r.writeHead(state.http);return r.end()}
  const line=delta=>'data: '+JSON.stringify({choices:[{delta}]})+'\n\n';
  r.writeHead(200,{'content-type':'text/event-stream'});
  if(state.invalid){
    const call=(name,args)=>({tool_calls:[{function:{name,arguments:args}}]});
    r.write(line([
      {content:'do-not-forward'},call('search','{'),call('read_file',{}),
      call('apply_patch',{patch:'do-not-forward'}),
      call('run_command',{command:'node',arguments:['--version'],executable:'other'}),
      {content:'green'},
    ][index]));
  }else if(index===5)r.write(line({content:'blue'}));
  else{
    const call=fn=>line({tool_calls:[{index:0,type:'function',function:fn}]});
    const arg=JSON.stringify(args[index]);
    r.write(call({name:names[index],arguments:arg.slice(0,5)}));
    r.write(call({arguments:arg.slice(5)}));
  }
  r.end('data: [DONE]\n\n');
});
