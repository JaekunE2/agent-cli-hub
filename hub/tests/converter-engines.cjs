const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const exec=require('node:child_process').spawnSync;
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hub-converter-check-'));
function run(args,steps=[],ok=true){
  const r=exec(process.execPath,[path.resolve(__dirname,'../ccd.js'),'convert',...args],
    {input:JSON.stringify(steps),encoding:'utf8',windowsHide:true});
  assert.equal(r.status,ok?0:1,r.stdout||r.stderr);
  return JSON.parse(r.stdout);
}
try{
  const source=path.resolve(__dirname,'../public/icon-192.png');
  const dest=path.join(dir,'작은 이미지.png');
  const bmp=path.join(dir,'copy.bmp');
  assert.equal(run(['catalog','filee','avif']).total,344);
  assert.equal(run(['catalog','jelly','image-resizer']).total,845);
  assert.ok(run(['targets',source]).targets.includes('bmp'));
  run(['filee',source,'--to','bmp','--out',bmp]);
  assert.equal(fs.readFileSync(bmp).toString('ascii',0,2),'BM');
  const resize=['jelly','image/image-resizer',source,'--steps','-','--out',dest];
  const actions=[['fill',3,'64'],['fill',4,'64'],['click','Resize images'],['save','Save',0]];
  run(resize,actions);
  const bytes=fs.readFileSync(dest);
  assert.equal(bytes.readUInt32BE(16),64);
  assert.equal(bytes.readUInt32BE(20),64);
  assert.match(run(resize,actions,false).error,/EEXIST/);
  assert.deepEqual(fs.readFileSync(dest),bytes);
  const count=run(['jelly','text/word-counter','--steps','-'],[['fill',4,'hello local tools']]);
  assert.match(count.screen,/Words\s+3/);
  assert.ok(run(['jelly','../invalid'],[],false).error);
  console.log('PASS catalogs, BMP, resize, overwrite protection, text, invalid route');
}finally{
  for(const name of ['작은 이미지.png','copy.bmp'])fs.rmSync(path.join(dir,name),{force:true});
  fs.rmdirSync(dir);
}
