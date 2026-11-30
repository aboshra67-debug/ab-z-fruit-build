'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {collect,persist}=require('./backup-to-pg196');
const marker='/data/POSTGRES_AUTHORITY';
function decode(snapshot){
 const files=Object.fromEntries(snapshot.files.map(f=>[f.name,f.bytes]));
 const wallets=JSON.parse(files['wallets.json'].toString('utf8'));
 if(!Object.keys(wallets).length)throw Error('empty_wallets_refused');
 const owner=files['owner195.json']?JSON.parse(files['owner195.json'].toString('utf8')):{config:{},audit:[],interest:{}};
 const obj=x=>x&&typeof x==='object'&&!Array.isArray(x);
 if(!obj(owner)||!obj(owner.config)||!Array.isArray(owner.audit)||!obj(owner.interest))throw Error('owner_invalid');
 const ledger=files['ledger.jsonl']?files['ledger.jsonl'].toString('utf8').split(/\r?\n/).filter(l=>l.trim()).map(l=>JSON.parse(l)):[];
 if(ledger.some(l=>!obj(l)))throw Error('ledger_invalid');
 return {wallets,owner,ledger};
}
async function importSnapshot(client,snapshot,backupId){
 const {wallets,owner,ledger}=decode(snapshot);
 const manifest={preview:false,format:'vc196-production-v1',wallet_count:snapshot.manifest.wallets,total_coins:snapshot.manifest.totalCoins,ledger_count:ledger.length,sha256:Object.fromEntries(snapshot.manifest.files.map(f=>[f.name,f.sha256])),backupId};
 await client.query('BEGIN');try{
 await client.query("SET LOCAL statement_timeout='30s'; SET LOCAL lock_timeout='5s';");
 const lock=await client.query('SELECT pg_try_advisory_xact_lock(195003) AS locked');if(!lock.rows[0]?.locked)throw Error('runtime_active');
 await client.query('CREATE SCHEMA IF NOT EXISTS zfruit_vc195');
 await client.query("CREATE TABLE IF NOT EXISTS zfruit_vc195.wallets (id text PRIMARY KEY, payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'), coins bigint GENERATED ALWAYS AS ((payload->>'coins')::bigint) STORED CHECK(coins>=0))");
 await client.query('CREATE TABLE IF NOT EXISTS zfruit_vc195.owner_state (singleton boolean PRIMARY KEY CHECK(singleton), payload jsonb NOT NULL)');
 await client.query('CREATE TABLE IF NOT EXISTS zfruit_vc195.legacy_ledger (seq bigint PRIMARY KEY, payload jsonb NOT NULL)');
 await client.query('CREATE TABLE IF NOT EXISTS zfruit_vc195.import_manifest (singleton boolean PRIMARY KEY CHECK(singleton), payload jsonb NOT NULL)');
 await client.query('LOCK TABLE zfruit_vc195.wallets,zfruit_vc195.owner_state,zfruit_vc195.legacy_ledger,zfruit_vc195.import_manifest IN ACCESS EXCLUSIVE MODE');
 const existing=await client.query('SELECT (SELECT count(*) FROM zfruit_vc195.wallets)::text AS wallets,(SELECT count(*) FROM zfruit_vc195.owner_state)::text AS owner,(SELECT count(*) FROM zfruit_vc195.legacy_ledger)::text AS ledger,(SELECT count(*) FROM zfruit_vc195.import_manifest)::text AS manifest');
 if(!existing.rows[0]||Object.values(existing.rows[0]).some(n=>n!=='0'))throw Error('target_not_empty');
 for(const [id,w] of Object.entries(wallets))await client.query('INSERT INTO zfruit_vc195.wallets(id,payload) VALUES($1,$2::jsonb)',[id,JSON.stringify(w)]);
 await client.query('INSERT INTO zfruit_vc195.owner_state VALUES(true,$1::jsonb)',[JSON.stringify(owner)]);
 for(let i=0;i<ledger.length;i++)await client.query('INSERT INTO zfruit_vc195.legacy_ledger VALUES($1,$2::jsonb)',[i+1,JSON.stringify(ledger[i])]);
 const actual=await client.query('SELECT id,payload FROM zfruit_vc195.wallets');if(actual.rowCount!==manifest.wallet_count)throw Error('wallet_count_mismatch');
 for(const row of actual.rows){if(!Object.hasOwn(wallets,row.id))throw Error('wallet_id_mismatch');assert.deepStrictEqual(row.payload,wallets[row.id]);}
 const sum=await client.query('SELECT coalesce(sum(coins),0)::text AS total FROM zfruit_vc195.wallets');if(sum.rows[0]?.total!==manifest.total_coins)throw Error('balance_mismatch');
 const savedOwner=await client.query('SELECT payload FROM zfruit_vc195.owner_state WHERE singleton');if(savedOwner.rowCount!==1)throw Error('owner_count_mismatch');assert.deepStrictEqual(savedOwner.rows[0].payload,owner);
 const savedLedger=await client.query('SELECT payload FROM zfruit_vc195.legacy_ledger ORDER BY seq');assert.deepStrictEqual(savedLedger.rows.map(r=>r.payload),ledger);
 await client.query('INSERT INTO zfruit_vc195.import_manifest VALUES(true,$1::jsonb)',[JSON.stringify(manifest)]);
 await client.query('COMMIT');return manifest;
 }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}
}
async function main(){
 const env=process.env;if(env.ZF_PREVIEW_ONLY!=='0'||env.ZF_WALLET_MODE!=='postgres'||env.ZF_MIGRATE196!=='1'||env.RAILWAY_SERVICE_NAME!=='challenge-server'||env.RAILWAY_VOLUME_MOUNT_PATH!=='/data'||env.DATA_DIR!=='/data'||!env.DATABASE_URL)throw Error('production_source_not_confirmed');
 if(fs.existsSync(marker)){console.log('VC196_CUTOVER_ALREADY_MARKED');return;}
 const {Client}=require('pg');const client=new Client({connectionString:env.DATABASE_URL,connectionTimeoutMillis:5000,query_timeout:35000});await client.connect();
 try{
 const db=await client.query('SELECT current_database() AS name');if(!db.rows[0]?.name||/preview/i.test(db.rows[0].name))throw Error('wrong_production_database');
 const prior=await client.query('SELECT count(*)::text AS n FROM zfruit_backup196.snapshots');if(!prior.rows[0]?.n||BigInt(prior.rows[0].n)<1n)throw Error('prior_backup_required');
 const snapshot=collect('/data');decode(snapshot);const b=await persist(client,snapshot);const m=await importSnapshot(client,snapshot,b.id);
 const fd=fs.openSync(marker,'wx',0o600);try{fs.writeFileSync(fd,'PostgreSQL is the wallet authority\n');fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
 const d=fs.openSync('/data','r');try{fs.fsyncSync(d);}finally{fs.closeSync(d);}
 console.log('VC196_CUTOVER_VERIFIED wallets='+m.wallet_count+' coins='+m.total_coins+' ledger='+m.ledger_count);
 }finally{await client.end();}
}
if(require.main===module)main().catch(e=>{console.error('VC196_CUTOVER_FAILED '+(/^[a-z0-9_]{1,64}$/.test(e.message||'')?e.message:'import_error'));process.exitCode=1;});
module.exports={decode,importSnapshot};
