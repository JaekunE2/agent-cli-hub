const tr=(ko,en)=>document.documentElement.lang==='en'?en:ko;
export const layout=`<main>
  <h1>${tr('이미지와 PDF 변환','Convert images and PDFs')}</h1>
  <p>${tr('브라우저에서 변환하고 원본은 유지합니다.','Conversion runs in your browser and keeps originals intact.')}</p>
  <input type="file" accept=".jpg,.jpeg,.png,.webp,.bmp,.pdf" multiple hidden>
  <button class="drop"><b>${tr('＋ 파일 선택','＋ Choose files')}</b><span>${tr('또는 여기에 끌어 놓으세요','or drop files here')}</span><small>JPG · PNG · WebP · BMP · PDF</small></button>
  <ol></ol>
  <div class="options">
    <label>${tr('저장 형식','Save as')}<select><option value="pdf">${tr('PDF로 묶기','Combine into PDF')}</option><option value="jpg">JPG</option><option value="png">PNG</option><option value="webp">WebP</option></select></label>
    <label>${tr('긴 변 최대 크기','Maximum long edge')}<select><option value="4096">4,096 px</option><option value="2048" selected>2,048 px</option><option value="1280">1,280 px</option></select></label>
  </div>
  <p>${tr('PDF는 목록 순서로, 여러 이미지는 ZIP으로 저장합니다.','PDF pages follow list order. Multiple images download as a ZIP.')}</p>
  <div class="actions"><button disabled>${tr('목록 비우기','Clear list')}</button><button class="primary" disabled>${tr('변환하기','Convert')}</button></div>
  <output aria-live="polite"></output><a hidden download></a>
  <small>${tr('최대 40개 · 32MB · PDF 40쪽 이내','Up to 40 files · 32MB · 40 PDF pages')}</small>
</main>`;
