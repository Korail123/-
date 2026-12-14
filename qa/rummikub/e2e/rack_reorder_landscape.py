import asyncio, json
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        out={}
        for (w,h,tag) in [(390,844,'rot'),(844,390,'nat')]:
            pg = await b.new_page(viewport={'width':w,'height':h})
            await pg.goto('http://127.0.0.1:8767/rummikub/index.html'); await pg.wait_for_timeout(700)
            await pg.click('#sizeSeg button[data-n="2"]'); await pg.click('#btnSingle')
            for i in range(60):
                if await pg.evaluate("()=>!!window.__rmb.W"): break
                await pg.wait_for_timeout(400)
            turned = await pg.evaluate("()=>document.getElementById('rot').classList.contains('turned')")
            first = await pg.evaluate("()=>+document.querySelector('#rack .tile').dataset.id")
            last = await pg.evaluate("()=>+[...document.querySelectorAll('#rack .tile')].pop().dataset.id")
            s = await pg.locator(f'#rack .tile[data-id="{first}"]').bounding_box(); d = await pg.locator(f'#rack .tile[data-id="{last}"]').bounding_box()
            sx, sy = s['x']+s['width']/2, s['y']+s['height']/2
            # 로컬 오른쪽으로 25px: 회전이면 화면 아래(+y)
            tx, ty = d['x']+d['width']/2, d['y']+d['height']/2
            if turned: ty += 25
            else: tx += 25
            await pg.mouse.move(sx, sy); await pg.mouse.down(); await pg.wait_for_timeout(450)
            for k in range(1,13): await pg.mouse.move(sx+(tx-sx)*k/12, sy+(ty-sy)*k/12)
            await pg.mouse.up(); await pg.wait_for_timeout(200)
            moved = await pg.evaluate("()=>+[...document.querySelectorAll('#rack .tile')].pop().dataset.id")
            # 거치대 옆으로 밀기 = 스크롤(타일 많게: 10장 뽑기)
            out[tag] = {'turned': turned, 'manualMoveLast': moved == first}
            await pg.close()
        print(json.dumps(out))
        await b.close()
asyncio.run(main())
