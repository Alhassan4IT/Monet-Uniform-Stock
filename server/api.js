import {executeStock,publicStockState} from '../app/stock-core.js';
import {readJson,requireSameOrigin,rateLimit} from './security.js';
import {recoveryRoute,prepareRestore,importHistoryStatements} from './recovery.js';
import {upgradeCatalogue} from './catalogue-upgrade.js';
import {initialState,execute,Problem} from './domain.js';
const response=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff',...(status===429?{'retry-after':'60'}:{})}});
const getRow=(db,sql,...args)=>db.prepare(sql).bind(...args).first();
async function actor(request,env,identity){
 const userId=identity?identity.userId:request.headers.get('oai-authenticated-user-id'),email=(identity?identity.email:request.headers.get('oai-authenticated-user-email'))?.trim().toLowerCase();
 if(!userId||!email)throw new Problem('Please sign in with your individual account.',401);
 const db=env.DB;if(!db)throw new Problem('Shared storage is not connected yet.',503);
 let member=await getRow(db,'SELECT * FROM members WHERE user_id = ?',userId);
 if(!member&&email===env.PROPRIETOR_EMAIL?.trim().toLowerCase()){
  const now=new Date().toISOString();await db.batch([
   db.prepare('INSERT OR IGNORE INTO members (id,user_id,email,role,enabled,created_at) VALUES (?,?,?,?,1,?)').bind('proprietor',userId,email,'Proprietor',now),
   db.prepare('INSERT OR IGNORE INTO workspace (id,revision,body) VALUES (?,0,?)').bind('main',JSON.stringify(initialState())),
   ...(env.STAFF_EMAIL?[db.prepare('INSERT OR IGNORE INTO members (id,user_id,email,role,enabled,created_at) VALUES (?,NULL,?,?,1,?)').bind('staff',env.STAFF_EMAIL.trim().toLowerCase(),'Uniform-room Staff',now)]:[])
  ]);member=await getRow(db,'SELECT * FROM members WHERE user_id = ?',userId);
 }
 if(!member){const candidate=await getRow(db,'SELECT * FROM members WHERE email = ? AND user_id IS NULL AND enabled = 1',email);if(candidate){await db.prepare('UPDATE members SET user_id = ? WHERE id = ? AND user_id IS NULL AND enabled = 1').bind(userId,candidate.id).run();member=await getRow(db,'SELECT * FROM members WHERE user_id = ?',userId);}}
 if(!member||member.enabled!==1||!['Proprietor','Uniform-room Staff'].includes(member.role))throw new Problem('This account does not have active access. Contact the school proprietor.',403);
 const expectedRole=email===env.PROPRIETOR_EMAIL?.trim().toLowerCase()?'Proprietor':email===env.STAFF_EMAIL?.trim().toLowerCase()?'Uniform-room Staff':null;
 if(identity&&(member.email!==email||member.role!==expectedRole))throw new Problem('This identity does not match its configured school role.',403);
 return {id:member.id,userId,email:member.email,role:member.role};
}
async function snapshot(db,a){const row=await upgradeCatalogue(db);if(!row)throw new Problem('The proprietor must initialise the workspace first.',409);const members=a.role==='Proprietor'?(await db.prepare('SELECT id,email,role,enabled,user_id FROM members ORDER BY role').all()).results.map(m=>({id:m.id,email:m.email,role:m.role,enabled:!!m.enabled,joined:!!m.user_id})):[];return {state:JSON.parse(row.body),revision:row.revision,actor:a,members};}
async function hash(v){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(v)));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');}
export async function api(request,env,options={}){try{
 const url=new URL(request.url);const a=await actor(request,env,options.identity),db=env.DB;await rateLimit(db,a.id,'request',360,60000);const visibleSnapshot=async()=>{const result=await snapshot(db,a);return options.simple?{...result,actor:{id:a.id,email:a.email,role:a.role},state:publicStockState(result.state,a)}:result;};
 if(request.method==='GET'&&url.pathname==='/api/state'){await rateLimit(db,a.id,'read',240,60000);return response(await visibleSnapshot());}
 const recoveryResponse=await recoveryRoute(request,db,a,()=>snapshot(db,a),env);if(recoveryResponse)return recoveryResponse;
 if(request.method!=='POST'||url.pathname!=='/api/action')throw new Problem('Route not found.',404);
 requireSameOrigin(request);const input=await readJson(request,100000);
 const {action,data={},revision,key}=input;if(typeof key!=='string'||!/^[a-zA-Z0-9-]{16,80}$/.test(key)||!Number.isSafeInteger(revision))throw new Problem('Invalid request identifier. Refresh and try again.');if(typeof action!=='string'||!data||typeof data!=='object'||Array.isArray(data))throw new Problem('Invalid action data.');if(options.simple&&!['stock.collect','stock.receive','stock.threshold','stock.item.create','staff.setEnabled','backup.restore'].includes(action))throw new Problem('This app records uniform collections and proprietor stock entries only.',403);await rateLimit(db,a.id,'write',120,60000);const digest=await hash({action,data});const prior=await getRow(db,'SELECT * FROM commands WHERE id = ?',key);
 if(prior){if(prior.actor_id!==a.id||prior.hash!==digest)throw new Problem('This request identifier was already used for another action.',409);return response({...await visibleSnapshot(),replayed:true});}
 const current=await snapshot(db,a);if(current.revision!==revision)throw new Problem('Records changed in another session. Refresh and review before saving again.',409);
 let result,memberUpdate=null;if(action.startsWith('stock.')){try{result=executeStock(current.state,action,data,a)}catch(e){throw new Problem(e.message,e.status||400)}}else if(action==='backup.restore')result=await prepareRestore(db,a,current,data,url.origin,env);else if(action==='staff.setEnabled'){if(a.role!=='Proprietor')throw new Problem('Proprietor access required.',403);if(typeof data.enabled!=='boolean')throw new Problem('Specify the staff account status.');result={state:current.state,movements:[],detail:data.enabled?'Staff account enabled':'Staff account disabled'};memberUpdate=data.enabled?1:0;result.state.events.unshift({type:result.detail,detail:'Uniform-room staff access',by:a.email,date:new Date().toISOString()});}else result=execute(current.state,action,data,a);
 const now=new Date().toISOString(),next=revision+1;
 const statements=[db.prepare('UPDATE workspace SET body = ?,revision = ?,last_command = ? WHERE id = ? AND revision = ? AND EXISTS (SELECT 1 FROM members WHERE id = ? AND enabled = 1) AND NOT EXISTS (SELECT 1 FROM commands WHERE id = ?)').bind(JSON.stringify(result.state),next,key,'main',revision,a.id,key)];
 const guard='SELECT 1 FROM workspace WHERE id = ? AND last_command = ?';
 if(result.recovery){const r=result.recovery;statements.push(...importHistoryStatements(db,r,guard,key));statements.push(db.prepare('INSERT INTO recovery_snapshots(id,kind,body,revision,created_at,actor_id) SELECT ?,?,?,?,?,? WHERE EXISTS ('+guard+')').bind(r.safetyId,'safety',JSON.stringify(r.safety),revision,r.now,a.id,'main',key));statements.push(db.prepare("UPDATE recovery_snapshots SET kind = 'restored-source' WHERE id = ? AND kind = 'review' AND EXISTS ("+guard+')').bind(r.reviewId,'main',key));}
 if(memberUpdate!==null)statements.push(db.prepare('UPDATE members SET enabled = ? WHERE id = ? AND EXISTS ('+guard+')').bind(memberUpdate,'staff','main',key));
 statements.push(db.prepare('INSERT INTO commands (id,actor_id,hash,revision,created_at) SELECT ?,?,?,?,? WHERE EXISTS ('+guard+')').bind(key,a.id,digest,next,now,'main',key));
 statements.push(db.prepare('INSERT INTO audit (id,actor_id,actor_email,action,details,revision,created_at) SELECT ?,?,?,?,?,?,? WHERE EXISTS ('+guard+')').bind(crypto.randomUUID(),a.id,a.email,action,result.detail,next,now,'main',key));
 for(const m of result.movements)if(m.qty)statements.push(db.prepare('INSERT INTO stock_ledger (id,command_id,item_id,quantity,reason,actor_id,created_at) SELECT ?,?,?,?,?,?,? WHERE EXISTS ('+guard+')').bind(crypto.randomUUID(),key,m.item,m.qty,m.reason,a.id,now,'main',key));
 let batch;try{batch=await db.batch(statements);}catch(e){const replay=await getRow(db,'SELECT * FROM commands WHERE id = ?',key);if(replay&&replay.actor_id===a.id&&replay.hash===digest)return response({...await visibleSnapshot(),replayed:true});throw e;}
 if(batch[0].meta.changes!==1)throw new Problem('Records changed while saving. Refresh and review before trying again.',409);
 return response(await visibleSnapshot());
 }catch(error){if(error instanceof Problem)return response({error:error.message},error.status);console.error('API failure',{name:error?.name||'Error'});return response({error:'The server could not complete this request. No success has been confirmed; refresh before retrying.'},503);}}
