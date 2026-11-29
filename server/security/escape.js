'use strict';
// Output escaping. Use whenever user text is placed in HTML. (Front end: use textContent, never innerHTML.)
const MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' };
const escapeHtml = (s) => String(s).replace(/[&<>"'`]/g, (c) => MAP[c]);

/** Only http(s) links and relative paths may be shown as links (blocks javascript: and data: links). */
function safeHref(url) {
  try {
    const u = new URL(String(url), 'https://placeholder.invalid');
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.href.startsWith('https://placeholder.invalid') ? String(url) : u.href;
  } catch { /* fall through */ }
  return null;
}

/** Stops spreadsheet formula injection when data is exported to CSV/Excel. */
const csvCell = (s) => { const v = String(s); return /^[=+\-@\t\r]/.test(v) ? "'" + v : v; };

module.exports = { escapeHtml, safeHref, csvCell };
