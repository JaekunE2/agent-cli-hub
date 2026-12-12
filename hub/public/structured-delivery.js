'use strict';

// Keep a pending request across view changes. Reconnects only look up the receipt.
const pendingStructuredSends = new Map();

function structuredDelivery(id,post) {
  const check = () => pendingStructuredSends.get(id);
  const recover = async item => {
    const view=await post({action:'receipt',id,deliveryId:item.body.deliveryId}).catch(error=>{
      if(error.status===409)item.unconfirmed=true;
      throw error;
    });
    if(check()===item)pendingStructuredSends.delete(id);
    return view;
  };
  async function send(input,context) {
    const {revision,action,...content}=input;
    const key=JSON.stringify(content);
    let item=check();
    if(item?.unconfirmed && item.key!==key)item=null;
    if(item && item.key!==key) {
      throw Error('이전 전송을 확인한 뒤 다음 메시지를 보내세요.');
    }
    if(!item) {
      const deliveryId=Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16).padStart(8,'0')).join('');
      item={key,body:{...input,deliveryId},...context};
      pendingStructuredSends.set(id,item);
    }
    try {
      const view=await post(item.body);
      if(check()===item)pendingStructuredSends.delete(id);
      return view;
    } catch(error) {
      if(error.status && error.status<500){
        if(check()===item)pendingStructuredSends.delete(id);
        throw error;
      }
      try{return await recover(item);}
      catch(e){
        if(e.status===409){
          await new Promise(resolve=>setTimeout(resolve,650));
          if(check()===item) {
            const view=await post(item.body);
            if(check()===item)pendingStructuredSends.delete(id);
            return view;
          }
        }
        throw Error('전송 결과를 확인할 수 없습니다. 연결 복구 후 대화 기록을 확인하세요.');
      }
    }
  }
  return {check,recover,send};
}
