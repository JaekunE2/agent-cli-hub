'use strict';
const fs=require('node:fs'),path=require('node:path');
module.exports=(root,native)=>{
  const server=fs.existsSync(path.join(root,'runtime/hub-server.exe'));
  const lines=['StrCmp $Updating "1" 0 retire_done'];
  const keys=fs.readFileSync(path.join(__dirname,'legacy-ui.sha256'),'utf8').trim().split(/\r?\n/);
  for(const key of keys){
    if(!/^[a-f0-9]{64}\|[\w.-]+\.js$/.test(key))throw Error('Invalid legacy asset');
    const name=key.slice(65);
    if(fs.existsSync(path.join(root,'hub/public',name))||!(native?native.uiScript(name):server))continue;
    lines.push('Push "'+key+'"','HubUI::Retire /NOUNLOAD "$INSTDIR"');
  }
  const {nativeServer,nativeImport}=require('../package-inputs.cjs');
  const services=fs.readFileSync(path.join(__dirname,'legacy-services.sha256'),'utf8').trim().split(/\r?\n/);
  for(const row of services){
    if(!/^[a-f0-9]{64}\|(?:hub(?:\/adapters|\/office|\/convert-kit|\/plugins\/[a-z-]+)?|ai-usage|research-harness\/(?:hooks|tools|lib))\/[\w-]+\.js$/.test(row))
      throw Error('Invalid legacy service');
    const file=row.slice(65);
    if(fs.existsSync(path.join(root,file)))continue;
    if(/^hub\/(?:ccd(?:-[\w-]+)?|codex-accounts|hud-(?:brief|days)|lib-localjob|plugins\/[a-z-]+\/cli|office\/artifact-[a-z-]+|convert-kit\/(?:catalog|jelly-cli|jelly-steps))\.js$/.test(file)&&!fs.existsSync(path.join(root,'runtime/ccd.exe')))continue;
    if(file.startsWith('hub/plugins/')&&!nativeServer.includes(file))throw Error('Unregistered plugin service');
    const required=nativeServer.includes(file)?['hub-server.exe','ptyhost.exe']:
      nativeImport.includes(file)?['hub-import.exe']:
      file.startsWith('research-harness/')?
      ['research-hook.exe','paper-review.exe','verify-bib.exe',server?'hub-server.exe':'hub-native.node']:
      [file.startsWith('ai-usage/')?'ai-usage.exe':['hub/ptyhost.js','hub/pty-gateway.js'].includes(file)?'ptyhost.exe':server?'hub-server.exe':'hub-native.node'];
    if(!required.every(exe=>fs.existsSync(path.join(root,'runtime',exe))))continue;
    lines.push('Push "'+row+'"','HubUI::RetireHost /NOUNLOAD "$INSTDIR"');
  }
  return [...lines,'retire_done:'];
};
