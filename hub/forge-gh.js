'use strict';
const {execFile}=require('node:child_process');

// Use the CLI's signed-in GitHub account without exporting its token.
module.exports=function github(repo,path,body,page,run=execFile) {
  if(!/^[\w.-]+\/[\w.-]+$/.test(repo) || !path.startsWith('/') || /[{}\\\r\n]/.test(path))
    throw Error('GitHub 요청 경로를 확인하세요.');
  const args=['api','--hostname','github.com','--include','--method',body?'POST':'GET',
    'repos/'+repo+path,...(body?['--input','-']:[])];
  return new Promise((resolve,reject)=>{
    const child=run('gh',args,{windowsHide:true,timeout:12000,maxBuffer:8*1024*1024,
      env:{...process.env,GH_PROMPT_DISABLED:'1',GH_DEBUG:'',GH_PAGER:'',NO_COLOR:'1'}},
      (err,output,stderr)=>{
        const status=/^HTTP\/[\d.]+ (\d+)/i.exec(output)?.[1] || /\(HTTP (\d+)\)/.exec(stderr)?.[1];
        if(err && !status && !body && (err.code==='ENOENT' || /gh auth login|GH_TOKEN/.test(stderr)))
          return resolve(undefined);
        if(err || !/^2\d\d$/.test(status))return reject(Object.assign(Error(status?'저장소 API 오류 HTTP '+status:
          'GitHub CLI 로그인과 저장소 권한을 확인하세요.'),{httpStatus:Number(status)}));
        const separator=/\r?\n\r?\n/.exec(output);
        if(separator) {
          if(page)page.more=/^link:.*;\s*rel="?next\b/im.test(output.slice(0,separator.index));
          try{return resolve(JSON.parse(output.slice(separator.index+separator[0].length)));}catch{}
        }
        reject(Error('GitHub API 응답을 확인하세요.'));
      });
    child.stdin.on('error',()=>{}); // A failed command may close its pipe before reading the input.
    child.stdin.end(body?JSON.stringify(body):undefined);
  });
};
