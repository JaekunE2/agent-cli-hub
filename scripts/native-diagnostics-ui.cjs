'use strict';
const a=require('node:assert/strict');
module.exports=async(p,width,mock,png)=>{
  const press=k=>p.keyboard.press(k);
  mock.events.length=0;
  await p.setViewportSize({width,height:844});
  if(width===1280){
    for(const ext of ['jpeg','webp']){
      a.equal(await p.evaluate(async ext=>{
        const canvas=document.createElement('canvas');
        canvas.width=canvas.height=2;
        canvas.getContext('2d').fillRect(0,0,2,2);
        const mime='image/'+ext,dataBase64=canvas.toDataURL(mime);
        const r=await api('/api/diagnostics/report',{method:'POST',requireOk:true,
          body:{note:'QA image',attachments:[{name:'image.'+ext,mime,dataBase64}]}});
        return r.attachmentCount;
      },ext),1);
    }
  }
  await p.focus('#btnBugReport');await press('Enter');
  const note=p.locator('#hubBugNote'),images=p.locator('#hubBugImages');
  const submit=p.locator('[data-hi-submit]'),result=p.locator('[data-hi-result]');
  const upload=buffer=>images.setInputFiles({name:'private-marker.png',mimeType:'image/png',buffer});
  await submit.click();await p.waitForSelector('#hubBugNote[aria-invalid=true]');
  await note.fill('QA note\nBearer fixture-secret');await press('ArrowLeft');
  await upload(Buffer.from('forged'));
  await p.locator('#hubBugForm [role=alert]').filter({hasText:'위조'}).waitFor();
  await upload(Buffer.from(png,'base64'));
  await p.click('[data-hi-rm-img]');await upload(Buffer.from(png,'base64'));
  await p.waitForSelector('[data-hi-rm-img]');
  await p.check('#hubBugStageChbook');await submit.click();
  await result.filter({hasText:'로컬 초안 저장됨'}).waitFor();
  const href=await result.locator('a').getAttribute('href');
  a.ok(href.startsWith('mailto:'));mock.safe(decodeURIComponent(href));
  a.equal(mock.events.length,0);
  const consent=async()=>{
    await p.check('#hubBugPublishChbook');await p.check('#hubBugSendDiscord');
    await submit.click();await p.waitForSelector('dialog.hub-confirm[open]');
  };
  await consent();await press('Escape');a.equal(mock.events.length,0);
  if(width===390){
    mock.fail='chbook';await consent();await press('Tab');await press('Enter');
    await result.filter({hasText:'건너뜀'}).waitFor();
    a.deepEqual(mock.events.map(e=>e.kind),['chbook']);
    mock.events.length=0;mock.fail='';
  }
  await consent();await press('Tab');
  a.ok(await p.locator('dialog.hub-confirm button[value=ok]').evaluate(el=>el.matches(':focus-visible')));
  await press('Enter');
  await result.filter({hasText:'전송됨'}).filter({hasText:'이슈 등록됨'}).waitFor();
  a.equal(await p.isChecked('#hubBugPublishChbook'),false);
  a.equal(await p.isChecked('#hubBugSendDiscord'),false);
  a.deepEqual(mock.events.map(e=>e.kind),['chbook','discord']);
  mock.events.forEach(mock.check);
  a.ok(await p.locator('.drw-panel').evaluate(el=>el.scrollWidth<=el.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth));
  await press('Escape');
  a.equal(await note.count(),0);
};
