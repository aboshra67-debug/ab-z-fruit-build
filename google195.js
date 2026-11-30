'use strict';
const crypto=require('crypto');
let cache=null, expires=0;
const decode=s=>JSON.parse(Buffer.from(s,'base64url').toString('utf8'));
async function verify(token,clientId=process.env.ZF_GOOGLE_CLIENT_ID){
 if(!clientId||!clientId.endsWith('.apps.googleusercontent.com'))throw Error('google_not_configured');
 if(typeof token!=='string'||token.length>3500)throw Error('invalid_token');
 const parts=token.split('.');if(parts.length!==3)throw Error('invalid_token');
 const h=decode(parts[0]),p=decode(parts[1]),now=Math.floor(Date.now()/1000);
 if(h.alg!=='RS256'||typeof h.kid!=='string'||!['https://accounts.google.com','accounts.google.com'].includes(p.iss)||p.aud!==clientId||(p.azp&&p.azp!==clientId&&p.azp!==process.env.ZF_GOOGLE_ANDROID_CLIENT_ID)||!Number.isSafeInteger(p.exp)||p.exp<=now||!Number.isSafeInteger(p.iat)||p.iat>now+60||typeof p.sub!=='string'||!/^\d{1,64}$/.test(p.sub))throw Error('invalid_claims');
 if(!cache||Date.now()>=expires||!cache.some(k=>k.kid===h.kid)){
  const r=await fetch('https://www.googleapis.com/oauth2/v3/certs',{signal:AbortSignal.timeout(7000)});if(!r.ok)throw Error('google_unavailable');const j=await r.json();cache=j.keys;expires=Date.now()+Math.min(3600,Number(/max-age=(\d+)/.exec(r.headers.get('cache-control')||'')?.[1]||300))*1000;
 }
 const k=cache.find(k=>k.kid===h.kid&&k.kty==='RSA');if(!k||!crypto.verify('RSA-SHA256',Buffer.from(parts[0]+'.'+parts[1]),crypto.createPublicKey({key:k,format:'jwk'}),Buffer.from(parts[2],'base64url')))throw Error('invalid_signature');
 return {sub:p.sub,name:typeof p.name==='string'?p.name.slice(0,80):'Google'};
}
const sessionHash=t=>crypto.createHash('sha256').update(t).digest('hex');
const match=(w,t)=>typeof t==='string'&&/^[a-f0-9]{64}$/.test(t)&&typeof w.authHash==='string'&&w.authHash.length===64&&crypto.timingSafeEqual(Buffer.from(w.authHash),Buffer.from(sessionHash(t)));
function bind(wallets,id,identity){
 const w=wallets[id]; if(!w)throw Error('sync_first');if(w.blocked)throw Error('blocked');
 if(w.identity&&w.identity.sub!==identity.sub)throw Error('device_already_linked');
 if(Object.entries(wallets).some(([k,v])=>k!==id&&v.identity?.sub===identity.sub))throw Error('account_on_other_device');
 const session=crypto.randomBytes(32).toString('hex');w.identity=identity;w.authHash=sessionHash(session);w.lastSeen=Date.now();return session;
}
// Explicit recovery only: reuse the canonical wallet ID, never move or merge balances.
function recover(wallets,identity){
 const matches=Object.entries(wallets).filter(([,w])=>w.identity?.sub===identity.sub);
 if(matches.length!==1)throw Error(matches.length?'ambiguous_account':'account_not_found');
 const [walletId,w]=matches[0];
 if(w.blocked)throw Error('blocked');
 if(!w.migrated)throw Error('sync_first');
 if(!Number.isSafeInteger(w.coins)||w.coins<0)throw Error('invalid_wallet');
 const session=crypto.randomBytes(32).toString('hex');
 const snapshot=JSON.parse(JSON.stringify({coins:w.coins,inv:w.inv||{},intro:w.intro||{},progress:w.progress||{unlocked:1,stars:{}}}));
 w.authHash=sessionHash(session);w.lastSeen=Date.now();
 return {walletId,session,snapshot};
}
// Explicit Google registration: never claim or transfer an unverified legacy guest wallet.
function createAccount(wallets,localId,identity,startCoins){
 if(wallets[localId]?.identity&&wallets[localId].identity.sub!==identity.sub)throw Error('device_already_linked');
 if(Object.values(wallets).some(w=>w.identity?.sub===identity.sub))throw Error('account_on_other_device');
 if(!Number.isSafeInteger(startCoins)||startCoins<0)throw Error('invalid_start_coins');
 let walletId;do{walletId=crypto.randomBytes(24).toString('hex');}while(Object.hasOwn(wallets,walletId));
 const now=Date.now(),session=crypto.randomBytes(32).toString('hex');
 const snapshot={coins:startCoins,inv:{},intro:{},progress:{unlocked:1,stars:{}}};
 wallets[walletId]={...JSON.parse(JSON.stringify(snapshot)),created:now,lastSeen:now,migrated:now,identity,authHash:sessionHash(session),tx:[],log:[]};
 return {walletId,session,snapshot};
}
module.exports={verify,bind,match,recover,createAccount};
