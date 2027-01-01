'use strict';
const a=require('node:assert/strict');
module.exports=async(p,desktop)=>{
  const {height,clipped,overflow,scaled}=await p.evaluate(desktop=>{
    const view=document.querySelector('#view');
    const clipped=[],scaled=[];
    for(const {id,host} of minis){
      const frame=host.getBoundingClientRect();
      if(!desktop){
        if(frame.height!==1||getComputedStyle(host).visibility!=='hidden')clipped.push(id);
        continue;
      }
      const leaf=host.querySelector('.xterm-screen').getBoundingClientRect();
      if(leaf.width<=0||leaf.height<=0||leaf.left<frame.left-1||leaf.top<frame.top-1
        ||leaf.right>frame.right+1||leaf.bottom>frame.bottom+1)clipped.push(id);
      const m=new DOMMatrixReadOnly(getComputedStyle(host.querySelector('.mini-in')).transform);
      if(m.a!==m.d||m.a<=0||m.a>1||m.b||m.c)scaled.push(id);
    }
    return {height:view.scrollHeight,clipped,scaled,
      overflow:document.documentElement.scrollWidth>innerWidth+1||view.scrollWidth>view.clientWidth+1};
  },desktop);
  a.deepEqual(clipped,[],'preview bounds');
  a.deepEqual(scaled,[],'terminal aspect ratio');
  a.equal(overflow,false);
  return height;
};
