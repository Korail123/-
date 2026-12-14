import asyncio, json
from playwright.async_api import async_playwright
URL='http://127.0.0.1:8765/rummikub/index.html'
AUTO = """() => { const W = window.__rmb.W, M = window.__rmb.M; if (!W) return 'wait';
  const view = { hand: W.startHand.slice(), table: RmbEngine.cloneTable(W.startTable), melded: W.melded };
  const d = RmbAI.decide(view);
  if (d.type === 'play') { W.table = d.table; const used = new Set(); d.table.forEach(s => s.t.forEach(t => used.add(t))); W.hand = W.startHand.filter(t => !used.has(t)); window.__rmb.render(); return 'play'; }
  return 'draw'; }"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        res = {}
        for n in (2,3,4):
            pg = await b.new_page(viewport={'width':390,'height':844}, has_touch=True, is_mobile=True)
            errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
            await pg.goto(URL); await pg.wait_for_timeout(800)
            await pg.click(f'#sizeSeg button[data-n="{n}"]'); await pg.click('#btnSingle')
            plays=draws=0
            for step in range(4000):
                if await pg.is_visible('#result'): break
                a = await pg.evaluate(AUTO)
                if a=='play':
                    if await pg.is_disabled('#btnPlay'): print('PLAY DISABLED', await pg.inner_text('#msg')); break
                    await pg.click('#btnPlay'); plays+=1
                elif a=='draw':
                    await pg.click('#btnDraw'); draws+=1
                    if await pg.is_visible('#ask'): await pg.click('#askYes')
                await pg.wait_for_timeout(300)
            title = await pg.inner_text('#resTitle') if await pg.is_visible('#result') else 'NOT OVER'
            res[n]={'plays':plays,'draws':draws,'result':title,'errors':errs[:5]}
            if n==4: await pg.screenshot(path='result.png')
            await pg.close()
        print(json.dumps(res, ensure_ascii=False, indent=1))
        await b.close()
asyncio.run(main())
