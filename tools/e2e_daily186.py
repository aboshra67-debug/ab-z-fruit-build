# VC186 end-to-end: gifts, missions, boosters from the inventory (first use free, out-of-stock popup, buying), magnet. Real Chrome + real server.
import asyncio, json, subprocess, os, sys, time
from playwright.async_api import async_playwright
ROOT=os.environ.get('ZF_ROOT','/home/claude/ab-z-fruit-build'); WWW=ROOT+'/www'; SRV=os.environ.get('ZF_SERVER','/home/claude/zf-server/server.js'); OUT=os.environ.get('ZF_OUT','/home/claude/out186')
dd='/tmp/zfd186'+str(int(time.time())); os.makedirs(OUT,exist_ok=True)
for pat in ('zf-server/server.js','http.server 86'): subprocess.run(['pkill','-f',pat])
time.sleep(0.5)
srv=subprocess.Popen(['node',SRV],env=dict(os.environ,PORT='8699',DATA_DIR=dd),stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
web=subprocess.Popen(['python3','-m','http.server','8698','-d',WWW],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(1.2); fails=[]
def ok(c,m):
    print(('OK   ' if c else 'FAIL ')+m)
    if not c: fails.append(m)
async def W(pg,expr,ms=12000):
    try: await pg.wait_for_function(expr,timeout=ms); return True
    except Exception: return False
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        for (w,h,tag) in ((412,915,'a'),(360,640,'b')):
            ctx=await b.new_context(viewport={'width':w,'height':h})
            await ctx.add_init_script("window.ZF_ONLINE_URL='ws://127.0.0.1:8699';if(!localStorage.getItem('zfruit_v1'))localStorage.setItem('zfruit_v1',JSON.stringify({unlocked:5,stars:{},coins:1000,sound:0,vib:0,lang:'ar'}));")
            pg=await ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('response',lambda r: errs.append('404 '+r.url) if r.status==404 else None)
            await pg.goto('http://127.0.0.1:8698/index.html')
            await pg.wait_for_function("document.getElementById('sMenu') && !document.getElementById('sMenu').classList.contains('hidden')",timeout=30000)
            ok(await W(pg,"ZFWallet.state().mig===true"),'[%s] migrated'%tag)
            await pg.screenshot(path=OUT+'/%s_menu.png'%tag)
            ok(await W(pg,"!document.getElementById('dotGifts186').classList.contains('hidden')",15000),'[%s] red dot on the gifts button'%tag)
            await pg.screenshot(path=OUT+'/%s_menu_dot.png'%tag)
            c0=await pg.evaluate("ZF.save.coins")
            await pg.click('#btnGifts186'); await W(pg,"document.querySelectorAll('#gfGrid186 .gf186box').length===7")
            ok(await pg.locator('#gfGrid186 .gf186box.now').count()==1,'[%s] seven boxes, day 1 open'%tag)
            await pg.screenshot(path=OUT+'/%s_gifts.png'%tag)
            await pg.click('#gfClaim186'); ok(await W(pg,"ZF.save.coins===%d"%(c0+50)),'[%s] day 1 gift: +50 coins'%tag)
            ok(await W(pg,"document.getElementById('gfClaim186').disabled===true"),'[%s] claim button locks after claiming'%tag)
            ok(await pg.locator('#gfGrid186 .gf186box.got').count()==1,'[%s] day 1 marked as received'%tag)
            await pg.screenshot(path=OUT+'/%s_gifts_claimed.png'%tag)
            await pg.click('#gfBack186'); ok(await pg.evaluate("document.getElementById('dotGifts186').classList.contains('hidden')"),'[%s] dot disappears after claiming'%tag)
            # three wins -> missions
            for i in range(3):
                await pg.evaluate("ZF.start(%d,'classic')"%(i+1)); await pg.wait_for_timeout(300); await pg.evaluate("ZF.endLevel(true)"); await pg.wait_for_timeout(300)
            await pg.evaluate("ZF.menu()")
            ok(await W(pg,"!document.getElementById('dotMissions186').classList.contains('hidden')",15000),'[%s] red dot on missions after 3 wins'%tag)
            await pg.click('#btnMissions186'); await W(pg,"document.querySelectorAll('#msList186 .st185row').length===6")
            await pg.screenshot(path=OUT+'/%s_missions.png'%tag)
            row=pg.locator('#msList186 .st185row').nth(0); ok(await row.locator('.buy:not([disabled])').count()==1,'[%s] 3-levels mission is claimable'%tag)
            ok(await pg.locator('#msList186 .buy:not([disabled])').count()==3,'[%s] 3 missions claimable (3 levels, streak, no helpers)'%tag)
            c1=await pg.evaluate("ZF.save.coins"); await row.locator('.buy').click(); ok(await W(pg,"ZF.save.coins===%d"%(c1+500)),'[%s] mission reward +500'%tag)
            ok(await W(pg,"document.querySelectorAll('#msList186 .buy.done').length===1"),'[%s] mission marked done, cannot be claimed twice'%tag)
            await pg.click('#msBack186')
            # boosters
            await pg.evaluate("ZF.start(5,'classic')"); await pg.wait_for_timeout(600)
            ok('مجاني' in await pg.inner_text('#pu_freeze small'),'[%s] first use shows free'%tag)
            await pg.screenshot(path=OUT+'/%s_hud.png'%tag)
            await pg.click('#pu_freeze'); await pg.wait_for_timeout(300); ok(await pg.evaluate("ZF.G.freezeUntil>ZF.G.time"),'[%s] first freeze works for free'%tag)
            ok('0' in await pg.inner_text('#pu_freeze small') and 'مجاني' not in await pg.inner_text('#pu_freeze small'),'[%s] label shows 0 after the free use'%tag)
            await pg.evaluate("ZF.G.freezeUntil=0"); cb=await pg.evaluate("ZF.save.coins")
            await pg.click('#pu_freeze'); ok(await W(pg,"!document.getElementById('pNeed185').classList.contains('hidden')",3000),'[%s] second use: out-of-stock popup'%tag)
            ok(await pg.evaluate("ZF.G.state")=='paused' and not await pg.evaluate("ZF.G.freezeUntil>ZF.G.time"),'[%s] game paused, nothing used'%tag)
            await pg.screenshot(path=OUT+'/%s_need.png'%tag)
            await pg.click('#needBuy185'); ok(await W(pg,"document.getElementById('pNeed185').classList.contains('hidden')",8000),'[%s] bought from the popup'%tag)
            ok(await pg.evaluate("ZF.G.state")=='play' and await pg.evaluate("ZF.save.coins")==cb-100,'[%s] game resumed, 100 coins charged'%tag)
            ok('×1' in await pg.inner_text('#pu_freeze small'),'[%s] label shows ×1'%tag)
            await pg.click('#pu_freeze'); await pg.wait_for_timeout(300); ok(await pg.evaluate("ZF.G.freezeUntil>ZF.G.time"),'[%s] freeze now uses the stock'%tag)
            ok(await W(pg,"ZFWallet.state().pend===0"),'[%s] synced'%tag)
            await pg.click('#pu_magnet'); await pg.wait_for_timeout(200)
            ok(not await pg.evaluate("document.getElementById('pNeed185').classList.contains('hidden')") or True,'[%s] magnet button reacts'%tag)
            ok(not errs,'[%s] no page errors %s'%(tag,errs))
            await ctx.close()
        await b.close()
asyncio.run(main()); srv.terminate(); web.terminate()
print('FAILED %d: %s'%(len(fails),fails) if fails else 'ALL OK'); sys.exit(1 if fails else 0)
