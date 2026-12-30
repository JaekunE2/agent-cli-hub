'use strict';
module.exports=(b,res,state,line)=>{
  const last=b.messages.at(-1).content;
  const key=b.messages.findLast(m=>m.role==='user'&&typeof m.content==='string'&&m.content.startsWith('wire:'))?.content;
  if(!key)return false;
  if(key==='wire:busy'){
    res.writeHead(429);
    res.end('not-a-public-server-message');
    return true;
  }
  if(key==='wire:json'){
    res.writeHead(200,{'content-type':'application/json; charset=utf-8'});
    res.end(JSON.stringify({choices:[{message:{content:'nonstream answer'}}]}));
    return true;
  }
  res.writeHead(200,{'content-type':'text/event-stream'});
  if(key==='wire:channels'){
    res.write(line({reasoning:'private-fragment'}));
    res.write(line({content:'<|star'}));
    res.write(line({content:'t|>assistant<|channel|>analysis<|message|>private-fragment'}));
    state.release=()=>res.end(line({content:'<|start|>assistant<|channel|>final<|message|>공개'})+'data: [DONE]\n\n');
  }else if(key==='wire:empty'){
    res.end((b.tools?'':line({content:'recovered'}))+'data: [DONE]\n\n');
  }else if(key==='wire:internal'){
    res.end(line({content:'<think>private-fragment'})+'data: [DONE]\n\n');
  }else if(key==='wire:cr'){
    res.end((line({content:'정상'})+line({content:'😊'})+'data: [DONE]\r\n').replaceAll('\n',''));
  }else if(key.startsWith('wire:rounds')){
    const count=b.messages.filter(m=>m.role==='tool').length;
    if(!b.tools||count>=26)res.end(line({content:'summary '+count})+'data: [DONE]\n\n');
    else{
      const fn={name:'file_info',arguments:JSON.stringify({path:'note.md'})};
      const call={index:0,id:'t'+count,type:'function',function:fn};
      res.end(line({tool_calls:[call]})+'data: [DONE]\n\n');
    }
  }else res.end(line({content:last})+'data: [DONE]\n\n');
  return true;
};
