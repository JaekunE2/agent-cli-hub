'use strict';
const {chromium}=require('playwright');
module.exports=async test=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  try {
    for(const width of [320,1280]){
      const p=await b.newPage({viewport:{width,height:740},hasTouch:width===320,isMobile:width===320});
      p.setDefaultTimeout(8000);
      const press=el=>width===320?el.tap():el.click();
      const items=['하나','둘'].map((text,i)=>({text,id:'q'+i,state:'queued',editable:true,afterTurn:true,
        revision:'r'+i,startedAt:42,blockedBy:'진행 중인 작업이 끝나면 전송'}));
      const writes=[], net={reads:0};
      await p.route('**/api/term/chat-queue**',async r=>{
        const body=r.request().postDataJSON();
        if(body) writes.push(body);
        else net.reads++;
        if(await net.handle?.(r,body)) return;
        if(body?.action==='edit'){
          const item=items.find(x=>x.id===body.id);
          item.text=body.text;
          item.revision+='x';
        }
        if(body?.action==='down')items.reverse();
        await r.fulfill({json:{ok:true,live:true,items}});
      });
      await p.goto(app.url);
      await p.waitForFunction(()=>booted);
      await p.evaluate(()=>{
        const root=window.q=document.body.appendChild(document.createElement('div'));
        root.style='position:fixed;inset:0;z-index:10000';
        const sync=mountChatQueue(root,{_liveChatHints:[]});
        window.bindQueue=(sessionId,queuedChatCount=2)=>sync({id:'51',sessionId,startedAt:42,queuedChatCount,queuedChatState:'queued'});
        bindQueue('one');
        root.openQueue();
      });
      const list=p.locator('[data-queue-id]');
      const input=p.locator('[data-hub-prompt-in]');
      const save=p.locator('.hub-prompt-dialog button[value=ok]');
      const edit=async (text,index=0)=>{
        await press(list.nth(index).locator('[data-queue-action=edit]'));
        await input.fill(text);
      };
      await test({p,width,items,writes,net,list,input,save,edit,press});
      console.log('PASS queue edit',width);
    }
  }finally{await b.close();await app.close()}
};
