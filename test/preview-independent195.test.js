'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),crypto=require('node:crypto'),{create}=require('../preview-login195');
(async()=>{
let t=1700000000000,requests=0;
const p='fixture-only-strong-password',salt=crypto.randomBytes(16).toString('hex');
Object.assign(process.env,{ZF_ADMIN_MODE:'independent',ZF_ADMIN_USERNAME:'zfruitadmin',ZF_ADMIN_VERIFIER:salt+':'+crypto.scryptSync(p,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024}).toString('hex'),ZF_OWNER_TOKEN:'fixture-internal'});
const auth=create({now:()=>t,fetcher:async()=>{requests++;throw Error('AB PS must never be called');}});
const server=http.createServer((req,res)=>auth.handle(req,res,()=>{res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({authorized:req.headers.authorization==='Bearer fixture-internal'}));}).catch(()=>{res.writeHead(500);res.end();}));
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='https://zfruit-owner-preview-production.up.railway.app',base='http://127.0.0.1:'+server.address().port;
const call=(p,o={})=>fetch(base+'/owner195/'+p,o);
const post=(p,b,c='',org=origin)=>call(p,{method:'POST',headers:{origin:org,'content-type':'application/json',cookie:c},body:JSON.stringify(b)});
try{
assert.equal((await call('api',{headers:{authorization:'Bearer fixture-internal'}})).status,401);
assert.equal((await post('login',{username:'zfruitadmin',password:p},'','https://evil.example')).status,403);
assert.equal((await post('login',{username:'other',password:p})).status,401);
assert.equal((await post('login',{username:'zfruitadmin',password:'wrong'})).status,401);
const l=await post('login',{username:'zfruitadmin',password:p});assert.equal(l.status,200);const raw=l.headers.get('set-cookie');assert.match(raw,/Secure; HttpOnly; SameSite=Strict; Max-Age=900/);assert.deepEqual(await l.json(),{ok:true});const c=raw.split(';')[0];
assert.deepEqual(await (await call('api',{headers:{cookie:c}})).json(),{authorized:true});
assert.equal((await post('api/config',{},c,'https://evil.example')).status,403);
assert.equal((await post('api/config',{},c)).status,200);
assert.equal((await post('logout',{},c)).status,200);
assert.equal((await call('api',{headers:{cookie:c}})).status,401);
const l2=await post('login',{username:'zfruitadmin',password:p});const c2=l2.headers.get('set-cookie').split(';')[0];t+=901000;assert.equal((await call('api',{headers:{cookie:c2}})).status,401);
for(let i=0;i<5;i++)assert.equal((await post('login',{username:'bad',password:'wrong'})).status,401);assert.equal((await post('login',{username:'bad',password:'wrong'})).status,429);
assert.equal(requests,0);
console.log('PASS independent owner authentication, no AB PS calls, session and rate limit');
}finally{await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
