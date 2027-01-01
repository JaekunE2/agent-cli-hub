'use strict';
module.exports=state=>require('node:http').createServer(async(req,res)=>{
  if(req.url==='/api/show'&&state.efforts)return res.end(JSON.stringify({thinking:{values:state.efforts}}));
  const bytes=[];
  for await(const part of req)bytes.push(part);
  const body=JSON.parse(Buffer.concat(bytes).toString());
  state.calls.push(body);
  if(state.statuses?.[body.model]){
    res.writeHead(state.statuses[body.model]);
    return res.end('untrusted remote error');
  }
  const prompt=body.messages[0].content;
  const input=JSON.parse(prompt.slice(prompt.indexOf('\n')+1).split('\n')[0]);
  const answer={verdict:'APPROVE',reason:'evidence',
    checks:input.checks.map(v=>({id:v.id,verdict:'APPROVE',reason:'verified'}))};
  if(input.title==='card invalid')answer.checks=[];
  if(input.title==='card reject')answer.checks[0].verdict='REJECT';
  if(['card pending','card change'].includes(input.title))await new Promise(resolve=>(state.pause??=[]).push(resolve));
  res.writeHead(200,{'content-type':'application/json'});
  res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(answer)}}]}));
});
