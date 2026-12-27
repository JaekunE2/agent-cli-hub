const {PDFDocument,degrees}=require('./artifact-deps').pdf;

function select(s,count){
  const indexes=[];
  for(const token of s.split(',')){
    const m=/^(\d+)(?:-(\d+))?$/.exec(token.trim());
    if(!m)throw Error('페이지 예시 1,3-5');
    const a=+m[1],b=+(m[2]||a);
    if(a<1||a>b||b>count||indexes.length+b-a>=200)throw Error('페이지 범위를 확인하세요. 최대 200쪽');
    for(let i=a;i<=b;i++)indexes.push(i-1);
  }
  return indexes;
}

module.exports=async function pdf(id,files,pages){
  const out=await PDFDocument.create();
  for(const f of files){
    const data=await f.arrayBuffer();
    if(id==='images-pdf'){
      const img=await (/\.png$/i.test(f.name)?out.embedPng(data):out.embedJpg(data));
      const size=img.scale(.75);
      out.addPage([size.width,size.height]).drawImage(img,size);
      continue;
    }
    const src=await PDFDocument.load(data);
    const ids=id==='pdf-extract'?select(pages,src.getPageCount()):src.getPageIndices();
    if(!ids.length||out.getPageCount()+ids.length>200)throw Error('PDF는 총 1~200쪽까지 가능합니다.');
    for(const p of await out.copyPages(src,ids)){
      if(id==='pdf-rotate')p.setRotation(degrees((p.getRotation().angle+90)%360));
      out.addPage(p);
    }
  }
  return out.save();
};
