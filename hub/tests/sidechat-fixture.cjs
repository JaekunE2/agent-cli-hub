'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');

module.exports=async function verify(run,width=390){
  const {app,data}=await require('./chat-session-fixture')();
  const jobs=[],cancels=[],polls=[],errors=[];
  data.messages.splice(0,Infinity,...Array.from({length:500},(_,i)=>({role:i%4?'assistant':'user',text:'기록 '+i})));
  data.sidechat=async (url,req,res,json)=>{
    if(url.pathname.endsWith('/status')){
      const id=url.searchParams.get('jobId');
      polls.push(id);
      return json(jobs.find(j=>j.id===id).status);
    }
    let raw='';
    for await(const chunk of req)raw+=chunk;
    const payload=JSON.parse(raw);
    if(url.pathname.endsWith('/cancel')){
      cancels.push(payload.jobId);
      return json({ok:true});
    }
    const id='side'+jobs.length;
    res.writeHead(200,{'content-type':'text/event-stream'});
    const event=(kind,body)=>{
      if(!res.writableEnded&&!res.destroyed)res.write('event: '+kind+'\ndata: '+JSON.stringify(body)+'\n\n');
    };
    const status={jobId:id,status:'running',reply:'시작 '+id,ok:true};
    jobs.push({id,payload,status,
      delta:text=>{status.reply+=text;event('delta',{text})},
      finish:reply=>{Object.assign(status,{reply,status:'done'});event('done',status);res.end()},
    });
    event('meta',{jobId:id});
    event('delta',{text:status.reply});
    return true;
  };
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await b.newPage({viewport:{width,height:800},isMobile:width<600,hasTouch:width<600});
    p.setDefaultTimeout(8000);
    p.on('pageerror',e=>errors.push(e.message));
    await p.goto(app.url+'/?open=t:2&tab=chat');
    const feed=p.locator('.chat-scroll'),panel=feed.locator('.sidechat-pop'),field=panel.locator('[data-sc-in]');
    const open=(q='',quote='')=>feed.evaluate((el,a)=>el._openSideChat(...a),[q,quote]);
    const change=async id=>{
      await p.evaluate(id=>select({kind:'term',id},'chat'),id);
      await feed.locator('#chatMsgsHost .msg').first().waitFor({state:'attached'});
    };
    await feed.locator('[data-load-older]').waitFor();
    await run({p,feed,panel,field,open,change,jobs,polls,cancels});
    assert.deepEqual(errors,[]);
  }finally{
    jobs.forEach(j=>j.finish('종료'));
    await b.close();
    await app.close();
  }
};
