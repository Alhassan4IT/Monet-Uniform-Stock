import assets from '../work/generated/assets.js';
import {protectResponse} from '../server/security.js';
import {api} from '../server/api.js';
async function handle(request,env){const url=new URL(request.url);if(url.pathname==='/health'){try{await env.DB.prepare('SELECT revision FROM workspace LIMIT 1').first();return Response.json({databaseReady:true},{headers:{'cache-control':'no-store'}});}catch{return Response.json({databaseReady:false},{status:503,headers:{'cache-control':'no-store'}});}}if(url.pathname.startsWith('/api/'))return api(request,env,{simple:true});const asset=assets[url.pathname];if(!asset)return new Response('Not found',{status:404});return new Response(asset.body,{headers:{'content-type':asset.type,'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'same-origin','permissions-policy':'camera=(), microphone=(), geolocation=()'}});}
export default {async fetch(request,env){return protectResponse(await handle(request,env));}};
