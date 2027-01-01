'use strict';

// Persist only the receipt ID. A restored view must never replay the request body.
const pendingStructuredSends = new Map();

function structuredDelivery(id,post) {
  const check = () => pendingStructuredSends.get(id);
  const key = 'ach-delivery:' + id;
  try {
    const deliveryId=sessionStorage.getItem(key);
    if(!check() && /^[a-f0-9]{32}$/.test(deliveryId)) pendingStructuredSends.set(id,{deliveryId});
  } catch {}
  function clear(item) {
    if (check()!==item) return;
    pendingStructuredSends.delete(id);
    try { sessionStorage.removeItem(key); } catch {}
  }
  const unknown = () => Object.assign(new Error('전송 결과 미확인 · 자동으로 다시 보내지 않습니다.'),{delivery:'unconfirmed'});
  async function read(body) {
    const view=await post(body);
    if (view?.id!==id || !Array.isArray(view.messages)) throw unknown();
    return view;
  }
  async function receipt(item) {
    const view=await read({action:'receipt',id,deliveryId:item.deliveryId,probe:true});
    const row=view.deliveryReceipt;
    if (row && (row.deliveryId!==item.deliveryId || !['accepted','queued','done','failed','stopped','cancelled'].includes(row.state))) throw unknown();
    clear(item);
    if (row?.state==='cancelled') throw Error('대기 중 취소된 전송입니다. 내용을 확인하세요.');
    return view;
  }
  async function recover(item) {
    const pending=item.sending;
    try { return await receipt(item); }
    catch (error) {
      if (check()!==item) throw error;
      if (!pending) throw unknown();
      // The old view's response is relative to its own message cursor.
      await pending;
      return receipt(item);
    }
  }
  async function send(input,context) {
    if(check()) throw unknown();
    const deliveryId=Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16).padStart(8,'0')).join('');
    const item={deliveryId,...context};
    pendingStructuredSends.set(id,item);
    try { sessionStorage.setItem(key,deliveryId); } catch {}
    item.sending=read({...input,deliveryId}).then(view=>{
      clear(item);
      return view;
    },async error=>{
      if (error.status && error.status<500 && error.status!==408) {
        clear(item);
        throw error;
      }
      try { return await receipt(item); }
      catch (lookup) { throw check()===item ? unknown() : lookup; }
    });
    try { return await item.sending; }
    finally { delete item.sending; }
  }
  return {check,recover,send,clear};
}
