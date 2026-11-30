# VC184 end-to-end: real Chrome + real server. Migration, sync, offline queue, tamper refusal, challenge fee shown in the same balance.
import asyncio, json, subprocess, os, sys, time
from playwright.async_api import async_playwright
ROOT=os.environ.get('ZF_ROOT','/home/claude/ab-z-fruit-build'); WWW=ROOT+'/www'; SRV=os.environ.get('ZF_SERVER','/home/claude/zf-server/server.js')
dd='/tmp/zfw184'+str(int(time.time()))
env=dict(os.environ,PORT='8399',DATA_DIR=dd,COUNTDOWN_MS='1500')
srv=subprocess.Popen(['node',SRV],env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
web=subprocess.Popen(['python3','-m','http.server','8398','-d',WWW],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(1.2); fails=[]
def ok(c,m):
    print(('OK   ' if c else 'FAIL ')+m)
    if not c: fails.append(m)
def srv_wallet():
    time.sleep(0.9)  # the server writes its file 500 ms after a change
    try: w=json.load(open(dd+'/wallets.json'))
    except Exception: return None
    return w
async def local(pg): return await pg.evaluate("ZF.save.coins")
async def st(pg): return await pg.evaluate("ZFWallet.state()")
async def waitf(pg,expr,ms=12000):
    try: await pg.wait_for_function(expr,timeout=ms); return True
    except Exception: return False
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        ctx=await b.new_context(viewport={'width':412,'height':915})
        await ctx.add_init_script("window.ZF_ONLINE_URL='ws://127.0.0.1:8399';if(!localStorage.getItem('zfruit_v1'))localStorage.setItem('zfruit_v1',JSON.stringify({unlocked:12,stars:{1:3,2:2,3:3},coins:321,sound:0,vib:0,lang:'ar',def149:{cut:2,shield:3,spray:1,fan:0,anchor:4},free133:4}));")
        errs=[]; pg=await ctx.new_page(); pg.on('pageerror',lambda e:errs.append(str(e)))
        await pg.goto('http://127.0.0.1:8398/index.html')
        await pg.wait_for_function("document.getElementById('sMenu') && !document.getElementById('sMenu').classList.contains('hidden')",timeout=30000)
        ok(await local(pg)==321,'before the first sync the game balance is untouched (321)')
        ok(await waitf(pg,"ZFWallet.state().mig===true"),'migration finished after start')
        ok(await local(pg)==821,'balance is local 321 + server start 500 = %s'%await local(pg))
        await pg.wait_for_timeout(300)
        w=srv_wallet(); dev=await pg.evaluate("localStorage.getItem('zf_online_dev')"); sw=w and w.get(dev)
        ok(sw and sw['coins']==821 and sw['inv'].get('anchor')==4 and sw['inv'].get('free133')==4 and sw['progress']['unlocked']==12,'server holds balance, tools and progress backup')
        ok(await pg.evaluate("JSON.parse(localStorage.getItem('zfruit_v1')).unlocked")==12 and await pg.evaluate("JSON.parse(localStorage.getItem('zfruit_v1')).def149.anchor")==4,'save keys unchanged (unlocked, tools)')
        # earn like a win, then spend
        await pg.evaluate("ZF.wallet184.set(ZF.save.coins+25)"); await pg.evaluate("ZF.wallet184.set(ZF.save.coins-20)")
        ok(await waitf(pg,"ZFWallet.state().pend===0"),'earn and spend synced')
        w=srv_wallet(); ok(w[dev]['coins']==826 and await local(pg)==826,'server and game agree on 826 (%s / %s)'%(w[dev]['coins'],await local(pg)))
        # offline queue
        await ctx.set_offline(True)
        await pg.evaluate("ZF.wallet184.set(ZF.save.coins+15)"); await pg.wait_for_timeout(500)
        ok(await local(pg)==841 and (await st(pg))['pend']>=1,'offline: game keeps working, change queued')
        await ctx.set_offline(False)
        await pg.evaluate("window.dispatchEvent(new Event('online'))")
        ok(await waitf(pg,"ZFWallet.state().pend===0",15000),'back online: queue synced')
        ok(srv_wallet()[dev]['coins']==841,'server got the offline earn once (841)')
        # tamper
        await pg.evaluate("ZF.wallet184.set(ZF.save.coins+999999)")
        ok(await waitf(pg,"ZFWallet.state().pend===0 && ZF.save.coins<100000"),'huge local edit is refused and the balance snaps back')
        ok(await local(pg)==841 and srv_wallet()[dev]['coins']==841,'balance restored to the server value (841): %s'%await local(pg))
        # reload keeps everything, no second migration
        await pg.reload(); await pg.wait_for_timeout(6000)
        ok(await local(pg)==841 and (await st(pg))['mig'],'after reload: balance 841, no repeated migration')
        # challenge fee shows in the same balance
        await pg.click('#btnModes'); await pg.click('#online172'); await pg.wait_for_function("document.getElementById('onConn172').classList.contains('hidden')",timeout=8000)
        await pg.fill('#onName172','أحمد'); await pg.click('#onGoCreate180'); await pg.click('#onFee181 [data-f="100"]'); await pg.click('#onCreate172'); await pg.click('#onConfYes183')
        await pg.wait_for_function("!document.getElementById('onLobby172').classList.contains('hidden')",timeout=6000)
        ok(await waitf(pg,"ZF.save.coins===741",5000),'entry fee 100 shows in the game balance (741): %s'%await local(pg))
        ok(not errs,'no page errors %s'%errs)
        await b.close()
asyncio.run(main()); srv.terminate(); web.terminate()
print('FAILED %d: %s'%(len(fails),fails) if fails else 'ALL OK'); sys.exit(1 if fails else 0)
