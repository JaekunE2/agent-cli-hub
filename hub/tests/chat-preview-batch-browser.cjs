'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');

(async()=>{
  const {app,data}=await require('./chat-session-fixture')();
  data.messages.splice(0,Infinity,...Array.from({length:80},(_,i)=>({
    role:i%2?'assistant':'user', text:i%2?'검토한 코드 file-'+i+'.js':'보고서 확인 '+i
  })));
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    for(const width of [390,1366]){
      const p=await b.newPage({viewport:{width,height:790},isMobile:width<500,hasTouch:width<500});
      p.setDefaultTimeout(6000);
      await p.goto(app.url+'/?open=t:2&tab=chat');
      await p.locator('#chatLiveHost .msg-live').waitFor();
      const result=await p.evaluate(async()=>{
        const sc=document.querySelector('.chat-scroll'), host=sc.querySelector('#chatMsgsHost');
        const frame=()=>new Promise(r=>requestAnimationFrame(r));
        await document.fonts.ready;
        for(let i=0;i<5;i++)await frame();
        const rows=[...host.querySelectorAll('.msg.assistant')].map(el=>({
          bubble:el.querySelector('.msg-bubble'),output:'검토한 코드 src/file.js'
        }));
        let loads=0,reads=0;
        const items=rows.map((_,i)=>({path:'D:/out/f'+i+'.zip',name:'f'+i+'.zip',kind:'file',ext:'zip'}));
        loadChatArtifactItems=async()=>{loads++;return items};
        const paint=()=>showChatArtifactPreviews(rows,'test','2',sc);
        await paint();
        const plain=loads;
        rows.forEach((row,i)=>row.output='[결과]('+items[i].path+')');
        const el=host.querySelector('[data-gi="36"]');
        el.scrollIntoView({block:'start'});
        const y=el.getBoundingClientRect().top;
        const rect=sc.getBoundingClientRect.bind(sc);
        sc.getBoundingClientRect=()=>{reads++;return rect()};
        const states=[];
        for(let i=0;i<3;i++){
          if(i===2)items.length=0;
          for(const row of rows)row.previous=row.bubble.parentElement.querySelector('.chat-result-previews');
          reads=0;
          await paint();
          const cost=reads;
          for(let k=0;k<5;k++)await frame();
          states.push([host.querySelectorAll('.chat-result-card').length,cost<=2,Math.abs(el.getBoundingClientRect().top-y)<2]);
        }
        return [plain,states];
      });
      assert.deepEqual(result,[0,[[40,true,true],[40,true,true],[0,true,true]]]);
      console.log('PASS artifact batch and reading position',width);
      await p.close();
    }
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
