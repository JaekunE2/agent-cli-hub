'use strict';

const { randomUUID } = require('node:crypto');

function createTerminalDeliveryTrace() {
  const recent = [];
  return {
    begin(termId, kind, deliveryId, startedAt, sessionId) {
      if (!/^\d{1,16}$/.test(termId)) return () => {};
      const entry = { id: randomUUID(), ...(/^[a-f0-9]{32}$/.test(deliveryId) && {ticket:deliveryId.slice(-8)}), termId, kind, at: Date.now(), steps: [] };
      recent.unshift({ entry, startedAt, sessionId });
      if (recent.length > 200) recent.pop();
      return (step, fields = {}) => {
        if (entry.steps.length < 20) entry.steps.push({ step, at: Date.now(), ...fields });
      };
    },
    list(termId, lastOutputAt = 0, startedAt, sessionId) {
      return recent.filter(row => row.entry.termId === termId &&
        row.startedAt === startedAt && row.sessionId === sessionId).slice(0, 12)
        .map(({entry}) => ({ ...entry, outputObserved: lastOutputAt > entry.at }));
    },
  };
}

module.exports = { createTerminalDeliveryTrace };
