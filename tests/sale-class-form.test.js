import {test} from 'node:test';
import assert from 'node:assert/strict';
import {api} from '../server/api.js';
import {database} from './d1.js';
import {initialState} from '../server/domain.js';
import {schoolClasses,sectionForClass} from '../app/school-classes.js';
test('sale class filters every line, clears incompatible uniforms, and saves known or specified classes',async()=>{
 const env={DB:database(),PROPRIETOR_EMAIL:'owner@example.test',STAFF_EMAIL:'staff@example.test'},headers={'oai-authenticated-user-id':'owner','oai-authenticated-user-email':'owner@example.test'};
 await api(new Request('https://school.test/api/state',{headers}),env);
 const s=initialState();for(const i of s.items)Object.assign(i,{stock:10,price:500});
 env.DB.sqlite.prepare('UPDATE workspace SET body=? WHERE id=?').run(JSON.stringify(s),'main');
 const els=new Map(),rows=[];
 const element=()=>({innerHTML:'',textContent:'',value:'',hidden:true,disabled:true,required:false,style:{},dataset:{},open:false,classList:{add(){},remove(){}},append(row){rows.push(row)},addEventListener(){},showModal(){this.open=true},close(){this.open=false},querySelector:()=>({disabled:false,textContent:''})});
 globalThis.location={hash:'#sales',search:'?portal=proprietor'};
 globalThis.document={querySelector:key=>{if(!els.has(key))els.set(key,element());return els.get(key)},querySelectorAll:selector=>selector==='.order-line'?rows:[],createElement:()=>{const row=element(),select=element(),input={value:'1'};row.querySelector=key=>key==='select'?select:input;return row},body:{classList:{add(){},remove(){}}}};
 globalThis.window={addEventListener(){}};globalThis.localStorage={getItem:()=>null};globalThis.setInterval=()=>0;
 globalThis.FormData=class{constructor(f){this.values=f.values}get(k){return this.values[k]}};
 globalThis.fetch=(path,options={})=>api(new Request('https://school.test'+path,{...options,headers:{...headers,...options.headers,origin:'https://school.test'}}),env);
 await import('../app/app.js?sale-class-form');
 for(let n=0;n<100;n++){await new Promise(resolve=>setTimeout(resolve,10));if(els.get('#app')?.innerHTML.includes('New sale'))break;}
 window.newSale();const html=els.get('#modalContent').innerHTML;
 for(const name of [...schoolClasses,'OTHERS'])assert.ok(html.includes('<option value="'+name+'">'+name+'</option>'));
 assert.ok(html.includes('id="otherClassField" hidden'));assert.equal(rows[0].querySelector('select').disabled,true);
 const prefixes={Nursery:'NUR',Basic:'BAS',Secondary:'SEC'};
 for(const name of schoolClasses){els.get('#saleClass').value=name;window.toggleOtherClass();const select=rows[0].querySelector('select');const prefix=prefixes[sectionForClass(name)];assert.ok(select.innerHTML.includes('value="'+prefix+(name.startsWith('JSS ')?'-JSS-PAIR':'-PAIR')+'"'));for(const other of Object.values(prefixes).filter(p=>p!==prefix))assert.ok(!select.innerHTML.includes('value="'+other+'-'));assert.equal(select.disabled,false);if(prefix==='SEC'){const junior=name.startsWith('JSS');assert.equal(select.innerHTML.includes('value="SEC-JSS-SHIRT"'),junior);assert.equal(select.innerHTML.includes('value="SEC-SHIRT"'),!junior);assert.equal(select.innerHTML.includes('value="SEC-JSS-GIRL-PAIR"'),junior);assert.equal(select.innerHTML.includes('value="SEC-GIRL-PAIR"'),!junior);assert.equal(select.innerHTML.includes('value="SEC-GIRL-SKIRT"'),true);assert.equal(select.innerHTML.includes('value="SEC-LAB"'),!junior);}}
 els.get('#saleClass').value='JSS 1';window.toggleOtherClass();rows[0].querySelector('select').value='SEC-JSS-SHIRT';els.get('#saleClass').value='SS 1';window.toggleOtherClass();assert.equal(rows[0].querySelector('select').value,'');assert.match(els.get('#saleSectionNote').textContent,/cleared/);
 els.get('#saleClass').value='KG 2';window.toggleOtherClass();rows[0].querySelector('select').value='NUR-PAIR';window.addLine();rows[1].querySelector('select').value='NUR-HAT';
 els.get('#saleClass').value='Basic 1';window.toggleOtherClass();for(const row of rows){assert.equal(row.querySelector('select').value,'');assert.ok(row.querySelector('select').innerHTML.includes('BAS-PAIR'));}assert.match(els.get('#saleSectionNote').textContent,/cleared/);assert.equal(els.get('#saleTotal').textContent,'₦0');
 rows.splice(1);rows[0].querySelector('select').value='BAS-PAIR';els.get('#saleClass').value='Basic 6';window.toggleOtherClass();assert.equal(rows[0].querySelector('select').value,'BAS-PAIR');
 els.get('#saleClass').value='OTHERS';els.get('#otherSchoolSection').value='';window.toggleOtherClass();assert.equal(els.get('#otherClassField').hidden,false);assert.equal(els.get('#otherClass').required,true);assert.equal(els.get('#otherSectionField').hidden,false);assert.equal(els.get('#otherSchoolSection').required,true);assert.equal(rows[0].querySelector('select').disabled,true);
 let form=els.get('#form');const base={student:'Example child',class:'OTHERS',method:'Cash',reference:'EXAMPLE',paid:'on'};
 form.values={...base,otherClass:'   ',schoolSection:'Basic'};await form.onsubmit({preventDefault(){},target:form});assert.match(els.get('#formError').textContent,/Specify/);
 form.values={...base,otherClass:'Future Class 1',schoolSection:''};await form.onsubmit({preventDefault(){},target:form});assert.match(els.get('#formError').textContent,/school section/);
 assert.equal(JSON.parse(env.DB.sqlite.prepare('SELECT body FROM workspace').get().body).orders.length,0);
 els.get('#otherSchoolSection').value='Secondary';window.refreshSaleItems();assert.equal(els.get('#otherStageField').hidden,false);assert.equal(els.get('#otherSchoolStage').required,true);assert.equal(rows[0].querySelector('select').disabled,true);els.get('#otherSchoolStage').value='JSS';window.refreshSaleItems();assert.ok(rows[0].querySelector('select').innerHTML.includes('value="SEC-JSS-SHIRT"'));assert.ok(!rows[0].querySelector('select').innerHTML.includes('value="SEC-SHIRT"'));rows[0].querySelector('select').value='SEC-JSS-SHIRT';els.get('#otherSchoolStage').value='SS';window.refreshSaleItems();assert.equal(rows[0].querySelector('select').value,'');assert.ok(rows[0].querySelector('select').innerHTML.includes('value="SEC-SHIRT"'));els.get('#otherSchoolSection').value='Basic';window.refreshSaleItems();assert.equal(els.get('#otherStageField').hidden,true);assert.equal(els.get('#otherSchoolStage').required,false);rows[0].querySelector('select').value='BAS-PAIR';form.values={...base,otherClass:'  Future Class 1  ',schoolSection:'Basic'};
 await form.onsubmit({preventDefault(){},target:form});let saved=JSON.parse(env.DB.sqlite.prepare('SELECT body FROM workspace').get().body);assert.equal(saved.orders[0].class,'Future Class 1');assert.equal(saved.orders[0].schoolSection,'Basic');
 rows.length=0;window.newSale();els.get('#saleClass').value='KG 2';window.toggleOtherClass();assert.equal(els.get('#otherClassField').hidden,true);assert.equal(els.get('#otherClass').disabled,true);assert.equal(els.get('#otherClass').required,false);assert.equal(els.get('#otherSchoolSection').disabled,true);rows[0].querySelector('select').value='NUR-PAIR';
 form=els.get('#form');form.values={...base,class:'KG 2',otherClass:'Old custom value',schoolSection:'Secondary'};await form.onsubmit({preventDefault(){},target:form});saved=JSON.parse(env.DB.sqlite.prepare('SELECT body FROM workspace').get().body);assert.equal(saved.orders[0].class,'KG 2');assert.equal(saved.orders[0].schoolSection,'Nursery');assert.equal(saved.orders[1].class,'Future Class 1');
});
