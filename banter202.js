'use strict';
// Ephemeral, server-authenticated canned reactions. No free text, no wallet mutations.
const keys=['ready','catch','close','lead','again','gg'];
function create({send,now=Date.now}){
 const state=new WeakMap();
 function handle(ws,m,room){if(m.t!=='banter202')return false;if(ws.walletOnly||!room||!['lobby','playing'].includes(room.state)||!keys.includes(m.key))return true;
 const p=room.players.get(ws.id);if(!p||p.ws!==ws||ws.readyState!==1||(room.state==='playing'&&p.state!=='playing'))return true;
 let s=state.get(room);if(!s){s=new Map();state.set(room,s);}const t=now(),old=s.get(ws.id)||{last:-Infinity,count:0};if(t-old.last<18000||old.count>=8)return true;s.set(ws.id,{last:t,count:old.count+1});
 for(const q of room.players.values())if(q.id!==p.id&&q.ws?.readyState===1)send(q.ws,{t:'banter202',key:m.key,from:p.pub, name:p.name,room:room.code});return true;
 }
 return {handle};
}
module.exports={create,keys};
