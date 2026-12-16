'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const serve=require('../office-bundle');
const installed=fs.existsSync(path.resolve(__dirname,'../node_modules/.office-editors/node_modules/@rhwp/core/rhwp_bg.wasm'));
const options={skip:installed?false:'Run npm run office:setup to enable optional document editors'};

test('office bundles select the right format and keep credentials outside the frame',options,async()=>{
  for(const kind of ['docx','pptx','hwp','mmd','pdf','data','database','archive']){
    let body,headers;
    await serve({url:'/office-editor.js?format='+kind,headers:{'accept-encoding':'gzip'}},{
      writeHead(status,h){assert.equal(status,200);headers=h},
      end(data){body=data}
    });
    assert.equal(headers['X-Hub-Editor'],kind);
    assert.equal(headers['Content-Encoding'],'gzip');
    const code=require('node:zlib').gunzipSync(body);
    assert.ok(code.includes('document-ready'));
    assert.ok(!code.includes('window.LOCAL_TOKEN'));
  }
});

test('Hangul paragraph edits survive an HWP and HWPX round trip',options,async()=>{
  const root=path.resolve(__dirname,'../node_modules/.office-editors/node_modules/@rhwp/core');
  const {default:init,HwpDocument}=await import(require('node:url').pathToFileURL(path.join(root,'rhwp.js')));
  await init({module_or_path:fs.readFileSync(path.join(root,'rhwp_bg.wasm'))});
  const original=HwpDocument.createEmpty();
  original.createBlankDocument();
  original.insertText(0,0,0,'원본');
  for(const format of ['exportHwp','exportHwpx']){
    const copy=new HwpDocument(original[format]());
    copy.deleteText(0,0,0,2);
    copy.insertText(0,0,0,'수정 완료');
    const saved=new HwpDocument(copy[format]());
    assert.equal(saved.getTextRange(0,0,0,5),'수정 완료');
    assert.equal(original.getTextRange(0,0,0,2),'원본');
    saved.free();
    copy.free();
  }
  original.free();
});
