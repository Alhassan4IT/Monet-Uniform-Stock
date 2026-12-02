import {girlsCatalogue,juniorCatalogue,normalisePinaforeNames} from '../app/catalogue.js';
// Bounded data backfill, separate from immutable schema migrations.
// Append missing products only; never overwrite a school-edited item or stock.
async function extendCatalogue(db){
 for(let attempt=0;attempt<4;attempt++){
  const row=await db.prepare('SELECT * FROM workspace WHERE id = ?').bind('main').first();
  if(!row)return null;
  const state=JSON.parse(row.body);const additions=girlsCatalogue().filter(item=>!state.items.some(existing=>existing.id===item.id));
  if(!additions.length)return row;
  state.items.push(...additions.map(i=>({...i,stock:0,price:0,openingApproved:false,version:0})));
  const now=new Date().toISOString(),key='catalogue-girls-v1',revision=row.revision+1;
  const detail='Added girls’ catalogue items: '+additions.map(i=>i.id).join(', ');
  state.events.unshift({type:'Catalogue extended',detail,qty:0,amount:0,by:'System update',date:now});
  const results=await db.batch([
   db.prepare('UPDATE workspace SET body = ?,revision = ?,last_command = ? WHERE id = ? AND revision = ?').bind(JSON.stringify(state),revision,key,'main',row.revision),
   db.prepare('INSERT OR IGNORE INTO audit (id,actor_id,actor_email,action,details,revision,created_at) SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM workspace WHERE id = ? AND last_command = ?)').bind(key,'system','system','catalogue.extend',detail,revision,now,'main',key)
  ]);
  if(results[0].meta.changes===1)return {...row,body:JSON.stringify(state),revision,last_command:key};
 }
 throw Error('Catalogue update was interrupted by concurrent changes. Refresh to retry.');
}

export async function upgradeCatalogue(db){await extendCatalogue(db);await extendSecondaryCatalogue(db);await restoreJuniorSkirtPair(db);for(let attempt=0;attempt<4;attempt++){const row=await db.prepare('SELECT * FROM workspace WHERE id = ?').bind('main').first();if(!row)return null;const state=JSON.parse(row.body),changed=normalisePinaforeNames(state);if(!changed.length)return row;const key='catalogue-pinafores-v1',now=new Date().toISOString(),revision=row.revision+1;const detail='Renamed Nursery and Basic gowns to pinafores: '+changed.join(', ');state.events.unshift({type:'Catalogue updated',detail,qty:0,amount:0,by:'System update',date:now});const result=await db.batch([db.prepare('UPDATE workspace SET body = ?,revision = ?,last_command = ? WHERE id = ? AND revision = ?').bind(JSON.stringify(state),revision,key,'main',row.revision),db.prepare('INSERT OR IGNORE INTO audit (id,actor_id,actor_email,action,details,revision,created_at) SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM workspace WHERE id = ? AND last_command = ?)').bind(key,'system','system','catalogue.rename',detail,revision,now,'main',key)]);if(result[0].meta.changes===1)return {...row,body:JSON.stringify(state),revision,last_command:key};}throw Error('Catalogue rename was interrupted by concurrent changes. Refresh to retry.');}

async function extendSecondaryCatalogue(db){for(let attempt=0;attempt<4;attempt++){
 const row=await db.prepare('SELECT * FROM workspace WHERE id = ?').bind('main').first();if(!row)return null;
 const state=JSON.parse(row.body),additions=juniorCatalogue().filter(i=>!state.items.some(old=>old.id===i.id));
 const pair=state.items.find(i=>i.id==='SEC-PAIR'),rename=pair?.name==='Uniform pairs';if(!additions.length&&!rename)return row;
 state.items.push(...additions.map(i=>({...i,stock:0,price:0,openingApproved:false,version:0})));
 if(rename)pair.name='SS uniform pairs (trousers + long-sleeve shirt + tie)';
 const key='catalogue-jss-short-sleeves-v1',now=new Date().toISOString(),revision=row.revision+1;
 const detail='Separated JSS short-sleeve uniforms from existing SS long-sleeve stock. Added: '+additions.map(i=>i.id).join(', ');
 state.events.unshift({type:'Catalogue extended',detail,qty:0,amount:0,by:'System update',date:now});
 const result=await db.batch([db.prepare('UPDATE workspace SET body = ?,revision = ?,last_command = ? WHERE id = ? AND revision = ?').bind(JSON.stringify(state),revision,key,'main',row.revision),db.prepare('INSERT OR IGNORE INTO audit (id,actor_id,actor_email,action,details,revision,created_at) SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM workspace WHERE id = ? AND last_command = ?)').bind(key,'system','system','catalogue.secondary',detail,revision,now,'main',key)]);
 if(result[0].meta.changes===1)return;
 }throw Error('Secondary catalogue update was interrupted by concurrent changes. Refresh to retry.');}

async function restoreJuniorSkirtPair(db){if(!await db.prepare('SELECT id FROM audit WHERE id = ?').bind('catalogue-jss-no-skirts-v1').first()||await db.prepare('SELECT id FROM audit WHERE id = ?').bind('catalogue-jss-restore-skirts-v1').first())return;for(let attempt=0;attempt<4;attempt++){
 const row=await db.prepare('SELECT * FROM workspace WHERE id = ?').bind('main').first();if(!row)return;
 const state=JSON.parse(row.body),obsolete=state.items.find(i=>i.id==='SEC-JSS-GIRL-PAIR');if(!obsolete||obsolete.active)return;
 obsolete.active=true;const key='catalogue-jss-restore-skirts-v1',now=new Date().toISOString(),revision=row.revision+1,detail='Restored skirt and short-sleeve JSS pairs to active sale choices. Existing balances and transactions preserved.';
 state.events.unshift({type:'Catalogue updated',detail,qty:0,amount:0,by:'System update',date:now});
 const result=await db.batch([db.prepare('UPDATE workspace SET body = ?,revision = ?,last_command = ? WHERE id = ? AND revision = ?').bind(JSON.stringify(state),revision,key,'main',row.revision),db.prepare('INSERT OR IGNORE INTO audit (id,actor_id,actor_email,action,details,revision,created_at) SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM workspace WHERE id = ? AND last_command = ?)').bind(key,'system','system','catalogue.jss.restore-skirts',detail,revision,now,'main',key)]);
 if(result[0].meta.changes===1)return;
 }throw Error('JSS catalogue update was interrupted by concurrent changes. Refresh to retry.');}
