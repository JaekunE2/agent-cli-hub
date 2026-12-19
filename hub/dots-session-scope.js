'use strict';

// Bind automatic Hub actions to the immediately preceding user turn.
// Never infer permission from a model reply, a quoted error or a session list.
function sessionScope(messages) {
  let target = '';
  return messages.map(m => {
    if (m.from !== 'dot') {
      const first = String(m.text || '').split('\n', 1)[0].trim();
      const id = first.match(/^(?:\[Hub 참조 세션\] t:|\[Agent CLI Hub 세션 연동\].*\(t:)(\d+)\b/i)
        || first.match(/^\[t:(\d+)\](?:\s|$)/i)
        || first.match(/^@t:(\d+)(?:\s|$)/i);
      target = m.from === 'user' && id ? 't:' + id[1] : '';
      return m;
    }
    return { ...m, hubTarget: target };
  });
}

module.exports = sessionScope;
