import {editorHTML} from './wiki-editor.js';

export const bodyHTML=`<div class="wiki-layout" hidden>
  <details open><summary></summary>
    <div class="wiki-find"><input type="search" aria-label="위키 검색" placeholder="제목과 본문 검색"></div>
    <div class="wiki-filters"><button class="ghost btn-sm" data-list="all" aria-pressed="true">전체</button>
      <button class="ghost btn-sm" data-list="star">즐겨찾기</button>
      <button class="ghost btn-sm" data-list="recent">최근 수정</button></div>
    <div class="wiki-drafts"></div>
    <nav aria-label="문서 목록"></nav>
  </details>
  <div class="wiki-page">
    <div class="wiki-path"></div>
    <div class="wiki-heading">
      <h2 tabindex="-1"></h2>
      <button type="button" class="ghost btn-sm" data-library>공용 LLM 위키</button>
      <button class="ghost" data-star aria-label="문서 즐겨찾기"></button>
      <button class="ghost danger btn-sm" data-delete>${ICO.trash} 삭제</button>
    </div>
    <div class="ums" data-wiki-meta hidden></div>
    <div data-fields hidden>
      <input data-title aria-label="문서 제목" placeholder="문서 제목" maxlength="80">
      <label>상위 문서 <select></select></label>
      ${editorHTML}
    </div>
    <div class="wiki-toc"></div>
    <article class="md group-note-preview"></article>
  </div>
</div>`;

export const footerHTML=`<span class="ums group-note-status" role="status">불러오는 중…</span>
  <button data-add hidden>새 문서</button>
  <button data-note-mode hidden>편집</button>
  <button class="primary" data-note-use hidden>입력창에 넣기</button>
  <button class="primary" data-note-save hidden>저장</button>`;
