'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright'),start=require('../../scripts/native-server-fixture.cjs');
const {seed}=require('./converted-history-fixture.cjs');

function silence(){
  const b=Buffer.alloc(6444);
  b.write('RIFF');b.write('WAVEfmt ',8);b.write('data',36);
  for(const [at,n] of [[4,b.length-8],[16,16],[24,16000],[28,32000],[40,b.length-44]])b.writeUInt32LE(n,at);
  for(const [at,n] of [[20,1],[22,1],[32,2],[34,16]])b.writeUInt16LE(n,at);
  return b;
}

module.exports=async(test,prepare)=>{
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-media-'));
  const key=require('node:crypto').randomUUID();
  let server,browser;
  try{
    fs.writeFileSync(path.join(dir,'.token'),key,{flag:'wx'});
    require('../../scripts/native-check-assets.cjs')().ui(dir,false);
    const {sid,file}=seed(dir);
    if(prepare)prepare(dir);
    const wav=path.join(path.dirname(file),'silent.wav');
    fs.writeFileSync(wav,silence(),{flag:'wx'});
    const env=process.env;
    try{
      process.env={...env,TEMP:dir,TMP:dir,PATH:dir,CCD_NATIVE_RELAY:'0',CUDA_VISIBLE_DEVICES:'-1'};
      delete process.env.FILEE_DATA_DIR;
      server=await start(dir,key,null,null,'side',true);
    }finally{process.env=env}
    const headers={'x-token':key,'content-type':'application/json'};
    const add=await server.api('artifacts/add',{method:'POST',headers,body:JSON.stringify({session:sid,path:wav})});
    a.equal(add.status,200);
    const data=await(await server.api('converter-kit?op=targets&ext=wav')).json();
    for(const ext of ['ogg','flac'])a.ok(data.targets?.includes(ext),'Filee WAV → '+ext+' required');
    browser=await chromium.launch({headless:true,args:['--disable-gpu','--mute-audio']});
    const origin='http://127.0.0.1:'+server.port;
    await test({sid,wav,server,browser,origin,key});
    a.deepEqual(fs.readFileSync(wav),silence());
  }finally{
    try{if(browser)await browser.close()}
    finally{if(server)await server.stop(true)}
    fs.rmSync(dir,{recursive:true,force:true,maxRetries:4});
  }
};

module.exports.pathChips=async p=>{
  const result=await p.evaluate(()=>['wav','ogg','flac','zzz'].map(ext=>{
    const file='C:\\reports\\sound.'+ext,quoted='C:\\reports\\my sound.'+ext;
    const chip=raw=>{
      const box=document.createElement('div');
      box.innerHTML=linkPaths(raw);
      return box.querySelector('.art-chip')?.dataset.apath;
    };
    return [chip(file)===file,chip('&quot;'+quoted+'&quot;')===quoted,PREVIEW_EXT_RE.test(file)];
  }));
  a.deepEqual(result,[[true,true,true],[true,true,true],[true,true,true],[false,false,false]]);
};
