import {test} from 'node:test';import assert from 'node:assert/strict';
import {authProvider, signInLink, signOutPath, signInPage} from '../app/signin.js';
test('Cloudflare browser entry uses Google and opens the verified account dashboard without ChatGPT routes', async()=>{
 const els=new Map(),element=()=>({innerHTML:'',textContent:'',hidden:false,style:{},dataset:{},open:false,addEventListener(){},close(){this.open=false;},focus(){}});
 globalThis.location={pathname:'/',origin:'https://school.test',search:'',hash:'#dashboard'};
 globalThis.document={visibilityState:'visible',querySelector:key=>{if(key==='meta[name="monet-auth"]')return {content:'cloudflare'};if(!els.has(key))els.set(key,element());return els.get(key);},querySelectorAll:()=>[],addEventListener(){},body:{classList:{add(){},remove(){}}}};
 globalThis.window={addEventListener(){}};globalThis.localStorage={getItem:()=>null};globalThis.setInterval=()=>0;let reads=0;
 globalThis.fetch=async()=>{reads++;return Response.json({state:{items:[],collections:[],deliveries:[],legacy:null},revision:0,actor:{id:'staff',email:'staff@example.test',role:'Uniform-room Staff'},members:[]});};
 assert.equal(authProvider(),'cloudflare');assert.equal(signInLink('staff'),'/?portal=staff');assert.equal(signOutPath(),'/cdn-cgi/access/logout');assert.match(signInPage(),/individual Google account/);assert.ok(!signInPage().includes('signin-with-chatgpt'));
 await import('../app/stock-app.js?cloudflare-entry');for(let n=0;n<50&&!els.get('#stockRoot')?.innerHTML.includes('SCHOOL RECORDS');n++)await new Promise(r=>setTimeout(r,5));
 const html=els.get('#stockRoot').innerHTML;assert.equal(reads,1);assert.ok(html.includes('Record collection'));assert.ok(html.includes('/cdn-cgi/access/logout'));assert.ok(!html.includes('Add Stock'));assert.ok(!html.includes('ChatGPT'));
});
