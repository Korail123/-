import asyncio, json
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        ctx = await b.new_context(viewport={'width':390,'height':844}, service_workers='block')
        await ctx.route('https://**/*', lambda r: r.abort())   # 외부(운영 서버) 요청 차단
        pg = await ctx.new_page(); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)[:150]))
        await pg.goto('http://127.0.0.1:8767/index.html', wait_until='domcontentloaded'); await pg.wait_for_timeout(5000)
        out={}
        await pg.evaluate("openMiniGame()"); await pg.wait_for_timeout(400)
        out['cards'] = await pg.evaluate("[...document.querySelectorAll('#mgLobbyView .game h2')].map(e=>e.textContent)")
        await pg.screenshot(path='main_lobby.png', full_page=False)
        await pg.evaluate("document.querySelector('#mgLobbyView .game.rmb').scrollIntoView()"); await pg.wait_for_timeout(300)
        await pg.screenshot(path='main_card.png')
        await pg.click('#mgLobbyView .game.rmb .btn'); await pg.wait_for_timeout(3000)
        out['rmbOpen'] = await pg.evaluate("!!document.getElementById('rmb-ov')")
        fr = pg.frame_locator('#rmb-ov iframe')
        out['toAppVisible'] = await fr.locator('#toApp').is_visible() or await fr.locator('#lobbyBack').is_visible()
        out['onlineNote'] = await fr.locator('#onlineNote').inner_text()
        await pg.screenshot(path='main_rmb.png')
        out['safeReloadBlocked'] = await pg.evaluate("rsSafeToReload()===false")
        await pg.evaluate("requestCloseRummikubGame()"); await pg.wait_for_timeout(800)
        out['rmbClosed'] = await pg.evaluate("!document.getElementById('rmb-ov')")
        # 회귀: 기존 게임
        await pg.click('#mgLobbyView [data-mg-go="bomb"]'); await pg.wait_for_timeout(300)
        out['bomb'] = await pg.evaluate("!document.getElementById('mgBombView').hidden")
        await pg.evaluate("document.querySelector('[data-mg-go=lobby]').click()")
        await pg.click('#mgLobbyView [data-mg-go="ladder"]'); await pg.wait_for_timeout(300)
        out['ladder'] = await pg.evaluate("!document.getElementById('mgLadderView').hidden")
        await pg.evaluate("openLiarGame()"); await pg.wait_for_timeout(1500)
        out['liarOpen'] = await pg.evaluate("!!document.getElementById('liar-ov')")
        await pg.evaluate("closeLiarGame()")
        out['liarClosed'] = await pg.evaluate("!document.getElementById('liar-ov')")
        out['errors'] = errs
        print(json.dumps(out, ensure_ascii=False, indent=1))
        await b.close()
asyncio.run(main())
