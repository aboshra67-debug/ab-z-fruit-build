'use strict';
const crypto=require('node:crypto');
// Only registered, authenticated users who explicitly open the arena appear in discovery.
function create({wallets,byDevice,send,start,now=Date.now}){
 const active=new Map(),waiting=new Map(),invites=new Map();
 const pid=id=>crypto.createHash('sha256').update('zf-arena-v1:'+id).digest('hex').slice(0,32);
 const name=(w,ws)=>String(ws?.name||w?.identity?.name||'لاعب').replace(/[\u0000-\u001f<>]/g,'').slice(0,14);
 const eligible=ws=>!!(ws&&ws.readyState===1&&!ws.walletOnly&&ws.id&&wallets[ws.id]?.identity&&!wallets[ws.id].blocked&&wallets[ws.id].authHash===ws.authHash);
 const available=ws=>eligible(ws)&&!byDevice.has(ws.id);
 function clean(){const t=now();for(const [id,ws] of active)if(!eligible(ws)||ws.arenaUntil<t){active.delete(id);waiting.delete(id);}for(const [id,exp] of waiting)if(exp<t||!available(active.get(id)))waiting.delete(id);for(const [k,v] of invites)if(v.until<t||!available(active.get(v.from))||!available(active.get(v.to)))invites.delete(k);}
 function row(id,ws){const w=wallets[id];return {id:pid(id),name:name(w,ws),level:Math.max(1,Math.min(10000,Number(w.progress?.unlocked)||1)),busy:byDevice.has(id)};}
 function list(ws){clean();const w=wallets[ws.id],friends=Array.isArray(w.arenaFriends)?w.arenaFriends:[];send(ws,{t:'arena_list',players:[...active].filter(([id])=>id!==ws.id).slice(0,100).map(([id,s])=>({...row(id,s),friend:friends.some(f=>f.id===pid(id))})),friends:friends.slice(0,100),count:active.size,waiting:waiting.has(ws.id)});}
 const answer=(ws,ok,code)=>send(ws,{t:'arena_status',ok,code});
 function leave(ws){if(active.get(ws.id)===ws){active.delete(ws.id);waiting.delete(ws.id);for(const [k,v] of invites)if(v.from===ws.id||v.to===ws.id)invites.delete(k);}}
 function pair(a,b){if(!available(a)||!available(b)||a.id===b.id)return false;const ok=start(a,b);if(ok){waiting.delete(a.id);waiting.delete(b.id);for(const [k,v] of invites)if([a.id,b.id].includes(v.from)||[a.id,b.id].includes(v.to))invites.delete(k);}return ok;}
 function handle(ws,m){if(!String(m.t).startsWith('arena_'))return false;
 if(!eligible(ws)){answer(ws,false,'login_required');return true;}
 const w=wallets[ws.id];clean();
 if(m.t==='arena_open'){ws.arenaUntil=now()+45000;active.set(ws.id,ws);const alias=name(w,ws);if(w.arenaAlias!==alias)w.arenaAlias=alias;list(ws);return true;}
 if(m.t==='arena_close'){leave(ws);return true;}
 if(m.t==='arena_history'){send(ws,{t:'arena_history',matches:(w.arenaHistory||[]).slice(0,50),wins:w.arenaWins||0,played:w.arenaPlayed||0});return true;}
 if(m.t==='arena_rank'){const rows=Object.entries(wallets).filter(([,v])=>v.identity&&!v.blocked&&v.arenaAlias&&v.arenaPlayed>0).sort((a,b)=>(b[1].arenaWins||0)-(a[1].arenaWins||0)||(a[1].arenaPlayed||0)-(b[1].arenaPlayed||0)).slice(0,50).map(([id,v])=>({name:v.arenaAlias,wins:v.arenaWins||0,played:v.arenaPlayed||0}));send(ws,{t:'arena_rank',players:rows});return true;}
 if(active.get(ws.id)!==ws){answer(ws,false,'open_arena');return true;}
 if(m.t==='arena_cancel'){waiting.delete(ws.id);list(ws);return true;}
 if(m.t==='arena_random'){if(!available(ws)){answer(ws,false,'busy');return true;}const other=[...waiting.keys()].find(id=>id!==ws.id&&available(active.get(id)));if(other&&pair(active.get(other),ws))return true;waiting.set(ws.id,now()+30000);list(ws);return true;}
 if(m.t==='arena_invite'){if(!available(ws)){answer(ws,false,'busy');return true;}const target=[...active].find(([id])=>id!==ws.id&&pid(id)===m.target);if(!target||!available(target[1])){answer(ws,false,'not_available');return true;}if([...invites.values()].some(v=>v.from===ws.id||v.to===target[0])){answer(ws,false,'invite_pending');return true;}const token=crypto.randomBytes(16).toString('hex');invites.set(token,{from:ws.id,to:target[0],until:now()+30000});send(target[1],{t:'arena_invite',token,player:row(ws.id,ws)});answer(ws,true,'invite_sent');return true;}
 if(m.t==='arena_reply'){const v=invites.get(m.token);if(!v||v.to!==ws.id){answer(ws,false,'invite_expired');return true;}invites.delete(m.token);const a=active.get(v.from);if(m.accept===true){if(!pair(a,ws)){answer(ws,false,'not_available');if(a)answer(a,false,'not_available');}}else if(a)answer(a,false,'declined');return true;}
 if(m.t==='arena_friend'){const current=Array.isArray(w.arenaFriends)?w.arenaFriends:[];if(m.remove===true){w.arenaFriends=current.filter(f=>f.id!==m.target);list(ws);return true;}const target=[...active].find(([id])=>id!==ws.id&&pid(id)===m.target);if(!target){answer(ws,false,'not_available');return true;}if(!current.some(f=>f.id===m.target)&&current.length<100)w.arenaFriends=[...current,{id:m.target,name:row(...target).name}];list(ws);return true;}
 answer(ws,false,'unknown');return true;}
 function record(ranked){if(ranked.length<2)return;for(const [i,p] of ranked.entries()){const w=wallets[p.id];if(!w?.identity||w.blocked)continue;w.arenaPlayed=(w.arenaPlayed||0)+1;w.arenaWins=(w.arenaWins||0)+(i===0?1:0);const opponents=ranked.filter(q=>q.id!==p.id).map(q=>({id:pid(q.id),name:String(q.name||'لاعب').slice(0,14)}));w.arenaHistory=[{at:now(),place:i+1,opponents},...(w.arenaHistory||[])].slice(0,50);}}
 return {handle,leave,record,pid};
}
module.exports={create};
