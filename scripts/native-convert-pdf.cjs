'use strict';
const a=require('node:assert/strict');
module.exports=async({src,run,make,PDFDocument})=>{
  const sample=await PDFDocument.create();
  for(const w of [100,220])sample.addPage([w,300]).drawText('Page '+w);
  src('two.pdf',await sample.save());
  const extracted=await PDFDocument.load(make('pdf-extract','selection.pdf','two.pdf','--pages','2,1-2'));
  a.deepEqual(extracted.getPages().map(p=>p.getWidth()),[220,100,220]);
  const rotated=await PDFDocument.load(make('pdf-rotate','rotated.pdf','two.pdf'));
  a.deepEqual(rotated.getPages().map(p=>p.getRotation().angle),[90,90]);
  const merged=await PDFDocument.load(make('pdf-merge','combined.pdf','rotated.pdf','selection.pdf'));
  a.deepEqual(merged.getPages().map(p=>p.getWidth()),[100,220,220,100,220]);
  a.deepEqual(merged.getPages().map(p=>p.getRotation().angle),[90,90,0,0,0]);
  src('pixel.png',Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64'));
  const images=await PDFDocument.load(make('images-pdf','pixel.pdf','pixel.png'));
  a.equal(images.getPage(0).getWidth(),0.75);
  run(false,'pdf-extract','two.pdf','--pages','0,3','--out','none.pdf');
};
