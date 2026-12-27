import purify from './wiki-purify.js';

export function safeHTML(source) {
  const fragment = purify.sanitize(source, {
    RETURN_DOM_FRAGMENT:true, ALLOW_DATA_ATTR:false, ALLOW_ARIA_ATTR:false,
    ALLOWED_TAGS:'p div br span h1 h2 h3 h4 h5 h6 b strong i em u s del mark sub sup hr ul ol li blockquote pre code table caption thead tbody tfoot tr td th a'.split(' '),
    ALLOWED_ATTR:['href','colspan','rowspan','title'],
    ALLOWED_URI_REGEXP:/^https?:\/\//i
  });
  for (const a of fragment.querySelectorAll('a[href]')) {
    if (!/^https?:\/\//i.test(a.getAttribute('href'))) a.removeAttribute('href');
    else { a.target='_blank'; a.rel='noopener noreferrer'; }
  }
  return fragment;
}

const controls=[
  ['undo','실행 취소','↶'], ['redo','다시 실행','↷'],
  ['formatBlock','제목','H2','## ','','h2'],
  ['bold','굵게','<b>B</b>','**','**','strong'],
  ['italic','기울임','<i>I</i>','*','*','em'],
  ['insertUnorderedList','글머리 기호','• ≡','- ','','ul><li'],
  ['insertOrderedList','번호 매기기','1 ≡','1. ','','ol><li']
];

export function setupTools(bar, field, rich, format) {
  bar.innerHTML=controls.map(([cmd,name,icon])=>
    `<button type="button" class="ghost btn-sm" data-cmd="${cmd}" aria-label="${name}" title="${name}">${icon}</button>`).join('');
  bar.onmousedown=e=>e.preventDefault();
  function apply(cmd) {
    const editor=rich.hidden ? field : rich;
    editor.focus();
    const [,,,start,end,tag]=controls.find(c=>c[0]===cmd);
    if (!tag || editor===rich) {
      document.execCommand(cmd,false,cmd==='formatBlock'?'h2':null);
      return;
    }
    const html=format.value==='html';
    const left=html ? '<'+tag+'>' : start;
    const right=html ? '</'+tag.split('><').reverse().join('></')+'>' : end;
    const offset=field.selectionStart;
    const text=field.value.slice(offset,field.selectionEnd);
    document.execCommand('insertText',false,left+text+right);
    field.setSelectionRange(offset+left.length,offset+left.length+text.length);
  }
  bar.onclick=e=>{
    const cmd=e.target.closest('[data-cmd]')?.dataset.cmd;
    if(cmd) apply(cmd);
  };
  field.onkeydown=e=>{
    const cmd=({b:'bold',i:'italic'})[e.key.toLowerCase()];
    if(cmd && (e.metaKey||e.ctrlKey)){ e.preventDefault(); apply(cmd); }
  };
}
