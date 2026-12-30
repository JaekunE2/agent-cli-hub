'use strict';
const {spawn}=require('node:child_process');
const fs=require('node:fs');
const http=require('node:http');
const path=require('node:path');
const CHBOOK_DIR=[
  process.env.CHBOOK_DIR,
  path.resolve(__dirname,'..','..','..','CHBook'),
  path.resolve(__dirname,'..','..','..','..','..','CHBook')
].find(p=>p&&fs.existsSync(path.join(p,'server','index.ts')))||path.resolve(__dirname,'..','..','..','CHBook');
async function getFreePort() {
  return new Promise((resolve) => {
    const s = http.createServer();
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => resolve(p));
    });
  });
}

async function bootCHBookOnPort(port, dataFile) {
  // The tsx CLI forks a second process. Own the server itself so even a failed
  // test or a disconnected test runner cannot leave it listening on Windows.
  const entry = "process.once('disconnect',()=>process.exit(0)); import('./server/index.ts');";
  const child = spawn(process.execPath, ['--import', 'tsx', '--eval', entry], {
    cwd: CHBOOK_DIR,
    windowsHide: true,
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_FILE: dataFile, DATABASE_URL: '' },
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
  });
  let failure;
  const exited = new Promise(resolve => {
    child.once('exit', resolve);
    child.once('error', error => {
      failure = error;
      if (!child.pid) resolve();
    });
  });
  const stop = async () => {
    if (child.connected) {
      if (child.spawnfile!==process.execPath || child.spawnargs.at(-1)!==entry || !child.pid)
        throw Error('Unexpected relay test process');
      if(process.platform==='win32'){
        const check=`$p=Get-CimInstance Win32_Process -Filter "ProcessId=$env:TEST_PID"
          if($p -and ($p.ParentProcessId -ne [int]$env:TEST_PARENT -or
            $p.ExecutablePath -ne $env:TEST_EXE -or !$p.CommandLine.Contains($env:TEST_ENTRY))){exit 1}`;
        require('node:child_process').execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',check],
          {windowsHide:true,env:{...process.env,TEST_PID:String(child.pid),TEST_PARENT:String(process.pid),
            TEST_EXE:process.execPath,TEST_ENTRY:entry}});
      }
      child.disconnect();
    }
    await exited;
  };
  const baseUrl = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 40; i++) {
    await new Promise(r => setTimeout(r, 200));
    if (failure || child.exitCode !== null || child.signalCode) break;
    try {
      const r = await fetch(`${baseUrl}/api/health`, {signal:AbortSignal.timeout(1000)});
      if (r.ok) return { stop, baseUrl };
    } catch {}
  }
  await stop();
  throw failure || new Error('CHBook server failed to start in time');
}
module.exports={getFreePort,bootCHBookOnPort,CHBOOK_DIR};
