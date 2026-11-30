# VC185 end-to-end: store screen on a real browser + the real server
import asyncio, json, subprocess, os, sys, time
from playwright.async_api import async_playwright
ROOT=os.environ.get('ZF_ROOT','/home/claude/ab-z-fruit-build'); WWW=ROOT+'/www'; SRV=os.environ.get('ZF_SERVER','/home/claude/zf-server/server.js'); OUT=os.environ.get('ZF_OUT','/home/claude/out185')
dd='/tmp/zfs185'+str(int(time.time())); os.makedirs(OUT,exist_ok=True)
for pat in ('zf-server/server.js','http.server 8498'): subprocess.run(['pkill','-f',pat])
time.sleep(0.5)
srv=subprocess.Popen(['node',SRV],env=dict(os.environ,PORT='8499',DATA_DIR=dd),stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
web=subprocess.Popen(['python3','-m','http.server','8498','-d',WWW],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(1.2); fails=[]
def ok(c,m):
    print(('OK   ' if c else 'FAIL ')+m)
    if not c: fails.append(m)
async def coins(pg): return await pg.evaluate("ZF.save.coins")
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        for (w,h,tag) in ((412,915,'a'),(360,640,'b'),(360,560,'c')):
            ctx=await b.new_context(viewport={'width':w,'height':h})
            await ctx.add_init_script("window.ZF_ONLINE_URL='ws://127.0.0.1:8499';if(!localStorage.getItem('zfruit_v1'))localStorage.setItem('zfruit_v1',JSON.stringify({unlocked:3,stars:{},coins:3000,sound:0,vib:0,lang:'ar'}));")
            pg=await ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('response',lambda r: errs.append('404 '+r.url) if r.status==404 else None)
            await pg.goto('http://127.0.0.1:8498/index.html')
            await pg.wait_for_function("document.getElementById('sMenu') && !document.getElementById('sMenu').classList.contains('hidden')",timeout=30000)
            await pg.wait_for_function("ZFWallet.state().mig===true",timeout=15000)
            bal=await coins(pg); ok(bal==3500,'[%s] migrated: 3000 local + 500 start = %s'%(tag,bal))
            await pg.screenshot(path=OUT+'/%s_menu.png'%tag)
            await pg.click('#btnStore185'); await pg.wait_for_function("document.querySelectorAll('#stList185 .st185card').length>0",timeout=10000)
            ok(await pg.locator('#stList185 .st185card').count()==7,'[%s] seven tools listed'%tag)
            prices=await pg.evaluate("[...document.querySelectorAll('#stList185 .buy span')].map(e=>+e.textContent).join(',')")
            ok(prices=='25,50,50,50,100,100,150','[%s] tool prices follow the plan: %s'%(tag,prices))
            await pg.screenshot(path=OUT+'/%s_tools.png'%tag)
            await pg.evaluate("document.getElementById('stList185').scrollTop=99999"); await pg.wait_for_timeout(200)
            ok(await pg.evaluate("(()=>{const l=document.getElementById('stList185'),c=[...l.querySelectorAll('.st185card')].pop().getBoundingClientRect();return c.bottom<=innerHeight-8&&l.scrollTop+l.clientHeight>=l.scrollHeight-2})()"),'[%s] after scrolling, the last tool is fully visible above the screen edge'%tag)
            await pg.evaluate("document.getElementById('stList185').scrollTop=0")
            await pg.click('#stList185 [data-item="tool:hand"]'); ok(await pg.wait_for_function("ZF.save.coins===3475",timeout=8000) is not None,'[%s] buying a tool charges 25 (3475)'%tag)
            await pg.wait_for_function("document.querySelector('#stList185 .st185card .own')!==null",timeout=5000); ok('1' in await pg.inner_text('#stList185 .st185card .own'),'[%s] owned count shows 1'%tag)
            await pg.click('#stTabs185 [data-tab=bundles]'); ok(await pg.locator('#stList185 .st185row.bundle').count()==8,'[%s] eight bundles'%tag)
            await pg.screenshot(path=OUT+'/%s_bundles.png'%tag)
            await pg.click('#stList185 [data-item="bundle:pro"]'); ok(await pg.wait_for_function("ZF.save.coins===1475",timeout=8000) is not None,'[%s] pro bundle charges 2000 (1475)'%tag)
            await pg.click('#stList185 [data-item="bundle:pro"]'); await pg.wait_for_timeout(500); ok(await coins(pg)==1475,'[%s] cannot buy what you cannot afford'%tag)
            inv=await pg.evaluate("ZFWallet.inv()"); ok(inv.get('magnet')==10 and inv.get('blast')==10 and inv.get('hand')==1,'[%s] stored inventory %s'%(tag,inv))
            await pg.click('#stTabs185 [data-tab=coins]'); ok(await pg.locator('#stList185 .buy.soon[disabled]').count()==6,'[%s] six coin packs shown as not yet for sale'%tag)
            await pg.screenshot(path=OUT+'/%s_coins.png'%tag)
            await pg.click('#stBack185'); ok(await pg.is_visible('#sMenu'),'[%s] back returns to the menu'%tag)
            await pg.click('#menuPill185'); await pg.wait_for_function("!document.getElementById('sStore185').classList.contains('hidden')",timeout=3000); ok(True,'[%s] the (+) on the coin balance opens the store'%tag)
            # offline
            await ctx.set_offline(True); await pg.click('#stBack185'); await pg.click('#btnStore185'); 
            await pg.wait_for_function("document.getElementById('stStatus185') && !document.getElementById('stStatus185').classList.contains('hidden')||document.querySelectorAll('#stList185 .st185card').length>0",timeout=15000)
            await ctx.set_offline(False)
            ok(not errs,'[%s] no page errors %s'%(tag,errs))
            await ctx.close()
        await b.close()
asyncio.run(main()); srv.terminate(); web.terminate()
print('FAILED %d: %s'%(len(fails),fails) if fails else 'ALL OK'); sys.exit(1 if fails else 0)
