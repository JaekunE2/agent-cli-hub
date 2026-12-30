'use strict';
module.exports=async function fixture(test){
  const state={checks:0,reports:0,writes:0,bad:false};
  const account={id:'a',token:'fake',extra:'private',meters:[{usedPercent:42,extra:'private'}]};
  const http=require('node:http').createServer((req,res)=>{
    req.resume();
    const send=data=>res.end(JSON.stringify(data));
    if(req.url==='/api/meta'){
      state.checks++;
      return send(state.invalid?{}:{shareMode:false,readOnly:false});
    }
    if(req.url.startsWith('/api/usage')){
      state.reports++;
      state.last=req.url;
      const reply=()=>state.bad?res.end('bad'):send({accounts:[account]});
      if(state.delay)return state.delay(reply);
      return setTimeout(reply,40);
    }
    if(req.url==='/api/accounts'&&req.method==='GET')
      return send({accounts:[account],detected:[],autoDetect:true});
    if(req.headers['x-dashboard']==='1'&&
       (req.method==='DELETE'&&req.url==='/api/accounts/a'||req.method==='POST'&&req.url==='/api/accounts')){
      state.writes++;
      return send({ok:true,extra:'private'});
    }
    res.writeHead(400);
    send({error:'private'});
  });
  await new Promise(resolve=>http.listen(0,'127.0.0.1',resolve));
  try{await test('http://127.0.0.1:'+http.address().port,state)}
  finally{http.close();http.closeAllConnections()}
};
