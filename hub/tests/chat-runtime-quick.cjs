'use strict';
// Local Rust exposes SSE. Forward its packets unchanged through the browser's relay socket.
module.exports=async(page,server)=>{
  await page.routeWebSocket('**/ws/events',async ws=>{
    const stop=new AbortController();
    ws.onClose(()=>{stop.abort();void ws.close()});
    try{
      const r=await server.api('events',{signal:stop.signal});
      let pending='';
      for await(const text of r.body.pipeThrough(new TextDecoderStream())){
        const blocks=(pending+text).split('\n\n');
        pending=blocks.pop();
        for(const raw of blocks)ws.send(raw+'\n\n');
      }
    }catch(e){if(!stop.signal.aborted)throw e}
  });
  await page.addInitScript(()=>{
    window.QUICK_TUNNEL=true;
    window.WebSocket=class extends WebSocket{
      constructor(url,...rest){
        super(url,...rest);
        if(new URL(url).pathname==='/ws/events')window.socket=this;
      }
    };
  });
};
