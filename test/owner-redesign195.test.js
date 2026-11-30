'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),{JSDOM}=require('jsdom');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'zf-p7-')),wallets={};
process.env.ZF_OWNER_TOKEN='fixture-only-owner-token-for-p7-tests';
const economy=require('../economy').create(wallets,dir,()=>true);
const owner=require('../owner195').create({dataDir:dir,wallets,economy,saveWallets:()=>true});
async function call(suffix='',body,authorized=true){let status,out;await owner.route({url:'/owner195/api'+suffix,method:body?'POST':'GET',headers:{authorization:authorized?'Bearer '+process.env.ZF_OWNER_TOKEN:'','content-type':'application/json'}},{writeHead(s){status=s;},end(v){out=JSON.parse(v);}},body);return {status,out};}
(async()=>{let dom;try{
const now=Date.now(),config={tools:{hand:80},bundlePrices:{rescue:700},offerTitle:'اختبار',discount:25,offerStart:now+60000,offerEnd:now+120000,offerTargets:['tool:hand','bundle:rescue']};
assert.equal((await call('/config',config,false)).status,401);
assert.equal((await call('/config',config)).status,200);
assert.equal(economy.shopView().tools.hand,80);assert.equal(economy.shopView().bundles.rescue.price,700);assert.equal(economy.shopView().offer,null);
assert.equal((await call('/config',{offerStart:now-60000})).status,200);
let cat=economy.shopView();assert.equal(cat.tools.hand,60);assert.equal(cat.tools.blast,50);assert.equal(cat.bundles.rescue.price,525);assert.equal(cat.baseTools.hand,80);assert.equal(cat.baseBundles.rescue,700);
assert.equal((await call('/config',{offerTargets:['tool:invalid']})).status,400);assert.equal((await call('/config',{offerStart:now+180000})).status,400);assert.equal((await call('/config',{discount:91})).status,400);
assert.equal((await call('/config',{adCoins:120})).status,200);assert.equal(economy.shopView().tools.hand,60);assert.equal((await call()).out.config.bundlePrices.rescue,700);
const id='fixturewallet1950001',w=economy.acct(id,1000);assert.equal(economy.buy(id,w,'tool:hand','tx195p7a',80).why,'price_changed');assert.equal(w.coins,1000);assert.equal(economy.buy(id,w,'tool:hand','tx195p7a',60).ok,true);assert.equal(w.coins,940);
assert.equal((await call('/config',{offerEnd:now-1,offerStart:now-100000})).status,200);assert.equal(economy.shopView().tools.hand,80);
assert.equal((await call('/config',{offerEnd:now+120000,offerStart:now-1000,offerTargets:[]})).status,200);assert.equal(economy.shopView().tools.blast,38);
assert.equal((await call('/config',{discount:0})).status,200);assert.equal(economy.shopView().tools.blast,50);
const html=fs.readFileSync(path.join(__dirname,'../owner195.html'),'utf8'),js=fs.readFileSync(path.join(__dirname,'../owner195-ui.js'),'utf8');
const assetMap=JSON.parse(js.split('\n')[1].slice('const ASSETS='.length,-1));
const hashes={hand:'a840c57452277c81ae40f9c8187e563d82d3b5e5',blast:'1cc72c5865a5c9934562f5603a027080345c0663',swap:'f619c1ace2aa7d9bbb28d2af733c115e5156c54c',cut:'1ef24c38356f97d0a6b2dfb8aea6dcc43b9f1e11',magnet:'653cff2e30ce0b8bcd06d91302b352f8149c371f',freeze:'e1a291b9338b5ac45f8739d4bb494d85b67198b1',shuffle:'df6a1e982ba45b2376a0802d768258c1bd2e3dfa',coin:'9704dd2d660ff001cc3561a61350e2b94d9d09c3'};
for(const [k,expected] of Object.entries(hashes)){const bytes=Buffer.from(assetMap[k].split(',')[1],'base64');assert.equal(crypto.createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex'),expected);}
dom=new JSDOM(html,{url:'https://zfruit-owner-preview-production.up.railway.app/owner195',runScripts:'outside-only'});const win=dom.window,doc=win.document;win.confirm=()=>true;win.fetch=async(url,o={})=>{const suffix=url.replace('/owner195/api','');const r=await call(suffix,o.body?JSON.parse(o.body):undefined);return {status:r.status,ok:r.status===200,json:async()=>r.out};};win.eval(js);
const wait=async(f)=>{for(let i=0;i<100;i++){if(f())return;await new Promise(r=>setTimeout(r,10));}throw Error('DOM wait failed');};
await wait(()=>doc.querySelectorAll('#tabs button').length===9);assert.equal(doc.querySelectorAll('#panel article').length,7);assert.equal(doc.querySelectorAll('#panel .item img').length,7);
doc.querySelector('#panel input').value='90';doc.querySelector('#panel .actions button').click();await wait(()=>doc.querySelector('#status').textContent.includes('تم حفظ'));assert.equal(economy.shopView().baseTools.hand,90);
doc.querySelector('[data-tab="offers"]').click();assert.ok(doc.querySelector('#offerpreview table'));assert.equal(doc.querySelectorAll('#offerpreview tr').length,16);
for(const key of ['bundles','packs','rewards','ads','players','sales','audit','tools']){doc.querySelector('[data-tab="'+key+'"]').click();assert.ok(doc.querySelector('#panel h2').textContent);}
assert.equal(doc.querySelectorAll('#panel article').length,7);
console.log('PASS: scheduled and targeted prices, quote enforcement, config preservation, unauthorized rejection, eight exact original assets, nine DOM tabs and save flow');
}finally{dom?.window.close();fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1;});
