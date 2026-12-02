import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialState} from '../server/domain.js';
import {executeStock,publicStockState} from '../app/stock-core.js';
test('collection responses omit recorder email addresses while backups retain the original record',()=>{
 const original=initialState(),actor={id:'proprietor',email:'private-owner@example.test',role:'Proprietor'};
 const hat=original.items.find(i=>i.id==='NUR-HAT');hat.stock=3;
 const id=publicStockState(original,actor).items.find(i=>i.name==='Hats').id;
 const {state}=executeStock(original,'stock.collect',{student:'Child',date:'2026-11-18',lines:[{groupId:id,qty:1}]},actor,'2026-11-18T12:00:00Z');
 const view=publicStockState(state,{id:'staff',role:'Uniform-room Staff'});
 assert.equal(view.collections[0].by,undefined);assert.equal(view.collections[0].recordedBy,'proprietor');
 assert.equal(view.collections[0].allocations,undefined);assert.equal(state.uniformIssues[0].by,actor.email);
});
test('HTML authentication failures clear school records even with an open dialog; browser history clears before rechecking',async()=>{
 const els=new Map(),events={},element=()=>({innerHTML:'',textContent:'',hidden:false,open:false,style:{},dataset:{},classList:{add(){},remove(){}},addEventListener(){},close(){this.open=false;},showModal(){this.open=true;}});
 globalThis.location={pathname:'/',search:'?portal=proprietor',hash:'#collections',origin:'https://school.test'};
 globalThis.document={visibilityState:'visible',querySelector:key=>{if(!els.has(key))els.set(key,element());return els.get(key);},addEventListener(){},body:{classList:{add(){},remove(){}}}};
 globalThis.window={addEventListener:(name,fn)=>events[name]=fn};globalThis.localStorage={getItem:()=>null};let poll,deny=false,pending=false,resolvePending;
 globalThis.setInterval=fn=>{poll=fn;return 0;};
 globalThis.fetch=async()=>{if(pending)return new Promise(resolve=>resolvePending=resolve);if(deny)return new Response('<html>Sign in</html>',{status:401,headers:{'content-type':'text/html'}});return Response.json({state:{items:[],collections:[{id:'ISS-TEST',student:'<img src=x onerror=alert(1)>',class:'<b>Injected class</b>',date:'2026-11-18',recordedAt:'2026-11-18T12:00:00Z',recordedBy:'staff',lines:[{name:'<script>alert(1)</script>',unit:'pieces',qty:1}]}],deliveries:[],legacy:null},actor:{id:'proprietor',role:'Proprietor',email:'owner@example.test'},revision:1,members:[]});};
 await import('../app/stock-app.js?security-access-review');
 for(let n=0;n<50&&!els.get('#stockRoot')?.innerHTML.includes('SCHOOL RECORDS');n++)await new Promise(r=>setTimeout(r,5));
 assert.ok(els.get('#stockRoot').innerHTML.includes('SCHOOL RECORDS'));assert.ok(els.get('#stockRoot').innerHTML.includes('&lt;img'));assert.ok(!els.get('#stockRoot').innerHTML.includes('<img src=x'));assert.ok(!els.get('#stockRoot').innerHTML.includes('<script>alert'));document.querySelector('#stockDialog').showModal();document.querySelector('#stockDialogContent').innerHTML='PRIVATE FORM';deny=true;await poll();
 assert.equal(els.get('#stockDialog').open,false);assert.equal(els.get('#stockDialogContent').innerHTML,'');assert.ok(!els.get('#stockRoot').innerHTML.includes('SCHOOL RECORDS'));
 els.get('#stockRoot').innerHTML='STALE SCHOOL RECORDS';pending=true;events.pageshow({persisted:true});
 assert.ok(!els.get('#stockRoot').innerHTML.includes('STALE SCHOOL RECORDS'));
 resolvePending(new Response('<html>Sign-in redirect</html>',{status:200,headers:{'content-type':'text/html'}}));await new Promise(r=>setTimeout(r,5));assert.ok(!els.get('#stockRoot').innerHTML.includes('SCHOOL RECORDS'));
});
