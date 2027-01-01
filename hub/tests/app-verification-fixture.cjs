'use strict';
const fs=require('node:fs'),path=require('node:path');

module.exports=dir=>{
  const cwd=path.join(dir,'demo');
  fs.mkdirSync(path.join(cwd,'tests'),{recursive:true});
  // The isolated server's PATH contains only dir. Keep its Node outside the trusted app.
  const exe=process.platform==='win32'?'node.exe':'node';
  fs.copyFileSync(process.execPath,path.join(dir,exe),fs.constants.COPYFILE_EXCL);
  // Rust also launches a browser. Keep its profile and LOCALAPPDATA inside this fixture.
  if(process.platform==='win32'){
    const chrome=path.dirname(path.dirname(require('playwright').chromium.executablePath()));
    const shell=path.basename(chrome).replace(/^chromium-/,'chromium_headless_shell-');
    const engine=path.join(shell,'chrome-headless-shell-win64');
    fs.cpSync(path.join(path.dirname(chrome),engine),path.join(dir,'ms-playwright',engine),{recursive:true});
  }
  fs.writeFileSync(path.join(cwd,'tests/demo.test.js'),
    "require('node:test')('demo',()=>require('node:assert/strict').match(require('node:fs').readFileSync('index.html','utf8'),/textContent=42/));");
  fs.writeFileSync(path.join(cwd,'index.html'),
    '<!doctype html><body style="margin:0"><button style="width:100%;height:100vh" onclick="this.textContent=42">Test</button>');
  const save=(name,data)=>fs.writeFileSync(path.join(dir,'data',name+'.json'),JSON.stringify(data));
  const apps=['demo','other'].map(id=>({id,name:id,type:'report',cwd,actions:[]}));
  save('apps',{apps});
  const stat=fs.statSync(cwd,{bigint:true});
  const binding={source:cwd,path:cwd,key:process.platform==='win32'?cwd.toLowerCase():cwd,identity:stat.dev+':'+stat.ino};
  save('workspace-contexts',{schemaVersion:1,trustRevision:1,trustedFolders:[{id:'demo',binding}]});
};
