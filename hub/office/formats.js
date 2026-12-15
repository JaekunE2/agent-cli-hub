import Papa from 'papaparse';
import Excel from 'exceljs/dist/exceljs.min.js';
import { checkArchive } from './bounds.js';

const limit=()=>{throw {userMessage:'표가 너무 큽니다. 10만 셀 이내로 줄여 주세요.'}};
export async function read(bytes,ext){
  const sheets={};
  let left=100000;
  function add(name,rows){
    if(rows.length>10000 || Object.keys(sheets).length>=20) limit();
    const id='sheet'+Object.keys(sheets).length, cellData={};
    let width=1;
    rows.forEach((row,i)=>{
      width=Math.max(width,row.length);
      if(width>500 || rows.length*width>left) limit();
      cellData[i]={};
      row.forEach((v,j)=>{
        if(v!=null) cellData[i][j]={v,t:typeof v==='number'?2:typeof v==='boolean'?3:1};
      });
    });
    left-=rows.length*width;
    sheets[id]={id,name,rowCount:Math.max(100,rows.length+10),columnCount:Math.max(26,width+2),cellData};
  }
  if(ext==='xlsx'){
    checkArchive(bytes);
    const wb=new Excel.Workbook();
    await wb.xlsx.load(bytes);
    wb.eachSheet(sheet=>{
      const rows=[];
      if(sheet.rowCount>10000 || sheet.columnCount>500) limit();
      sheet.eachRow((row,i)=>{
        rows[i-1]=[];
        row.eachCell((cell,j)=>{
          const v=cell.value;
          rows[i-1][j-1]=typeof v==='object' ? cell.text : v;
        });
      });
      add(sheet.name,rows);
    });
  }else{
    const data=Papa.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes),
      {delimiter:ext==='tsv'?'\t':',',preview:10001});
    if(data.errors.length) throw Error();
    add('Sheet1',data.data);
  }
  if(!Object.keys(sheets).length) throw Error();
  return sheets;
}

export async function download(book,name,ext){
  const wb=new Excel.Workbook();
  for(const sheet of book.getSheets()){
    const range=sheet.getDataRange();
    if(range.getHeight()*range.getWidth()>100000) limit();
    wb.addWorksheet(sheet.getSheetName()).addRows(range.getValues());
  }
  const csv=ext!=='xlsx' && wb.worksheets.length===1;
  const output=csv?'\ufeff'+Papa.unparse(wb.worksheets[0].getSheetValues().slice(1).map(row=>row?.slice(1)||[]),
    {delimiter:ext==='tsv'?'\t':',',escapeFormulae:true}):await wb.xlsx.writeBuffer();
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([output]));
  a.download=name.replace(/\.[^.]+$/,'')+'-편집본.'+(csv?ext:'xlsx');
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
