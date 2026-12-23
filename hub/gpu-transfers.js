'use strict';

const { randomUUID } = require('node:crypto');
const path = require('node:path');
const { fetchResults, cleanup, safeResult, ownedWorkdir, RETENTION_MS } = require('./plugins/remote-gpu/transfer');
const { sshProcess } = require('./plugins/remote-gpu/ssh-process');

function planFor(ticket, input, server, gpu) {
  const expectedNode = server?.slurm?.local ? gpu?.node : null;
  if (!server || !input || typeof input.workdir !== 'string' || !input.workdir || input.workdir.length > 4096
    || /[\r\n\0]/.test(input.workdir) || typeof input.dest !== 'string' || input.dest.length > 4096
    || !(path.posix.isAbsolute(input.dest) || path.win32.isAbsolute(input.dest))
    || !Array.isArray(input.dirs) || input.dirs.length > 32 || !input.dirs.every(safeResult)
    || (input.node || null) !== (expectedNode || null) || (server.slurm?.local && !expectedNode)
    || (input.temporary && !ownedWorkdir(ticket.id, input.workdir))) throw new Error('Invalid GPU transfer plan');
  const { workdir, dest, dirs } = input;
  return { workdir, dest, dirs, node: expectedNode, onHub: input.onHub === true, temporary: input.temporary === true,
    server: identity(server) };
}

const identity = server => `${server.ssh}:${server.port || 22}`;

function finish(ticket, code, error, now, interrupted = false) {
  const plan = ticket.transfer;
  if (!plan && !ticket.phase) return;
  const ran = Boolean(ticket.remoteJob) || ticket.phase === 'fetching';
  if (plan?.dirs.length) {
    ticket.fetchStatus = error || (interrupted && ran) ? 'failed' : ran ? 'ok' : 'skipped';
    if (ticket.fetchStatus === 'failed') ticket.fetchError = String(error || 'Result retrieval was interrupted').slice(0, 1000);
    else delete ticket.fetchError;
  }
  ticket.cleanupStatus = plan?.temporary
    ? (ticket.phase === 'launching' && !ran ? 'unconfirmed' : ticket.fetchStatus === 'failed' ? 'retained' : 'pending')
    : 'unmanaged';
  if (ticket.cleanupStatus === 'retained') ticket.retainUntil = now + RETENTION_MS;
  ticket.phase = code === 0 && !interrupted ? (ticket.fetchStatus === 'failed' ? 'fetchFailed' : 'completed') : 'failed';
}

function createTransfers({ dir, serverCfg, save }) {
  const busy = new Map();
  function target(ticket) {
    const host = ticket.gpu.split(':')[0], server = serverCfg(host);
    if (!server || identity(server) !== ticket.transfer.server) throw new Error('The original GPU server configuration has changed');
    const connect = () => sshProcess({ ...server, authMode: server.password && !server.key ? 'password' : 'key' }, { dir, base: 'http://127.0.0.1' });
    return { host, server, connect };
  }
  function result(ticket, error) {
    busy.delete(ticket.id);
    ticket.fetchStatus = error ? 'failed' : 'ok';
    ticket.fetchError = error ? String(error).slice(0, 1000) : undefined;
    ticket.phase = ticket.exitCode === 0 ? (error ? 'fetchFailed' : 'completed') : 'failed';
    if (!error && ticket.transfer.temporary) {
      ticket.cleanupStatus = 'pending';
      delete ticket.retainUntil;
    }
    save();
  }
  function retry(ticket, request) {
    const pending = busy.get(ticket.id);
    if (request.retryKey) {
      if (!pending?.key || pending.key !== request.retryKey) throw new Error('This transfer retry has expired');
      result(ticket, request.error);
      return { ok: true };
    }
    if (ticket.status === 'released' && ticket.fetchStatus === 'ok') return { ok: true, complete: true };
    if (pending || ticket.status !== 'released' || ticket.fetchStatus !== 'failed'
      || !ticket.transfer?.dirs.length || ['pending', 'cleaned', 'cleanupFailed'].includes(ticket.cleanupStatus)
      || (ticket.retainUntil && Date.now() >= ticket.retainUntil)) throw new Error('No retained results are available for retry');
    if (!ticket.transfer.onHub && !request.caller) throw new Error('Use ccd gpu fetch on the PC that submitted the job');
    const { host, server, connect } = target(ticket);
    ticket.phase = 'fetching';
    ticket.fetchStatus = 'fetching';
    save();
    if (!ticket.transfer.onHub) {
      const key = randomUUID();
      busy.set(ticket.id, { key, expires: Date.now() + 3600000 });
      return { ok: true, host, gpu: ticket.gpu, transfer: ticket.transfer, retryKey: key };
    }
    busy.set(ticket.id, {});
    connect().then(ssh => fetchResults(ssh, server.slurm, ticket.transfer, () => {}))
      .then(error => result(ticket, error), error => result(ticket, error.message));
    return { ok: true };
  }
  function sweep(tickets, now) {
    for (const ticket of tickets) {
      if (ticket.status !== 'released' || !ticket.transfer) continue;
      const pending = busy.get(ticket.id);
      if (ticket.fetchStatus === 'fetching' && (!pending || (pending.expires && pending.expires < now))) {
        result(ticket, 'Result retrieval was interrupted');
      }
      if (busy.has(ticket.id) || (ticket.cleanupNextAt || 0) > now) continue;
      if (ticket.cleanupStatus !== 'pending' && ticket.cleanupStatus !== 'cleanupFailed'
        && !(ticket.cleanupStatus === 'retained' && ticket.retainUntil <= now)) continue;
      busy.set(ticket.id, {});
      Promise.resolve().then(async () => {
        const { server, connect } = target(ticket);
        return cleanup(await connect(), server.slurm, ticket.id, ticket.transfer);
      }).then(() => {
        ticket.cleanupStatus = 'cleaned';
        delete ticket.cleanupError;
        delete ticket.cleanupNextAt;
      }, error => {
        ticket.cleanupStatus = 'cleanupFailed';
        ticket.cleanupError = error.message;
        ticket.cleanupNextAt = Date.now() + 600000;
      }).finally(() => { busy.delete(ticket.id); save(); });
    }
  }
  return { retry, sweep };
}

module.exports = { createTransfers, planFor, finish };
