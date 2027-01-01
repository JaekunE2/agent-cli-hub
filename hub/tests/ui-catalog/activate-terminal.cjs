'use strict';
const a=require('node:assert/strict');
const keys={'위로':'\x1b[A','아래로':'\x1b[B','왼쪽':'\x1b[D','오른쪽':'\x1b[C',
 Tab:'\t','Shift+Tab':'\x1b[Z',Esc:'\x1b',Enter:'\r'};

async function bottom(p,run){
 // Start above the last line so the button must actually move the viewport.
 await p.waitForFunction(()=>[...themedTerminals].some(t=>t.element?.closest('#termwrap')));
 await p.evaluate(()=>new Promise(resolve=>{
  const term=[...themedTerminals].find(t=>t.element?.closest('#termwrap'));
  term.write('terminal output\r\n'.repeat(160),()=>{term.scrollToTop();resolve()});
 }));
 const marker=p.locator('#btnTermFloatBottom');
 await marker.waitFor({state:'visible'});
 const result=await run();
 if(result.ok){
  await marker.waitFor({state:'hidden'});
  a(await p.evaluate(()=>{
   const b=[...themedTerminals].find(t=>t.element?.closest('#termwrap'))?.buffer.active;
   return b?.baseY>0&&b.viewportY===b.baseY;
  }));
  result.events.push('bottom-reached');
 }
 return result;
}

module.exports=async(fixture,p,row,open)=>{
 const expected=row.key==='button#tsend'?'\r':row.key==='button[data-key]'?keys[row.label]:null;
 const received=[];
 function observe(ws,req){
  const url=new URL(req.url,fixture.url);
  if(url.pathname!=='/ws/term'||url.searchParams.has('preview'))return;
  ws.on('message',data=>{
   const event=JSON.parse(data);
   if(event.type==='input')received.push(event.data);
  });
 }
 if(expected)fixture.ws.on('connection',observe);
 try{
  const result=await open(run=>row.key==='button#btnTermBottom'?bottom(p,run):run());
  if(expected&&result.ok){
   a.deepEqual(received,[expected]);
   result.events.push('key-received');
  }
  return result;
 }finally{fixture.ws.off('connection',observe)}
};
