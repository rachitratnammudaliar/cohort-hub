'use strict';
// Health check: GET /api/health
module.exports = async function (context) {
  context.res = {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: { status: 'ok', service: 'cohort-hub', time: new Date().toISOString() },
  };
};
