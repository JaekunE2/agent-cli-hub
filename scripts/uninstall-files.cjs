'use strict';
const fs=require('node:fs'),path=require('node:path');
const base=path.resolve(process.argv[2]),root=path.join(base,'payload');
const lines=[],install=[],preflight=[];
function check(name,digest){
  if(name.length>=1023||/["$\r\n:]/.test(name))throw Error('Unsafe installer filename');
  preflight.push('Push "'+name+'"','Push "'+digest+'"','Call CheckTarget');
}
const {createHash}=require('node:crypto');
function visit(dir,keep=false){
  const name=path.relative(root,dir);
  if(/["$\r\n]/.test(name))throw Error('Unsafe installer filename');
  const dst='$INSTDIR'+(name?'\\'+name:'');
  const n=lines.length;
  if(name)check(name,'dir');
  if(!keep){
    install.push('StrCpy $0 "'+dst+'"','Call CheckOutput','SetOutPath "'+dst+'"');
    lines.push('StrCpy $0 "'+dst+'"','Call un.CheckFolder','StrCmp $1 0 skip'+n);
  }
  for(const entry of fs.readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.isDirectory()-b.isDirectory())){
    const file=path.join(dir,entry.name);
    const rel=path.relative(root,file).replaceAll('\\','/');
    const preserve=keep||/^research-harness\/(config\.json|template)$/i.test(rel);
    if(!rel.startsWith('research-harness/')&&/^(node-pty.*|.*\.(map|log|pdb)|\.token|\.env.*|error-mail\.json|\.git)$/i.test(entry.name))continue;
    if(entry.isSymbolicLink()||/["$\r\n]/.test(entry.name))throw Error('Unsafe installer entry');
    if(entry.isDirectory())visit(file,preserve);
    else {
      const target=path.relative(root,file);
      if(preserve){check(target,'keep');continue;}
      lines.push('Delete "'+dst+'\\'+entry.name+'"');
      const digest=createHash('sha256').update(fs.readFileSync(file)).digest('hex');
      check(target,digest);
      install.push('StrCmp $Updating "" +4','Push "'+digest+'|'+entry.name+'"',
        'Call CheckFile','StrCmp $0 1 +2','File "payload\\'+target+'"');
    }
  }
  if(keep)return;
  if(name)lines.push('RMDir "'+dst+'"');
  lines.push('skip'+n+':');
}
check('Uninstall.exe','replace');
visit(root);
require('./check-native-payload.cjs').requireClean(root);
const retired=require('./installer/retire.cjs')(root);
fs.writeFileSync(path.join(base,'retire-files.nsh'),'\ufeff'+retired.join('\r\n'));
fs.writeFileSync(path.join(base,'install-files.nsh'),'\ufeff'+[...preflight,...install].join('\r\n'));
fs.writeFileSync(path.join(base,'uninstall-files.nsh'),'\ufeff'+lines.join('\r\n'));
