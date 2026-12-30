'use strict';
// Upgrade only the exact default hook commands. Keep custom settings untouched.
function nativeHooks(text){
  for(const mode of ['session-start','stop','stop-failure']){
    const old=JSON.stringify('"{{NODE}}" "{{HARNESS_FWD}}/hooks/'+mode+'.js"');
    const next=JSON.stringify('"{{HARNESS_FWD}}/../runtime/research-hook.exe" '+mode);
    text=text.replaceAll(old,next);
  }
  for(const [file,mode] of [['gpt-review','review'],['venue-benchmark','benchmark']]){
    text=text.replaceAll('node {{HARNESS}}\\tools\\'+file+'.js',
      '"{{HARNESS_FWD}}/../runtime/paper-review.exe" '+mode);
  }
  return text.replaceAll('node --use-system-ca {{HARNESS}}\\tools\\verify-bib.js',
    '"{{HARNESS_FWD}}/../runtime/verify-bib.exe"');
}
function verify(text){
  const {hooks}=JSON.parse(text);
  for(const [event,mode] of Object.entries({SessionStart:'session-start',Stop:'stop',StopFailure:'stop-failure'})){
    const command=hooks[event][0].hooks[0].command;
    if(command!=='"{{HARNESS_FWD}}/../runtime/research-hook.exe" '+mode)throw Error('Invalid hook '+event);
  }
  return text;
}
module.exports={nativeHooks,verify};
