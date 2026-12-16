'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Excel=require('exceljs');

async function load(){
  const {outputFiles}=await require('esbuild').build({
    entryPoints:[require.resolve('../office/formats')],bundle:true,write:false,
    platform:'node',format:'cjs',packages:'external'
  });
  const mod={exports:{}};
  new Function('module','require',outputFiles[0].text)(mod,require);
  return mod.exports;
}

test('Univer input preserves quoted text, Unicode, sheet order and numeric types',async()=>{
  const {read}=await load();
  const csv=await read(new TextEncoder().encode('이름,"a,b"\r\n001,=1+2').buffer,'csv');
  assert.equal(csv.sheet0.cellData[0][1].v,'a,b');
  assert.deepEqual(csv.sheet0.cellData[1][1],{t:1,v:'=1+2'});
  assert.equal(csv.sheet0.cellData[1][0].v,'001');
  const book=new Excel.Workbook();
  book.addWorksheet('첫째').addRow([42]);
  book.addWorksheet('둘째').addRow(['두 번째']);
  const bytes=Uint8Array.from(await book.xlsx.writeBuffer()).buffer;
  const sheets=await read(bytes,'xlsx');
  assert.equal(sheets.sheet0.cellData[0][0].v,42);
  assert.equal(sheets.sheet1.name,'둘째');
  assert.equal(sheets.sheet1.cellData[0][0].v,'두 번째');
  await assert.rejects(read(new ArrayBuffer(10),'xlsx'));
  await assert.rejects(read(new TextEncoder().encode('x,'.repeat(501)).buffer,'csv'));
});


test('CSV preserves Korean CP949 and negative numbers while escaping active formulas',async()=>{
  const {read,csvText}=await load();
  const data=await read(Uint8Array.from([0xb0,0xa1,44,49]).buffer,'csv');
  assert.equal(data.sheet0.cellData[0][0].v,'가');
  assert.equal(csvText([['-12000','-3.14','-2+1','=1+1','001']], 'csv'),
    '\ufeff-12000,-3.14,"\'-2+1","\'=1+1",001');
});

test('xlsx edits keep private sheets out of the UI and preserve formulas, merges and formats',async()=>{
  const {read,updateWorkbook}=await load();
  const wb=new Excel.Workbook();
  const sheet=wb.addWorksheet('검토');
  sheet.addRow([10,20,{formula:'A1+B1',result:30},'00123']);
  sheet.getCell('A1').font={bold:true};
  sheet.mergeCells('A2:B2');
  sheet.getCell('A2').value='병합';
  for(const state of ['hidden','veryHidden'])wb.addWorksheet(state,{state}).addRow([42]);
  const bytes=Uint8Array.from(await wb.xlsx.writeBuffer()).buffer;
  assert.deepEqual(Object.keys(await read(bytes,'xlsx')),['sheet0']);
  const rows=[[12,20,30,'00123'],['병합']];
  const save=()=>updateWorkbook(bytes,[{name:'검토',rows}]);
  const copy=new Excel.Workbook();
  await copy.xlsx.load(await save());
  assert.deepEqual(copy.worksheets.map(s=>s.state),['visible','hidden','veryHidden']);
  const result=copy.worksheets[0];
  assert.equal(result.getCell('A1').value,12);
  assert.equal(result.getCell('A1').font.bold,true);
  assert.equal(result.getCell('B2').isMerged,true);
  assert.equal(result.getCell('C1').formula,'A1+B1');
  assert.equal(result.getCell('C1').result,undefined);
  rows[0][2]=99;
  await assert.rejects(save);
  await assert.rejects(updateWorkbook(bytes,[]));
});

test('large csv never silently truncates edits at the sheet limit',async()=>{
  const {read}=await load();
  const bytes=n=>new TextEncoder().encode(Array(n).fill('1,2,3,4,5,6,7,8,9,10').join('\n')).buffer;
  const max=await read(bytes(10000),'csv');
  assert.equal(max.sheet0.cellData[9999][9].v,'10');
  await assert.rejects(read(bytes(10002),'csv'),e=>e.userMessage?.includes('10만 셀'));
});