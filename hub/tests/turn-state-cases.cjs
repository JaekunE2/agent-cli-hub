'use strict';

module.exports=at=>{
  const stop={code:'aborted',label:'중단됨',hint:'이전 작업'};
  const busy=['실행 중','실행 중','busy'],stopped=['작업 중단','중단','attention'];
  const done=['작업 완료','완료','done'];
  const smartSubmission={id:'a'.repeat(24),at:at+22000};
  return [
    ['stale warning',{stallReason:stop},busy],
    ['warning gone',{stallReason:null},busy],
    ['old terminal',{lastInputAt:0,turnStoppedAt:at-1000,turnAborted:true,turnEndedAt:at-1000},busy],
    ['previous turn',{lastInputAt:at+5000,turnStoppedAt:at+4000,turnEndedAt:at+4100},busy],
    ['output only',{lastOutputAt:at+9000,lastActivityAt:at+9000},busy],
    ['approval',{turnStoppedAt:at+10000,needsInput:true,responseKind:'approval',stallReason:stop},['승인 필요','승인 필요','attention']],
    ['selection',{responseKind:'selection'},['선택 필요','선택 필요','attention']],
    ['login',{responseKind:null,startupBlock:'login'},['CLI 로그인 필요','로그인 필요','attention']],
    ['resumed',{startupBlock:null,needsInput:false,turnAborted:false,turnStoppedAt:0},busy],
    ['stopped',{turnStoppedAt:at+12000},stopped],
    ['stop output',{lastOutputAt:at+14000,lastActivityAt:at+14000},stopped],
    ['new SMART request',{smartSubmission},busy],
    ['explicit abort',{turnStoppedAt:0,turnAborted:true,turnEndedAt:at+24000},stopped],
    ['new input',{lastInputAt:at+26000},busy],
    ['history stop',{turnAborted:false,observedTurn:'stopped',turnEndedAt:at+28000},stopped],
    ['fresh request',{lastInputAt:at+30000,observedTurn:'busy'},busy],
    ['SMART fallback',{smartSubmission:{id:'b'.repeat(24),at:at+31000},observedTurn:null},busy],
    ['completed',{turnEndedAt:at+33000,observedTurn:'done',appReady:true,stallReason:null},done],
    ['late output',{lastOutputAt:at+35000,lastActivityAt:at+35000},done]
  ];
};
