'use strict';

const runtime = require('./app-runtime');

module.exports = async function switchVersion({ app, old, endpoint, check, action, canStop, commit, log }) {
  const expected = item => item.version || item.storeSource?.version;
  const launchable = item => item.actions.some(a => a.id === 'start' && a.kind === 'command' && a.cmd);
  const ready = (status, item) => runtime.matches(status, expected(item));
  const portKey = url => url && String(url.port || 80);
  const dest = endpoint(app), previous = endpoint(old);
  if (previous && !dest) throw new Error('A local web app update must keep a valid loopback URL');
  const samePort = dest && previous && portKey(dest) === portKey(previous);
  const live = await check(old);
  const running = live.state === 'available';
  if (live.state === 'occupied' || (running && (!ready(live, old) || !canStop(old) || !launchable(old)))) {
    throw new Error('The current app port is occupied or the running version cannot be safely switched');
  }
  if (dest && (!running || !samePort) && (await check(app)).state !== 'inactive') throw new Error(`Port ${portKey(dest)} is already in use`);
  if (running && (!launchable(app) || !canStop(app))) throw new Error('The update requires start and stop actions for safe recovery');

  let oldStopped = false, started = false;
  const stopOld = async () => {
    // From this point a failed stop may have already halted the old server.
    oldStopped = true;
    await action(old, 'stop');
    if (!await runtime.waitFor(() => check(old), status => status.state === 'inactive', 5000)) throw new Error('The previous version did not release its port');
  };
  try {
    if (running && samePort) await stopOld();
    if (dest && launchable(app) && canStop(app)) {
      started = true;
      await action(app, 'start');
      if (!await runtime.waitFor(() => check(app), status => ready(status, app), 8000)) throw new Error('The new app did not report the expected version');
    }
    if (running && !samePort) await stopOld();
    commit();
  } catch (cause) {
    let error = cause;
    let retained = false;
    if (started) {
      const current = await check(app);
      if (current.state !== 'inactive' && !current.foreign) {
        try {
          await action(app, 'stop');
          if (!await runtime.waitFor(() => check(app), status => status.state === 'inactive', 5000)) throw new Error('candidate port is still in use');
        } catch (stopError) {
          retained = true;
          error = new Error(`${error.message}. Update cleanup failed: ${stopError.message}`);
        }
      }
    }
    if (oldStopped) {
      try {
        const current = await check(old);
        if (!ready(current, old)) {
          if (current.state !== 'inactive') throw new Error('previous port is still in use');
          await action(old, 'start');
          if (!await runtime.waitFor(() => check(old), status => ready(status, old))) throw new Error('previous version did not become healthy');
        }
        log('Previous version restored');
      } catch (restoreError) {
        error = new Error(`${error.message}. Restore failed: ${restoreError.message}`);
      }
    }
    if (retained) error.keepStage = true;
    throw error;
  }
};
