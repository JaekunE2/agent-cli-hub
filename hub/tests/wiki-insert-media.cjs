'use strict';
const a=require('node:assert/strict');
module.exports=async({p,choose,el,field,blocks})=>{
  const formats=[
    ['이미지','a.png','image/png',Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR9sAAAAASUVORK5CYII=','base64')],
    ['동영상','b.webm','video/webm',await clip(p)],
    ['PDF','c.pdf','application/pdf',Buffer.from('%PDF-1.7\n%%EOF')],
    ['파일 첨부','d.txt','text/plain',Buffer.from('테스트')]
  ];
  for(const [label,name,mimeType,buffer] of formats){
    await field.fill('');
    const [dialog]=await Promise.all([p.waitForEvent('filechooser'),choose(label)]);
    const accept=await el('[data-media]').getAttribute('accept');
    if(label==='파일 첨부')a.equal(accept,'');else a.ok(accept.includes(mimeType));
    await dialog.setFiles({name,mimeType,buffer});
    await p.waitForFunction(()=>document.querySelector('.wk-editor textarea').value.includes('/api/wiki-media?'));
    const text=await field.inputValue();
    const kind=label==='동영상'?'video':label==='이미지'?'image':'file';
    a.ok(text.startsWith('!['+name+']')&&text.includes('#'+kind+'-100-center)'),name);
    blocks.push(text);
  }
  const before=await field.inputValue();
  for(const buffer of [Buffer.alloc(0),Buffer.alloc(16*1024*1024+1)]){
    const [d]=await Promise.all([p.waitForEvent('filechooser'),choose('파일 첨부')]);
    await d.setFiles({name:'size.txt',mimeType:'text/plain',buffer});
    a.match(await el('.wk-status').innerText(),/16MB/);
    a.equal(await field.inputValue(),before);
  }
  return formats;
};
async function clip(p){
  return Buffer.from(await p.evaluate(async()=>{
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    const stream=canvas.captureStream(10),rec=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8'});
    const bytes=new Promise(resolve=>rec.ondataavailable=async e=>resolve([...new Uint8Array(await e.data.arrayBuffer())]));
    rec.start();
    for(let i=1;i<=4;i++){ctx.fillRect(0,0,i*15,30);await new Promise(r=>setTimeout(r,120))}
    rec.stop();stream.getTracks().forEach(t=>t.stop());return bytes;
  }));
}
