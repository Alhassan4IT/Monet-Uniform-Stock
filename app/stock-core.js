import {collectionRows} from './collection-records.js';
import {catalogue} from './catalogue.js';
const defaults=new Map(catalogue().map(i=>[i.id,i.name]));
const pairNames={
 'NUR-PAIR':'Uniform pair (shorts + short-sleeve shirt)',
 'BAS-PAIR':'Uniform pair (trousers + short-sleeve shirt)',
 'SEC-PAIR':'Uniform pair (trousers + long-sleeve shirt + tie)',
 'SEC-JSS-PAIR':'Uniform pair (trousers + short-sleeve shirt + tie)',
 'SEC-GIRL-PAIR':'Girls’ uniform pair (skirt + long-sleeve shirt)',
 'SEC-JSS-GIRL-PAIR':'Girls’ uniform pair (skirt + short-sleeve shirt)',
 'SEC-JSS-SHIRT':'Short-sleeve shirts',
 'SEC-JSS-GIRL-SHIRT':'Blouses'
};
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status});};
const text=(value,label,max=100)=>{if(typeof value!=='string'||!value.trim()||value.trim().length>max)fail('Enter a valid '+label+'.');return value.trim();};
const integer=(value,min=0)=>{if(!Number.isSafeInteger(value)||value<min||value>1000000)fail('Enter a whole quantity between '+min+' and 1,000,000.');return value;};
const owner=actor=>{if(actor.role!=='Proprietor')fail('Only the proprietor can add stock or change stock settings.',403);};
const uniformSet=i=>/^(?:NUR|BAS|SEC)-(?:JSS-)?(?:GIRL-)?PAIR$/.test(i.id)||/\buniform\s+pairs?\b/i.test(i.name);
const stockUnit=i=>/\b(?:shoes?|sports?\s*wear)\b/i.test(i.name)?'pairs':'pieces';
export const stockLabel=i=>/^(?:(?:girls?|boys?)[’'s]*\s+)?long[ -]sleeve(?:s)?(?:\s+shirts?)?$/i.test(i.name.trim())?'Long-sleeve shirts':i.name===defaults.get(i.id)&&pairNames[i.id]?pairNames[i.id]:i.name;
const groupKey=(name,unit)=>'G-'+btoa(String.fromCharCode(...new TextEncoder().encode(name.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ')+'|'+unit))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
export function heldStock(state,itemId){return (state.orders||[]).flatMap(o=>o.lines).filter(l=>l.item===itemId).reduce((n,l)=>n+l.qty-l.collected-(l.cancelled||0),0);}
export function stockGroups(state){const groups=new Map();for(const i of state.items){if(!i.active||uniformSet(i))continue;const name=stockLabel(i),unit=stockUnit(i),id=groupKey(name,unit);if(!groups.has(id))groups.set(id,{id,name,unit,onHand:0,held:0,available:0,threshold:0,sourceIds:[]});const group=groups.get(id);group.onHand+=i.stock;group.held+=heldStock(state,i.id);group.threshold=Math.max(group.threshold,(i.id==='SEC-JSS-GIRL-SHIRT'&&i.name===defaults.get(i.id)?state.simpleStockThresholds?.[groupKey('Girls’ short-sleeve shirts',i.unit)]:undefined)??state.simpleStockThresholds?.[groupKey(i.name,i.unit)]??state.simpleStockThresholds?.[groupKey(stockLabel(i),i.unit)]??i.threshold??0);group.sourceIds.push(i.id);}for(const g of groups.values()){g.available=g.onHand-g.held;g.sourceIds.sort();g.threshold=state.simpleStockThresholds?.[g.id]??g.threshold;g.status=g.available<=0?'Out of stock':g.available<=g.threshold?'Low stock':'In stock';}return [...groups.values()].sort((a,b)=>a.name.localeCompare(b.name));}
function previousCollections(state){const records=new Map();for(const row of collectionRows(state.orders||[])){const key=row.orderId+'|'+row.id;const order=(state.orders||[]).find(o=>o.id===row.orderId);if(!records.has(key))records.set(key,{id:'OLD-'+row.id,student:row.student||'Previous student record',class:order?.class||'',date:row.collectedAt?.slice(0,10)||null,recordedAt:row.collectedAt||null,by:row.by,recordedBy:'previous',legacy:true,lines:[]});const item=state.items.find(i=>i.id===row.item);records.get(key).lines.push({name:item?stockLabel(item):row.item,unit:item?.unit||'pieces',qty:row.qty});}return [...records.values()];}
// Explicit browser contract: internal/audit fields never spread into public records.
const publicLines=lines=>lines.map(({name,unit,qty})=>({name,unit,qty}));
const publicCollection=r=>({id:r.id,student:r.student,class:r.class,date:r.date,recordedAt:r.recordedAt,recordedBy:r.legacy?'previous':r.recordedBy==='staff'?'staff':'proprietor',legacy:!!r.legacy,lines:publicLines(r.lines)});
export function publicStockState(state,actor){return {
 items:stockGroups(state).map(({id,name,unit,onHand,held,available,threshold,status})=>({id,name,unit,onHand,held,available,threshold,status})),
 collections:[...(state.uniformIssues||[]),...previousCollections(state)].map(publicCollection).sort((a,b)=>(Date.parse(b.recordedAt)||0)-(Date.parse(a.recordedAt)||0)),
 deliveries:actor.role==='Proprietor'?(state.uniformReceipts||[]).map(r=>({id:r.id,date:r.date,recordedAt:r.recordedAt,source:r.source,lines:publicLines(r.lines)})):[],
 legacy:actor.role==='Proprietor'?{sales:(state.orders||[]).length,entries:(state.requests||[]).length,reserved:state.items.reduce((n,i)=>n+heldStock(state,i.id),0)}:null
};}

function date(value,now){if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value+'T12:00:00Z'))||new Date(value+'T12:00:00Z').toISOString().slice(0,10)!==value||Date.parse(value+'T00:00:00Z')>Date.parse(now)+864e5)fail('Choose a valid date that is not in the future.');return value;}
function lines(state,input){if(!Array.isArray(input)||!input.length||input.length>30)fail('Add between 1 and 30 uniform items.');const totals=new Map();for(const l of input){if(!l||typeof l.groupId!=='string')fail('Choose a uniform item.');const qty=integer(l.qty,1);totals.set(l.groupId,integer((totals.get(l.groupId)||0)+qty,1));}const groups=stockGroups(state);return [...totals].map(([id,qty])=>{const group=groups.find(g=>g.id===id);if(!group)fail('This uniform item is no longer available. Refresh and choose an item.');return {group,qty};});}
export function executeStock(original,action,data,actor,now=new Date().toISOString()){
 if(!['Proprietor','Uniform-room Staff'].includes(actor.role))fail('Sign in with a school account.',403);
 const state=structuredClone(original),movements=[];let detail,eventType;
 if(action==='stock.collect'){
  const student=text(data.student,'student name'),className=data.class?text(data.class,'class'):'';const collectedDate=date(data.date,now),selected=lines(state,data.lines);
  for(const {group,qty} of selected)if(qty>group.available)fail('Only '+group.available+' '+group.unit+' of '+group.name+' are available. Reduce the quantity or ask the proprietor to add stock.');
  const allocations=[];for(const {group,qty} of selected){let left=qty;for(const id of group.sourceIds){const i=state.items.find(i=>i.id===id),take=Math.min(left,i.stock-heldStock(state,id));if(take>0){i.stock-=take;i.version=(i.version||0)+1;allocations.push({item:id,qty:take});movements.push({item:id,qty:-take,reason:'Student uniform collection'});left-=take;}if(!left)break;}if(left)fail('Stock changed. Refresh before recording this collection.');}
  const record={id:'ISS-'+crypto.randomUUID().toUpperCase(),student,class:className,date:collectedDate,recordedAt:now,by:actor.email,recordedBy:actor.id,lines:selected.map(({group,qty})=>({groupId:group.id,name:group.name,unit:group.unit,qty})),allocations};(state.uniformIssues||=[]).unshift(record);detail=record.id;eventType='Uniform collected';
 }else if(action==='stock.receive'){
  owner(actor);const receivedDate=date(data.date,now),selected=lines(state,data.lines);const source=typeof data.source==='string'?data.source.trim():'';if(source.length>250)fail('Keep the delivery reference within 250 characters.');
  const allocations=[];for(const {group,qty} of selected){const i=state.items.find(i=>i.id===group.sourceIds[0]);if(!Number.isSafeInteger(i.stock+qty))fail('The resulting stock balance is too large.');i.stock+=qty;i.version=(i.version||0)+1;allocations.push({item:i.id,qty});movements.push({item:i.id,qty,reason:'Proprietor stock delivery'});}
  const record={id:'STK-'+crypto.randomUUID().toUpperCase(),date:receivedDate,recordedAt:now,by:actor.email,recordedBy:actor.id,source,lines:selected.map(({group,qty})=>({groupId:group.id,name:group.name,unit:group.unit,qty})),allocations};(state.uniformReceipts||=[]).unshift(record);detail=record.id;eventType='Stock added';
 }else if(action==='stock.threshold'){
  owner(actor);const group=stockGroups(state).find(g=>g.id===data.groupId);if(!group)fail('Uniform item not found.');const threshold=integer(data.threshold);(state.simpleStockThresholds||={})[group.id]=threshold;detail=group.name+' · low-stock alert at '+threshold+' '+group.unit;eventType='Low-stock alert updated';
 }else if(action==='stock.item.create'){
  owner(actor);const name=text(data.name,'uniform name');if(!['pieces','pairs'].includes(data.unit))fail('Choose pieces or pairs.');if(uniformSet({id:'',name}))fail('Add individual garments instead of uniform pairs.');const unit=stockUnit({name});if(data.unit!==unit)fail('Only shoes and sportswear use pairs. All other uniforms use pieces.');const canonicalName=stockLabel({id:'',name});const threshold=integer(data.threshold);if(stockGroups(state).some(g=>groupKey(canonicalName,unit)===g.id))fail('This item already exists. Add its new stock instead.');const item={id:'UNI-'+crypto.randomUUID().toUpperCase(),name,unit:data.unit,section:'General',color:'School design',stock:0,price:0,threshold,active:true,openingApproved:false,version:0};state.items.push(item);detail=item.id;eventType='Uniform item added';
 }else fail('Unsupported stock action.');
 state.events.unshift({type:eventType,detail,qty:movements.reduce((n,m)=>n+m.qty,0),amount:0,by:actor.email,date:now});return {state,movements,detail};
}
