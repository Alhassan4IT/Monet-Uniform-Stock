import {api} from '../server/api.js';
import {protectResponse} from '../server/security.js';
import {AccessError, createAccessVerifier} from '../server/cloudflare-auth.js';

export function createWorker(assets, verifyIdentity = createAccessVerifier()) {
  return {
    async fetch(request, env) {
      try {
        const identity = await verifyIdentity(request, env);
        const url = new URL(request.url);
        let response;
        if (url.pathname.startsWith('/api/')) {
          response = await api(request, env, {simple: true, identity});
        } else if (request.method !== 'GET' && request.method !== 'HEAD') {
          response = new Response('Method not allowed', {status: 405, headers: {allow: 'GET, HEAD'}});
        } else if (url.pathname === '/health') {
          try {
            await env.DB.prepare('SELECT revision FROM workspace LIMIT 1').first();
            response = Response.json({databaseReady: true});
          } catch { response = Response.json({databaseReady: false}, {status: 503}); }
        } else {
          const asset = Object.hasOwn(assets, url.pathname) ? assets[url.pathname] : null;
          response = asset ? new Response(request.method === 'HEAD' ? null : asset.body, {headers: {'content-type': asset.type}}) : new Response('Not found', {status: 404});
        }
        return protectResponse(response);
      } catch (error) {
        const known = error instanceof AccessError;
        // Never log JWTs, request headers or secret-bearing error messages.
        if (!known) console.error('Worker request failed', {name: error?.name || 'Error'});
        return protectResponse(Response.json({error: known ? error.message : 'The app could not complete this request. Please try again.'}, {status: known ? error.status : 503}));
      }
    }
  };
}
