'use strict';

window.startHubEvents = (handlers) => {
  let heartbeat, lastFrame = 0;
  let retryTimer;
  let activeController;
  let online = false;
  let retries = 0;
  let stopped = false;

  function receive(block) {
    const frame = /^event: ([\w-]+)\ndata: (.+)$/m.exec(block);
    if (!frame) return;
    if (frame[1] === 'ready') {
      online = true;
      retries = 0;
    }
    try { void Promise.resolve(handlers[frame[1]]?.(JSON.parse(frame[2]))).catch(() => {}); } catch {}
  }

  const scheduleReconnect = (immediate = false) => {
    // A closing stream must not replace a pending wake with a slower retry.
    if (stopped || (!immediate && retryTimer != null)) return;
    clearTimeout(retryTimer);
    let delay = 50;
    if (immediate) retries = 0;
    else {
      const base = Math.min(8000, 1000 * (2 ** Math.min(retries, 3)));
      retries++;
      delay = base + Math.floor(Math.random() * 400);
    }
    retryTimer = setTimeout(() => {
      retryTimer = null;
      void loop();
    }, delay);
  };

  const loop = async () => {
    if (stopped) return;
    if (activeController) {
      if (online) {
        online = false;
        handlers.disconnected?.();
      }
      try { activeController.abort(); } catch {}
    }
    const controller = new AbortController();
    activeController = controller;
    const resetHeartbeat = () => {
      lastFrame = Date.now();
      clearTimeout(heartbeat);
      heartbeat = setTimeout(() => controller.abort(), 28000);
    };
    resetHeartbeat();
    try {
      if (window.QUICK_TUNNEL) {
        await new Promise((resolve) => {
          const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
          const socket = new WebSocket(protocol + '//' + location.host + '/ws/events');
          socket.onmessage = (event) => {
            if (controller !== activeController) return;
            resetHeartbeat();
            receive(event.data);
          };
          socket.onclose = resolve;
          controller.signal.onabort = () => {
            socket.onmessage = null;
            socket.close();
            resolve();
          };
        });
        return;
      }
      const result = await fetch('/api/events', {
        headers: { 'x-token': TOKEN, accept: 'text/event-stream' },
        cache: 'no-store', signal: controller.signal,
      });
      if (!result.ok || !result.body || !result.headers.get('content-type')?.includes('text/event-stream')) return;
      const reader = result.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done || controller !== activeController) break;
        resetHeartbeat();
        buffer += decoder.decode(value, { stream: true });
        let end;
        while ((end = buffer.indexOf('\n\n')) >= 0) {
          const block = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          receive(block);
        }
      }
    } catch {
      // Refresh timers cover unavailable streams until the next connection.
    } finally {
      if (activeController !== controller) return;
      activeController = null;
      const wasOnline = online;
      online = false;
      if (wasOnline) handlers.disconnected?.();
      clearTimeout(heartbeat);
      if (!stopped && !activeController) scheduleReconnect(false);
    }
  };

  const wake = event => {
    if (stopped || document.hidden) return;
    const restored = event.type === 'online' || event.persisted;
    if (!online || (window.HUB_RELAY && (restored || Date.now() - lastFrame > 15_000))) scheduleReconnect(true);
  };
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', wake);
  window.addEventListener('pageshow', event => { if (event.persisted) wake(event); });
  void loop();
  return () => online;
};
