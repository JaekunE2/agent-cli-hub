import {setup} from './wiki-events.js';
import {images} from './wiki-images.js';

export function bindInsert(q,child){
  const field=q('textarea'),rich=q('.wiki-rich'),format=q('[data-format]');
  const host=q('.wk-editor'),btn=q('[data-insert]'),picker=q('[data-media]');
  const update=images(field,rich,host);
  let version=0;
  const active=()=>rich.hidden?field:rich;
  function capture(){
    const el=active(),sel=getSelection();
    const range=el===rich&&sel.rangeCount&&rich.contains(sel.anchorNode)?sel.getRangeAt(0).cloneRange():null;
    const a=field.selectionStart,b=field.selectionEnd,before=field.value,v=version;
    function restore(){
      if(version!==v||!el.isConnected||!el.getClientRects().length||el!==active()||el.readOnly||el.closest('[inert]'))return false;
      if(field.value!==before)return false;
      el.focus();
      if(el===field)field.setSelectionRange(a,b);
      else if(range){sel.removeAllRanges();sel.addRange(range)}
      return true;
    }
    function insert(value,label){
      if(!restore())return toast('본문이 변경됐습니다. 삽입할 위치를 다시 선택하세요.');
      if(el===rich){document.execCommand('insertHTML',false,value);return}
      const line=label!=='문서 제목'&&format.value==='markdown';
      const left=line&&a&&before[a-1]!=='\n'?'\n\n':'';
      const right=line&&before[b]&&before[b]!=='\n'?'\n\n':'';
      const text=left+value+right;
      if(field.maxLength>=0&&before.length-b+a+text.length>field.maxLength)return toast('문서 길이 제한을 확인하세요.');
      if(!document.execCommand('insertText',false,text)){
        field.setRangeText(text,a,b,'end');field.dispatchEvent(new Event('input'));
      }
      if(label&&value.includes(label)){
        const pos=a+left.length+value.indexOf(label);
        field.setSelectionRange(pos,pos+label.length);
      }
    }
    return {range,restore,insert};
  }
  const events={field,rich,format,host,btn,picker,child,capture,update};
  setup(events);
  return ()=>{version++;update()};
}
