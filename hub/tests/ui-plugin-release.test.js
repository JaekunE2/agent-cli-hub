'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const url='/plugins/mobile/ui.js';
function fixture(t,script='show("local")') {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'hub-plugin-ui-'));
  const write=(file,text)=>fs.writeFileSync(path.join(root,file),text);
  const roots=['stock','extra'].map(dir=>path.join(root,dir));
  fs.mkdirSync(path.join(root,'public'));
  write('public/index.html','<html><link rel="stylesheet" href="/styles.css"><script src="/app.js"></script><!--plugins--></html>');
  write('public/styles.css','body{}');
  write('public/app.js','start()');
  for (const dir of ['stock/mobile','extra/custom']){
    fs.mkdirSync(path.join(root,dir),{recursive:true});
    write(dir+'/plugin.json',JSON.stringify({id:'mobile',server:'server.js',scripts:['ui.js','../bad.js'],styles:['ui.css']}));
    write(dir+'/server.js','module.exports=()=>({})');
    write(dir+'/ui.js',dir==='extra/custom'?script:'show("stock")');
    write(dir+'/ui.css','.plugin {color:red}');
  }
  const host=require('../plugins').createServerHost({baseDir:root,config:{}},{roots});
  const routes={'/':'public/index.html','/app.js':'public/app.js','/styles.css':'public/styles.css'};
  let issue;
  const ui=require('../ui-release')({root,routes,pageTags:host.pageTags,
    i18n:{language:()=>'ko',forFile:()=>null},onChange:s=>{issue=s.issue;}});
  t.after(()=>{ui.close();fs.rmSync(root,{recursive:true,force:true});});
  return {ui,change:(name,text)=>write('extra/custom/'+name,text),issue:()=>issue};
}
test('plugin edits retain prior bundles',async t=>{
  const {ui,change,issue}=fixture(t);
  const old=ui.snapshot();
  assert.equal(ui.text(url),'show("local")');
  assert.ok(old.html.includes(url+'?v='+old.revision));
  assert.ok(!old.html.includes('bad.js'));
  change('ui.js','show("updated")');
  const next=ui.refresh();
  assert.notEqual(next.revision,old.revision);
  assert.equal(ui.text(url,old.revision),'show("local")');
  const build=require('../ui-bundle-assets')({cache:new Map(),log:assert.fail,store:(_,buf)=>buf});
  assert.match(String(await build('js',old)),/local/);
  assert.equal(ui.text(url),'show("updated")');
  change('ui.css','.changed {color:blue}');
  const styled=ui.refresh();
  assert.notEqual(styled.revision,next.revision);
  assert.match(String(await build('css',styled)),/changed/);
  change('ui.js','function (');
  assert.equal(ui.refresh(),styled);
  assert.match(issue(),/ui\.js/);
  change('ui.js','recovered()');
  ui.refresh();
  assert.equal(issue(),'');
  assert.equal(ui.text(url),'recovered()');
});
test('broken plugin on startup can recover',t=>{
  const {ui,change,issue}=fixture(t,'bad(');
  assert.equal(ui.text('/app.js'),'start()');
  assert.ok(!ui.snapshot().html.includes('/plugins/'));
  assert.match(issue(),/ui\.js/);
  change('ui.js','ok()');
  ui.refresh();
  assert.equal(ui.text(url),'ok()');
});
