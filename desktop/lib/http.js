/**
 * طلب HTTP بسيط من العملية الرئيسية عبر شبكة Chromium (يحترم إعدادات البروكسي في ويندوز).
 * يعمل على كل إصدارات Electron المدعومة (22 لويندوز 7، والأحدث لويندوز 10/11).
 */
'use strict';
const { net } = require('electron');

function get(url, headers, opts) {
  const timeout = (opts && opts.timeout) || 25000;
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (fn, v) => { if (!done) { done = true; clearTimeout(timer); fn(v); } };
    const req = net.request({ url, method: 'GET', redirect: 'follow' });
    req.setHeader('Cache-Control', 'no-cache');
    for (const [k, v] of Object.entries(headers || {})) req.setHeader(k, v);
    const timer = setTimeout(() => { try { req.abort(); } catch (e) { /* */ } finish(reject, new Error('timeout ' + url)); }, timeout);
    req.on('response', res => {
      const chunks = [];
      res.on('data', c => chunks.push(Buffer.from(c)));
      res.on('end', () => {
        const h = {};
        for (const [k, v] of Object.entries(res.headers || {})) h[k.toLowerCase()] = Array.isArray(v) ? v[0] : v;
        finish(resolve, { status: res.statusCode, headers: h, body: Buffer.concat(chunks) });
      });
      res.on('error', e => finish(reject, e));
    });
    req.on('error', e => finish(reject, e));
    req.end();
  });
}

module.exports = { get };
