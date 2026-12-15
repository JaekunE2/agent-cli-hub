import { createUniver, LocaleType } from '@univerjs/presets';
import { UniverSheetsCorePreset } from '@univerjs/preset-sheets-core';
import ko from '@univerjs/preset-sheets-core/locales/ko-KR';
import { read, download } from './formats.js';

const status = document.querySelector('output'), save = document.querySelector('button');
window.addEventListener('message', async function receive(event) {
  if (event.source !== parent || !(event.data?.bytes instanceof ArrayBuffer)) return;
  window.removeEventListener('message', receive);
  const {bytes, name, ext} = event.data;
  try {
    const sheets = await read(bytes,ext);
    const {univerAPI} = createUniver({
      locale:LocaleType.KO_KR, locales:{[LocaleType.KO_KR]:ko},
      presets:[UniverSheetsCorePreset({container:'sheet',header:true})]
    });
    const book = univerAPI.createWorkbook({
      name, sheetOrder:Object.keys(sheets),sheets
    });
    status.textContent = '값 편집 · 서식과 원본 수식은 제외됩니다.';
    save.disabled = false;
    save.onclick = async () => {
      save.disabled = true;
      try {
        await book.endEditingAsync(true);
        await download(book,name,ext);
        status.textContent='사본 다운로드 요청 · 원본 유지';
      } catch(e) { status.textContent='사본을 만들지 못했습니다. 편집 범위를 확인하세요.'; }
      finally { save.disabled = false; }
    };
  } catch (e) {
    status.textContent = e.userMessage || '표를 열 수 없습니다. 원본 파일을 확인하세요.';
  }
});
parent.postMessage('univer-ready','*');
