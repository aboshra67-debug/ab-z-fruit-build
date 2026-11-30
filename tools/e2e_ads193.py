# VC193 end-to-end: rewarded ads on a real browser + the real server. The Android ad SDK is replaced by a mock bridge;
# "Google" is a local signer that calls the server's /ssv callback with a correctly signed URL.
import asyncio, json, subprocess, os, sys, time, urllib.request, urllib.parse
from playwright.async_api import async_playwright
ROOT=os.environ.get('ZF_ROOT','/home/claude/ab-z-fruit-build'); WWW=ROOT+'/www'; SRV=os.environ.get('ZF_SERVER','/home/claude/zf-server/server.js'); OUT=os.environ.get('ZF_OUT','/home/claude/out193')
dd='/tmp/zfs193'+str(int(time.time())); os.makedirs(dd,exist_ok=True); os.makedirs(OUT,exist_ok=True)
for pat in ('zf-server/server.js','http.server 8498'): subprocess.run(['pkill','-f',pat])
time.sleep(0.5)
subprocess.run(['node',ROOT+'/tools/ssvsign.js','init',dd],check=True)
srv=subprocess.Popen(['node',SRV],env=dict(os.environ,PORT='8499',DATA_DIR=dd,SSV_KEYS_FILE=dd+'/keys.json'),stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
web=subprocess.Popen(['python3','-m','http.server','8498','-d',WWW],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(1.2); fails=[]; tx=[0]
def ok(c,m):
    print(('OK   ' if c else 'FAIL ')+m)
    if not c: fails.append(m)
def google_callback(uid,nonce,tamper=False):
    tx[0]+=1
    q='ad_network=1&ad_unit=123&custom_data=%s&reward_amount=1&reward_item=coin&timestamp=%d&transaction_id=T%d&user_id=%s'%(nonce,int(time.time()*1000),tx[0],urllib.parse.quote(uid))
    signed=subprocess.run(['node',ROOT+'/tools/ssvsign.js','sign',dd,q],capture_output=True,text=True).stdout
    if tamper: signed=signed.replace('reward_amount=1','reward_amount=9')
    try: return urllib.request.urlopen('http://127.0.0.1:8499/ssv?'+signed,timeout=5).status
    except urllib.error.HTTPError as e: return e.code
MOCK="""(()=>{window.__ad={mode:'earn',calls:[],cb:true};
window.AndroidBridge={adsSupported(){return true},adReady(){return true},adLoad(){},share(){},
 adShow(uid,nonce){window.__ad.calls.push([uid,nonce]);const m=window.__ad.mode;
  setTimeout(async()=>{ if(m==='earn'||m==='earn_nocb'){ if(m==='earn'&&window.py_cb) await window.py_cb(uid,nonce,false); ZF_ADS.native({e:'earned'}); }
    else if(m==='tamper'){ await window.py_cb(uid,nonce,true); ZF_ADS.native({e:'earned'}); }
    else if(m==='close'){ ZF_ADS.native({e:'closed'}); } else { ZF_ADS.native({e:'failed',m:'x'}); } },300);}};})()"""
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        ctx=await b.new_context(viewport={'width':412,'height':915},has_touch=True,is_mobile=True)
        await ctx.add_init_script("window.ZF_ONLINE_URL='ws://127.0.0.1:8499';if(!localStorage.getItem('zfruit_v1'))localStorage.setItem('zfruit_v1',JSON.stringify({unlocked:3,stars:{},coins:1000,sound:0,vib:0,lang:'ar'}));")
        await ctx.add_init_script(MOCK)
        pg=await ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.expose_function('py_cb',lambda uid,nonce,t: google_callback(uid,nonce,t))
        await pg.goto('http://127.0.0.1:8498/index.html')
        await pg.wait_for_function("document.getElementById('sMenu') && !document.getElementById('sMenu').classList.contains('hidden')",timeout=30000)
        await pg.wait_for_function("ZFWallet.state().mig===true",timeout=15000)
        coins=lambda: pg.evaluate("ZF.save.coins")
        c0=await coins()
        # --- store
        await pg.click('#btnStore185'); await pg.wait_for_function("document.querySelectorAll('#stList185 .st185card').length>0",timeout=10000)
        ok(await pg.evaluate("!document.getElementById('stAd187').classList.contains('hidden')"),'store shows the watch-an-ad button when the ad SDK exists')
        await pg.screenshot(path=OUT+'/store_ad.png')
        await pg.evaluate("__ad.mode='close'"); await pg.click('#stAd187'); await pg.wait_for_timeout(1500)
        ok(await coins()==c0,'closing the ad early gives nothing')
        await pg.evaluate("__ad.mode='tamper'"); await pg.click('#stAd187'); await pg.wait_for_timeout(1500)
        ok(await coins()==c0,'a callback with a bad signature gives nothing')
        await pg.evaluate("__ad.mode='earn'"); await pg.click('#stAd187'); await pg.wait_for_function("ZF.save.coins===%d"%(c0+100),timeout=20000)
        ok(True,'a verified store ad pays 100 coins (%d -> %d)'%(c0,c0+100))
        base=await pg.evaluate("ZF_ADS.pending()"); ok(base==1,'only the unconfirmed (bad-signature) ad is still saved; the paid one is cleared (%d)'%base)
        # --- earned but callback not arrived yet: stays pending, paid later by retry
        await pg.evaluate("__ad.mode='earn_nocb'"); c1=await coins(); await pg.click('#stAd187'); await pg.wait_for_timeout(1000)
        ok(await pg.evaluate("ZF_ADS.pending()")==base+1,'an ad watched before Google confirmed stays saved as pending')
        info=await pg.evaluate("__ad.calls[__ad.calls.length-1]"); await asyncio.sleep(0)
        # wait for the 12 retries (24 s) to give up, then callback arrives and retry pays
        await pg.wait_for_function("!document.getElementById('stAd187').disabled",timeout=40000)
        ok(await coins()==c1,'no coins while the confirmation is missing')
        google_callback(info[0],info[1]); await pg.evaluate("ZF_ADS.retryPending()"); await pg.wait_for_function("ZF.save.coins===%d"%(c1+100),timeout=15000)
        ok(True,'the late confirmation pays the saved ad (+100)')
        await pg.evaluate("ZF.menu()")
        # --- gifts: claim then double
        await pg.click('#btnGifts186'); await pg.wait_for_function("!document.getElementById('gfClaim186').disabled",timeout=15000)
        await pg.click('#gfClaim186'); await pg.wait_for_function("document.querySelectorAll('#gfGrid186 .gf186box.got').length==1",timeout=10000)
        ok(await pg.evaluate("!document.getElementById('gfAd187').classList.contains('hidden')"),'after claiming, the double-the-gift button shows')
        await pg.screenshot(path=OUT+'/gift_ad.png')
        c2=await coins(); await pg.evaluate("__ad.mode='earn'"); await pg.click('#gfAd187'); await pg.wait_for_function("ZF.save.coins===%d"%(c2+50),timeout=20000)
        ok(True,'a verified ad doubles the day-1 gift (+50)')
        await pg.wait_for_function("document.getElementById('gfAd187').classList.contains('hidden')",timeout=8000); ok(True,'the double button disappears after use')
        await pg.click('#gfBack186')
        # --- win doubling
        await pg.evaluate("ZF.start(2,'classic')"); await pg.wait_for_timeout(400); await pg.evaluate("ZF.endLevel(true)")
        await pg.wait_for_function("!document.getElementById('pWin').classList.contains('hidden')",timeout=8000)
        ok(await pg.evaluate("!document.getElementById('wAd187').classList.contains('hidden')"),'the win popup offers to double the reward')
        await pg.screenshot(path=OUT+'/win_ad.png')
        amt=await pg.evaluate("+document.getElementById('wAd187').dataset.amt"); c3=await coins()
        await pg.click('#wAd187'); await pg.wait_for_function("ZF.save.coins===%d"%(c3+amt),timeout=20000)
        ok(True,'a verified ad doubles the level reward (+%d)'%amt)
        await pg.wait_for_function("document.getElementById('wAd187').classList.contains('hidden')",timeout=5000); ok(True,'the win double button disappears after use')
        # --- tool need popup
        await pg.evaluate("ZF.menu()"); await pg.evaluate("ZF.start(3,'classic')"); await pg.wait_for_timeout(600)
        await pg.evaluate("ZFWallet.introFree('magnet')"); shown=False
        for i in range(6):
            await pg.evaluate("(document.getElementById('pu_magnet')||{click(){}}).click()"); await pg.wait_for_timeout(500)
            if await pg.evaluate("!document.getElementById('pNeed185').classList.contains('hidden')"): shown=True; break
        ok(shown,'pressing an empty booster opens the need popup')
        if shown:
            ok(await pg.evaluate("!document.getElementById('needAd187').classList.contains('hidden')"),'the popup offers a free booster for one ad')
            await pg.screenshot(path=OUT+'/need_ad.png')
            await pg.click('#needAd187'); await pg.wait_for_function("document.getElementById('pNeed185').classList.contains('hidden')",timeout=20000)
            ok(await pg.evaluate("ZFWallet.count('magnet')")==1,'one verified ad puts a magnet in the inventory')
        ok(not errs,'no page errors: %s'%errs[:2])
        await b.close()
try: asyncio.run(main())
finally:
    srv.kill(); web.kill()
print('ALL OK' if not fails else 'FAILED %d: %s'%(len(fails),fails)); sys.exit(1 if fails else 0)
