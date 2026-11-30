'use strict';
// Private filesystem snapshot for the legacy wallet volume. No network endpoints.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
function snapshot({source,destination}){
 const src=fs.realpathSync(source);
 const parent=fs.realpathSync(path.dirname(destination));
 const target=path.join(parent,path.basename(destination));
 if(target===src||target.startsWith(src+path.sep))throw Error('backup_must_be_on_separate_path');
 const names=['wallets.json','owner195.json'];
 const files=[];
 for(const name of names){
  const p=path.join(src,name);
  if(!fs.existsSync(p)){if(name==='wallets.json')throw Error('wallets_missing');continue;}
  if(!fs.lstatSync(p).isFile())throw Error('invalid_source');
  const bytes=fs.readFileSync(p);
  const data=JSON.parse(bytes.toString('utf8'));
  if(!data||typeof data!=='object'||Array.isArray(data))throw Error('invalid_snapshot');
  if(name==='wallets.json')for(const [id,w] of Object.entries(data)){
   if(!/^[A-Za-z0-9_-]{16,64}$/.test(id)||!Number.isSafeInteger(w?.coins)||w.coins<0)throw Error('invalid_wallet');
  }
  files.push({name,bytes,sha256:crypto.createHash('sha256').update(bytes).digest('hex')});
 }
 // Detect concurrent writes; caller must quiesce wallet mutations before cutover.
 for(const f of files)if(!fs.readFileSync(path.join(src,f.name)).equals(f.bytes))throw Error('source_changed_retry');
 fs.mkdirSync(target,{mode:0o700});
 for(const f of files){
  const p=path.join(target,f.name);const fd=fs.openSync(p,'wx',0o600);
  try{fs.writeFileSync(fd,f.bytes);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
  if(crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')!==f.sha256)throw Error('backup_verification_failed');
 }
 const manifest={created:new Date().toISOString(),files:files.map(({name,sha256,bytes})=>({name,sha256,size:bytes.length}))};
 const fd=fs.openSync(path.join(target,'manifest.json'),'wx',0o600);
 try{fs.writeFileSync(fd,JSON.stringify(manifest,null,2));fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
 const d=fs.openSync(target,'r');try{fs.fsyncSync(d);}finally{fs.closeSync(d);}
 return manifest;
}
if(require.main===module){try{if(process.argv.length!==4)throw Error('usage: node backup-legacy196.js SOURCE DESTINATION');const m=snapshot({source:process.argv[2],destination:process.argv[3]});console.log(JSON.stringify({verified:true,files:m.files.length}));}catch(e){console.error('Backup failed:',e.code||e.message);process.exitCode=1;}}
module.exports={snapshot};
