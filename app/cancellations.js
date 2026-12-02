const fail=(message,status=400)=>{throw Object.assign(Error(message),{status});};
export const remaining=line=>line.qty-line.collected-(line.cancelled||0);
export const awaiting=order=>order.lines.some(line=>remaining(line)>0);
export const pendingCancellation=(state,orderId)=>state.requests.find(r=>r.type==='Cancellation'&&r.orderId===orderId&&r.status==='Pending');
export function cancellationLines(order){return order.lines.filter(l=>remaining(l)>0).map(l=>({item:l.item,qty:remaining(l),price:l.price}));}
function eligible(state,orderId){const order=state.orders.find(o=>o.id===orderId);if(!order)fail('Paid order not found.');if(!awaiting(order))fail('There are no uncollected items to cancel. Use returns for items already collected.');return order;}
export function approveCancellation(state,record,actor,now=new Date().toISOString()){
 if(actor.role!=='Proprietor')fail('Only the proprietor can cancel a sale.',403);
 if(record?.type!=='Cancellation'||record.status!=='Pending')fail('This cancellation is not awaiting approval.');
 const order=eligible(state,record.orderId),lines=cancellationLines(order);
 if(JSON.stringify(lines)!==JSON.stringify(record.lines))fail('This order changed after the cancellation was requested. Reject this request and review the current order.');
 for(const line of order.lines)line.cancelled=(line.cancelled||0)+remaining(line);
 record.status='Approved';record.reviewed=now;record.approvedBy=actor.email;record.reviewerId=actor.id;
 order.cancellation={requestId:record.id,date:now,by:actor.email};return record;
}
export function submitCancellation(state,data,actor,now=new Date().toISOString()){
 if(!['Proprietor','Uniform-room Staff'].includes(actor.role))fail('A school account is required.',403);
 const order=eligible(state,data.orderId);if(pendingCancellation(state,order.id))fail('A cancellation is already awaiting approval for this sale.');
 if(typeof data.reason!=='string'||!data.reason.trim()||data.reason.trim().length>1000)fail('Enter a cancellation reason of up to 1,000 characters.');
 const lines=cancellationLines(order),amount=lines.reduce((n,l)=>n+l.qty*l.price,0);if(!Number.isSafeInteger(amount)||amount<=0)fail('The remaining paid value is invalid.');
 const record={id:'CAN-'+crypto.randomUUID().slice(0,8).toUpperCase(),type:'Cancellation',orderId:order.id,item:lines[0].item,lines,qty:lines.reduce((n,l)=>n+l.qty,0),amount,source:order.id+' · '+order.student,reason:data.reason.trim(),status:'Pending',date:now,by:actor.email,submittedBy:actor.id};
 if(actor.role==='Proprietor'){approveCancellation(state,record,actor,now);record.directEntry=true;}
 state.requests.unshift(record);return record;
}
