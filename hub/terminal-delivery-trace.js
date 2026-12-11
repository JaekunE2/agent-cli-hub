'use strict';

const { randomUUID } = require('node:crypto');

function createTerminalDeliveryTrace() {
  const recent = [];
  return {
    begin(termId, kind) {
      if (!/^\d{1,16}$/.test(termId)) return () => {};
      const entry = { id: randomUUID(), termId, kind, at: Date.now(), steps: [] };
      recent.unshift(entry);
      if (recent.length > 200) recent.pop();
      return (step, fields = {}) => {
        if (entry.steps.length < 20) entry.steps.push({ step, at: Date.now(), ...fields });
      };
    },
    list(termId, lastOutputAt = 0) {
      return recent.filter(row => row.termId === termId).slice(0, 12)
        .map(row => ({ ...row, outputObserved: lastOutputAt > row.at }));
    },
  };
}

module.exports = { createTerminalDeliveryTrace };
