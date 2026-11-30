'use strict';
// Backup-only bridge: no legacy writes and no changes to game wallet tables.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const NAMES=['wallets.json','ledger.jsonl','owner195.json'],MAX=64*1024*1024;
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function collect(dir){
 const root=fs.realpathSync(dir);let size=0;
 const read=n=>{const p=path.join(root,n);let st;try{st=fs.lstatSync(p);}catch(e){if(e.code==='ENOENT')return null;throw e;}if(!st.isFile()||st.size>MAX)throw Error('invalid_backup_file');const b=fs.readFileSync(p);if(b.length>MAX)throw Error('backup_too_large');return b;};
 const files=NAMES.map(name=>{const bytes=read(name);size+=bytes?.length||0;if(size>MAX)throw Error('backup_too_large');return {name,bytes,sha256:bytes===null?null:sha(bytes)};});
 if(files[0].bytes===null)throw Error('wallets_missing');
 const wallets=JSON.parse(files[0].bytes.toString('utf8'));if(!wallets||typeof wallets!=='object'||Array.isArray(wallets))throw Error('wallets_invalid');
 let total=0n;for(const [id,row] of Object.entries(wallets)){if(!/^[A-Za-z0-9_-]{16,64}$/.test(id)||!Number.isSafeInteger(row?.coins)||row.coins<0)throw Error('wallet_invalid');total+=BigInt(row.coins);}
 for(const f of files){const after=read(f.name);if((f.bytes===null)!==(after===null)||(after!==null&&!after.equals(f.bytes)))throw Error('source_changed');}
 return {files,manifest:{format:'zfruit-backup196-pg-v1',wallets:Object.keys(wallets).length,totalCoins:total.toString(),files:files.map(f=>({name:f.name,sha256:f.sha256,size:f.bytes?.length??null}))}};
}
async function persist(client,snapshot){
 const id=crypto.randomUUID();await client.query('BEGIN');try{
 await client.query("SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='15s';");
 const db=await client.query('SELECT current_database() AS name');if(!db.rows[0]?.name||/preview/i.test(db.rows[0].name))throw Error('wrong_backup_database');
 await client.query('CREATE SCHEMA IF NOT EXISTS zfruit_backup196');
 await client.query('CREATE TABLE IF NOT EXISTS zfruit_backup196.snapshots (id uuid PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(), manifest jsonb NOT NULL)');
 await client.query('CREATE TABLE IF NOT EXISTS zfruit_backup196.files (snapshot_id uuid NOT NULL REFERENCES zfruit_backup196.snapshots(id), name text NOT NULL, payload bytea NOT NULL, sha256 text NOT NULL, PRIMARY KEY(snapshot_id,name))');
 await client.query('INSERT INTO zfruit_backup196.snapshots(id,manifest) VALUES ($1,$2::jsonb)',[id,JSON.stringify(snapshot.manifest)]);
 const expected=snapshot.files.filter(f=>f.bytes!==null);
 for(const f of expected)await client.query('INSERT INTO zfruit_backup196.files(snapshot_id,name,payload,sha256) VALUES($1,$2,$3,$4)',[id,f.name,f.bytes,f.sha256]);
 const result=await client.query('SELECT name,payload,sha256 FROM zfruit_backup196.files WHERE snapshot_id=$1',[id]);
 if(result.rows.length!==expected.length)throw Error('backup_count_mismatch');
 for(const f of expected){const row=result.rows.find(r=>r.name===f.name);if(!row||!Buffer.isBuffer(row.payload)||!row.payload.equals(f.bytes)||sha(row.payload)!==f.sha256||row.sha256!==f.sha256)throw Error('backup_content_mismatch');}
 await client.query('COMMIT');return {id,files:expected.length,wallets:snapshot.manifest.wallets};
 }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}
}
async function main(){
 if(process.env.ZF_BACKUP196_ENABLED!=='1'||process.env.RAILWAY_SERVICE_NAME!=='challenge-server'||process.env.RAILWAY_VOLUME_MOUNT_PATH!=='/data'||process.env.DATA_DIR!=='/data')throw Error('backup_source_not_confirmed');
 if(!process.env.ZF_BACKUP_DATABASE_URL)throw Error('backup_db_not_configured');
 const snapshot=collect('/data'),{Client}=require('pg');const client=new Client({connectionString:process.env.ZF_BACKUP_DATABASE_URL,connectionTimeoutMillis:5000,query_timeout:20000});
 await client.connect();try{const result=await persist(client,snapshot);console.log('ZF_BACKUP196_VERIFIED files='+result.files+' wallets='+result.wallets);}finally{await client.end();}
}
if(require.main===module)main().catch(e=>{const reason=/^[a-z0-9_]{1,64}$/.test(e.message||'')?e.message:'backup_error';console.error('ZF_BACKUP196_FAILED '+reason);process.exitCode=1;});
module.exports={collect,persist};
