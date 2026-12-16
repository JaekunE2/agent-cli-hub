import { createUniver, LocaleType } from '@univerjs/presets';
import { UniverSheetsCorePreset } from '@univerjs/preset-sheets-core';
import ko from '@univerjs/preset-sheets-core/locales/ko-KR';
import { read, serialize } from './formats.js';

import {commands} from './commands.js';
const status = document.querySelector('output'), save = document.querySelector('button');
window.addEventListener('message', async function receive(event) {
  if (event.source !== parent || !(event.data?.bytes instanceof ArrayBuffer)) return;
  window.removeEventListener('message', receive);
  const {bytes, name, ext} = event.data;
  try {
    const complex=ext==='xlsx'&&require('./bounds').checkArchive(bytes);
    const sheets = await read(bytes,ext);
    const {univerAPI} = createUniver({
      locale:LocaleType.KO_KR, locales:{[LocaleType.KO_KR]:ko},
      presets:[UniverSheetsCorePreset({container:'sheet',header:true})]
    });
    const book = univerAPI.createWorkbook({
      name, sheetOrder:Object.keys(sheets),sheets
    });
    status.textContent = ext==='xlsx'?'값 편집 · 수식 유지 · 변경 후 Excel에서 재계산':'UTF-8 사본 저장 · 수식 입력은 텍스트로 처리';
    if(complex){
      event.ports[0]?.postMessage({type:'copy-only'});
      const warning=document.createElement('p');
      warning.style.cssText='margin:0;padding:8px 12px;background:Canvas;color:CanvasText;font-size:13px';
      warning.textContent='차트·그림·피벗 등은 사본에서 달라질 수 있습니다. 원본 덮어쓰기는 사용할 수 없습니다.';
      document.querySelector('#bar').after(warning);
    }
    save.disabled = false;
    document.title=name;
    commands(event.data.compare?null:event.ports[0],async type=>{
      if(complex&&type==='replace')throw {userMessage:'복잡한 통합 문서는 사본으로 저장하세요.'};
      if(type!=='draft')await book.endEditingAsync(true);
      return serialize(book,name,ext,bytes);
    },()=>{
      const range=book.getActiveSheet().getActiveRange();
      if(range.getHeight()*range.getWidth()>500)throw Error();
      return range.getValues().map(row=>row.join('\t')).join('\n');
    });
    require('./search').addSearch((q,i)=>{
      const sheet=book.getActiveSheet();
      const range=sheet.getDataRange();
      if(range.getHeight()*range.getWidth()>100000)throw Error();
      const matches=[];
      range.getValues().forEach((row,r)=>row.forEach((v,c)=>{
        if(v!=null&&String(v).toLowerCase().includes(q))matches.push([r,c]);
      }));
      if(matches.length)sheet.getRange(...matches[i%matches.length]).activate();
      return matches.length;
    });
    univerAPI.addEvent(univerAPI.Event.SheetValueChanged,()=>{
      document.querySelector('#sheet').dispatchEvent(new Event('office-change'));
    });
  } catch (e) {
    status.textContent = e.userMessage || '표를 열 수 없습니다. 원본 파일을 확인하세요.';
  }
});
parent.postMessage('univer-ready','*');
