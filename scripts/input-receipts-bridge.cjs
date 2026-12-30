'use strict';
module.exports=core=>{
  const scopes=new WeakMap();
  const failure=code=>[code==='DELIVERY_PENDING'?202:409,{ok:false,code,error:{
    INVALID_DELIVERY_ID:'전송 식별자를 확인하세요.',
    DELIVERY_MISSING:'전송 기록을 확인할 수 없습니다.',
    DELIVERY_CONFLICT:'다른 전송에 사용한 식별자입니다.',
    DELIVERY_PENDING:'입력 전송 중입니다.',
    INPUT_FAILED:'터미널에 키 입력을 전달하지 못했습니다.'
  }[code]}];
  return async(term,deliver,inputId,start,data)=>{
    if(deliver){
      if(typeof data!=='string'||!data||data.length>400000)return failure('INPUT_FAILED');
      if(inputId===undefined)return await deliver()?[200,{ok:true}]:failure('INPUT_FAILED');
    }
    if(!start||start==='0'||!['number','string'].includes(typeof start)||typeof inputId!=='string')
      return failure('INVALID_DELIVERY_ID');
    let scope=scopes.get(term);
    if(scope?.start!==String(start)){
      scope={start:String(start),rows:new core.StreamReceipts()};
      if(deliver)scopes.set(term,scope);
    }
    const result=scope.rows.begin(inputId,deliver?data:undefined);
    const success=[200,{ok:true,inputId}];
    if(result!=='SEND')return result==='OK'?success:failure(result);
    let ok=false;
    try{ok=!!await deliver()}
    finally{scope.rows.finish(inputId,ok)}
    return ok?success:failure('INPUT_FAILED');
  };
};
