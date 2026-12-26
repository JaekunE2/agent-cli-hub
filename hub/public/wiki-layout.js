import {editorHTML} from './wiki-editor.js';

export const bodyHTML=`<div class="wiki-layout" hidden>
  <details open><summary></summary>
    <input type="search" aria-label="위키 검색" placeholder="제목과 본문 검색">
    <nav></nav>
    <div class="wiki-drafts"></div>
  </details>
  <div class="wiki-page">
    <div class="wiki-path"></div>
    <div class="wiki-heading">
      <h2></h2>
      <button class="ghost btn-sm" data-history>버전 기록</button>
      <button class="ghost danger btn-sm" data-delete>${ICO.trash} 삭제</button>
    </div>
    <div data-versions hidden></div>
    <div data-fields hidden>
      <input data-title aria-label="문서 제목" placeholder="문서 제목" maxlength="80">
      <label>상위 문서 <select></select></label>
      ${editorHTML}
    </div>
    <article class="md group-note-preview"></article>
    <div data-bin-list hidden></div>
  </div>
</div>`;

export const footerHTML=`<span class="ums group-note-status" role="status">불러오는 중…</span>
  <button data-undo-delete hidden>삭제 취소</button>
  <button class="ghost" data-bin hidden>휴지통</button>
  <button data-add hidden>새 문서</button>
  <button data-note-mode hidden>편집</button>
  <button class="primary" data-note-use hidden>입력창에 넣기</button>
  <button class="primary" data-note-save hidden>저장</button>`;
