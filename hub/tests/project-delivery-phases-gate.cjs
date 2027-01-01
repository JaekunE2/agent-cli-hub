'use strict';
// Remain quiet until the test inspects the real pending project queue.
const fs=require('node:fs'),path=require('node:path');
if(!process.env.ACH_TERM_ID||!path.basename(__dirname).startsWith('native-launch-')||
    process.cwd()!==path.join(__dirname,'work'))throw Error('Synthetic worker only');
fs.writeFileSync('waiting-for-bind','');
const gate=setInterval(()=>{
  if(fs.existsSync('mock-complete'))clearInterval(gate);
  else if(fs.existsSync('allow-bind')){
    clearInterval(gate);
    require('./worker.cjs');
  }
},25);
setTimeout(()=>clearInterval(gate),15000).unref();
