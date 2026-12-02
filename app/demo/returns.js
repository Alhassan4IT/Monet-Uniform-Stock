import {isMyRequest,canCorrectReturn} from './request-feedback.js';
export function approvedReturned(state,orderId,itemId){return state.requests.filter(r=>['Return','Exchange'].includes(r.type)&&r.orderId===orderId&&r.item===itemId&&r.status==='Approved').reduce((sum,r)=>sum+r.qty,0);}
export function returnable(state,orderId,itemId,includePending=true){const line=state.orders.find(o=>o.id===orderId)?.lines.find(l=>l.item===itemId);if(!line)return 0;const used=state.requests.filter(r=>['Return','Exchange'].includes(r.type)&&r.orderId===orderId&&r.item===itemId&&(r.status==='Approved'||(includePending&&r.status==='Pending'))).reduce((sum,r)=>sum+r.qty,0);return Math.max(0,line.collected-used);}
export function recordReturn(state,data,actor,now=new Date().toISOString()){
 const previous=data.previousRequestId?state.requests.find(r=>r.id===data.previousRequestId):null;
 if(data.previousRequestId){if(!previous||previous.type!=='Return'||previous.status!=='Rejected')throw Error('Only a rejected return can be corrected.');if(!isMyRequest(previous,actor))throw Object.assign(Error('You can only correct your own rejected return.'),{status:403});if(!canCorrectReturn(state,previous,actor))throw Error('This rejected return already has a pending or approved correction.');if(data.orderId!==previous.orderId||data.item!==previous.item)throw Error('A corrected return must use the original order and item.');}
 const order=state.orders.find(o=>o.id===data.orderId),line=order?.lines.find(l=>l.item===data.item);
 if(!order||!line)throw Error('Select a collected item from its original paid order.');
 if(!Number.isSafeInteger(data.qty)||data.qty<1)throw Error('Enter a positive whole return quantity.');
 if(data.qty>returnable(state,order.id,line.item))throw Error('This quantity exceeds the collected units still eligible for return. Pending return requests are included.');
 if(!['Resalable','Damaged'].includes(data.condition))throw Error('Select whether the return is resalable or damaged.');
 if(typeof data.reason!=='string'||!data.reason.trim()||data.reason.trim().length>1000)throw Error('Enter a return reason of up to 1,000 characters.');
 const request={id:'RET-'+crypto.randomUUID().slice(0,8).toUpperCase(),type:'Return',...(previous?{previousRequestId:previous.id}:{}),orderId:order.id,item:line.item,qty:data.qty,condition:data.condition,originalUnitPrice:line.price,reason:data.reason.trim(),source:order.id+' · '+order.student,status:'Pending',by:actor.email,submittedBy:actor.id,date:now};
 state.requests.unshift(request);return request;
}
export function returnStockQuantity(state,request){if(request.qty>returnable(state,request.orderId,request.item,false))throw Error('The return exceeds the original collected quantity after previous approved returns.');if(!['Resalable','Damaged'].includes(request.condition))throw Error('The return condition is invalid.');return request.condition==='Resalable'?request.qty:0;}
