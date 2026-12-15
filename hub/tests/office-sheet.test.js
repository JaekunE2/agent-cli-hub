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
  return mod.exports.read;
}

test('Univer input preserves quoted text, Unicode, sheet order and numeric types',async()=>{
  const read=await load();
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
