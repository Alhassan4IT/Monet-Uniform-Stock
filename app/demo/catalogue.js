// Example quantities and prices for review; not the school's actual inventory.
export function catalogue(){return ['Nursery','Basic','Secondary'].flatMap((section,index)=>{
const secondary=section==='Secondary';const prefix=['NUR','BAS','SEC'][index];
const rows=[['PAIR',secondary?'SS uniform pairs (trousers + long-sleeve shirt + tie)':'Uniform pairs','pairs',secondary?14500:9000,30],['BOTTOM',section==='Nursery'?'Shorts':'Trousers','pieces',4500,24],['SHIRT',secondary?'Long-sleeve shirts':'Short-sleeve shirts','pieces',secondary?5500:3500,36],...(secondary?[['TIE','Ties','pieces',1500,25]]:[]),['SHOE','Shoes','pairs',9000,18],['HAT','Hats','pieces',2500,20],['CARD','Cardigans','pieces',6500,14],['SPORT','Sportswear','pairs',8500,22],['POLO','Polo T-shirts','pieces',4500,28],...(secondary?[['LAB','Lab coats','pieces',7500,12],['JSS-PAIR','JSS uniform pairs (trousers + short-sleeve shirt + tie)','pairs',0,0],['JSS-SHIRT','JSS short-sleeve shirts','pieces',0,0],['JSS-GIRL-PAIR','JSS girls’ uniform pairs (skirt + short-sleeve shirt)','pairs',0,0],['JSS-GIRL-SHIRT','JSS girls’ short-sleeve shirts','pieces',0,0]]:[]),...(secondary?[['GIRL-PAIR','Girls’ uniform pairs (skirt + long-sleeve shirt)','pairs',0,0],['GIRL-SKIRT','Girls’ skirts','pieces',0,0],['GIRL-SHIRT','Girls’ long-sleeve shirts','pieces',0,0]]:[['GIRL-GOWN','Girls’ pinafores','pairs',0,0]])];
return rows.map(([code,name,unit,price,stock])=>({id:prefix+'-'+code,name,section,unit,color:'School design',price,stock,threshold:10,active:true}));});}

export function girlsCatalogue(){return catalogue().filter(i=>i.id.includes('-GIRL-')&&!i.id.startsWith('SEC-JSS-'));}

export function normalisePinaforeNames(state){const changed=[];for(const item of state.items){if(['NUR-GIRL-GOWN','BAS-GIRL-GOWN'].includes(item.id)&&/\bgowns?\b/i.test(item.name)){item.name=item.name.replace(/\bgowns?\b/gi,word=>word.toLowerCase().endsWith('s')?'pinafores':'pinafore');changed.push(item.id);}}return changed;}

export function juniorCatalogue(){return catalogue().filter(i=>i.id.startsWith('SEC-JSS-'));}
