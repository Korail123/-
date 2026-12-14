# RMB-UX-02: 내기 버튼 없이 손패 → 테이블 끌어 놓기만으로 내고 "턴 종료"로 확정 (회전 가로 화면)
import asyncio, json
from playwright.async_api import async_playwright
URL='http://127.0.0.1:8767/rummikub/index.html'
async def drag(pg, src, dst, hold=0):
    await pg.mouse.move(*src); await pg.mouse.down()
    if hold: await pg.wait_for_timeout(hold)
    for k in range(1, 15): await pg.mouse.move(src[0]+(dst[0]-src[0])*k/14, src[1]+(dst[1]-src[1])*k/14)
    await pg.mouse.up(); await pg.wait_for_timeout(150)
def center(b): return (b['x']+b['width']/2, b['y']+b['height']/2)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        out = {}
        for (w,h,tag) in [(390,844,'rotated'),(844,390,'landscape')]:
            pg = await b.new_page(viewport={'width':w,'height':h}); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto(URL); await pg.wait_for_timeout(700)
            await pg.click('#sizeSeg button[data-n="2"]'); await pg.click('#btnSingle')
            r = {'noPlayButton': await pg.locator('#btnPlay').count() == 0}
            for i in range(80):
                if await pg.evaluate("()=>!!window.__rmb.W"): break
                await pg.wait_for_timeout(400)
            r['drawLabel'] = await pg.inner_text('#btnDraw')
            # 손패에서 30점 이상 조합 찾기(없으면 아무 조합)
            cand = await pg.evaluate("""()=>{const W=window.__rmb.W; const c=RmbAI.candidates(W.hand).filter(x=>x.jokers===0)
              .map(x=>({t:x.t,v:RmbEngine.analyzeSet(x).value})).sort((a,b)=>b.v-a.v); return c.length?c[0]:null}""")
            r['cand'] = cand
            if cand:
                first = cand['t'][0]
                bw = await pg.locator('#boardWrap').bounding_box()
                await drag(pg, center(await pg.locator(f'#rack .tile[data-id="{first}"]').bounding_box()), (bw['x']+bw['width']*0.7, bw['y']+bw['height']*0.6))
                r['afterFirst'] = await pg.evaluate("()=>window.__rmb.W.table.length - window.__rmb.W.startTable.length")
                for t in cand['t'][1:]:
                    setEl = pg.locator(f'#board .tile[data-id="{first}"]').locator('xpath=..')
                    await drag(pg, center(await pg.locator(f'#rack .tile[data-id="{t}"]').bounding_box()), center(await setEl.bounding_box()))
                r['setTiles'] = await pg.evaluate(f"()=>window.__rmb.W.table.find(s=>s.t.includes({first})).t.length")
                r['btnAfter'] = await pg.inner_text('#btnDraw'); r['msg'] = await pg.inner_text('#msg')
                n0 = await pg.evaluate("()=>window.__rmb.W.hand.length")
                if r['btnAfter'] == '턴 종료':
                    await pg.click('#btnDraw'); await pg.wait_for_timeout(400)
                    r['committed'] = await pg.evaluate(f"()=>window.__rmb.M.table.some(s=>s.t.includes({first}))")
                else:
                    await pg.click('#btnDraw'); await pg.wait_for_timeout(200)
                    r['askShown'] = await pg.is_visible('#ask')
            r['errors'] = errs
            out[tag] = r; await pg.close()
        print(json.dumps(out, ensure_ascii=False, indent=1))
        await b.close()
asyncio.run(main())
