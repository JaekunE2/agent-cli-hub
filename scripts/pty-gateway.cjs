'use strict';
const {Gateway}=require('../runtime/hub-native.node');
module.exports=(port,token,handle,snapshot)=>{
  let seq=0;
  const server=Gateway.open(port,token,(error,message)=>{
    if(error)throw error;
    if(message==='/events')return [seq,...snapshot()].join('\n');
    const split=message.indexOf('\n');
    let body;
    try {body=JSON.parse(message.slice(split+1));} catch {}
    if(!body||typeof body!=='object'||Array.isArray(body))return '400\n{"error":"Invalid request"}';
    const [code,data]=handle(message.slice(0,split),body);
    return code+'\n'+JSON.stringify(data);
  });
  return {port:server.port,close:()=>server.close(),publish(data){
    seq=(seq+1)>>>0;
    server.emit(seq,data);
  }};
};
