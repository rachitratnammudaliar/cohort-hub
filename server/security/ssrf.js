'use strict';
// Safe outgoing requests for the importers (Moodle calendar link, timetable page). A user-supplied
// address must never reach the server's own network, the cloud metadata service or private ranges.
const dns = require('node:dns').promises;
const net = require('node:net');

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
           (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  if (net.isIPv6(ip)) {
    const v = ip.toLowerCase();
    if (v === '::1' || v === '::') return true;
    if (v.startsWith('::ffff:')) return isPrivateIp(v.slice(7));
    return /^f[cd]/.test(v) || /^fe[89ab]/.test(v) || v.startsWith('ff');
  }
  return true;
}

/** Throws unless the address is https and every IP it resolves to is public. Returns the URL object. */
async function assertPublicUrl(raw, { lookup = dns.lookup } = {}) {
  let u;
  try { u = new URL(raw); } catch { throw new Error('Invalid address'); }
  if (u.protocol !== 'https:') throw new Error('Only https addresses are allowed');
  if (u.username || u.password) throw new Error('Addresses with a user name are not allowed');
  if (u.port && u.port !== '443') throw new Error('Only the standard https port is allowed');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host)) { if (isPrivateIp(host)) throw new Error('Address is not public'); return u; }
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) throw new Error('Address is not public');
  const addrs = await lookup(host, { all: true });
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) throw new Error('Address is not public');
  return u;
}

/** fetch() with the checks above on every redirect, a time limit and a size limit. */
async function safeFetch(raw, { maxBytes = 2_000_000, timeoutMs = 10000, maxRedirects = 3 } = {}) {
  let url = raw;
  for (let i = 0; i <= maxRedirects; i++) {
    const u = await assertPublicUrl(url);
    const res = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(timeoutMs), headers: { 'User-Agent': 'CohortHub/1.0' } });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) { url = new URL(res.headers.get('location'), u).href; continue; }
    const len = Number(res.headers.get('content-length') || 0);
    if (len > maxBytes) throw new Error('Response is too large');
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > maxBytes) throw new Error('Response is too large');
    return { status: res.status, headers: res.headers, body: buf };
  }
  throw new Error('Too many redirects');
}

module.exports = { assertPublicUrl, safeFetch, isPrivateIp };
