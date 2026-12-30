'use strict';
const a=require('node:assert/strict');
module.exports=async({host,key,api,state})=>{
  const sessionId=require('node:crypto').randomUUID();
  const b={sessionId,agent:'local',account:'fixture',model:'demo',question:'hold',stream:true};
  const path='transcript/sidechat';
  const send=(body)=>host.api(path,{method:'POST',headers:{'x-token':key,'content-type':'application/json'},
    body:JSON.stringify(body),signal:AbortSignal.timeout(6000)});
  const first=state.calls.length;
  for(const suffix of ['sse','cancel','resume']){
    const body={...b,callId:'dc-'+suffix};
    const r=await send(body);
    a.equal(r.status,200);
    a.match(r.headers.get('content-type'),/^text\/event-stream/);
    const reader=r.body.getReader();
    const decoder=new TextDecoder();
    let buf='',meta,reply='',final;
    while(!final){
      const {value,done}=await reader.read();
      a.equal(done,false);
      buf+=decoder.decode(value,{stream:true});
      for(let sep;(sep=buf.indexOf('\n\n'))>=0;){
        const block=buf.slice(0,sep);buf=buf.slice(sep+2);
        const type=block.match(/^event:\s*(.+)$/m)?.[1];
        if(!type)continue;
        const row=JSON.parse(block.match(/^data:\s*(.+)$/m)[1]);
        if(type==='meta'){meta=row;a.ok(meta.jobId);a.equal(meta.agent,'local');a.equal(meta.question,undefined)}
        else if(type==='delta'){
          a.ok(meta);
          reply+=row.text;
          if(reply==='처음🚀'){
            if(suffix==='cancel')await api({jobId:meta.jobId},200,{},{},path+'/cancel');
            else if(suffix==='resume'){
              await reader.cancel();
              state.release();
              for(let i=0;i<100;i++){
                const st=await api(null,200,{jobId:meta.jobId},{},path+'/status');
                if(st.status==='done'){final=st;reply=st.reply;break}
                await new Promise(resolve=>setTimeout(resolve,20));
              }
              a.ok(final);
            }else state.advance();
          }else if(reply==='처음🚀추가')state.release();
        }else{
          a.equal(type,suffix==='cancel'?'error':'done');
          final=row;
        }
      }
    }
    a.equal(final.jobId,meta.jobId);
    if(suffix==='cancel')a.ok(final.cancelled);
    else a.equal(reply,suffix==='sse'?'처음🚀추가완료':'처음🚀완료');
    a.equal(final.reply,reply);
    a.equal((await send(body)).status,409);
  }
  a.equal(state.calls.length,first+3);
  if(typeof WebSocket==='function'){
    const {jobId}=await api({...b,transport:'socket',callId:'dc-still-socket'},202,{},{},path);
    await require('./native-structured-socket.cjs')({jobId,key,host,state});
  }
};
