'use strict';
const fs=require('fs'), path=require('path'), crypto=require('crypto');
const hash=s=>crypto.createHash('sha256').update(String(s)).digest();
const equal=(a,b)=>crypto.timingSafeEqual(hash(a),hash(b));
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
function create({dataDir,wallets,economy,saveWallets,storage=null}) {
 const file=path.join(dataDir,'owner195.json');
 let state=storage ? storage.owner : {config:{},audit:[],interest:{}};
 if(!storage&&fs.existsSync(file)) state=JSON.parse(fs.readFileSync(file,'utf8'));
 const write=()=>{if(storage)return;const tmp=file+'.tmp';fs.writeFileSync(tmp,JSON.stringify(state),{mode:0o600});fs.renameSync(tmp,file);};
 economy.setOwnerConfig(state.config);
 const json=(res,status,data)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});res.end(JSON.stringify(data));};
 const read=async req=>{let s='';for await(const b of req){s+=b;if(s.length>16384)throw Error('body_too_large');}return JSON.parse(s||'{}');};
 const auth=req=>{const key=process.env.ZF_OWNER_TOKEN;return key&&key.length>=32&&equal(req.headers.authorization||'', 'Bearer '+key);};
 const rows=()=>Object.entries(wallets).map(([id,w])=>({id:crypto.createHash('sha256').update(id).digest('hex'),name:w.identity?.name||'ضيف',registered:!!w.identity,created:w.created||null,lastSeen:w.lastSeen||null,level:w.progress?.unlocked||1,coins:w.coins,blocked:!!w.blocked,interest:state.interest[id]||null}));
 const find=id=>Object.keys(wallets).find(k=>equal(crypto.createHash('sha256').update(k).digest('hex'),id));
 function validate(p){const c={}; if(!p||typeof p!=='object'||Array.isArray(p))throw Error('bad_config');
  const allowed=['tools','discount','adCoins','adsOn','gifts','missionRewards','packCoins','offerTitle','offerEnd','offerStart','offerTargets','bundlePrices'];for(const k of Object.keys(p))if(!allowed.includes(k))throw Error('bad_field');
  const maps={bundlePrices:['hand10','blast10','cut10','swap10','magnet10','freeze10','rescue','pro'],tools:['hand','blast','swap','cut','magnet','freeze','shuffle'],missionRewards:['wins3','wins5','wins10','streak3','nohelp3','all'],packCoins:['starter','bronze','silver','gold','diamond','royal']};
  for(const [k,keys] of Object.entries(maps))if(k in p){if(!p[k]||typeof p[k]!=='object'||Array.isArray(p[k]))throw Error(k);c[k]={};for(const [a,v] of Object.entries(p[k])){if(!keys.includes(a)||!integer(v,k==='missionRewards'?0:1,1000000))throw Error(k);c[k][a]=v;}}
  for(const [k,min,max] of [['discount',0,90],['adCoins',1,10000]])if(k in p){if(!integer(p[k],min,max))throw Error(k);c[k]=p[k];}
  if('adsOn'in p){if(typeof p.adsOn!=='boolean')throw Error('adsOn');c.adsOn=p.adsOn;}
  if('gifts'in p){if(!Array.isArray(p.gifts)||p.gifts.length!==7||p.gifts.some(v=>!integer(v,0,100000)))throw Error('gifts');c.gifts=p.gifts;}
  if('offerTitle'in p){if(typeof p.offerTitle!=='string'||p.offerTitle.length>100)throw Error('offerTitle');c.offerTitle=p.offerTitle.trim();}
  if('offerEnd'in p){if(!integer(p.offerEnd,0,4102444800000))throw Error('offerEnd');c.offerEnd=p.offerEnd;}
  if('offerStart'in p){if(!integer(p.offerStart,0,4102444800000))throw Error('offerStart');c.offerStart=p.offerStart;}
  if('offerTargets'in p){const allowedTargets=new Set([...maps.tools.map(k=>'tool:'+k),...maps.bundlePrices.map(k=>'bundle:'+k)]);if(!Array.isArray(p.offerTargets)||p.offerTargets.length>allowedTargets.size||p.offerTargets.some(k=>!allowedTargets.has(k)))throw Error('offerTargets');c.offerTargets=[...new Set(p.offerTargets)];}
  if(c.discount>0 && (!c.offerEnd||!c.offerTitle||(c.offerStart||0)>=c.offerEnd))throw Error('offer_requires_title_and_valid_dates');return c;
 }
 function audit(action,detail){state.audit.push({at:Date.now(),action,detail});write();}
 async function route(req,res,parsedBody){try{
  const u=new URL(req.url,'http://local');if(u.pathname==='/owner195'&&req.method==='GET'){res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store','content-security-policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'"});return res.end(fs.readFileSync(path.join(__dirname,'owner195.html')));}
  if(u.pathname==='/owner195.js'&&req.method==='GET'){res.writeHead(200,{'content-type':'application/javascript','cache-control':'no-store'});return res.end(fs.readFileSync(path.join(__dirname,'owner195-ui.js')));}
  if(!auth(req))return json(res,401,{error:'unauthorized'});
  if(req.method==='GET'&&u.pathname==='/owner195/api'){const r=rows();return json(res,200,{storageMode:process.env.ZF_PREVIEW_ONLY==='1'?'preview':(storage&&process.env.ZF_OWNER_PRODUCTION==='1'?'production':'unknown'),stats:{installationsSeen:r.length,registered:r.filter(x=>x.registered).length,active24h:r.filter(x=>x.lastSeen>Date.now()-86400000).length,interested:r.filter(x=>x.interest).length,coins:r.reduce((s,x)=>s+x.coins,0)},config:state.config,catalog:economy.shopView(),players:r.slice().sort((a,b)=>(b.lastSeen||0)-(a.lastSeen||0)).slice(0,500),audit:state.audit.slice(-100).reverse()});}
  if(req.method!=='POST'||!String(req.headers['content-type']).startsWith('application/json'))return json(res,405,{error:'method'});
  const p=parsedBody===undefined?await read(req):parsedBody;
  if(u.pathname==='/owner195/api/config'){if(!p||typeof p!=='object'||Array.isArray(p))throw Error('bad_config');const next=validate({...state.config,...p});state.config=next;audit('config',next);economy.setOwnerConfig(next);return json(res,200,{ok:true});}
  if(u.pathname==='/owner195/api/player'){const id=find(String(p.id||''));if(!id)return json(res,404,{error:'player'});const w=wallets[id];if(typeof p.reason!=='string'||!p.reason.trim()||p.reason.length>200)throw Error('reason_required');
   if(p.action==='coins'){if(!integer(p.delta,-1000000,1000000)||!p.delta||!(/^[a-f0-9-]{36}$/i.test(p.txid||'')))throw Error('amount_or_tx');const old=state.audit.find(a=>a.action==='coins'&&a.detail.txid===p.txid);if(old)return old.detail.id===p.id&&old.detail.delta===p.delta&&old.detail.reason===p.reason?json(res,200,{ok:true,duplicate:true}):json(res,409,{error:'operation_conflict'});const r=economy.change(id,w,p.delta,'owner195',p.txid);if(!r.ok)return json(res,409,r);if(saveWallets(true)===false)throw Error('storage_failed');audit('coins',{id:p.id,delta:p.delta,reason:p.reason,txid:p.txid});}
   else if(p.action==='block'||p.action==='unblock'){w.blocked=p.action==='block';if(saveWallets(true)===false)throw Error('storage_failed');audit(p.action,{id:p.id,reason:p.reason});}else throw Error('bad_action');return json(res,200,{ok:true});}
  return json(res,404,{error:'not_found'});
 }catch(e){return json(res,400,{error:String(e.message).slice(0,150)});}}
 function interest(id,pack){if(!['premium','starter','bronze','silver','gold','diamond','royal'].includes(pack))return false;state.interest[id]={pack,at:Date.now()};write();return true;}
 return {route,interest};
}
module.exports={create};
