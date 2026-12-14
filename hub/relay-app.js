'use strict';

module.exports = function relayApp(hub) {
  const apps = hub.appsMod().loadStore?.().apps || [];
  return apps.find(a => a.id === 'ai-relay') || apps.find(a => a.id === 'dots-relay');
};
