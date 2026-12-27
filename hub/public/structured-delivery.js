'use strict';

// Keep a pending request across view changes. Reconnects only look up the receipt.
const pendingStructuredSends = new Map();

function structuredDelivery(id,post) {
  const check = () => pendingStructuredSends.get(id);
  async function confirmed(body) {
    const view=await post(body);
    if (view?.id!==id || !Array.isArray(view.messages))
      throw Error('전송 결과를 확인할 수 없습니다. 연결 복구 후 대화 기록을 확인하세요.');
    return view;
  }
  const clear = item => {
    if (check()===item) pendingStructuredSends.delete(id);
  };
  async function receipt(item) {
    const view=await confirmed({action:'receipt',id,deliveryId:item.body.deliveryId});
    clear(item);
    return view;
  }
  async function recover(item) {
    const pending=item.sending;
    try { return await receipt(item); }
    catch (error) {
      if (error.status!==409) throw error;
      if (!pending) { item.unconfirmed=true; throw error; }
      // The old view's response is relative to its own message cursor.
      await pending;
      return receipt(item);
    }
  }
  async function submit(item) {
    const write=async()=>{
      try {
        const view=await confirmed(item.body);
        clear(item);
        return view;
      } catch (error) {
        if (error.status && error.status<500) clear(item);
        throw error;
      }
    };
    try { return await write(); }
    catch (error) {
      if (error.status && error.status<500) throw error;
      try { return await receipt(item); }
      catch (lookup) {
        if (lookup.status===409) {
          await new Promise(resolve=>setTimeout(resolve,650));
          if (check()===item) return write();
        }
        throw Error('전송 결과를 확인할 수 없습니다. 연결 복구 후 대화 기록을 확인하세요.');
      }
    }
  }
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
    if (item.sending) return recover(item);
    item.unconfirmed=false;
    item.sending=submit(item);
    try { return await item.sending; }
    finally { delete item.sending; }
  }
  return {check,recover,send};
}
