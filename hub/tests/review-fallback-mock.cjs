'use strict';
const fs=require('node:fs'),path=require('node:path');

module.exports=dir=>{
  const failures={
    auth:'401 unauthorized',quota:'429 quota exhausted',rate:'429 too many requests',
    missing:'model not found',connection:'503 connection failed',
    version:'unsupported CLI version',configuration:'invalid settings',
  };
  const approval={verdict:'APPROVE',reason:'verified'};
  const check={id:1,...approval};
  const responses={
    pass:{...approval,checks:[check]},
    reject:{...approval,checks:[{id:1,verdict:'REJECT',reason:'incorrect value'}]},
    empty:{...approval,checks:[]},
    omitted:approval,
    'null-checks':{...approval,checks:null},
    wrong:{tasks:[{answer:'plan only'}]},
  };
  // Only fixed model labels are accepted. No shell interpolation of review prompts.
  fs.writeFileSync(path.join(dir,'codex.cmd'),[
    '@echo off',
    'if not "%~1"=="exec" exit /b 2',
    'if not "%~3"=="read-only" exit /b 2',
    'if /i not "%CODEX_HOME%"=="%~dp0.codex" exit /b 2',
    ':model',
    'if "%~1"=="" exit /b 2',
    'if "%~1"=="-m" goto selected',
    'shift /1',
    'goto model',
    ':selected',
    'echo %~2>>"%~dp0models.txt"',
    'copy /y schema.json "%~dp0seen-schema.json" >nul',
    ...Object.entries(failures).map(([model,error])=>
      'if "%~2"=="'+model+'" echo '+error+' private-fixture-text 1>&2'),
    ...Object.entries(responses).flatMap(([model,value])=>[
      'if "%~2"=="'+model+'" (',
      '  echo '+JSON.stringify(value)+'>output.json',
      '  exit /b 0',
      ')',
    ]),
    'exit /b 1','',
  ].join('\r\n'));
  const file=path.join(dir,'models.txt');
  fs.writeFileSync(file,'');
  return ()=>fs.readFileSync(file,'utf8').split(/\s+/).filter(Boolean);
};

module.exports.empty=state=>require('node:http').createServer(async(req,res)=>{
  if(req.url==='/api/show')return res.end(JSON.stringify({thinking:{values:state.efforts}}));
  let body='';
  for await(const chunk of req)body+=chunk;
  state.calls.push(JSON.parse(body).model);
  const content=JSON.stringify({verdict:'APPROVE',reason:'verified',checks:state.checks});
  res.end(JSON.stringify({choices:[{message:{content}}]}));
});
