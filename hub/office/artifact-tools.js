const pdf=require('./artifact-pdf');
const data=require('./artifact-data');
const {zipSync}=require('./artifact-deps').zip;
const types={pdf:'application/pdf',zip:'application/zip',md:'text/markdown',txt:'text/plain',csv:'text/csv',json:'application/json'};
const tools=[
  ['pdf-merge','PDF 합치기','pdf','pdf',40],
  ['pdf-extract','쪽 추출','pdf','pdf'],
  ['pdf-rotate','오른쪽 90° 회전','pdf','pdf'],
  ['images-pdf','이미지를 PDF로 묶기','png jpg jpeg','pdf',40],
  ['csv-json','CSV → JSON','csv','json'],
  ['csv-md','마크다운 표 만들기','csv','md'],
  ['csv-merge','CSV 행 합치기','csv','csv',40],
  ['json-csv','JSON → CSV','json','csv'],
  ['json-format','JSON 들여쓰기','json','json'],
  ['json-min','JSON 압축','json','json'],
  ['unique','중복 줄 제거','txt md log','txt'],
  ['join','텍스트 합치기','txt md log','txt',40],
  ['zip','ZIP으로 묶기','*','zip',40]
].map(([id,label,input,ext,max=1])=>({id,label,input,ext,max}));
function available(files){
  return tools.filter(t=>files.length<=t.max&&files.every(f=>t.input==='*'||t.input.split(' ').includes(f.name.split('.').pop().toLowerCase())));
}
async function pack(files){
  const items=Object.create(null);
  for(const f of files){
    if(!f.name||/[\\/:\x00-\x1f]/.test(f.name)||/^\.+$/.test(f.name)||Object.hasOwn(Object.prototype,f.name))throw Error('파일명을 확인하세요.');
    if(Object.keys(items).some(k=>k.toLowerCase()===f.name.toLowerCase()))throw Error('같은 이름의 파일이 있습니다.');
    items[f.name]=new Uint8Array(await f.arrayBuffer());
  }
  return zipSync(items,{level:1});
}
async function run(id,files,pages=''){
  const t=available(files).find(t=>t.id===id);
  if(!t||!files.length)throw Error('입력 형식과 파일 수를 확인하세요.');
  const limit=['pdf','zip'].includes(t.ext)?32:8;
  if(files.reduce((n,f)=>n+f.size,0)>limit*1048576)throw Error('입력 합계 최대 '+limit+'MB');
  const bytes=await (id==='zip'?pack(files):t.ext==='pdf'?pdf(id,files,pages):data(id,files));
  return {blob:new Blob([bytes],{type:types[t.ext]}),ext:t.ext};
}
module.exports={tools,available,run};
