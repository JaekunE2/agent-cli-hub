'use strict';
// The ordinary app is isolated, even if it requests the same pane as the native team.
const a=require('node:assert/strict');
module.exports=async({server,dir})=>{
  const res=await server.api('webapps/ordinary/view/?integrated&compact=1');
  a.equal(res.status,200);
  const html=await res.text();
  a.match(html,/<iframe[^>]+credentialless src="http:\/\/localhost:43890\/"/);
  a.doesNotMatch(html,/integrated|client\.js|team|token/i);
  const prior={HUB_DIR:process.env.HUB_DIR,CCD_PORT:process.env.CCD_PORT};
  try{
    process.env.HUB_DIR=dir;
    process.env.CCD_PORT=String(server.port);
    const {handler}=await import('../../apps/ai-relay/http.mjs');
    const serve=handler(false,()=>{throw Error('No live API')});
    for(const [hostname,expected] of [['localhost',403],['127.0.0.1',200]]){
      const req={method:'GET',headers:{host:hostname+':43890'},url:'/',socket:{localPort:43890}};
      let code;
      await serve(req,{setHeader(){},writeHead(n){code=n;return this},end(){}});
      a.equal(code,expected);
    }
  }finally{
    for(const [k,v] of Object.entries(prior))if(v==null)delete process.env[k];else process.env[k]=v;
  }
  console.log('PASS ordinary app isolation and loopback host boundary');
};
