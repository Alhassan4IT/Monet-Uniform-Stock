// Business rules shared by the server and the sample workspace.
export function submitStockEntry(state,data,actor,now=new Date().toISOString()){
 if(!['Proprietor','Uniform-room Staff'].includes(actor.role))throw Object.assign(Error('A school account is required.'),{status:403});
 const item=state.items.find(i=>i.id===data.item);if(!item)throw Error('Uniform item not found.');
 const types=['Stock receipt','Opening stock','Damage','Missing stock','Free issue','Stock correction'];if(!types.includes(data.type))throw Error('Select a valid movement type.');
 if(data.type==='Opening stock'&&(item.openingApproved||item.stock||state.requests.some(r=>r.item===item.id&&((r.type==='Opening stock'&&r.status==='Pending')||(['Opening stock','Stock receipt'].includes(r.type)&&r.status==='Approved')))))throw Error('Opening stock is already established or awaiting approval.');
 if(!Number.isSafeInteger(data.qty)||!data.qty||Math.abs(data.qty)>1000000)throw Error('Enter a non-zero whole quantity of up to 1,000,000.');
 if(data.type!=='Stock correction'&&data.qty<1)throw Error('Use a positive quantity for this movement.');
 for(const [key,label,max] of [['source','supplier, source or recipient',250],['reason','reason',1000]])if(typeof data[key]!=='string'||!data[key].trim()||data[key].trim().length>max)throw Error('Enter a valid '+label+'.');
 const qty=['Damage','Missing stock','Free issue'].includes(data.type)?-data.qty:data.qty;
 const direct=actor.role==='Proprietor'&&['Stock receipt','Opening stock'].includes(data.type);
 const record={id:(data.type==='Stock receipt'?'REC-':data.type==='Opening stock'?'OPN-':'ADJ-')+crypto.randomUUID().slice(0,8).toUpperCase(),type:data.type,item:item.id,qty,source:data.source.trim(),reason:data.reason.trim(),status:direct?'Approved':'Pending',by:actor.email,submittedBy:actor.id,date:now,...(direct?{directEntry:true,reviewed:now,approvedBy:actor.email,reviewerId:actor.id}: {})};
 const movements=[];
 if(direct){item.stock+=qty;item.version=(item.version||0)+1;if(data.type==='Opening stock')item.openingApproved=true;movements.push({item:item.id,qty,reason:data.type});}
 state.requests.unshift(record);
 return {record,movements};
}
