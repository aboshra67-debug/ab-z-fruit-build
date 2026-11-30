'use strict';
const crypto=require('node:crypto');
const {promisify}=require('node:util');
const scrypt=promisify(crypto.scrypt);
const PS='https://ab-ps-prod-production.up.railway.app';
const COOKIE='__Host-zfowner';
function create({fetcher=fetch,now=Date.now,origin='https://zfruit-owner-preview-production.up.railway.app'}={}){
 const sessions=new Map(),tries=new Map(),ttl=15*60*1000;
 let global={n:0,end:0};
 const localUser=process.env.ZF_ADMIN_USERNAME, verifier=process.env.ZF_ADMIN_VERIFIER;
 const localMode=process.env.ZF_ADMIN_MODE==='independent';
 if(localMode&&(!/^[a-z0-9_-]{3,40}$/.test(localUser||'')||!/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(verifier||'')))throw Error('independent_owner_not_configured');
 async function localCheck(user,password){
  const [salt,expected]=verifier.split(':');
  const actual=await scrypt(password,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024});
  return crypto.timingSafeEqual(actual,Buffer.from(expected,'hex'))&&user===localUser;
 }
 function respond(res,status,data,extra={}){res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff',...extra});res.end(JSON.stringify(data));}
 const cookie=(id,max)=>COOKIE+'='+id+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+max;
 function session(req){const m=String(req.headers.cookie||'').match(/(?:^|;\s*)__Host-zfowner=([a-f0-9]{64})(?:;|$)/);if(!m)return null;const s=sessions.get(m[1]);if(!s||s.end<=now()){sessions.delete(m[1]);return null;}return {id:m[1],s};}
 function originOK(req){return req.headers.origin===origin&&req.headers['sec-fetch-site']!=='cross-site';}
 async function body(req){if(!String(req.headers['content-type']||'').startsWith('application/json'))throw Error('content_type');let n=0;const chunks=[];for await(const c of req){n+=c.length;if(n>2048)throw Error('body_size');chunks.push(c);}return JSON.parse(Buffer.concat(chunks).toString('utf8'));}
 function allowed(user){const t=now();if(global.end<=t)global={n:0,end:t+600000};for(const [k,v] of tries)if(v.end<=t)tries.delete(k);const a=tries.get(user)||{n:0,end:t+600000};if(a.n>=5||global.n>=30)return false;a.n++;global.n++;tries.set(user,a);return true;}
 async function handle(req,res,next){
  const p=new URL(req.url,'http://local').pathname;
  if(p==='/owner195/login'){
   if(req.method!=='POST'||!originOK(req))return respond(res,403,{error:'forbidden'});
   let b;try{b=await body(req);}catch{return respond(res,400,{error:'invalid_request'});}
   const username=typeof b?.username==='string'?b.username.trim().toLowerCase():'',password=b?.password;
   if(!username||username.length>100||typeof password!=='string'||!password||password.length>100)return respond(res,400,{error:'invalid_credentials'});
   if(!allowed(username))return respond(res,429,{error:'too_many_attempts'});
   try{
    if(localMode){
      if(!await localCheck(username,password))return respond(res,401,{error:'login_failed'});
      const old=session(req);if(old)sessions.delete(old.id);
      for(const [k,v] of sessions)if(v.end<=now())sessions.delete(k);if(sessions.size>=100)return respond(res,503,{error:'session_limit'});
      const id=crypto.randomBytes(32).toString('hex');sessions.set(id,{end:now()+ttl,local:true});
      return respond(res,200,{ok:true},{'set-cookie':cookie(id,900)});
    }
    const r=await fetcher(PS+'/api/admin/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username,password}),redirect:'error',signal:AbortSignal.timeout(8000)});
    if(!r.ok)return respond(res,r.status===429?429:r.status>=500?503:401,{error:r.status>=500?'owner_service_unavailable':'login_failed'});
    const j=await r.json();if(typeof j.token!=='string'||!j.token||j.token.length>4096)return respond(res,503,{error:'owner_service_unavailable'});
    const old=session(req);if(old)sessions.delete(old.id);
    for(const [k,v] of sessions)if(v.end<=now())sessions.delete(k);if(sessions.size>=100)return respond(res,503,{error:'session_limit'});
    const id=crypto.randomBytes(32).toString('hex');sessions.set(id,{end:now()+ttl,token:j.token});return respond(res,200,{ok:true},{'set-cookie':cookie(id,900)});
   }catch{return respond(res,503,{error:'owner_service_unavailable'});}
  }
  if(p==='/owner195/logout'){
   if(req.method!=='POST'||!originOK(req))return respond(res,403,{error:'forbidden'});
   const s=session(req);if(s)sessions.delete(s.id);return respond(res,200,{ok:true},{'set-cookie':cookie('',0)});
  }
  if(p==='/owner195/api'||p.startsWith('/owner195/api/')){
   if(req.method!=='GET'&&(!originOK(req)||req.method!=='POST'))return respond(res,403,{error:'forbidden'});
   const s=session(req);if(!s)return respond(res,401,{error:'login_required'});
   if(localMode){
     if(!s.s.local)return respond(res,401,{error:'login_required'});
     req.headers.authorization='Bearer '+process.env.ZF_OWNER_TOKEN;
     return next();
   }
   // Recheck the existing owner's JWT with the original server, including revocation.
   try{const r=await fetcher(PS+'/api/admin/dashboard',{headers:{authorization:'Bearer '+s.s.token},redirect:'error',signal:AbortSignal.timeout(8000)});if(!r.ok){if(r.status===401||r.status===403){sessions.delete(s.id);return respond(res,401,{error:'login_required'},{'set-cookie':cookie('',0)});}return respond(res,503,{error:'owner_service_unavailable'});}}
   catch{return respond(res,503,{error:'owner_service_unavailable'});}
   req.headers.authorization='Bearer '+process.env.ZF_OWNER_TOKEN;
   return next();
  }
  return next();
 }
 return {handle};
}
module.exports={create};
