const assert=require('node:assert/strict');
module.exports=async page=>{
  await page.setViewportSize({width:390,height:844});
  const result=await page.evaluate(async()=>{
    const host=document.body.appendChild(document.createElement('div'));
    host.style.cssText='position:fixed;inset:0;z-index:9999';
    let quotes=0,copies=0;
    for(const structured of [false,true]){
      const box=document.createElement('div');
      box.innerHTML='<div class="msg" '+(structured?'data-structured-row':'data-mi')+'="0"><span>test</span><button data-quote-mi data-msg-action="quote"></button><button data-copy-mi></button></div>';
      box.querySelector('button').onclick=()=>quotes++;
      box.querySelector('[data-copy-mi]').onclick=()=>copies++;
      HUB_UX.bindMessageSwipe(box);
      for(const [type,x] of [['touchstart',300],['touchmove',210],['touchend',210]]){
        box.querySelector('span').dispatchEvent(Object.assign(new Event(type,{bubbles:true}),{touches:[{clientX:x,clientY:50}]}));
      }
    }
    const WS=window.WebSocket;
    let ctl,ws;
    class Mock {
      static OPEN=1;readyState=1;
      constructor(url){if(!url.includes('id=qa-grid'))return new WS(url); ws=this;}
      emit(msg){this.onmessage({data:JSON.stringify(msg)})}
      send(data){const m=JSON.parse(data);if(m.type==='resize')setTimeout(()=>this.emit(m),10);}
      close(){}
    }
    try{
      window.WebSocket=Mock;
      ctl=mountManagedTermScreen(host,{gen:viewGen,embedded:true,t:{id:'qa-grid',agent:'codex',exited:null,cols:130,rows:20}});
      ws.emit({type:'resize',cols:130,rows:20});
      ws.emit({type:'data',data:'test'});
      const sizes=[];
      for(const h of [844,470,844]){
        host.style.height=h+'px';
        await new Promise(r=>setTimeout(r,400));
        const rect=s=>host.querySelector(s).getBoundingClientRect();
        sizes.push([rect('.xterm-screen').width/rect('#termwrap').width,rect('.xterm-screen').height/rect('#termwrap').height]);
      }
      return {quotes,copies,sizes,bar:!!host.querySelector('.tool-stream-host')};
    }finally{window.WebSocket=WS;ctl?.dispose();host.remove()}
  });
  console.log(JSON.stringify(result));
  assert.equal(result.quotes,2);
  assert.equal(result.copies,0);
  assert.equal(result.bar,false);
  assert.ok(result.sizes.flat().every(n=>n>.85&&n<=1));
};