import {rgb} from 'pdf-lib';
export function annotate(host,canvas,page,viewport,draw){
  const nav=host.querySelector('nav');
  let button=nav.querySelector('[aria-pressed]');
  if(!button){
    button=document.createElement('button');
    button.textContent='형광펜';
    button.setAttribute('aria-pressed','false');
    nav.append(button);
  }
  const active=()=>button.getAttribute('aria-pressed')==='true';
  function paint(){
    canvas.style.touchAction=active()?'none':'auto';
    canvas.style.cursor=active()?'crosshair':'default';
    button.textContent=active()?'형광펜 끄기':'형광펜';
  }
  button.onclick=()=>{button.setAttribute('aria-pressed',String(!active()));paint()};
  paint();
  const point=e=>{
    const r=canvas.getBoundingClientRect();
    return viewport.convertToPdfPoint(
      Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))*viewport.width,
      Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))*viewport.height);
  };
  let start;
  canvas.onpointerdown=e=>{
    if(!active())return;
    canvas.setPointerCapture(e.pointerId);
    start=point(e);
  };
  canvas.onpointercancel=()=>{start=null};
  canvas.onpointerup=e=>{
    if(!start)return;
    const [x,y]=start,[u,v]=point(e);
    start=null;
    const width=Math.abs(u-x),height=Math.abs(v-y);
    if(width<1||height<1)return;
    page.drawRectangle({x:Math.min(x,u),y:Math.min(y,v),width,height,color:rgb(1,.85,0),opacity:.35});
    host.dispatchEvent(new Event('office-change'));
    draw();
  };
}
