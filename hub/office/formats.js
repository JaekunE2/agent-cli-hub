import Papa from 'papaparse';
import Excel from 'exceljs/dist/exceljs.min.js';
import { checkArchive } from './bounds.js';

const limit=()=>{throw {userMessage:'최대 20개 시트, 시트당 1만 행·500열, 전체 10만 셀까지 편집할 수 있습니다.'}};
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
      if(sheet.state!=='visible')return;
      const rows=[];
      if(sheet.rowCount>10000 || sheet.columnCount>500) limit();
      sheet.eachRow((row,i)=>{
        rows[i-1]=[];
        row.eachCell((cell,j)=>{
          rows[i-1][j-1]=display(cell);
        });
      });
      add(sheet.name,rows);
    });
  }else{
    const data=Papa.parse(decode(bytes),
      {delimiter:ext==='tsv'?'\t':',',preview:10001});
    if(data.errors.length) throw Error();
    add('Sheet1',data.data);
  }
  if(!Object.keys(sheets).length) throw Error();
  return sheets;
}

function display(cell){
  if(cell.master!==cell)return null;
  if(cell.formula)return cell.result instanceof Date?cell.text:cell.result?.error??cell.result??'='+cell.formula;
  return typeof cell.value==='object'?cell.text:cell.value;
}

export async function updateWorkbook(bytes,sheets){
  const wb=new Excel.Workbook();
  await wb.xlsx.load(bytes);
  const visible=wb.worksheets.filter(s=>s.state==='visible');
  if(visible.length!==sheets.length||visible.some((s,i)=>s.name!==sheets[i].name))
    throw {userMessage:'시트 추가·삭제·이름·순서 변경을 되돌린 뒤 저장하세요.'};
  let changed=false;
  visible.forEach((sheet,i)=>{
    const rows=sheets[i].rows;
    const height=Math.max(sheet.rowCount,rows.length);
    const width=Math.max(sheet.columnCount,...rows.map(row=>row.length));
    if(height*width>100000)limit();
    for(let r=0;r<height;r++){
      for(let c=0;c<width;c++){
        const next=rows[r]?.[c]??null;
        const old=sheet.findRow(r+1)?.findCell(c+1);
        const prev=old?display(old):null;
        if((prev??'')===(next??''))continue;
        if(old&&(old.formula||old.master!==old))
          throw {userMessage:sheet.name+' '+old.address+'의 수식 또는 병합된 셀 변경을 되돌려 주세요.'};
        sheet.getCell(r+1,c+1).value=next;
        changed=true;
      }
    }
  });
  if(!changed)return bytes;
  // ExcelJS does not recalculate dependencies. Never show yesterday's totals as current.
  wb.eachSheet(sheet=>sheet.eachRow(row=>row.eachCell(cell=>{
    if(cell.master===cell&&cell.formula&&cell.result!=null){
      const formula=cell.value;
      delete formula.result;
      cell.value=formula;
    }
  })));
  wb.calcProperties.fullCalcOnLoad=true;
  return wb.xlsx.writeBuffer();
}

export function csvText(rows,ext){
  return '\ufeff'+Papa.unparse(rows,{
    delimiter:ext==='tsv'?'\t':',',
    escapeFormulae:/^(?:[=+@\t\r]|-(?!\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$))/
  });
}

function decode(bytes){
  try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes)}
  catch{return new TextDecoder('euc-kr',{fatal:true}).decode(bytes)}
}

export async function serialize(book,name,ext,bytes){
  let left=100000;
  const sheets=book.getSheets().map(sheet=>{
    const range=sheet.getDataRange();
    left-=range.getHeight()*range.getWidth();
    if(left<0||range.getHeight()>10000||range.getWidth()>500)limit();
    return {name:sheet.getSheetName(),rows:range.getValues()};
  });
  const csv=ext!=='xlsx' && sheets.length===1;
  let output;
  if(ext==='xlsx')output=await updateWorkbook(bytes,sheets);
  else if(csv)output=csvText(sheets[0].rows,ext);
  else{
    const wb=new Excel.Workbook();
    for(const sheet of sheets)wb.addWorksheet(sheet.name).addRows(sheet.rows);
    output=await wb.xlsx.writeBuffer();
  }
  return {output,ext:csv?ext:'xlsx'};
}