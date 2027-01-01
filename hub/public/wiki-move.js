export function move(field,rich,cmd,range){
  if(!rich.hidden){
    let n=range?.startContainer;
    while(n&&n.parentNode!==rich)n=n.parentNode;
    if(!n)return;
    if(cmd==='up')n.previousSibling?.before(n);
    else if(cmd==='down')n.nextSibling?.after(n);
    else {
      const copy=n.cloneNode(true);
      for(const inline of copy.querySelectorAll?.('.wk-inline')||[])inline.replaceWith(inline.textContent);
      n.after(copy.matches?.('.wk-inline')?copy.textContent:copy);
    }
    rich.dispatchEvent(new Event('input'));return;
  }
  const text=field.value,blocks=[];
  let start=0,code=false;
  for(const line of text.matchAll(/^.*(?:\n|$)/gm)){
    if(/^\s*```/.test(line[0]))code=!code;
    if(!code&&!line[0].trim()){
      if(line.index>start)blocks.push([start,line.index]);
      start=line.index+line[0].length;
    }
  }
  if(start<text.length)blocks.push([start,text.length]);
  const i=blocks.findLastIndex(([s])=>s<=field.selectionStart);
  if(i<0)return;
  const [a,b]=blocks[i],current=text.slice(a,b).replace(/\n$/,'');
  let pos=a;
  if(cmd==='copy'){
    field.setSelectionRange(a,a);document.execCommand('insertText',false,current+'\n\n');
    pos+=current.length+2;
  }else{
    const next=blocks[i+(cmd==='up'?-1:1)];
    if(!next)return;
    const [x,y]=next,other=text.slice(x,y).replace(/\n$/,'');
    const gap=text.slice(Math.min(b,y),Math.max(a,x));
    const sep='\n'+gap;
    const end=Math.max(b,y);
    field.setSelectionRange(Math.min(a,x),end);
    const value=cmd==='up'?current+sep+other:other+sep+current;
    document.execCommand('insertText',false,value+(text[end-1]==='\n'?'\n':''));
    pos=cmd==='up'?x:a+other.length+sep.length;
  }
  field.setSelectionRange(pos,pos+current.length);
}
