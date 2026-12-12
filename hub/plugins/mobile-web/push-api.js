'use strict';
const {validate} = require('./push-store');

// Plugin routes have already passed the Hub origin and token checks.
module.exports = function pushRoutes(api, store, delivery, baseline) {
  const base = api.routeBase+'/push';
  const tested = new WeakMap();
  return async (p,url,req,res,body,send) => {
    if (p !== base) return false;
    const reply = (code,data) => { send(res,code,data); return true; };
    if (!store) return reply(503,{error:'push-unavailable'});
    const publicKey = store.signer.publicKey;
    if (req.method === 'GET') return reply(200,{publicKey});
    if (req.method !== 'POST') return reply(405,{error:'method'});
    if (!req.headers['x-token'] || !/^application\/json\b/i.test(req.headers['content-type'] || ''))
      return reply(403,{error:'auth'});
    if (+req.headers['content-length']>8192) return reply(413,{error:'size'});
    try {
      const input = await body(req);
      const sub = validate(input?.subscription);
      if (!sub) return reply(400,{error:'subscription'});
      const {action} = input;
      const device = store.devices.find(d => d.endpoint === sub.endpoint);
      const matches = device && device.keys.auth === sub.keys.auth && device.keys.p256dh === sub.keys.p256dh;
      if (action === 'subscribe') {
        if (input.publicKey !== publicKey) return reply(409,{error:'key'});
        if (!device && store.devices.length>=32) return reply(409,{error:'limit'});
        if (!matches) store.save([...store.devices.filter(d => d !== device),sub]);
        if (!device && store.devices.length===1) baseline();
        return reply(200,{enabled:true});
      }
      if (action === 'unsubscribe') {
        if (matches) delivery.remove(device);
        return reply(200,{enabled:false});
      }
      if (action === 'status') return reply(200,{enabled:!!matches});
      if (action !== 'test') return reply(400,{error:'action'});
      if (!matches) return reply(410,{error:'expired'});
      if (Date.now()-tested.get(device)<5000) return reply(429,{error:'wait'});
      tested.set(device,Date.now());
      if (await delivery.send(device,{status:'test'},true)) return reply(200,{accepted:true});
      return store.devices.includes(device) ? reply(502,{error:'delivery'}) : reply(410,{error:'expired'});
    } catch { return reply(503,{error:'storage'}); }
  };
};
