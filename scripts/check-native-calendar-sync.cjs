'use strict';
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');

const SAMPLE_ICS = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'PRODID:-//Agent CLI Hub//Test//EN',
  'BEGIN:VEVENT',
  'UID:sync-1@hub.test',
  'DTSTART:20270601T090000',
  'DTEND:20270601T103000',
  'SUMMARY:Sprint ',
  ' Planning Meeting',
  'LOCATION:Room A\\, Floor 2',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:sync-allday@hub.test',
  'DTSTART;VALUE=DATE:20270602',
  'DTEND;VALUE=DATE:20270603',
  'SUMMARY:Company Holiday',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:sync-cancelled@hub.test',
  'DTSTART:20270603T120000',
  'STATUS:CANCELLED',
  'SUMMARY:Cancelled Event',
  'END:VEVENT',
  'END:VCALENDAR',
  '',
].join('\r\n');

async function startMockIcsServer() {
  const server = http.createServer((req, res) => {
    if (req.url === '/calendar.ics') {
      res.writeHead(200, { 'content-type': 'text/calendar; charset=utf-8' });
      res.end(SAMPLE_ICS);
      return;
    }
    res.writeHead(404);
    res.end('not found');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}/calendar.ics`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

async function run() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'native-cal-sync-'));
  const key = crypto.randomUUID();
  fs.writeFileSync(path.join(dir, '.token'), key, { flag: 'wx' });
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'data', 'config.json'), JSON.stringify({}), 'utf8');

  const mockIcs = await startMockIcsServer();
  const { api, port, stop } = await require('./native-server-fixture.cjs')(dir, key);

  const post = (route, body = {}, extraHeaders = {}) =>
    api(route, {
      method: 'POST',
      headers: { 'x-token': key, 'content-type': 'application/json', ...extraHeaders },
      body: JSON.stringify(body),
    });

  const clientFile = path.join(dir, 'data', 'secrets', 'google-oauth-client.json');

  try {
    // 1. MS ICS connect: invalid URL -> 400
    const badMs = await post('calendar/ms/connect', { url: 'ftp://invalid/cal.ics' });
    assert.equal(badMs.status, 400);

    // 2. MS ICS connect: valid mock ICS URL -> 200 { ok: true, count: 2 }
    const goodMs = await post('calendar/ms/connect', { url: mockIcs.url, label: 'Work Teams' });
    assert.equal(goodMs.status, 200);
    const goodMsBody = await goodMs.json();
    assert.deepEqual(goodMsBody, { ok: true, count: 2 });

    // 3. GET /api/calendar includes mscal items and ms.connected === true
    const calRes = await api('calendar');
    assert.equal(calRes.status, 200);
    const cal = await calRes.json();
    assert.equal(cal.ms.connected, true);
    assert.equal(cal.ms.label, 'Work Teams');
    assert.equal(cal.ms.count, 2);
    const mscal = cal.items.filter((x) => x.kind === 'mscal');
    assert.equal(mscal.length, 2);
    const meeting = mscal.find((x) => x.title === 'Sprint Planning Meeting');
    assert.ok(meeting);
    assert.equal(meeting.date, '2027-06-01');
    assert.equal(meeting.time, '09:00');
    assert.equal(meeting.end, '10:30');
    assert.equal(meeting.note, 'Room A, Floor 2');
    const holiday = mscal.find((x) => x.title === 'Company Holiday');
    assert.ok(holiday);
    assert.equal(holiday.date, '2027-06-02');
    assert.equal(holiday.time, null);

    // 4. MS ICS disconnect clears ms.connected === false and cached items
    const discMs = await post('calendar/ms/disconnect');
    assert.equal(discMs.status, 200);
    assert.deepEqual(await discMs.json(), { ok: true });
    const afterDisc = await (await api('calendar')).json();
    assert.equal(afterDisc.ms.connected, false);
    assert.equal(afterDisc.items.filter((x) => x.kind === 'mscal').length, 0);

    // 5. Google OAuth auth without client file -> 400
    const noClientAuth = await api('calendar/google/auth');
    assert.equal(noClientAuth.status, 400);

    // 6. Seed fake google-oauth-client.json -> 200 with accounts.google.com URL and state=
    fs.mkdirSync(path.dirname(clientFile), { recursive: true });
    fs.writeFileSync(
      clientFile,
      JSON.stringify({
        installed: {
          client_id: 'test-gcal-client-id',
          client_secret: 'test-gcal-client-secret',
        },
      }),
      'utf8',
    );
    const authRes = await api('calendar/google/auth');
    assert.equal(authRes.status, 200);
    const authBody = await authRes.json();
    const authUrl = new URL(authBody.url);
    assert.equal(authUrl.origin, 'https://accounts.google.com');
    assert.equal(authUrl.searchParams.get('client_id'), 'test-gcal-client-id');
    assert.equal(authUrl.searchParams.get('scope'), 'https://www.googleapis.com/auth/calendar');
    assert.ok(authUrl.searchParams.get('state'));

    // 7. Google OAuth callback without auth token and wrong state -> 400 HTML
    const rawBase = `http://127.0.0.1:${port}`;
    const badCb = await fetch(`${rawBase}/api/calendar/google/callback?state=wrong`);
    assert.equal(badCb.status, 400);
    assert.match(badCb.headers.get('content-type') || '', /text\/html/i);

    console.log('Native calendar MS ICS & Google OAuth sync checks passed');
  } finally {
    await stop(true);
    await mockIcs.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
