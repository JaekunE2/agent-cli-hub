'use strict';
module.exports=function input(core,error,require){
  function localAccess(req){
    const h=req?.headers,s=req?.socket;
    if(!h||!s||h['sec-fetch-site']==='cross-site'||require('./quick-gate').isGuest(req))return false;
    if(!Number.isInteger(s.localPort)||s.localPort<1||s.localPort>65535||
        typeof s.remoteAddress!=='string'||typeof h.host!=='string')return false;
    return core.localRequest(s.remoteAddress,s.localPort,h.host,Object.getOwnPropertyNames(h));
  }
  async function scheduleInput(req,operation){
    if(req.headers['content-type']?.split(';',1)[0].trim().toLowerCase()!=='application/json')
      throw error('INVALID_JSON','Expected application/json');
    function check(n){
      if(n>65536){
        req.resume();
        throw error('BODY_TOO_LARGE','Schedule request exceeds 64 KiB');
      }
    }
    check(Number(req.headers['content-length']));
    const chunks=[];
    let n=0;
    for await(const chunk of req.iterator({destroyOnReturn:false})){
      check(n+=chunk.length);
      chunks.push(chunk);
    }
    let value;
    try{value=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(Buffer.concat(chunks)))}
    catch{throw error('INVALID_JSON','Invalid JSON body')}
    const failure=core.scheduleInput(operation,JSON.stringify(value));
    if(failure)throw error(...failure);
    return value;
  }
  return {localAccess,scheduleInput};
};
