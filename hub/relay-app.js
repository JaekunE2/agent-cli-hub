'use strict';

function isUnified(app) {
  return app.id === 'ai-relay' || (app.storeSource?.manifestId === 'ai-relay' &&
    app.type === 'url' && /^http:\/\/127\.0\.0\.1:4792\/?$/.test(app.entryUrl));
}

module.exports = function relayApp(hub) {
  const apps = hub.appsMod().loadStore?.().apps || [];
  return apps.find(a => a.id === 'ai-relay') || apps.find(isUnified) || apps.find(a => a.id === 'dots-relay');
};
module.exports.isUnified = isUnified;
