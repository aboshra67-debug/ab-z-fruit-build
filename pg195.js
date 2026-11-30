'use strict';
/* PostgreSQL transaction primitives for VC195; intentionally not wired to legacy wallet server. */
const SCHEMA = `CREATE TABLE IF NOT EXISTS zfruit_vc195.runtime_ops (
 id text PRIMARY KEY, kind text NOT NULL, request jsonb NOT NULL, result jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS zfruit_vc195.runtime_ledger (
 seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, wallet_id text NOT NULL REFERENCES zfruit_vc195.wallets(id),
 op_id text NOT NULL UNIQUE REFERENCES zfruit_vc195.runtime_ops(id), delta bigint NOT NULL,
 balance bigint NOT NULL CHECK(balance>=0), reason text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());`;
const assert=(condition,message)=>{if(!condition)throw Error(message);};
const validId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{16,64}$/.test(v);
const validOp=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{16,100}$/.test(v);
const safe=n=>Number.isSafeInteger(n)&&n>=0;
const stable=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
async function transaction(pool,fn){const c=await pool.connect();try{await c.query('BEGIN');await c.query("SET LOCAL lock_timeout='5s'");await c.query("SET LOCAL statement_timeout='15s'");const result=await fn(c);await c.query('COMMIT');return result;}catch(e){try{await c.query('ROLLBACK');}catch{}throw e;}finally{c.release();}}
async function ready(pool){return transaction(pool,async c=>{await c.query('SELECT pg_advisory_xact_lock(195002)');const m=await c.query('SELECT payload FROM zfruit_vc195.import_manifest WHERE singleton');assert(m.rowCount===1,'import_required');const o=await c.query('SELECT payload FROM zfruit_vc195.owner_state WHERE singleton');assert(o.rowCount===1,'owner_state_missing');await c.query(SCHEMA);return true;});}
async function once(c,id,kind,request,work){assert(validOp(id),'bad_operation_id');await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,195))',[id]);const old=await c.query('SELECT kind, request, result FROM zfruit_vc195.runtime_ops WHERE id=$1',[id]);if(old.rowCount){assert(old.rows[0].kind===kind&&stable(old.rows[0].request)===stable(request),'operation_conflict');return {...old.rows[0].result,duplicate:true};}const result=await work();await c.query('INSERT INTO zfruit_vc195.runtime_ops(id,kind,request,result) VALUES($1,$2,$3::jsonb,$4::jsonb)',[id,kind,JSON.stringify(request),JSON.stringify(result)]);return result;}
async function adjust(pool,{walletId,opId,delta,reason}){assert(validId(walletId),'bad_wallet');assert(Number.isSafeInteger(delta)&&delta!==0&&Math.abs(delta)<=1000000,'bad_delta');assert(typeof reason==='string'&&reason.trim()&&reason.length<=200,'bad_reason');reason=reason.trim();return transaction(pool,async c=>{const result=await once(c,opId,'owner_adjust',{walletId,delta,reason},async()=>{const r=await c.query('SELECT payload FROM zfruit_vc195.wallets WHERE id=$1 FOR UPDATE',[walletId]);assert(r.rowCount===1,'wallet_not_found');const w=r.rows[0].payload;assert(safe(w.coins),'invalid_balance');const balance=w.coins+delta;assert(safe(balance),'insufficient_or_overflow');w.coins=balance;await c.query('UPDATE zfruit_vc195.wallets SET payload=$2::jsonb WHERE id=$1',[walletId,JSON.stringify(w)]);return {balance};});if(!result.duplicate)await c.query('INSERT INTO zfruit_vc195.runtime_ledger(wallet_id,op_id,delta,balance,reason) VALUES($1,$2,$3,$4,$5)',[walletId,opId,delta,result.balance,reason]);return result;});}
async function readWallet(pool,id){assert(validId(id),'bad_wallet');const r=await pool.query('SELECT payload FROM zfruit_vc195.wallets WHERE id=$1',[id]);return r.rows[0]?.payload??null;}
module.exports={ready,adjust,readWallet,transaction};
