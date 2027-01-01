'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
exports.seed=dir=>{
  const dest=path.join(dir,'vendor/office');
  const staged=process.env.HUB_NATIVE_DEV==='0'&&process.env.HUB_STAGED_CHECK;
  const src=staged?dest:'hub/vendor/office';
  const {mmd}=JSON.parse(fs.readFileSync(path.join(src,'v2.json')));
  a.match(mmd.gzip,/^[a-f0-9]{64}$/);
  if(!staged){
    fs.mkdirSync(dest);
    for(const f of ['v2.json',mmd.gzip+'.js.gz'])fs.copyFileSync(path.join(src,f),path.join(dest,f));
  }
  return require('./wiki-components-fixture.cjs').seed(dir);
};
exports.check=async(p,card,hit,code,width)=>{
  const edit=card+'[data-edit-diagram]',frame=card+'iframe[data-office]';
  await hit(edit);
  const f=p.frameLocator(frame),field=f.locator('textarea'),img=f.locator('.surface img');
  await img.waitFor({timeout:30000});
  a.equal(await field.inputValue(),code);
  const act=b=>width===390?b.tap():b.press('Enter');
  const zoom=f.locator('button[title="기본 크기"]');
  await act(f.getByLabel('축소'));
  a.equal(await zoom.innerText(),'75%');
  await act(f.getByLabel('확대'));
  await act(f.getByLabel('확대'));
  a.equal(await zoom.innerText(),'125%');
  await act(zoom);
  a.equal(await zoom.innerText(),'100%');
  await field.fill('unknown graph');
  await f.getByText('Mermaid 문법을 확인하세요.').waitFor();
  a.ok(await f.getByText('SVG 저장').isDisabled());
  await field.fill(code+'\n B-->C');
  await img.waitFor();
  for(const ext of ['svg','png']){
    const [dl]=await Promise.all([p.waitForEvent('download'),act(f.getByText(ext.toUpperCase()+' 저장'))]);
    a.equal(dl.suggestedFilename(),'diagram.'+ext);
    const buf=fs.readFileSync(await dl.path());
    a.ok(ext==='svg'?buf.toString().includes('<svg'):buf.readUInt32BE(0)===0x89504e47);
  }
  await hit(card+'[data-mermaid-toggle]');
  a.ok(await p.locator(frame).isHidden(),'source must hide the editor');
  a.ok(await p.locator(card+'.mermaid-src').isVisible());
  await hit(edit);
  a.ok(await p.locator(frame).isVisible());
  a.ok(await p.locator(card+'.mermaid-src').isHidden());
  a.equal(await field.inputValue(),code+'\n B-->C');
  await hit(edit);
  a.ok(await p.locator(frame).isHidden());
  a.ok(await p.locator(card+'.mermaid-host').isVisible());
};
