'use strict';

const { folderInspector, WorkspaceError } = require('./workspace-paths');

const forwarded = ['forwarded','x-forwarded-for','x-forwarded-host','x-real-ip','cf-connecting-ip',
  'tailscale-user-login','x-hub-relay-internal'];

function local(req) {
  // A relay connects over loopback, but its viewer is still remote.
  if (!req?.headers || forwarded.some(name => Object.hasOwn(req.headers, name))) return false;
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req?.socket?.remoteAddress)
    && ['127.0.0.1', 'localhost', '[::1]'].some((host) => req.headers?.host === `${host}:${req.socket.localPort}`);
}

function workspaceFailure(err, req) {
  return { error: err.message, code: err.code, ...(local(req) && err.trustSummary ? { trustSummary: err.trustSummary } : {}) };
}

async function inputJson(req, required, optional = []) {
  if (req.headers['content-type']?.split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
    throw new WorkspaceError(400, 'INVALID_JSON', 'Expected application/json');
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 65536) {
      req.resume();
      throw new WorkspaceError(413, 'INPUT_TOO_LARGE', 'Folder settings exceed 64 KiB');
    }
    chunks.push(chunk);
  }
  let value;
  try { value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))); }
  catch { throw new WorkspaceError(400, 'INVALID_JSON', 'Invalid JSON body'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)
      || required.some((key) => !Object.hasOwn(value, key))
      || Object.keys(value).some((key) => !required.includes(key) && !optional.includes(key))) {
    throw new WorkspaceError(400, 'INVALID_INPUT', 'Invalid folder settings fields');
  }
  return value;
}

function decoded(value) {
  try { return decodeURIComponent(value); }
  catch { throw new WorkspaceError(400, 'INVALID_ID', 'Invalid encoded ID'); }
}

function folderSummary(folders, isLocal) {
  return { sessionKey: folders.sessionKey, revision: folders.revision, managed: folders.managed,
    referenceCount: folders.referenceDirs.length, trustState: folders.trustSummary.state,
    hasPendingChanges: folders.managed && folders.applied?.revision !== folders.revision,
    ...(isLocal ? { primaryCwd: folders.primaryCwd } : {}) };
}

function createFolderListSummaries(store, resolveSessions, logError) {
  let reading, expires = 0;
  const batches = new WeakMap();
  async function collect(entries, keyOf) {
    const keys = entries.map(keyOf);
    if (!keys.some(Boolean)) return [];
    const sessions = resolveSessions(keys, { summaryOnly: true });
    if (!sessions.some(Boolean)) return [];
    // Keep the short-lived path cache confined to display summaries.
    if (!reading || Date.now() >= expires) {
      expires = Date.now() + 60_000;
      reading = folderInspector({ displayOnly: true }).catch((err) => { expires = 0; throw err; });
    }
    return store.getFolderSummaries(sessions, await reading);
  }
  return async (entries, req, keyOf, overview) => {
    if (!entries.length) return entries;
    try {
      // Share the work for one immutable overview. Filter the result separately for each viewer.
      const revision = overview && store.summaryRevision();
      let batch = overview && batches.get(overview);
      if (!batch || batch.revision !== revision || Date.now() >= batch.until) {
        batch = { revision, until: Date.now() + 1500, summaries: collect(entries, keyOf) };
        if (overview) batches.set(overview, batch);
      }
      const summaries = await batch.summaries;
      const isLocal = local(req);
      return entries.map((entry, i) => summaries[i]
        ? { ...entry, folderContext: folderSummary(summaries[i], isLocal) } : entry);
    } catch (err) {
      if (overview) batches.delete(overview);
      logError('workspace-folder-summaries', err);
      return entries;
    }
  };
}

function createWorkspaceFolderRoutes(store, resolveSession, logError) {
  return async function handle(p, url, req, res, send, authed) {
    const trust = /^\/api\/trusted-folders(?:\/([^/]+))?$/.exec(p);
    const folders = /^\/api\/sessions\/([^/]+)\/folders$/.exec(p);
    const checks = /^\/api\/sessions\/([^/]+)\/checks$/.exec(p);
    if (!trust && !folders && !checks) return false;
    const method = req.method;
    try {
      if (!authed(req, url)) throw new WorkspaceError(401, 'UNAUTHORIZED', 'Authentication required');
      if (checks) {
        if (!['GET','PUT'].includes(method)) throw new WorkspaceError(405,'METHOD_NOT_ALLOWED','GET or PUT');
        const input = method === 'PUT' ? await inputJson(req,['revision','items']) : null;
        const session = resolveSession(decoded(checks[1]));
        send(res,200,require('./session-checks')(session,url.searchParams.get('generation'),input));
        return true;
      }
      const isLocal = local(req);
      if ((trust || method !== 'GET') && !isLocal) {
        throw new WorkspaceError(403, 'LOCAL_REQUIRED', 'Local access required');
      }
      const methods = trust ? (trust[1] ? ['PATCH', 'DELETE'] : ['GET', 'POST']) : ['GET', 'PUT'];
      if (!methods.includes(method)) {
        res.setHeader('Allow', methods.join(', '));
        throw new WorkspaceError(405, 'METHOD_NOT_ALLOWED', 'Method not allowed');
      }
      if (trust) {
        if (method === 'GET') send(res, 200, store.listTrust());
        else {
          const input = await inputJson(req, method === 'POST' ? ['path', 'revision']
            : method === 'PATCH' ? ['includeDescendants', 'revision'] : ['revision'],
          method === 'POST' ? ['includeDescendants'] : []);
          if (Object.hasOwn(input, 'includeDescendants') && typeof input.includeDescendants !== 'boolean') {
            throw new WorkspaceError(400, 'INVALID_INPUT', 'Expected includeDescendants to be boolean');
          }
          const id = trust[1] && decoded(trust[1]);
          send(res, method === 'POST' ? 201 : 200,
            store.changeTrust(method, id, input, method === 'DELETE' ? null : await folderInspector()));
        }
      } else {
        const sessionKey = decoded(folders[1]);
        const input = method === 'PUT' ? await inputJson(req, ['primaryCwd', 'referenceDirs', 'revision']) : null;
        if (input && (!Array.isArray(input.referenceDirs) || input.referenceDirs.length > 16)) {
          throw new WorkspaceError(400, 'INVALID_INPUT', 'Expected at most 16 reference folders');
        }
        const inspector = await folderInspector();
        const session = resolveSession(sessionKey);
        if (!session) throw new WorkspaceError(404, 'SESSION_NOT_FOUND', 'Session not found');
        if (input && !session.editable) throw new WorkspaceError(403, 'SESSION_READ_ONLY', 'Session is read-only');
        const result = input ? store.putFolders(session, input, inspector) : store.getFolders(session, inspector);
        send(res, 200, isLocal ? result : folderSummary(result, false));
      }
    } catch (err) {
      if (err instanceof WorkspaceError) send(res, err.status, { error: err.message, code: err.code });
      else {
        logError('workspace-folders', err);
        send(res, 503, { error: 'Folder settings are unavailable', code: 'WORKSPACE_UNAVAILABLE' });
      }
    }
    return true;
  };
}

module.exports = { createWorkspaceFolderRoutes, createFolderListSummaries, local, workspaceFailure };
