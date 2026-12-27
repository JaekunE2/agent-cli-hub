'use strict';
const {control}=require('./preview-control');

async function boundary(run) {
  if(!run.pauseRequested) return;
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{
      run.resume=null;
      run.pauseRequested=false;
      run.cancelled=true;
      reject(Error('직접 조작 대기 시간이 지났습니다.'));
    },180000);
    run.resume=()=>{
      clearTimeout(timer);
      run.resume=null;
      run.pauseRequested=false;
      resolve();
    };
  });
}

async function observe(run,b) {
  if (b.action==='pause') run.pauseRequested=true;
  if (b.action==='resume') {
    if (!run.resume || run.manualBusy) throw Error('조작 중입니다. 잠시 후 다시 시도하세요.');
    run.resume();
    return {resumed:true};
  }
  if (b.action==='click' || b.action==='fill') {
    if(!run.resume || run.manualBusy) throw Error('직접 조작할 수 있는 상태가 아닙니다.');
    run.manualBusy=true;
    try {
      run.assisted=true;
      run.manualSteps ||= [];
      await control({...run,actions:run.manualSteps},{op:b.action,x:b.x,y:b.y,value:b.value});
    } finally {run.manualBusy=false;}
  }
  return {...await control(run,{op:'frame'}),progress:run.progress,
    manualCount:run.manualSteps?.length || 0,paused:!!run.resume,requested:!!run.pauseRequested};
}

module.exports={boundary,observe};
