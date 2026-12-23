import {createRemoteJWKSet, customFetch, jwtVerify} from 'jose';

export class AccessError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

const emailAddress = value => typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
const signInRequired = () => new AccessError('Sign in with your authorised school Google account.', 401);

export function accessSettings(env) {
  const team = env.CF_ACCESS_TEAM_DOMAIN;
  const audience = env.CF_ACCESS_AUD;
  if (typeof team !== 'string' || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.cloudflareaccess\.com$/.test(team) ||
      typeof audience !== 'string' || !/^[a-f0-9]{64}$/i.test(audience)) {
    throw new AccessError('Secure sign-in is not configured. Contact the proprietor.', 503);
  }
  let origin;
  try {
    const url = new URL(env.APP_ORIGIN);
    if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw Error();
    origin = url.origin;
  } catch { throw new AccessError('The school app address is not configured. Contact the proprietor.', 503); }
  if (!emailAddress(env.PROPRIETOR_EMAIL) || !emailAddress(env.STAFF_EMAIL)) {
    throw new AccessError('School account access is not configured. Contact the proprietor.', 503);
  }
  const emails = [env.PROPRIETOR_EMAIL.trim().toLowerCase(), env.STAFF_EMAIL.trim().toLowerCase()];
  if (emails[0] === emails[1]) throw new AccessError('Separate proprietor and staff accounts must be configured.', 503);
  return {issuer: 'https://' + team, audience, origin, emails};
}

// Fetch keys only from the configured Cloudflare team. No URLs or role headers from the client are trusted.
export function createAccessVerifier({fetcher = (...args) => fetch(...args)} = {}) {
  const keySets = new Map();
  return async function verifyAccessIdentity(request, env) {
    const settings = accessSettings(env);
    if (new URL(request.url).origin !== settings.origin) throw new AccessError('Use the official school app address.', 403);
    const token = request.headers.get('cf-access-jwt-assertion');
    if (!token || token.length > 16384) throw signInRequired();
    let keys = keySets.get(settings.issuer);
    if (!keys) {
      keys = createRemoteJWKSet(new URL(settings.issuer + '/cdn-cgi/access/certs'), {
        [customFetch]: fetcher, timeoutDuration: 5000, cooldownDuration: 30000, cacheMaxAge: 3600000
      });
      keySets.set(settings.issuer, keys);
    }
    let payload;
    try {
      ({payload} = await jwtVerify(token, keys, {
        issuer: settings.issuer, audience: settings.audience, algorithms: ['RS256'], clockTolerance: 30,
        requiredClaims: ['exp', 'iat', 'sub', 'email', 'type']
      }));
    } catch (error) {
      if (['ERR_JWKS_TIMEOUT', 'ERR_JWKS_INVALID', 'ERR_JWKS_MULTIPLE_MATCHING_KEYS', 'ERR_JOSE_GENERIC'].includes(error.code) || !error.code) {
        throw new AccessError('Sign-in verification is temporarily unavailable. Please try again.', 503);
      }
      throw signInRequired();
    }
    if (payload.type !== 'app' || typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 200 ||
        !emailAddress(payload.email) || !Number.isFinite(payload.iat) || payload.iat > Date.now() / 1000 + 30) throw signInRequired();
    const email = payload.email.trim().toLowerCase();
    if (!settings.emails.includes(email)) throw new AccessError('This account is not authorised for the school app.', 403);
    return {userId: 'cf-access:' + payload.sub, email};
  };
}
