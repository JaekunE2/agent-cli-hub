import {bindInsert} from './wiki-insert.js';
import {sourceHTML} from './wiki-images.js';
import {render,tasks,checkbox} from './wiki-render.js';
import {safeHTML,setupTools} from './wiki-tools.js';

export const editorHTML=`<div class="wk-editor">
<div hidden>
  <select data-template aria-label="빈 문서 서식"><option value="">빈 문서 서식</option><option>회의록</option><option>의사결정</option><option>문제 해결</option></select>
  <select data-crosslink aria-label="문서 연결"></select>
  <input type="file" aria-label="파일 선택" data-media hidden>
</div>
<div class="wiki-controls">
  <button type="button" class="ghost" data-insert title="블록 삽입 (/)">＋ 삽입</button>
  <button type="button" class="ghost" data-preview>미리보기</button>
  <button type="button" class="ghost" data-more title="편집 옵션" aria-label="편집 옵션" aria-expanded="false">⋯</button>
  <div class="wk-options" hidden>
    <select aria-label="문서 형식" data-format>
      <option value="markdown">Markdown</option><option value="html">HTML</option>
    </select>
    <button type="button" data-source>HTML 원본</button>
    <button type="button" data-image>이미지 삽입</button>
    <button type="button" data-style>글자 서식</button>
  </div>
  <div class="wiki-tools" hidden></div>
</div>
<div class="wk-source"><textarea class="group-note-editor" aria-label="문서 본문" maxlength="20000"
  placeholder="내용 입력 또는 /로 블록 추가"></textarea><div class="wk-checks"></div></div>
<div class="wiki-rich md" contenteditable="true" role="textbox" aria-multiline="true" aria-label="HTML 서식 편집"></div>
<div class="wiki-preview md" hidden></div><small class="wk-status" aria-live="polite"></small></div>`;

export function wikiEditor(q, changed, child) {
  const field=q('textarea'), rich=q('.wiki-rich'), format=q('[data-format]');
  const preview=q('[data-preview]'), output=q('.wiki-preview'), source=q('[data-source]');
  const tools=q('.wiki-tools');
  let raw=false, reading=false, rendered;
  const insert=q('[data-insert]'),refresh=bindInsert(q,child);
  const wrapper=q('.wk-source'),layer=q('.wk-checks');
  function changeTask(at,checked){
    if(!/^\[[ xX]\]$/.test(field.value.slice(at-1,at+2)))return false;
    field.setRangeText(checked?'x':' ',at,at+1,'preserve');
    field.dispatchEvent(new Event('input',{bubbles:true}));
  }
  bindChecks(field,layer,changeTask);
  function paint() {
    hide();
    const html=format.value==='html';
    source.hidden=!html || reading;
    source.textContent=raw?'서식 편집':'HTML 원본';
    preview.textContent=reading?'편집으로':'미리보기';
    more.hidden=insert.hidden=reading;
    q(".wk-editor").classList.toggle("wk-reading",reading);
    wrapper.hidden=field.hidden=reading || (html && !raw);
    layer.hidden=html;
    rich.hidden=reading || !html || raw;
    output.hidden=!reading;
    if(!reading)output.replaceChildren();
    if (reading) {
      render(output,field.value,html,changeTask);
    } else if(!rich.hidden && rendered!==field.value) {
      // Replacing the editable nodes also invalidates native undo after a preview.
      rich.replaceChildren(safeHTML(field.value));
      rendered=field.value;
    }
    if(!reading){refresh();field.dispatchEvent(new Event('wiki-load'))}
    if(!rich.hidden)richChecks(rich);
  }
  setupTools(tools,field,rich,format);
  const more=q('[data-more]'),options=q('.wk-options'),host=q('.wk-editor');
  function hide(){
    tools.hidden=options.hidden=true;
    more.setAttribute('aria-expanded','false');
  }
  more.onclick=()=>{
    const open=options.hidden;
    hide();options.hidden=!open;
    more.setAttribute('aria-expanded',String(open));
  };
  q('[data-style]').onclick=e=>{
    hide();tools.hidden=false;
    if(e.detail===0)tools.querySelector('button').focus();else focus();
  };
  q('[data-image]').addEventListener('click',hide);
  host.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&(!options.hidden||!tools.hidden)){
      e.stopPropagation();e.preventDefault();
      const toButton=!options.hidden;
      hide();if(toButton)more.focus();else focus();
    }
  });
  host.onfocusout=e=>{if(!host.contains(e.relatedTarget))hide()};
  for(const el of [field,rich]){
    el.addEventListener('pointerdown',hide);
    const selected=e=>{
      if(e.key==='Escape'||e.inputType?.startsWith("history"))return;
      if(document.activeElement!==el)return;
      hide();
      tools.hidden=el===field?field.selectionStart===field.selectionEnd:getSelection().isCollapsed;
    };
    for(const type of ['select','keyup','pointerup','input'])el.addEventListener(type,selected);
  }
  format.onchange=()=>{raw=false;paint();changed();focus()};
  source.onclick=()=>{raw=!raw;paint();focus()};
  preview.onclick=()=>{reading=!reading;paint();if(!reading)focus()};
  rich.oninput=()=>{field.value=sourceHTML(rich);rendered=field.value;changed();queueMicrotask(()=>richChecks(rich))};
  rich.ondrop=e=>e.preventDefault();
  rich.onpaste=e=>{
    e.preventDefault();
    const html=e.clipboardData.getData('text/html');
    if(!html) return document.execCommand('insertText',false,e.clipboardData.getData('text/plain'));
    const box=document.createElement('div');
    box.append(safeHTML(html));
    document.execCommand('insertHTML',false,box.innerHTML);
  };
  const template=q('[data-template]');
  template.onchange=()=>{
    const sections=[[],['참석자','논의 내용','결정 사항','담당자와 기한'],['배경','선택지','결정과 이유','후속 작업'],['증상','재현 방법','원인','해결과 검증']][template.selectedIndex];
    template.selectedIndex=0;
    if(field.value || !sections.length)return;
    focus();document.execCommand('insertText',false,sections.map(h=>'## '+h+'\n\n- ').join('\n\n'));
    field.setSelectionRange(sections[0].length+7,sections[0].length+7);
    focus();
  };
  field.oninput=()=>{template.disabled=!!field.value;changed()};
  function focus(){(rich.hidden?field:rich).focus()}
  return {focus, load(p) {
    rendered=undefined;
    field.value=p.body;
    format.value=p.format || 'markdown';
    template.disabled=!!field.value;
    reading=raw=false;
    paint();
  }};
}

function richChecks(rich){
  for(const item of rich.querySelectorAll('li,p,div')){
    const first=item.firstChild;
    if(first?.nodeType!==3||item.closest('pre,code'))continue;
    const m=/^(?:- )?\[([ xX])\] /.exec(first.data);
    if(!m)continue;
    const span=document.createElement('span'),marker=document.createElement('span');
    span.className='wk-inline wk-task';span.contentEditable='false';
    marker.hidden=true;marker.textContent=m[0];
    const task={checked:m[1]!==' ',label:item.textContent.slice(m[0].length)||'할 일'};
    span.append(marker,checkbox(task,checked=>{
      marker.textContent=checked?'- [x] ':'- [ ] ';
      rich.dispatchEvent(new Event('input',{bubbles:true}));
    }));
    first.deleteData(0,m[0].length);item.prepend(span);
  }
}

// Mirror the textarea's wrapping so each native control covers only its Markdown marker.
function bindChecks(field,layer,change){
  const mirror=document.createElement('div');
  mirror.className='wk-mirror';
  mirror.setAttribute('aria-hidden','true');
  layer.append(mirror);
  let items=[];
  function layout(){
    if(!field.clientWidth||!items.length)return;
    const style=getComputedStyle(field);
    for(const name of ['font','lineHeight','letterSpacing','padding','tabSize','wordBreak','textIndent'])
      mirror.style[name]=style[name];
    mirror.style.width=field.clientWidth+'px';
    mirror.style.left=field.clientLeft+'px';
    const positions=items.map(({marker})=>({
      left:marker.offsetLeft+field.clientLeft,top:marker.offsetTop+marker.offsetHeight/2+field.clientTop,
      width:marker.offsetWidth
    }));
    items.forEach(({cover},i)=>{
      const {left,top,width}=positions[i];
      cover.style.left=left+'px';
      cover.style.top=top+'px';
      cover.style.width=Math.max(20,width)+'px';
    });
    scroll();
  }
  function scroll(){
    layer.style.setProperty('--wk-scroll',-field.scrollTop+'px');
  }
  function refresh(){
    for(const t of items)t.cover.remove();
    mirror.replaceChildren();
    const body=field.value;
    items=layer.hidden?[]:tasks(body);
    if(!items.length)return;
    let from=0;
    for(const t of items){
      const {start,at}=t;
      const pos=start+body.slice(start,at).search(/\S/);
      t.marker=document.createElement('span');
      t.marker.textContent=body.slice(pos,at+2);
      mirror.append(body.slice(from,pos),t.marker);
      from=at+2;
      t.input=checkbox(t,checked=>{
        change(at,checked);
        items.find(item=>item.at===at)?.input.focus({preventScroll:true});
      });
      t.cover=document.createElement('label');
      t.cover.className='wk-task-cover';
      t.cover.append(t.input);
      layer.append(t.cover);
    }
    layout();
  }
  field.addEventListener('input',refresh);
  field.addEventListener('wiki-load',refresh);
  field.addEventListener('scroll',scroll);
  new ResizeObserver(layout).observe(field);
  field.addEventListener('keydown',e=>{
    if(e.key!=='Enter'||e.isComposing||e.ctrlKey||e.metaKey||e.shiftKey||field.selectionStart!==field.selectionEnd)return;
    const end=field.selectionStart;
    const item=items.find(t=>t.at+2<=end&&!field.value.slice(t.at,end).includes('\n'));
    if(!item)return;
    const line=field.value.slice(item.start).split('\n')[0];
    e.preventDefault();
    const empty=!line.slice(item.at+2-item.start).trim();
    if(empty)field.setSelectionRange(item.start,item.start+line.length);
    document.execCommand(empty?'delete':'insertText',false,empty?null:'\n- [ ] ');
  });
}
