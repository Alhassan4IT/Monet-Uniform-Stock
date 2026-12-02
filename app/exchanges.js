import {remaining,pendingCancellation} from './cancellations.js';
import {recordReturn,returnStockQuantity} from './returns.js';
const fail=message=>{throw Error(message)};
const quantity=value=>Number.isSafeInteger(value)&&value>0&&value<=1000000;
const item=(s,id)=>s.items.find(i=>i.id===id);
export function exchangeStock(s,id){const target=item(s,id);const reserved=s.orders.flatMap(o=>o.lines).filter(l=>l.item===id).reduce((sum,l)=>sum+remaining(l),0);const onHand=target?.stock||0;return {onHand,reserved,available:onHand-reserved};}
function requireReplacementStock(s,target,requested,incoming=0){const balance=exchangeStock(s,target.id);if(balance.available+incoming<requested){fail('There is not enough available stock for '+target.section+' '+target.name+' ('+target.id+'). On hand: '+balance.onHand+'; reserved for uncollected orders: '+balance.reserved+'; available: '+balance.available+'; requested: '+requested+(incoming?'; resalable units this exchange will return: '+incoming:'')+'. Review outstanding reservations under Collections, or choose another available replacement.');}}
function replacement(s,r,returned=0){const target=item(s,r.replacementItem);if(!target||!target.active)fail('The replacement uniform is not active.');requireReplacementStock(s,target,r.replacementQty,target.id===r.item?returned:0);return target;}
function fundedOrder(s,r,actor,now,payment=null){const original=s.orders.find(o=>o.id===r.orderId);const order={id:'EXO-'+crypto.randomUUID().slice(0,8).toUpperCase(),student:original.student,class:original.class,admission:original.admission||'',date:now,by:actor.email,confirmedBy:actor.id,method:payment?'Exchange credit + '+payment.method:'Exchange credit',reference:r.id+(payment?' · '+payment.reference:''),collector:'',collections:[],sourceExchangeId:r.id,sourceOrderId:r.orderId,creditApplied:Math.min(r.returnCredit,r.replacementValue),amountPaidNow:payment?.amount||0,refundDue:r.refundDue,lines:[{item:r.replacementItem,qty:r.replacementQty,price:r.replacementUnitPrice,collected:0}]};s.orders.unshift(order);r.replacementOrderId=order.id;return order;}
export function recordExchange(s,data,actor,now=new Date().toISOString()){
 if(data.previousRequestId)fail('Exchange corrections must be submitted as a new exchange request.');
 const target=item(s,data.replacementItem);if(!target?.active||!Number.isSafeInteger(target.price)||target.price<=0)fail('Select an active replacement with a selling price.');
 if(!quantity(data.replacementQty))fail('Enter a positive whole replacement quantity.');
 const original=s.orders.find(o=>o.id===data.orderId)?.lines.find(l=>l.item===data.item);if(!original)fail('Select the original collected order item.');
 if(!quantity(data.qty))fail('Enter a positive whole return quantity.');
 const restock=data.condition==='Resalable'&&data.item===target.id?data.qty:0;
 requireReplacementStock(s,target,data.replacementQty,restock);
 const r=recordReturn(s,data,actor,now);r.id='EXCH-'+crypto.randomUUID().slice(0,8).toUpperCase();r.type='Exchange';r.replacementItem=target.id;r.replacementQty=data.replacementQty;r.replacementUnitPrice=target.price;r.returnCredit=original.price*data.qty;r.replacementValue=target.price*data.replacementQty;r.additionalDue=Math.max(0,r.replacementValue-r.returnCredit);r.refundDue=Math.max(0,r.returnCredit-r.replacementValue);return r;
}
export function approveExchange(s,r,actor,now=new Date().toISOString()){
 if(actor.role!=='Proprietor')throw Object.assign(Error('Only the proprietor can approve exchanges.'),{status:403});
 if(r?.type!=='Exchange'||r.status!=='Pending')fail('This exchange is not awaiting approval.');
 const incoming=returnStockQuantity(s,r);replacement(s,r,incoming);const returned=item(s,r.item);if(!returned)fail('Original uniform not found.');
 // All checks precede mutation, including in the browser-only sample workspace.
 if(incoming){returned.stock+=incoming;returned.version=(returned.version||0)+1;}
 r.status='Approved';r.reviewed=now;r.approvedBy=actor.email;r.reviewerId=actor.id;
 if(r.additionalDue===0)fundedOrder(s,r,actor,now);
 return incoming?[{item:r.item,qty:incoming,reason:'Resalable exchange return'}]:[];
}
export function confirmExchangePayment(s,id,data,actor,now=new Date().toISOString()){
 const r=s.requests.find(r=>r.id===id);if(!r||r.type!=='Exchange'||r.status!=='Approved')fail('The exchange must be approved before confirming payment.');
 if(r.replacementOrderId||r.additionalPayment||r.additionalDue<=0)fail('This exchange does not have an unpaid additional balance.');
 if(data.paid!==true||data.amount!==r.additionalDue)fail('Confirm the full additional payment of ₦'+r.additionalDue.toLocaleString('en-NG')+'.');
 if(!['Cash','Bank transfer','POS'].includes(data.method))fail('Select a payment method.');
 if(typeof data.reference!=='string'||!data.reference.trim()||data.reference.length>250)fail('Enter a valid payment reference.');
 replacement(s,r);
 const payment={amount:r.additionalDue,method:data.method,reference:data.reference.trim(),date:now,by:actor.email,confirmedBy:actor.id};
 fundedOrder(s,r,actor,now,payment);r.additionalPayment=payment;return r;
}
