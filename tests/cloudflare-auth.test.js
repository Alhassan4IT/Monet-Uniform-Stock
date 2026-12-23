import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPair, exportJWK, SignJWT} from 'jose';
import {createAccessVerifier} from '../server/cloudflare-auth.js';
import {createWorker} from '../worker/handler.js';
import {database} from './d1.js';

const team = 'monet-test.cloudflareaccess.com', origin = 'https://school.example.test', audience = 'a'.repeat(64);
const settings = {CF_ACCESS_TEAM_DOMAIN: team, CF_ACCESS_AUD: audience, APP_ORIGIN: origin,
  PROPRIETOR_EMAIL: 'owner@example.test', STAFF_EMAIL: 'staff@example.test'};
const {publicKey, privateKey} = await generateKeyPair('RS256');
const {privateKey: otherKey} = await generateKeyPair('RS256');
const jwk = {...await exportJWK(publicKey), kid: 'test-key', alg: 'RS256', use: 'sig'};
const now = () => Math.floor(Date.now() / 1000);
const claims = email => ({iss: 'https://' + team, aud: [audience], type: 'app', sub: email.startsWith('owner') ? 'owner-sub' : 'staff-sub', email, iat: now(), exp: now() + 3600});
const token = (payload, key = privateKey) => new SignJWT(payload).setProtectedHeader({alg: 'RS256', kid: 'test-key'}).sign(key);
function verifier() { const calls = []; return {calls, verify: createAccessVerifier({fetcher: async url => {
  calls.push(String(url)); return Response.json({keys: [jwk]});
}})}; }
const req = (value, path = '/api/state', headers = {}) => new Request(origin + path, {headers: {...(value ? {'Cf-Access-Jwt-Assertion': value} : {}), ...headers}});

test('Access verifier accepts the expected signed browser identity and caches only the configured team keys', async () => {
  const {verify, calls} = verifier(), signed = await token(claims(settings.PROPRIETOR_EMAIL));
  assert.deepEqual(await verify(req(signed), settings), {userId: 'cf-access:owner-sub', email: settings.PROPRIETOR_EMAIL});
  await verify(req(signed), settings);
  assert.deepEqual(calls, ['https://' + team + '/cdn-cgi/access/certs']);
});

test('spoofed identity headers, token cookies and missing configuration do not establish identity', async () => {
  const {verify} = verifier();
  await assert.rejects(verify(req(null, '/api/state', {'oai-authenticated-user-id': 'owner', 'oai-authenticated-user-email': settings.PROPRIETOR_EMAIL}), settings), e => e.status === 401);
  await assert.rejects(verify(req(null, '/', {cookie: 'CF_Authorization=' + await token(claims(settings.PROPRIETOR_EMAIL))}), settings), e => e.status === 401);
  for (const key of Object.keys(settings)) await assert.rejects(verify(req('invalid'), {...settings, [key]: ''}), e => e.status === 503, key);
  await assert.rejects(verify(req('invalid'), {...settings, STAFF_EMAIL: settings.PROPRIETOR_EMAIL}), e => e.status === 503);
});

test('wrong signature, audience, issuer, validity, algorithm and missing browser claims are rejected', async () => {
  const {verify} = verifier(), valid = claims(settings.PROPRIETOR_EMAIL);
  for (const payload of [
    {...valid, aud: ['b'.repeat(64)]}, {...valid, iss: 'https://another.cloudflareaccess.com'},
    {...valid, exp: now() - 60}, {...valid, nbf: now() + 120}, {...valid, iat: now() + 120},
    {...valid, type: 'service'}, {...valid, email: undefined}, {...valid, sub: ''}, {...valid, exp: undefined}
  ]) await assert.rejects(verify(req(await token(payload)), settings), e => e.status === 401);
  await assert.rejects(verify(req(await token(valid, otherKey)), settings), e => e.status === 401);
  const hmac = await new SignJWT(valid).setProtectedHeader({alg: 'HS256'}).sign(new TextEncoder().encode('fixture-only-not-a-real-account-secret'));
  await assert.rejects(verify(req(hmac), settings), e => e.status === 401);
  await assert.rejects(verify(req('invalid'), settings), e => e.status === 401);
});

test('unapproved email addresses and preview hosts are denied before database access', async () => {
  const {verify} = verifier();
  await assert.rejects(verify(req(await token({...claims('outsider@example.test'), sub: 'outsider'})), settings), e => e.status === 403);
  await assert.rejects(verify(new Request('https://preview.example.test/api/state', {headers: {'cf-access-jwt-assertion': await token(claims(settings.PROPRIETOR_EMAIL))}}), settings), e => e.status === 403);
  const unavailable = createAccessVerifier({fetcher: async () => {throw new TypeError('network problem containing private data');}});
  await assert.rejects(unavailable(req(await token(claims(settings.PROPRIETOR_EMAIL))), settings), e => e.status === 503 && !e.message.includes('private data'));
});

const assets = {'/': {body: '<html>School app</html>', type: 'text/html'}, '/stock-app.js': {body: '// app', type: 'text/javascript'}};
async function integration() {
  const env = {...settings, DB: database(), BACKUP_SIGNING_KEY: 'fixture-backup-signing-key-not-a-real-school-key'};
  const worker = createWorker(assets, verifier().verify);
  const ownerToken = await token(claims(settings.PROPRIETOR_EMAIL));
  const staffToken = await token({...claims(settings.STAFF_EMAIL), role: 'Proprietor'});
  async function call(value, path = '/api/state', body, extra = {}) {
    const response = await worker.fetch(new Request(origin + path, {method: body ? 'POST' : 'GET', headers: {
      ...(value ? {'cf-access-jwt-assertion': value} : {}), ...(body ? {origin, 'content-type': 'application/json'} : {}), ...extra
    }, ...(body ? {body: JSON.stringify(body)} : {})}), env);
    return {status: response.status, headers: response.headers, body: await response.json()};
  }
  return {env, worker, call, ownerToken, staffToken};
}

test('Worker rejects unverified traffic to assets, health and APIs and exposes no school state', async () => {
  const {worker, env} = await integration();
  for (const path of ['/', '/stock-app.js', '/health', '/api/state', '/api/export']) {
    const response = await worker.fetch(req(null, path, {'oai-authenticated-user-id': 'owner', 'oai-authenticated-user-email': settings.PROPRIETOR_EMAIL}), env);
    assert.equal(response.status, 401, path);assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal((await response.json()).state, undefined);
  }
  assert.equal(env.DB.sqlite.prepare('SELECT COUNT(*) AS n FROM members').get().n, 0);
});

test('verified owner and staff receive separate roles; staff cannot impersonate owner, replenish or export', async () => {
  const {call, ownerToken, staffToken, env} = await integration();
  let result = await call(ownerToken);assert.equal(result.status, 200);assert.equal(result.body.actor.role, 'Proprietor');
  const mismatchToken=await token({...claims(settings.STAFF_EMAIL),sub:'owner-sub'});
  assert.equal((await call(mismatchToken)).status,403);
  const hat = result.body.state.items.find(i => i.name === 'Hats'), date = new Date().toISOString().slice(0, 10);
  const receive = {action: 'stock.receive', data: {date, lines: [{groupId: hat.id, qty: 10}]}, revision: result.body.revision, key: crypto.randomUUID()};
  assert.equal((await call(ownerToken, '/api/action', receive)).status, 200);
  result = await call(staffToken, '/api/state', undefined, {'oai-authenticated-user-id': 'owner-sub', 'oai-authenticated-user-email': settings.PROPRIETOR_EMAIL});
  assert.equal(result.body.actor.role, 'Uniform-room Staff');assert.equal(result.body.state.deliveries.length, 0);
  assert.equal((await call(staffToken, '/api/action', {...receive, revision: result.body.revision, key: crypto.randomUUID()})).status, 403);
  for (const path of ['/api/export', '/api/recovery', '/api/recovery/file?id=x']) assert.equal((await call(staffToken, path)).status, 403);
  const collect = {action: 'stock.collect', data: {student: 'Test student', date, lines: [{groupId: hat.id, qty: 3}]}, revision: result.body.revision, key: crypto.randomUUID()};
  result = await call(staffToken, '/api/action', collect);assert.equal(result.status, 200);assert.equal(result.body.state.items.find(i => i.id === hat.id).available, 7);
  assert.equal((await call(staffToken, '/api/action', collect)).body.replayed, true);
  const exportResult = await call(ownerToken, '/api/export');assert.equal(exportResult.status, 200);assert.equal(exportResult.body.signature.algorithm, 'HMAC-SHA-256');
  assert.equal(env.DB.sqlite.prepare("SELECT user_id FROM members WHERE id='staff'").get().user_id, 'cf-access:staff-sub');
  const current = await call(ownerToken);
  assert.equal((await call(ownerToken, '/api/action', {action: 'staff.setEnabled', data: {enabled: false}, revision: current.body.revision, key: crypto.randomUUID()})).status, 200);
  assert.equal((await call(staffToken)).status, 403);
});
