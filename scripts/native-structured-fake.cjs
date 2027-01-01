'use strict';
module.exports=state=>require('node:http').createServer(async(req,res)=>{
  if(req.url==='/api/show'&&state.efforts)return res.end(JSON.stringify({thinking:{values:state.efforts}}));
  if(req.url!=='/v1/chat/completions'){res.writeHead(404);return res.end()}
  let raw='';req.setEncoding('utf8');for await(const s of req)raw+=s;
  const b=JSON.parse(raw);state.calls.push(b);
  const last=b.messages.at(-1),s=last.content;
  if(b.stream===false&&s.includes('SKILL.md')&&s.includes('Return JSON only')){
    const content=JSON.stringify({tasks:[{answer:'fixture skill response'}]});
    return res.end(JSON.stringify({choices:[{message:{content}}]}));
  }
  const line=delta=>'data: '+JSON.stringify({choices:[{delta}]})+'\r\n\r\n';
  if(!Array.isArray(s)&&require('./native-structured-wire-fake.cjs')(b,res,state,line))return;
  res.writeHead(200,{'content-type':'text/event-stream'});
  const finish=content=>res.end(line({content})+'data: [DONE]\r\n\r\n');
  if(Array.isArray(s))return finish('image read');
  if(s.includes('Question: clarification-fixture\n'))return finish('HUB_NEEDS_INPUT: 어떤 항목을 살펴볼까요?');
  const smart=s.match(/^SMART (fixture|direct) \[Hub SMART ([\da-f]{24})\]/);
  if(smart){
    const mark=(p,msg)=>'[[HUB_PROGRESS|'+smart[2]+'|'+p+'|'+msg+']]\n';
    const startup=mark(43,'[Build] 검사 중');
    res.write(line({content:startup.slice(0,10)}));
    res.write(line({content:startup.slice(10)+'시작\n'}));
    const done=()=>finish(mark(100,'[Summary] 검사 완료')+'완료');
    if(smart[1]==='direct')return done();
    state.release=done;return;
  }
  if(last.role==='tool'&&s.startsWith('{"tools":')){
    const {tools}=JSON.parse(s);
    if(tools.length!==1||tools[0].name!=='lookup')return finish('unexpected list');
    const fn={name:tools[0].hubTool,arguments:'{"key":"fixture"}'};
    return res.end(line({tool_calls:[{index:0,id:'read',type:'function',function:fn}]})+'data: [DONE]\n\n');
  }
  if(last.role==='tool')return finish('read complete');
  if(s==='hold'||s.includes('Question: stop-fixture\n')){
    state.release=()=>finish('완료');
    state.advance=()=>res.write(line({content:'추가'}));
    const partial=Buffer.from(line({content:'처음🚀'}));
    const split=partial.indexOf('🚀')+1;
    res.write(partial.subarray(0,split));
    return setImmediate(()=>res.write(partial.subarray(split)));
  }
  if(b.model==='demo'&&s.includes('Question: mixed-review-fixture\n'))return finish('');
  if(s==='truncated')return res.end(line({content:'partial'}));
  if(s.startsWith('tool:')){
    const [,name,source]=s.split('|');
    const row=(fn)=>line({tool_calls:[{index:0,id:'demo',type:'function',function:fn}]});
    res.write(row({name,arguments:source.slice(0,2)}));
    return res.end(row({arguments:source.slice(2)})+'data: [DONE]\n\n');
  }
  finish('reply');
});
