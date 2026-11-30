'use strict';
// Owner-only preview. Never initializes, reads or writes the production wallet database.
const {Client}=require('pg');
const PREVIEW_DB='zfruit_vc195_preview';
async function main(){
 if(process.env.ZF_PREVIEW_ONLY!=='1'||process.env.ZF_WALLET_MODE!=='postgres'||!process.env.DATABASE_URL)throw Error('preview environment required');
 if(!/^[a-f0-9]{64}$/.test(process.env.ZF_OWNER_TOKEN||''))throw Error('owner preview credential required');
 const url=new URL(process.env.DATABASE_URL);if(decodeURIComponent(url.pathname.slice(1))===PREVIEW_DB)throw Error('expected base connection');
 const base=new Client({connectionString:url.toString(),connectionTimeoutMillis:10000});
 await base.connect();try{await base.query('SELECT pg_advisory_lock(195004)');const row=await base.query('SELECT 1 FROM pg_database WHERE datname=$1',[PREVIEW_DB]);if(!row.rowCount)await base.query('CREATE DATABASE zfruit_vc195_preview');}finally{await base.end();}
 url.pathname='/'+PREVIEW_DB;process.env.DATABASE_URL=url.toString();
 const db=new Client({connectionString:url.toString(),connectionTimeoutMillis:10000});await db.connect();
 try{await db.query('BEGIN');await db.query('SELECT pg_advisory_xact_lock(195004)');const name=await db.query('SELECT current_database() AS name');if(name.rows[0].name!==PREVIEW_DB)throw Error('wrong preview database');
 const schema=await db.query("SELECT 1 FROM pg_namespace WHERE nspname='zfruit_vc195'");
 if(!schema.rowCount){await db.query(`CREATE SCHEMA zfruit_vc195; CREATE TABLE zfruit_vc195.wallets(id text PRIMARY KEY,payload jsonb NOT NULL,coins bigint GENERATED ALWAYS AS ((payload->>'coins')::bigint) STORED CHECK(coins>=0)); CREATE TABLE zfruit_vc195.owner_state(singleton boolean PRIMARY KEY CHECK(singleton),payload jsonb NOT NULL); CREATE TABLE zfruit_vc195.import_manifest(singleton boolean PRIMARY KEY CHECK(singleton),payload jsonb NOT NULL); INSERT INTO zfruit_vc195.owner_state VALUES(true,'{"config":{},"audit":[],"interest":{}}'); INSERT INTO zfruit_vc195.import_manifest VALUES(true,'{"preview":true,"wallets":0}');`);}
 const manifest=await db.query('SELECT payload FROM zfruit_vc195.import_manifest WHERE singleton');if(manifest.rowCount!==1||manifest.rows[0].payload.preview!==true)throw Error('not a preview import');
 await db.query('COMMIT');}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{await db.end();}
 process.env.ZF_POSTGRES_MARK_VOLUME='0';process.env.ZF_REQUIRE_GUEST_PROOF='1';process.env.ADS_DEV_UNVERIFIED='0';
 const S=require('./server');let ready=false,stopping=false;
 // Railway may start the replacement before the old deployment drains. Only transport readiness passes until this instance owns the database lock.
 // No player ingress and no production callbacks in this owner-only preview.
 S.server.removeAllListeners('upgrade');S.server.on('upgrade',(_req,socket)=>socket.destroy());
 const auth=require('./preview-login195').create();
 const handlers=S.server.listeners('request');S.server.removeAllListeners('request');S.server.on('request',(req,res)=>{auth.handle(req,res,()=>{
  const p=new URL(req.url,'http://localhost').pathname;
  if(p==='/deployment-ready'){res.writeHead(200,{'content-type':'application/json'});return res.end(JSON.stringify({transport:true,ready}));}
  if(!ready){res.writeHead(503,{'content-type':'application/json','retry-after':'3','cache-control':'no-store'});return res.end(JSON.stringify({ok:false,error:'preview_initializing'}));}
  if(p==='/'&&req.method==='GET'){res.writeHead(302,{location:'/owner195'});return res.end();}
  if(p==='/health'||p==='/owner195'||p==='/owner195.js'||p==='/owner195/api'||p==='/owner195/api/config'||p==='/owner195/api/player'){for(const fn of handlers)fn.call(S.server,req,res);return;}
  res.writeHead(404);res.end();
 }).catch(()=>{if(!res.headersSent)res.writeHead(503);res.end();});});
 await new Promise((resolve,reject)=>{S.server.once('error',reject);S.server.listen(S.CFG.port,resolve);});
 const bye=()=>{stopping=true;S.server.close();S.pg.close().then(()=>process.exit(0),()=>process.exit(1));};process.on('SIGTERM',bye);process.on('SIGINT',bye);
 const deadline=Date.now()+120000;while(!stopping){try{await S.initStorage();ready=true;break;}catch(e){if(e.message!=='another_runtime_active'||Date.now()>deadline)throw e;await new Promise(r=>setTimeout(r,1500));}}
 if(ready)console.log('VC195 P5 owner preview online (isolated PostgreSQL; player ingress disabled)');
}
main().catch(e=>{console.error('Preview initialization failed:',e.code||e.message);process.exit(1);});
