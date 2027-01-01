'use strict';
const a=require('node:assert/strict'),run=require('./terminal-viewer-fixture');
async function check(mode){
  const width=['slow','failed'].includes(mode)?1280:390;
  await run(width,async({page:p,wire,raw,draft,dir,read,meta,screen,until})=>{
    const dock=Promise.withResolvers(),sent=[];
    await p.route('**/api/term/send',async r=>{
      sent.push(r.request().postDataJSON().text);
      await dock.promise;
      await r.fulfill({json:{ok:mode!=='failed',queued:mode==='queued'}}).catch(()=>{});
    });
    if(mode==='reject')await meta({workspaceFolders:{row:{primary:{
      source:dir,key:dir.toLowerCase(),path:dir,identity:'changed'},refs:[]}}});
    if(mode==='rebind')await require('./terminal-receipt-fixture.cjs')(p,
      ['/api/term/stream'],(body,path,method,native)=>native());
    try{
      wire.holdAck=true;
      await raw.press('a');
      await until(()=>wire.acks.length);
      a.equal(wire.acks[0].ok,mode!=='reject');
      await draft.fill('draft');
      await draft.press('Enter');
      await raw.press('Enter');
      if(mode==='session'){
        await p.evaluate(()=>select({kind:'home'}));
        await p.getByText('화면 전환으로 대기 중이던 터미널 입력을 취소했습니다.',{exact:true}).first().waitFor();
      }
      if(mode==='chat'){
        await p.locator('#bar [data-dock-toggle=chat]').click();
        await until(()=>wire.hidden);
      }
      if(mode==='close')await wire.close();
      if(mode==='slow')await p.getByText('이전 입력 접수 확인 중',{exact:true}).waitFor();
      a.deepEqual(sent,[]);
      if(!['session','close'].includes(mode))wire.release();
      const submit=!['reject','close','session'].includes(mode);
      if(submit)await until(()=>sent.length);
      if(mode==='rebind')await meta({sessionId:'replaced'});
      if(mode==='session')await screen();
      dock.resolve();
      if(mode==='queued')await p.getByText('메시지가 대기열에 있어 뒤따른 키 입력은 보내지 않았습니다.',{exact:true}).first().waitFor();
      const enter=['slow','chat'].includes(mode);
      if(enter)await until(()=>read('keys').includes('\r'));
      await p.waitForTimeout(250);
      a.deepEqual(sent,submit?['draft']:[],mode);
      a.equal(read('keys'),mode==='reject'?'':enter?'a\r':'a',mode);
      a.equal(await draft.inputValue(),submit&&mode!=='failed'?'':'draft',mode);
      console.log('PASS mixed Rust terminal input',mode);
    }finally{dock.resolve()}
  });
}
(async()=>{
  for(const mode of ['slow','reject','close','chat','session','queued','failed','rebind'])await check(mode);
})().catch(e=>{console.error(e);process.exitCode=1});
