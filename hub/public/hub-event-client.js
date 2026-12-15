'use strict';

window.startHubEvents = (handlers) => {
  let heartbeat;
  let online = false;
  function receive(block) {
    const frame = /^event: ([\w-]+)\ndata: (.+)$/m.exec(block);
    if (!frame) return;
    if (frame[1] === 'ready') online = true;
    try { void Promise.resolve(handlers[frame[1]]?.(JSON.parse(frame[2]))).catch(() => {}); } catch {}
  }
  const loop = async () => {
    const controller = new AbortController();
    const resetHeartbeat = () => {
      clearTimeout(heartbeat);
      heartbeat = setTimeout(() => controller.abort(), 28000);
    };
    resetHeartbeat();
    try {
      if (window.QUICK_TUNNEL) {
        await new Promise(resolve => {
          const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
          const socket = new WebSocket(protocol+'//'+location.host+'/ws/events');
          socket.onmessage = event => { resetHeartbeat(); receive(event.data); };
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
        if (done) break;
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
      const wasOnline = online;
      online = false;
      if (wasOnline) handlers.disconnected?.();
      clearTimeout(heartbeat);
      setTimeout(loop, 5000);
    }
  };
  void loop();
  return () => online;
};
