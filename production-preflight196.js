'use strict';
// Read-only release gate; never creates schemas, imports wallets or starts a server.
const {Client}=require('pg');
async function check(){
 if(process.env.ZF_PREVIEW_ONLY!=='0')throw Error('explicit_production_mode_required');
 if(process.env.ZF_WALLET_MODE!=='postgres'||!process.env.DATABASE_URL)throw Error('postgres_required');
 const url=new URL(process.env.DATABASE_URL);
 if(!['postgres:','postgresql:'].includes(url.protocol)||!url.pathname.slice(1)||/preview/i.test(decodeURIComponent(url.pathname)))throw Error('production_database_required');
 const db=new Client({connectionString:url.toString(),connectionTimeoutMillis:5000});
 await db.connect();
 try{
  await db.query('BEGIN READ ONLY');
  await db.query("SET LOCAL statement_timeout='5s'");
  const m=await db.query('SELECT payload FROM zfruit_vc195.import_manifest WHERE singleton');
  if(m.rowCount!==1||m.rows[0].payload?.preview!==false)throw Error('verified_production_import_required');
  const w=await db.query('SELECT count(*)::text AS wallets, count(*) FILTER (WHERE coins IS NULL OR coins<0)::text AS invalid FROM zfruit_vc195.wallets');
  if(w.rows[0].invalid!=='0')throw Error('invalid_wallets');
  const o=await db.query('SELECT count(*)::text AS n FROM zfruit_vc195.owner_state WHERE singleton');
  if(o.rows[0].n!=='1')throw Error('owner_state_required');
  await db.query('COMMIT');
  return {wallets:w.rows[0].wallets,storage:'postgres',googleConfigured:Boolean(process.env.ZF_GOOGLE_CLIENT_ID)};
 }finally{await db.end();}
}
if(require.main===module)check().then(r=>console.log(JSON.stringify(r)),e=>{console.error('Release gate failed:',e.code||e.message);process.exitCode=1;});
module.exports={check};
