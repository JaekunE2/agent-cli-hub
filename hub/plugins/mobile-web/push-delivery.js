'use strict';
const { encrypt } = require('./push-wire');
const {createHash} = require('node:crypto');

module.exports = function delivery(store, fetcher = fetch) {
  const pending = new Map();
  const contains = device => store.devices.includes(device);
  function remove(device) {
    if (contains(device)) store.save(store.devices.filter(d => d !== device));
  }
  async function post(device, text, topic) {
    try {
      const {endpoint,keys} = device;
      const response = await fetcher(endpoint,{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
        headers:{
          Authorization:store.signer.authorization(new URL(endpoint).origin),
          'Content-Encoding':'aes128gcm','Content-Type':'application/octet-stream',
          TTL:'300', Urgency:'high', Topic:topic,
        },
        body:encrypt(keys,text),
      });
      await response.body?.cancel?.().catch(()=>{});
      if (response.status === 404 || response.status === 410) remove(device);
      return response.status;
    } catch { return 0; } // Provider errors can include the secret endpoint.
  }
  async function send(device, event, test=false) {
    if (!contains(device)) return false;
    const topic = createHash('sha256').update(event.target || 'test').digest('base64url').slice(0,24);
    const key = device.endpoint+' '+topic;
    clearTimeout(pending.get(key)?.timer);
    const attempt = {};
    pending.set(key,attempt);
    const text = JSON.stringify(event);
    const status = await post(device,text,topic);
    // Don't retry an old approval after a newer reply has already arrived.
    if (pending.get(key)!==attempt) return status>=200 && status<300;
    if (!test && (!status || status>=500) && contains(device) && pending.size <= 128) {
      attempt.timer = setTimeout(() => {
        pending.delete(key);
        if (contains(device)) void post(device,text,topic);
      },15000).unref();
    } else pending.delete(key);
    return status>=200 && status<300;
  }
  function stop() {
    for (const {timer} of pending.values()) clearTimeout(timer);
    pending.clear();
  }
  return {send,remove,stop};
};
