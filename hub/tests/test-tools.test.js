'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {pythonDir,ffmpegDir}=require('../../scripts/test-tools.cjs');

test('test tools use absolute per-user installs and skip incomplete and unrelated versions',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'hub-tools-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  for(const dir of [root,undefined,'relative']){
    assert.equal(pythonDir(dir),undefined);
    assert.equal(ffmpegDir(dir),undefined);
  }
  function add(dir,file){
    const target=path.join(root,dir);
    fs.mkdirSync(target,{recursive:true});
    if(file)fs.writeFileSync(path.join(target,file),'');
    return target;
  }
  add('Programs/Python/Python39','python.exe');
  const py=add('Programs/Python/Python312','python.exe');
  add('Programs/Python/Python313');
  add('Programs/Python/Python399-other','python.exe');
  assert.equal(pythonDir(root),py);
  const base='Microsoft/WinGet/Packages/';
  add(base+'OtherTool/ffmpeg-dev/bin','ffmpeg.exe');
  assert.equal(ffmpegDir(root),undefined);
  const bin=add(base+'Gyan.FFmpeg_WinGet/ffmpeg-8.1-full_build/bin','ffmpeg.exe');
  add(base+'Gyan.FFmpeg_WinGet/ffmpeg-8.2-full_build/bin');
  assert.equal(ffmpegDir(root),bin);
});
