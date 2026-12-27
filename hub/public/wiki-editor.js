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
