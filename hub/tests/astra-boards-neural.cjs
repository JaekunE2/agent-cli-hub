'use strict';
// With reduced motion the canvas is still, but a node can land behind a label.
module.exports=()=>{
  const canvas=document.querySelector('canvas.nx-field');
  const field=canvas.getBoundingClientRect(),ctx=canvas.getContext('2d');
  ctx.save();
  ctx.setTransform(canvas.width/field.width,0,0,canvas.height/field.height,0,0);
  ctx.fillStyle=getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
  ctx.globalAlpha=.85;
  const targets=document.querySelectorAll('.cw-bar [data-cal],.cw-bar b');
  if(targets.length!==4)throw Error('Expected the three calendar modes and count');
  for(const target of targets){
    const text=document.createRange();
    text.selectNodeContents(target);
    const r=text.getBoundingClientRect();
    ctx.beginPath();
    ctx.arc(r.x+r.width/2-field.left,r.y+r.height/2-field.top,3,0,2*Math.PI);
    ctx.fill();
  }
  ctx.restore();
};
