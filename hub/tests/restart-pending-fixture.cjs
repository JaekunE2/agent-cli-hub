'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const real=fs.realpathSync.native;
const hash=f=>require('node:crypto').createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const copy=(src,dst)=>fs.copyFileSync(src,dst,fs.constants.COPYFILE_EXCL);

function debugPayload(root){
  const names=['hub-server','ptyhost','ccd','hub-import','ai-usage'].map(n=>'runtime/'+n+'.exe');
  names.push('hub/public/index.html');
  const entries=names.map(rel=>{
    const src=rel.startsWith('runtime/')?path.resolve('dist/native-target/debug',path.basename(rel)):path.resolve(rel);
    const dst=path.join(root,rel);
    a(fs.lstatSync(src).isFile());
    fs.mkdirSync(path.dirname(dst),{recursive:true});
    copy(src,dst);
    return [rel,hash(dst)];
  });
  fs.writeFileSync(path.join(root,'integrity.json'),JSON.stringify(entries),{flag:'wx'});
}

module.exports=async test=>{
  a.equal(process.platform,'win32');
  const load=require('../../scripts/native-check-assets.cjs'),assets=load(),original={...assets};
  const stage=process.env.HUB_STAGED_CHECK;
  const temp=real(require('node:os').tmpdir());
  const tmp=fs.mkdtempSync(path.join(temp,'hub-restart-pending-'));
  const root=path.join(tmp,'payload'),bin=path.join(root,'runtime');
  let parked=false;
  try{
    a.equal(real(tmp),tmp);
    if(stage){
      const staged=process.env.HUB_NATIVE_DEV==='0'?assets:load.staged(stage);
      a(path.relative(stage,tmp).startsWith('..'+path.sep)||path.isAbsolute(path.relative(stage,tmp)));
      fs.cpSync(stage,root,{recursive:true,errorOnExist:true,force:false});
      assets.ui=staged.ui;
    }else debugPayload(root);
    assets.bin=bin;
    const exe=path.join(bin,'hub-server.exe'),keep=exe+'.startup',alt=exe+'.next';
    function owned(file){
      a.equal(path.dirname(file),bin);
      a.equal(real(file),file);
      const stat=fs.lstatSync(file,{bigint:true});
      a(stat.isFile()&&stat.nlink===1n);
      return stat.ino;
    }
    a.equal(real(bin),bin);
    const first=owned(exe),startup=hash(exe);
    copy(path.join(bin,'ptyhost.exe'),alt); // Distinct image for disk reads only. Never launched.
    const second=owned(alt),disk=hash(alt);
    a.notEqual(startup,disk);
    function move(src,dst,id){
      a.equal(owned(src),id);
      a.equal(real(path.dirname(dst)),bin);
      a.equal(fs.lstatSync(dst,{throwIfNoEntry:false}),undefined);
      fs.renameSync(src,dst);
    }
    await require('./phase-fixture.cjs')(()=>{},async fixture=>{
      const {server}=fixture;
      require('../../scripts/native-server-fixture.cjs').verify(server.id,server.port,process.pid,bin);
      await test(fixture,startup,disk,async check=>{
        move(exe,keep,first);
        parked=true;
        try{
          move(alt,exe,second);
          try{await check()}finally{move(exe,alt,second)}
        }finally{
          move(keep,exe,first);
          parked=false;
          a.equal(hash(exe),startup);
        }
      });
    });
  }finally{
    Object.assign(assets,original);
    if(!parked&&real(tmp)===tmp&&path.dirname(tmp)===temp)fs.rmSync(tmp,{recursive:true,maxRetries:3});
  }
};
