export function commands(port,write,selection){
  const save=document.querySelector('#bar button');
  const note=document.querySelector('#bar output');
  if(!port){
    save.hidden=true;
    save.style.display='none';
    document.querySelector('#bar b').textContent='원본 비교';
    note.textContent='비교용 · 저장 안 됨';
    return;
  }
  let timer,revision=0,busy=false;
  function dirty(){
    revision++;
    clearTimeout(timer);
    port?.postMessage({type:'dirty',revision});
    if(port)timer=setTimeout(()=>run('draft'),2200);
  }
  async function run(type){
    if(busy){
      if(type==='draft')timer=setTimeout(()=>run(type),1000);
      else {note.textContent='저장 중입니다. 잠시 후 다시 시도하세요.';port.postMessage({type:'failed'})}
      return;
    }
    if(type!=='draft')clearTimeout(timer);
    busy=true;
    save.disabled=true;
    const id=revision;
    try{
      const {output,ext}=await write(type);
      const blob=new Blob([output]);
      if(!blob.size)throw Error();
      if(type==='download'){
        const a=document.createElement('a');
        a.href=URL.createObjectURL(blob);
        a.download=document.title.replace(/\.[^.]+$/,'')+'-편집본.'+ext;
        a.click();
        setTimeout(()=>URL.revokeObjectURL(a.href),30000);
        note.textContent='사본 다운로드 요청 · 원본 유지';
      }
      port?.postMessage({type,blob,ext,revision:id});
    }catch(e){
      note.textContent=e.userMessage||(type==='draft'?'임시 저장 보류 · 사본 저장을 확인하세요.':'저장에 실패했습니다. 편집 내용을 확인하세요.');
      port?.postMessage({type:'failed'});
    }finally{busy=save.disabled=false}
  }
  save.onclick=()=>run('download');
  const root=document.querySelector('#sheet');
  if(!selection&&!/\.hwpx?$/i.test(document.title))root.addEventListener('input',e=>{if(!e.target.matches('input[type=search]'))dirty()});
  root.addEventListener('change',e=>{if(!e.target.matches('input[type=search]'))dirty()});
  root.addEventListener('office-change',dirty);
  port.onmessage=({data})=>{
    if(data==='pin'||data==='replace')return run(data);
    const {selected,selectionMenu}=require('./selection');
    if(data==='allow-selection')return selectionMenu(root,port,selection);
    if(data==='selection')port.postMessage({type:'selection',text:selected(selection).slice(0,4000)});
  };
  port.postMessage({type:'ready'});
}
