'use strict';

/**
 * Smoke-test: portal token verify + session mint/verify (no network, no DB).
 */
const assert = require('assert');
const crypto = require('crypto');
const {
  verifyPortalToken,
  mintSessionToken,
  verifySessionToken,
  isAdmin,
} = require('../lib/auth');

const SECRET = process.env.PORTAL_SSO_SECRET || 'element-portal-sso-v1-school-internal';

function makePortalToken(payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

const now = Math.floor(Date.now() / 1000);
const portalToken = makePortalToken({
  username: 'demo.user',
  role: 'reports_access',
  exp: now + 120,
});

const portalPayload = verifyPortalToken(portalToken);
assert.ok(portalPayload, 'portal token should verify');
assert.strictEqual(portalPayload.username, 'demo.user');

const bad = verifyPortalToken(portalToken.slice(0, -2) + 'xx');
assert.strictEqual(bad, null, 'tampered portal token rejected');

const minted = mintSessionToken({
  username: 'demo.user',
  role: 'admin',
  at: new Date().toISOString(),
});
assert.ok(minted.token);
const session = verifySessionToken(minted.token);
assert.ok(session);
assert.strictEqual(session.username, 'demo.user');
assert.ok(isAdmin(session));

const expired = mintSessionToken({ username: 'x', role: 'admin' });
const [b, s] = expired.token.split('.');
const obj = JSON.parse(Buffer.from(b, 'base64url').toString('utf8'));
obj.exp = now - 10;
const expiredBody = Buffer.from(JSON.stringify(obj), 'utf8').toString('base64url');
const expiredTok =
  expiredBody +
  '.' +
  crypto.createHmac('sha256', SECRET).update(expiredBody).digest('base64url');
assert.strictEqual(verifySessionToken(expiredTok), null);

console.log('ok: api auth smoke tests passed');
