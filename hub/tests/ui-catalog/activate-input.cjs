'use strict';
module.exports=async(el,info,mobile)=>{
 const opts={timeout:1900};
 if(info.tag==='select'&&info.choice!==undefined){
  await el.selectOption({index:info.choice},opts);
  return 'select';
 }
 if(!info.readonly){
  if(info.type==='datetime-local'){
   const due='2031-02-14T16:30';
   await el.fill(due,opts);
   if(await el.inputValue()!==due)throw Error('Deadline was not applied');
   return 'datetime';
  }
  if(info.type==='number'){
   const n=Math.max(Number(info.min||0),Math.min(Number(info.max||100),info.current?4:3));
   await el.fill(String(n),opts);
   return 'number';
  }
  if(info.editing||info.tag==='textarea'||info.tag==='input'&&['text','url','email','search','tel','password'].includes(info.type)){
   const value=info.type==='url'?'https://example.invalid':info.type==='email'?'test@example.invalid':'확인';
   await el.fill(value,opts);
   return 'fill';
  }
 }
 if(info.type==='range'){
  await el.press('ArrowRight',opts);
  return 'arrow';
 }
 if(mobile)await el.tap(opts);
 else await el.click(opts);
 return mobile?'tap':'click';
};
