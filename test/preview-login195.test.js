'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),{create}=require('../preview-login195');
(async()=>{
let t=1700000000000,revoked=false,requests=0;
process.env.ZF_OWNER_TOKEN='internal_test_only';
const auth=create({now:()=>t,fetcher:async (url,opt)=>{
 requests++;assert.ok(url.startsWith('https://ab-ps-prod-production.up.railway.app/'));
 if(url.endsWith('/login')){const b=JSON.parse(opt.body);return b.username==='owner'&&b.password==='correct-fixture'?{ok:true,json:async()=>({token:'upstream-fixture'})}:{ok:false,status:401};}
 assert.equal(opt.headers.authorization,'Bearer upstream-fixture');return {ok:!revoked,status:revoked?401:200};
}});
const server=http.createServer((req,res)=>auth.handle(req,res,()=>{res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({relay:req.headers.authorization}));}).catch(()=>{res.writeHead(500);res.end();}));
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='https://zfruit-owner-preview-production.up.railway.app',base='http://127.0.0.1:'+server.address().port;
const call=(p,o={})=>fetch(base+'/owner195/'+p,o);
const post=(p,b,c='',org=origin)=>call(p,{method:'POST',headers:{origin:org,'content-type':'application/json',cookie:c},body:JSON.stringify(b)});
try{
 assert.equal((await call('api',{headers:{authorization:'Bearer internal_test_only'}})).status,401);
 assert.equal((await post('login',{username:'owner',password:'correct-fixture'},'','https://evil.example')).status,403);
 assert.equal(requests,0);
 assert.equal((await post('login',{username:'owner',password:'wrong'})).status,401);
 const login=await post('login',{username:'owner',password:'correct-fixture'});assert.equal(login.status,200);const raw=login.headers.get('set-cookie');assert.match(raw,/Secure; HttpOnly; SameSite=Strict; Max-Age=900/);assert.deepEqual(await login.json(),{ok:true});const c=raw.split(';')[0];
 const ok=await call('api',{headers:{cookie:c}});assert.equal(ok.status,200);assert.equal((await ok.json()).relay,'Bearer internal_test_only');
 assert.equal((await post('api/config',{},c,'https://evil.example')).status,403);
 assert.equal((await post('api/config',{},c)).status,200);
 revoked=true;assert.equal((await call('api',{headers:{cookie:c}})).status,401);revoked=false;
 const l2=await post('login',{username:'owner',password:'correct-fixture'}),c2=l2.headers.get('set-cookie').split(';')[0];t+=901000;assert.equal((await call('api',{headers:{cookie:c2}})).status,401);
 const l3=await post('login',{username:'owner',password:'correct-fixture'}),c3=l3.headers.get('set-cookie').split(';')[0];assert.equal((await post('logout',{},c3)).status,200);assert.equal((await call('api',{headers:{cookie:c3}})).status,401);
 for(let i=0;i<5;i++)assert.equal((await post('login',{username:'bad',password:'wrong'})).status,401);assert.equal((await post('login',{username:'bad',password:'wrong'})).status,429);
 console.log('PASS owner authentication: bearer bypass, cross-origin rejection, invalid login, secure session, upstream recheck, expiration, logout, rate limiting');
}finally{await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
