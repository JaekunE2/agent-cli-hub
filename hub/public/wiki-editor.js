import {safeHTML,setupTools} from './wiki-tools.js';

export const editorHTML=`<div class="wiki-controls">
  <select aria-label="문서 형식" data-format>
    <option value="markdown">Markdown</option><option value="html">HTML</option>
  </select>
  <div class="wiki-tools"></div>
  <button type="button" class="btn-sm" data-source>HTML 원본</button>
  <button type="button" class="btn-sm" data-preview>미리보기</button>
</div>
<textarea class="group-note-editor" aria-label="문서 본문" maxlength="20000"
  placeholder="[[문서 제목]]으로 다른 문서를 연결합니다."></textarea>
<div class="wiki-rich md" contenteditable="true" role="textbox" aria-multiline="true" aria-label="HTML 서식 편집"></div>
<div class="wiki-preview md" hidden></div>`;

export function wikiEditor(q, changed) {
  const field=q('textarea'), rich=q('.wiki-rich'), format=q('[data-format]');
  const preview=q('[data-preview]'), output=q('.wiki-preview'), source=q('[data-source]');
  const tools=q('.wiki-tools');
  let raw=false, reading=false, rendered;
  function paint() {
    q('.wiki-insert').hidden=reading||format.value==='html';
    const html=format.value==='html';
    source.hidden=!html || reading;
    source.textContent=raw?'서식 편집':'HTML 원본';
    preview.textContent=reading?'편집으로':'미리보기';
    tools.hidden=reading;
    field.hidden=reading || (html && !raw);
    rich.hidden=reading || !html || raw;
    output.hidden=!reading;
    if (reading) {
      if (html) output.replaceChildren(safeHTML(field.value));
      else output.innerHTML=md(field.value);
    } else if(!rich.hidden && rendered!==field.value) {
      // Replacing the editable nodes also invalidates native undo after a preview.
      rich.replaceChildren(safeHTML(field.value));
      rendered=field.value;
    }
  }
  setupTools(tools,field,rich,format);
  format.onchange=()=>{raw=false;paint();changed()};
  source.onclick=()=>{raw=!raw;paint();focus()};
  preview.onclick=()=>{reading=!reading;paint();if(!reading)focus()};
  rich.oninput=()=>{field.value=rich.innerHTML;rendered=field.value;changed()};
  rich.ondrop=e=>e.preventDefault();
  rich.onpaste=e=>{
    e.preventDefault();
    const html=e.clipboardData.getData('text/html');
    if(!html) return document.execCommand('insertText',false,e.clipboardData.getData('text/plain'));
    const box=document.createElement('div');
    box.append(safeHTML(html));
    document.execCommand('insertHTML',false,box.innerHTML);
  };
  const template=q('[data-template]'),links=q('[data-crosslink]');
  template.onchange=()=>{
    const sections=[[],['참석자','논의 내용','결정 사항','담당자와 기한'],['배경','선택지','결정과 이유','후속 작업'],['증상','재현 방법','원인','해결과 검증']][template.selectedIndex];
    template.selectedIndex=0;
    if(field.value || !sections.length)return;
    field.value=sections.map(h=>'## '+h+'\n\n- ').join('\n\n');
    field.setSelectionRange(sections[0].length+7,sections[0].length+7);
    focus();changed();
  };
  links.onchange=()=>{
    if(!links.value)return;
    const text='[['+links.value+']]';
    links.selectedIndex=0;
    field.setRangeText(text,field.selectionStart,field.selectionEnd,'end');
    focus();changed();
  };
  field.oninput=changed;
  function focus(){(rich.hidden?field:rich).focus()}
  return {focus, load(p) {
    rendered=undefined;
    field.value=p.body;
    format.value=p.format || 'markdown';
    reading=raw=false;
    paint();
  }};
}
