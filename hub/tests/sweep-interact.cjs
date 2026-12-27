const fs=require('node:fs'),path=require('node:path');
const pdf=require('../office/artifact-deps').pdf;
const samples={
  'image/png':['png',fs.readFileSync(path.resolve(__dirname,'../public/icon-192.png'))],
  'text/csv':['csv','name,qty\nhello,1\nworld,2'],
  'text/markdown':['md','# Demo\n\nHello'],
  'application/json':['json','[{"name":"demo","qty":2}]'],
  'text/plain':['txt','Hello, world!\nHello, world!\n123']
};
const ready=(async()=>{
  const doc=await pdf.PDFDocument.create();
  doc.addPage([300,300]).drawText('Hub sample',{x:15,y:100});
  samples['application/pdf']=['pdf',await doc.save()];
})();
const state=el=>el.innerText+Array.from(el.querySelectorAll('textarea,input:not([type=file]),select'),e=>[e.value,e.checked]).join();
module.exports=async(host,t)=>{
  await ready;
  if(t.id==='social/robots-txt-generator')await host.getByText('Allow everything',{exact:true}).click();
  const before=await host.evaluate(state);
  const sample=host.locator('button:visible').filter({hasText:/^(?:load |use )?(?:sample|example)(?: data| input)?$/i}).first();
  const input=host.locator('input[type=file]').first();
  const mime=(t.accepts?.kinds||[]).map(k=>({'image:raster':'image/png','image/*':'image/png',textual:'text/plain'})[k]||k).find(k=>samples[k]);
  let action;
  if(await sample.isEnabled({timeout:100}).catch(()=>false)){
    action='sample';
    await sample.click({timeout:2200});
  }else if(mime&&await input.count()){
    const [ext,bytes]=samples[mime];
    action=ext;
    await input.setInputFiles({name:'demo.'+ext,mimeType:mime,buffer:Buffer.from(bytes)});
  }else{
    const el=host.locator('button:enabled:visible,input:enabled:visible,select:enabled:visible,textarea:enabled:visible').first();
    if(!await el.count())return {action:'none'};
    await el.focus({timeout:1500});
    return {action:'focus',changed:await el.evaluate(e=>e===document.activeElement)};
  }
  let after=before;
  for(let n=0;n<5&&after===before;n++){
    await new Promise(r=>setTimeout(r,130));
    after=await host.evaluate(state);
  }
  return {action,changed:after!==before};
};
