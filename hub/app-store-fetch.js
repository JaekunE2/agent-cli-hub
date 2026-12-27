'use strict';
const { promisify } = require('node:util');
const exec = promisify(require('node:child_process').execFile);
const path = require('node:path');
const fs = require('node:fs');

async function github(endpoint, signal) {
  const link = process.platform === 'win32' && process.env.LOCALAPPDATA &&
    path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links', 'gh.exe');
  const exe = link && fs.existsSync(link) ? link : 'gh';
  const { stdout } = await exec(exe, ['api', '--hostname', 'github.com', endpoint], {
    windowsHide: true, timeout: 8000, maxBuffer: 4 * 1024 * 1024, signal,
  });
  return JSON.parse(stdout);
}

// Only retry exhausted anonymous GitHub metadata requests. ZIPs still use the store's
// normal download, redirect and digest checks. Never forward credentials from the CLI.
module.exports = async function storeFetch(input, options = {}, request = fetch, api = github) {
  const response = await request(input, options);
  if (response.status !== 403 || response.headers.get('x-ratelimit-remaining') !== '0' ||
      response.headers.has('retry-after') || new Headers(options.headers).has('authorization')) return response;

  const url = String(input);
  const release = /^https:\/\/api\.github\.com\/(repos\/[\w-]+\/[\w.-]+)\/releases\/latest$/.exec(url);
  const list = /^https:\/\/api\.github\.com\/(users\/[\w-]+\/repos\?type=owner&per_page=100&page=\d+)$/.exec(url);
  try {
    if (release) {
      const repo = await api(release[1], options.signal);
      if (repo.visibility !== 'public') return response;
      const { tag_name, assets } = await api(release[1] + '/releases/latest', options.signal);
      return Response.json({ tag_name, assets });
    }
    if (list) {
      const rows = await api(list[1], options.signal);
      const headers = rows.length === 100 ? { link: '<' + url.replace(/\d+$/, n => Number(n) + 1) + '>; rel="next"' } : {};
      return Response.json(rows.filter(row => row.private === false), { headers });
    }
  } catch { /* Keep the original HTTP error when gh is missing or signed out. */ }
  return response;
};
