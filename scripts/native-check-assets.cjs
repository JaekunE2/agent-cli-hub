'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
// A release check must fail if a shipped file is absent, even when it exists in this checkout.
function staged(root){
  assert(path.isAbsolute(root),'Use an absolute staging directory');
  assert.equal(fs.realpathSync.native(root),path.resolve(root),'Unexpected staging path');
  require('./check-native-payload.cjs').requireClean(root);
  const bin=path.join(root,'runtime');
  for(const exe of ['hub-server.exe','ptyhost.exe']){
    assert(fs.lstatSync(path.join(bin,exe)).isFile(),exe);
  }
  const ui=dir=>{
    const folder=path.join(root,'hub');
    for(const name of ['public/index.html','public/manifest.json','public/icon-192.png','public/icon-512.png']){
      assert(fs.lstatSync(path.join(folder,name)).isFile(),name);
    }
    for(const folderName of ['public','i18n','plugins','vendor','office','convert-kit']){
      const src=path.join(folder,folderName);
      if(fs.existsSync(src))fs.cpSync(src,path.join(dir,folderName),{recursive:true,errorOnExist:true,force:false});
    }
    fs.mkdirSync(path.join(dir,'data'),{recursive:true});
    return {};
  };
  return {bin,ui};
}
let current;
module.exports=()=>current||=(process.env.HUB_STAGED_CHECK&&process.env.HUB_NATIVE_DEV==='0'?
  staged(process.env.HUB_STAGED_CHECK):{
    bin:path.resolve('dist/native-target',process.env.HUB_NATIVE_DEV==='1'?'debug':'release'),
    ui:(...args)=>require('./native-ui-fixture.cjs')(...args)
  });
module.exports.staged=staged;
