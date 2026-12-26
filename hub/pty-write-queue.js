'use strict';
const { WorkspaceError } = require('./workspace-paths');

module.exports = function createPtyQueue(hub, terms, call) {
  const tails = new Map();
  function enqueue(id, run, item = {}) {
    const previous = tails.get(id)?.result || Promise.resolve();
    item.result = previous.then(run, run);
    tails.set(id, item);
    const clear = () => { if (tails.get(id) === item) tails.delete(id); };
    item.result.then(clear, clear);
    return item.result;
  }
  const send = (path, body) => call(path, body).catch(e => console.error('[pty]', path, e.message));
  const ptyPost = (id, path, body) => enqueue(id, () => send(path, body));

  function write(term, data, current, viewer) {
    const { id, startedAt } = term;
    const revision = viewer?.revision;
    // Only combine adjacent text waiting on this viewer. Keep control sequences and Enter separate.
    const text = viewer && data.length <= 256 && !/[\x00-\x1f\x7f-\x9f]/.test(data);
    const last = tails.get(id);
    if (text && last?.viewer === viewer && last.term === term && last.startedAt === startedAt && last.revision === revision &&
        last.data.length + data.length <= 256) {
      last.data += data;
      return last.result;
    }

    const item = {term, startedAt, data, viewer: text ? viewer : null, revision};
    const valid = () => terms.get(id) === term && term.startedAt === startedAt &&
      term.exited === null && viewer?.revision === revision;
    // Reserve the position before the workspace check, otherwise a faster check can overtake it.
    return enqueue(id, async () => {
      item.viewer = null;
      if (!valid()) return {ok:false, cancelled:true};
      let result;
      try {
        try { await hub.workspaceExecution?.guardTerm(term); }
        catch (guardError) {
          if (!(guardError instanceof WorkspaceError)) console.error('[workspace] terminal input:', guardError);
          return {ok:false, error:guardError.message, guardError};
        }
        if ((current && !current()) || !valid()) return {ok:false, cancelled:true};
        result = await send('/write', {id, data:item.data});
        return result;
      } finally {
        // Never submit a partial command after a failed chunk. New input opens a fresh sequence.
        if (!result?.ok && viewer && viewer.revision === revision) viewer.revision = (revision || 0) + 1;
      }
    }, item);
  }

  return {ptyPost, write};
};
