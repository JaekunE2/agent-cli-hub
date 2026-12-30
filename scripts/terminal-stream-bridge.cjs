'use strict';
module.exports=core=>function subscribe(hub,t,ws,url,answer){
  const q=url.searchParams,delta=q.get('delta')==='1';
  const agent=answer&&hub.agentOf(t);
  const current=()=>hub.terms.get(t.id)===t&&
    (!q.has('start')||q.get('start')===String(t.startedAt||t.meta?.spawnedAt||0))&&
    (!q.has('pid')||q.get('pid')===String(t.pid));
  if(!current()){
    ws.once('error',()=>{});
    ws.close(4009,'Terminal changed');
    return true;
  }
  if(answer){
    if(!q.has('start')||!['claude','codex'].includes(agent)||t.exited!==null||!t.vt?.onWriteParsed){
      ws.close();
      return true;
    }
  }else if(q.get('text')!=='1'||!t.vt?.onWriteParsed)return false;
  const stream=new core.TerminalStream();
  let timer,stopped=false;
  const schedule=()=>{if(!stopped&&!timer)timer=setTimeout(send,100)};
  const viewer={readOnlyTermViewer:true,textPreview:true,send:schedule,close:()=>ws.close()};
  const parsed=t.vt.onWriteParsed(schedule);
  const sized=!answer?t.vt.onResize?.(schedule):null;
  const stop=()=>{
    if(stopped)return;
    stopped=true;
    clearTimeout(timer);
    parsed.dispose();
    sized?.dispose();
    if(!answer)t.clients.delete(viewer);
  };
  function send(){
    timer=null;
    if(stopped||ws.readyState!==1)return stop();
    if(!current()||answer&&(t.exited!==null||agent!==hub.agentOf(t))){
      stop();
      return ws.close(4009,'Terminal changed');
    }
    if(t.restoring||ws.bufferedAmount>64000)return schedule();
    let frame;
    if(answer)frame=stream.answer(hub.readTerm(t,80),agent,t.lastInputAt||0,delta);
    else{
      const b=t.vt.buffer.active,lines=[];
      for(let i=b.baseY||0;i<b.length;i++)lines.push(b.getLine(i)?.translateToString(true,0,t.vt.cols)||'');
      frame=stream.preview(lines,t.exited);
    }
    if(frame)ws.send(frame);
    if(t.exited!=null){stop();ws.close()}
  }
  ws.once('close',stop);
  ws.once('error',stop);
  if(answer)schedule();
  else{t.clients.add(viewer);send()}
  return true;
};
