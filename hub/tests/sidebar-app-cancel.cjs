'use strict';
// Runs in the isolated page. A second pointer must not complete the first drag.
module.exports=end=>{
  const [from,to]=document.querySelectorAll('#side [data-app-drag]');
  const before=JSON.stringify(readSidebarAppOrder());
  const a=from.getBoundingClientRect(),b=to.getBoundingClientRect();
  const x=b.x+b.width/2,y=b.y+b.height*.75;
  const fire=(type,id=8,clientX=x,clientY=y)=>from.dispatchEvent(new PointerEvent(type,{
    pointerType:'touch',pointerId:id,isPrimary:id===8,clientX,clientY,button:0,bubbles:true
  }));
  fire('pointerdown',8,x,a.y+a.height/2);
  fire('pointermove');
  let marked=to.classList.contains('drop-after');
  if(end==='other'){
    fire('pointermove',9,innerWidth-1,2);
    fire('pointerup',9);
    marked=marked&&to.classList.contains('drop-after');
    fire('pointercancel');
  }else if(end==='outside'){
    fire('pointermove',8,innerWidth-1);
    fire('pointerup',8,innerWidth-1);
  }else if(end==='Escape'){
    from.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
    fire('pointerup');
  }else if(end==='blur'){
    window.dispatchEvent(new Event('blur'));
    fire('pointerup');
  }else fire(end);
  return {marked,clean:!document.querySelector('.side-drag-ghost,.is-side-dragging,.is-dragging,.drop-after,.drop-before'),
    unchanged:before===JSON.stringify(readSidebarAppOrder())};
};
