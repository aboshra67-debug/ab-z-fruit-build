# VC180 end-to-end: two real browsers, the real server, the real pages (entry doors, keypad, create room, lobby edit, identical boards).
import asyncio, json, subprocess, os, sys, time
from playwright.async_api import async_playwright
ROOT=os.environ.get('ZF_ROOT','/home/claude/ab-z-fruit-build'); WWW=ROOT+'/www'; OUT=os.environ.get('ZF_OUT','/home/claude/out180'); SRV=os.environ.get('ZF_SERVER','/home/claude/zf-server/server.js')
env=dict(os.environ,PORT='8199',DATA_DIR='/tmp/zfe2e180'+str(int(time.time())),COUNTDOWN_MS='1500',MIN_FINISH_MS='300')
srv=subprocess.Popen(['node',SRV],env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
web=subprocess.Popen(['python3','-m','http.server','8198','-d',WWW],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(1.2); os.makedirs(OUT,exist_ok=True)
fails=[]
def ok(c,m):
    print(('OK   ' if c else 'FAIL ')+m)
    if not c: fails.append(m)
async def player(browser,name):
    ctx=await browser.new_context(viewport={'width':412,'height':915},device_scale_factor=1)
    await ctx.add_init_script("window.ZF_ONLINE_URL='ws://127.0.0.1:8199';")
    pg=await ctx.new_page(); errs=[]
    pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('response',lambda r: errs.append('404 '+r.url) if r.status==404 else None)
    await pg.goto('http://127.0.0.1:8198/index.html')
    await pg.wait_for_function("document.getElementById('sMenu') && !document.getElementById('sMenu').classList.contains('hidden')",timeout=30000)
    await pg.click('#btnModes'); await pg.click('#online172')
    await pg.wait_for_function("document.getElementById('onConn172').classList.contains('hidden')",timeout=8000)
    await pg.fill('#onName172',name)
    return pg,errs
vis=lambda i:"!document.getElementById('%s').classList.contains('hidden')"%i
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
        p1,e1=await player(b,'أحمد'); p2,e2=await player(b,'Sara')
        ok(await p1.inner_text('#onCoins172')=='500','new player shows 500 coins')
        ok(await p1.is_visible('#onGoJoin180') and await p1.is_visible('#onGoCreate180'),'home shows the two entry buttons')
        ok(not await p1.is_visible('#onCreate180') and not await p1.is_visible('#onJoin180'),'create/join pages hidden on the home page')
        await p1.screenshot(path=OUT+'/1_home.png')
        # name is required
        await p2.fill('#onName172','')
        await p2.click('#onGoCreate180'); ok(await p2.is_visible('#onHome172'),'no name -> stays on home'); await p2.fill('#onName172','Sara')
        # create page
        await p1.click('#onGoCreate180'); await p1.wait_for_function(vis('onCreate180'),timeout=3000)
        ok(not await p1.is_visible('#onEvWrap180'),'action events hidden for race')
        await p1.screenshot(path=OUT+'/2_create_race.png')
        await p1.click('#onTypes180 [data-s=action]'); ok(await p1.is_visible('#onEvWrap180'),'action shows the event switches')
        await p1.click('#onDiff180 [data-d=hard]'); await p1.click('#onCount180 [data-c="50"]')
        await p1.click('#onEv180 [data-e=bee]'); await p1.click('#onEv180 [data-e=spider]')
        await p1.click('#onMaxMinus180'); await p1.click('#onMaxMinus180'); ok(await p1.inner_text('#onMaxVal180')=='8','max players stepper 10 -> 8')
        await p1.screenshot(path=OUT+'/3_create_action.png')
        # speed disables small counts
        await p1.click('#onTypes180 [data-s=speed]'); await p1.click('#onCount180 [data-c="30"]'); ok(await p1.evaluate("document.querySelector('#onCount180 .on').textContent")=='50','speed keeps >= 50 fruit (30 is disabled)')
        await p1.click('#onTypes180 [data-s=action]')
        await p1.click('#onTime181 [data-m="2"]'); await p1.click('#onFee181 [data-f="200"]')
        await p1.screenshot(path=OUT+'/3b_create_bottom.png')
        await p1.click('#onTime181 [data-m="2"]'); await p1.click('#onFee181 [data-f="200"]')
        await p1.evaluate("document.getElementById('onCreate180').scrollTop=99999"); await p1.screenshot(path=OUT+'/3b_create_bottom.png')
        ok(await p1.is_visible('#onCreate172'),'create button visible at the bottom of the form')
        await p1.click('#onCreate172'); await p1.wait_for_function(vis('onLobby172'),timeout=5000)
        code=await p1.inner_text('#onCodeBig172'); ok(len(code)==4 and code.isdigit(),'room code '+code)
        ok((await p1.inner_text('#onCoins172'))!='' ,'coins visible')
        sumtxt=await p1.inner_text('#onRoomInfo172'); ok('50' in sumtxt and '8' in sumtxt and '200' in sumtxt and '2' in sumtxt,'lobby summary shows count and max ('+sumtxt.replace('\n',' | ')+')')
        ok(await p1.is_visible('#onEdit180') and await p1.is_visible('#onStart172'),'host sees edit + start')
        await p1.screenshot(path=OUT+'/4_lobby_host.png')
        # p2 join through keypad
        await p2.click('#onGoJoin180'); await p2.wait_for_function(vis('onJoin180'),timeout=3000)
        await p2.click('#onJoin172'); ok(await p2.is_visible('#onJoin180'),'incomplete code does not join')
        for d in '9999': await p2.click('#onPad180 [data-k="%s"]'%d)
        await p2.click('#onPad180 [data-k="⌫"]'); await p2.click('#onPad180 [data-k="C"]')
        ok(await p2.evaluate("[...document.querySelectorAll('#onDigits180 i')].map(i=>i.textContent).join('')")=='','clear key empties the code')
        for d in '9999': await p2.click('#onPad180 [data-k="%s"]'%d)
        await p2.screenshot(path=OUT+'/5_join_pad.png')
        await p2.click('#onJoin172'); await p2.wait_for_timeout(600); ok(await p2.is_visible('#onJoin180'),'wrong code stays on the keypad page')
        await p2.click('#onPad180 [data-k="C"]')
        for d in code: await p2.click('#onPad180 [data-k="%s"]'%d)
        await p2.click('#onJoin172'); await p2.wait_for_function(vis('onLobby172'),timeout=5000)
        ok(not await p2.is_visible('#onEdit180') and not await p2.is_visible('#onStart172'),'guest has no edit/start')
        await p1.wait_for_function("document.querySelectorAll('#onPlayers172 .on172p').length==2",timeout=5000)
        await p2.screenshot(path=OUT+'/6_lobby_guest.png')
        # host edits settings in the lobby (bee is switched back on, spider stays off), guest sees them
        await p1.click('#onEdit180'); await p1.wait_for_function(vis('onCreate180'),timeout=3000)
        ok(await p1.inner_text('#onCreate172')!='' and await p1.evaluate("document.querySelector('#onCount180 .on').textContent")=='50','edit form loads the room settings')
        await p1.click('#onCount180 [data-c="80"]'); await p1.click('#onEv180 [data-e=bee]'); await p1.click('#onCreate172')
        await p1.wait_for_function(vis('onLobby172'),timeout=3000)
        await p2.wait_for_function("document.getElementById('onRoomInfo172').textContent.includes('80')",timeout=4000); ok(True,'guest sees the new fruit count (80)')
        # start
        await p1.click('#onStart172')
        for pg in (p1,p2): await pg.wait_for_function("window.ZF && ZF.G && ZF.G.online172==='action'",timeout=8000)
        for pg in (p1,p2): await pg.wait_for_function("ZF.G.state==='play'",timeout=8000)
        sig="(()=>{const G=ZF.G;return JSON.stringify({n:G.n,seed:G.cfg.seed,total:G.total,seq:G.cfg.action143.sequence,h:G.hang.map(e=>[e.id,e.kind])})})()"
        s1=json.loads(await p1.evaluate(sig)); s2=json.loads(await p2.evaluate(sig))
        ok(s1==s2,'both players got the identical board'); ok(s1['total']==80,'board has the host\'s 80 fruit (%s)'%s1['total'])
        ok(s1['seq']==['monkey','falcon','bee','wind','vortex'],'events = the host\'s choice %s'%s1['seq'])
        await p1.wait_for_timeout(800); await p1.screenshot(path=OUT+'/7_play.png')
        ok(not e1 and not e2,'no page errors / 404s: %s %s'%(e1,e2))
        await b.close()
asyncio.run(main())
srv.terminate(); web.terminate()
print('FAILED %d: %s'%(len(fails),fails) if fails else 'ALL OK'); sys.exit(1 if fails else 0)
