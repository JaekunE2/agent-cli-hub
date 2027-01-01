// Runs only inside the opaque, script-restricted HTML preview.
(()=>{
  if (window===parent) return;
  let target, pending=false;
  const report=()=>{
    pending=false;
    if (!target) return;
    const {el,request}=target, r=el.getBoundingClientRect();
    const bounds=el.isConnected?[r.x,r.y,r.width,r.height]:null;
    parent.postMessage({type:'hub-review-element',request,bounds,...target.info},'*');
  };
  const schedule=()=>{
    if (target&&!pending) { pending=true;requestAnimationFrame(report); }
  };
  const observer=new ResizeObserver(schedule);
  addEventListener('scroll',schedule,{capture:true,passive:true});
  addEventListener('resize',schedule);
  const offset=()=>parent.postMessage({type:'hub-review-scroll',x:scrollX,y:scrollY},'*');
  let tracking=false;
  addEventListener('message',e=>{
    const {type,request,x,y}=e.data||{};
    if (e.source!==parent) return;
    if (type==='hub-review-scroll-request') {
      if (!tracking) addEventListener('scroll',offset,{passive:true});
      tracking=true;offset();return;
    }
    if (!Number.isSafeInteger(request)) return;
    if (type==='hub-review-element-clear'&&target?.request===request) {
      target=null;observer.disconnect();return;
    }
    if (type!=='hub-review-element-request'||![x,y].every(Number.isFinite)) return;
    const el=document.elementFromPoint(x,y);
    if (!el) return;
    const tag=el.localName;
    const id=/^[a-z][\w-]{0,47}$/i.test(el.id)&&document.querySelectorAll('#'+el.id).length===1;
    const classes=[...el.classList].filter(c=>/^[a-z_][\w-]{0,31}$/i.test(c)).slice(0,2);
    let selector=id?'#'+el.id:[tag,...classes].join('.');
    if (!id&&el.parentElement&&/^[a-z][\w-]*$/i.test(tag)) {
      const same=[...el.parentElement.children].filter(n=>n.localName===tag);
      if (same.length>1) selector+=':nth-of-type('+(same.indexOf(el)+1)+')';
    }
    const r=el.getBoundingClientRect();
    const {display,fontSize,color,backgroundColor,padding,borderRadius}=getComputedStyle(el);
    const size=Math.round(r.width)+'x'+Math.round(r.height)+'px';
    const styles={display,fontSize,color,backgroundColor,padding,borderRadius,size};
    const inputs='input,select,textarea,[contenteditable]';
    const text=el.closest(inputs)||el.querySelector(inputs)?'':(el.innerText||'').replace(/\s+/g,' ').trim().slice(0,80);
    const meta={tag,text,html:'<'+tag+'>',styles};
    target={el,request,info:{selector,meta}};
    observer.disconnect();observer.observe(el);report();
  });
  document.addEventListener('contextmenu',e=>{
    if (e.target.isContentEditable||e.target.closest('input,textarea,select')) return;
    e.preventDefault();
    parent.postMessage({type:'hub-preview-menu',x:e.clientX,y:e.clientY},'*');
  });
  document.addEventListener('pointerdown',()=>parent.postMessage({type:'hub-preview-dismiss'},'*'));
})();
