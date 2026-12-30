'use strict';
module.exports=(url,b,calls,res)=>{
  const send=obj=>res.end(JSON.stringify(obj));
  const model={name:'qwen4:test',size:1500000000};
  if(url==='/api/ps')return send({models:[model]});
  if(url==='/api/tags')return send({models:[model,{name:'tiny',size:2000}]});
  if(url==='/api/show'){
    if(b.model==='offline')return res.writeHead(503).end('internal-only');
    if(b.model==='hold'&&calls.filter(c=>c.url===url&&c.body.model==='hold').length===1)
      return res.writeHead(503,{'x-llm-hold':'wait','retry-after':'1'}).end();
    if(b.model==='redirect')return res.writeHead(307,{location:'/bad'}).end();
    return send({capabilities:b.model==='plain'?[]:['thinking','vision','tools']});
  }
  if(url==='/v1/chat/completions')return send({
    choices:[{message:{content:'image answer',reasoning:'internal-only'}}],
    usage:{completion_tokens:2,prompt_tokens:7},
  });
  if(url!=='/api/chat')return res.writeHead(404).end();
  const prompt=b.messages.findLast(m=>m.role==='user').content;
  const content=b.format==='json'?'{"ok":true}':'공개😊';
  const final={done:true,message:{content},eval_count:8,eval_duration:1000000000,prompt_eval_count:10};
  if(b.stream===false){
    if(!b.tools||b.messages.at(-1).role==='tool'&&prompt!=='repeat')return send(final);
    if(prompt.startsWith('tool:'))return send({done:true,message:{role:'assistant',
      tool_calls:[{function:JSON.parse(prompt.slice(5))}]}});
    if(prompt==='repeat')return send({done:true,message:{role:'assistant',
      tool_calls:[{function:{name:'list_dir',arguments:{}}}]}});
    const name=prompt==='write'?'write_file':prompt==='list'?'list_dir':'read_file';
    const args={path:prompt==='write'?'note.md':prompt==='list'?'.':prompt};
    const call={function:{name,arguments:args}};
    return send({done:true,message:{role:'assistant',thinking:'internal-only',tool_calls:[call]}});
  }
  if(prompt==='truncated')return send({message:{content:'partial'}});
  if(prompt==='bad')return send({error:'internal-only'});
  const part=s=>JSON.stringify({message:{content:s,thinking:'internal-only'}})+'\n';
  const raw=Buffer.from(part('<thi')+part('nk>internal-only</think>')+JSON.stringify(final));
  const offset=raw.indexOf('😊');
  if(offset<0)return res.end(raw);
  res.write(raw.subarray(0,offset+1));
  setImmediate(()=>res.end(raw.subarray(offset+1)));
};
