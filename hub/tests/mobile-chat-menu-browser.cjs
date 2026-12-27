'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const f=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 try {
 const p=await b.newPage({isMobile:true,hasTouch:true,viewport:{width:390,height:805}});
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 p.setDefaultTimeout(9000);
 await p.route('**/api/overview',r=>r.fulfill({json:{terms:[{id:'2',title:'Chat',agent:'codex',cwd:'D:/demo',sessionId:'aaaaaaaa-bbbb-cccc-dddd-000000000001',exited:null}],live:[],consoles:[]}}));
 await p.goto(f.url);
 await p.waitForFunction(()=>booted&&state.terms.length);
 await p.evaluate(()=>select({kind:'term',id:'2'},'chat',true));
 const bubble=p.locator('.msg.user[data-gi] .msg-bubble').last();
 const input=p.locator('[data-chat-prompt]').last();
 await bubble.waitFor(); await input.waitFor();
 await p.waitForTimeout(1300);
 const c=await p.context().newCDPSession(p);
 const touch=(type,points=[])=>c.send('Input.dispatchTouchEvent',{type,touchPoints:points});
 async function hold(loc,delta=0){
   const r=await loc.boundingBox();
   const pt={x:r.x+r.width/2,y:r.y+r.height/2};
   await touch('touchStart',[pt]);
   if(delta) await touch('touchMove',[{...pt,y:pt.y+delta}]);
   await p.waitForTimeout(690);
   await touch('touchEnd');
   await p.waitForTimeout(250);
 }
 const menu=p.locator('.more-menu');
 await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{
   readText:async()=> '붙여 넣은 내용',writeText:async s=>{window.copied=s}
 }}));
 await hold(bubble);
 assert.equal(await menu.count(),1);
 assert.equal(await menu.locator('[role=menuitem]').count()>=4,true);
 await menu.getByText('내 메시지 복사').tap();
 await p.waitForFunction(()=>window.copied==='AGY test history');
 await input.fill('안녕 ');
 await hold(input);
 assert.ok(await menu.evaluate(m=>m.getBoundingClientRect().bottom<innerHeight));
 await menu.getByText('붙여넣기').tap();
 assert.equal(await input.inputValue(),'안녕 붙여 넣은 내용');
 await hold(input);
 await menu.getByText('전체 선택').tap();
 await hold(input);
 await menu.getByText('잘라내기').tap();
 assert.equal(await input.inputValue(),'');
 assert.equal(await p.evaluate(()=>window.copied),'안녕 붙여 넣은 내용');
 await input.evaluate(el=>{
   navigator.clipboard.read=async()=>[new ClipboardItem({'image/png':new Blob(['fixture'],{type:'image/png'})})];
   document.addEventListener('paste',e=>{
     e.stopPropagation();e.preventDefault();window.image=e.clipboardData.files[0]?.type;
   },{capture:true,once:true});
 });
 await hold(input);
 await menu.getByText('붙여넣기').tap();
 await p.waitForFunction(()=>window.image==='image/png');
 await hold(bubble,30);
 assert.equal(await menu.count(),0);
 await hold(bubble);
 await menu.getByText('이 메시지 참조').tap();
 await p.waitForSelector('[data-chat-quote]:visible');
 await p.evaluate(()=>{ navigator.clipboard.read=async()=>{throw Error('denied')}; });
 await input.fill('보존할 초안');
 await hold(input);
 await menu.getByText('붙여넣기').tap();
 await hold(input);
 assert.equal(await menu.count(),0);
 assert.equal(await input.inputValue(),'보존할 초안');
 assert.deepEqual(errors,[]);
 console.log('PASS long press, paste, cut, quote and scroll');
  } finally {await b.close();await f.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
