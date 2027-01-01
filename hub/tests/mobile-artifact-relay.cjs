'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({open,data:{zip,sid,data},errors})=>{
  const page=await open(390,p=>p.addInitScript(()=>{
    window.HUB_RELAY_BASE='/h/mock';
    window.HUB_RELAY=true;
  }),true);
  const path='/h/mock/api/artifact-file',faults=[],trace=[];
  let changed=true,retry=true,downloads=0;
  page.on('download',()=>downloads++);
  page.on('console',m=>{
    if(m.type()==='error'&&m.location().url?.includes(path+'?')&&/Failed to load resource: .*502/.test(m.text()))
      faults.push(m.text().slice(0,100));
  });
  await page.route('**'+path+'?*',r=>{
    const request=r.request(),url=new URL(request.url());
    assert.equal(url.searchParams.get('dl'),'1');
    assert.equal(url.searchParams.get('session'),sid);
    assert.ok(url.searchParams.get('path')===zip);
    const range=request.headers().range,start=range==='bytes=0-524287'?0:524288;
    assert.equal(range,'bytes='+start+'-'+(start+524287));
    if(start&&retry){
      retry=false;
      trace.push(502);
      return r.fulfill({status:502});
    }
    const last=Math.min(start+524287,data.length-1);
    const replaced=changed&&start;
    trace.push(replaced?'changed':start);
    return r.fulfill({status:206,body:replaced?Buffer.from('bad'):data.subarray(start,last+1),
      headers:{'content-range':'bytes '+start+'-'+last+'/'+data.length,etag:replaced?'"v2"':'"v1"'}});
  });
  await page.evaluate(id=>select({kind:'recent',id},'chat',true),sid);
  const button=page.getByRole('link',{name:'sample.zip 다운로드',exact:true});
  await button.tap();
  await button.filter({hasText:'다시 시도'}).waitFor();
  assert.deepEqual(trace,[0,502,'changed','changed']);
  assert.equal(downloads,0);
  changed=false;
  retry=true;
  const [saved]=await Promise.all([page.waitForEvent('download'),button.tap()]);
  assert.deepEqual(trace.slice(4),[0,502,524288]);
  assert.equal(saved.suggestedFilename(),'sample.zip');
  assert.deepEqual(fs.readFileSync(await saved.path()),data);
  assert.equal(downloads,1);
  assert.equal(faults.length,2);
  assert.deepEqual(errors.splice(0,2),faults);
  console.log('PASS relay download rejects ETag changes, retries both 502s and saves original bytes once');
};
