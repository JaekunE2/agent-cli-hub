const assert=require('node:assert/strict');
const {pdf:{PDFDocument},zip:{unzipSync}}=require('../office/artifact-deps');
const {run}=require('../office/artifact-tools');
module.exports=async(id,files,bytes,ext)=>{
  assert(bytes.length>0);
  if(ext==='pdf'){
    const doc=await PDFDocument.load(bytes);
    assert.equal(doc.getPageCount(),files.length);
    if(id==='pdf-rotate')assert.equal(doc.getPage(0).getRotation().angle,90);
  }else if(ext==='zip'){
    const packed=unzipSync(bytes);
    for(const f of files)assert.deepEqual(Buffer.from(packed[f.name]),f.buffer);
  }else{
    const result=await run(id,files.map(f=>new File([f.buffer],f.name)));
    assert.deepEqual(bytes,Buffer.from(await result.blob.arrayBuffer()));
  }
};
