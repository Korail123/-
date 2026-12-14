import asyncio, json
from playwright.async_api import async_playwright
URL='http://127.0.0.1:8767/rummikub/index.html'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width':390,'height':844}, has_touch=True)
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        out={}
        await pg.goto(URL); await pg.wait_for_timeout(800)
        await pg.click('#sizeSeg button[data-n="2"]'); await pg.click('#btnSingle')
        for i in range(60):
            if await pg.evaluate("()=>!!window.__rmb.W"): break
            await pg.wait_for_timeout(400)
        cand = await pg.evaluate("()=>{const W=window.__rmb.W; const c=RmbAI.candidates(W.hand).filter(x=>x.jokers===0); return c.length?c[0].t:null}")
        out['cand']=cand
        before = await pg.evaluate("()=>window.__rmb.W.table.length")
        if cand:
            for t in cand: await pg.click(f'#rack .tile[data-id="{t}"]')
            out['selected'] = await pg.evaluate("()=>document.querySelectorAll('#rack .tile.sel').length")
            await pg.click('#newSet')
            out['afterNewSet'] = await pg.evaluate("()=>({sets:window.__rmb.W.table.length, okNew:document.querySelectorAll('.set.ok.new').length, hand:window.__rmb.W.hand.length})")
            await pg.screenshot(path='manual_newset.png')
            await pg.click('#btnUndo')
            out['afterUndo'] = await pg.evaluate("()=>window.__rmb.W.table.length")
        # 끌어서 새 조합
        t0 = await pg.evaluate("()=>window.__rmb.W.hand[0]")
        src = await pg.locator(f'#rack .tile[data-id="{t0}"]').bounding_box()
        dst = await pg.locator('#newSet').bounding_box()
        await pg.mouse.move(src['x']+15, src['y']+20); await pg.mouse.down()
        for k in range(1,11): await pg.mouse.move(src['x']+15+(dst['x']+30-src['x']-15)*k/10, src['y']+20+(dst['y']+20-src['y']-20)*k/10)
        await pg.mouse.up(); await pg.wait_for_timeout(200)
        out['dragNew'] = await pg.evaluate("()=>({sets:window.__rmb.W.table.length, bad:document.querySelectorAll('.set.bad').length, play:document.getElementById('btnPlay').disabled, msg:document.getElementById('msg').textContent})")
        # 보드에서 거치대로 끌어 되돌리기
        src = await pg.locator(f'#board .tile[data-id="{t0}"]').bounding_box(); dst = await pg.locator('#rack').bounding_box()
        await pg.mouse.move(src['x']+10, src['y']+10); await pg.mouse.down()
        for k in range(1,11): await pg.mouse.move(src['x']+10+(dst['x']+60-src['x'])*k/10, src['y']+10+(dst['y']+30-src['y'])*k/10)
        await pg.mouse.up(); await pg.wait_for_timeout(200)
        out['dragBack'] = await pg.evaluate("()=>({sets:window.__rmb.W.table.length, inHand: window.__rmb.W.hand.includes(%d)})" % t0)
        # 정렬
        await pg.click('#sortGroup')
        out['sortGroup'] = await pg.evaluate("()=>{const ids=[...document.querySelectorAll('#rack .tile')].map(e=>+e.dataset.id); const r=RmbEngine.sortHand(window.__rmb.W.hand,'group').order; return JSON.stringify(ids)===JSON.stringify(r)}")
        await pg.click('#sortRun')
        out['sortRun'] = await pg.evaluate("()=>{const ids=[...document.querySelectorAll('#rack .tile')].map(e=>+e.dataset.id); const r=RmbEngine.sortHand(window.__rmb.W.hand,'run').order; return JSON.stringify(ids)===JSON.stringify(r)}")
        # 수동 정렬: 첫 타일을 끝으로
        first = await pg.evaluate("()=>+document.querySelector('#rack .tile').dataset.id")
        rows = pg.locator('#rack .row').nth(1); rb = await rows.bounding_box()
        src = await pg.locator(f'#rack .tile[data-id="{first}"]').bounding_box()
        await pg.mouse.move(src['x']+10, src['y']+10); await pg.mouse.down()
        for k in range(1,11): await pg.mouse.move(src['x']+10+(rb['x']+rb['width']-src['x'])*k/10, src['y']+10+(rb['y']+20-src['y'])*k/10)
        await pg.mouse.up(); await pg.wait_for_timeout(200)
        out['manualMoveLast'] = await pg.evaluate("()=>+[...document.querySelectorAll('#rack .tile')].pop().dataset.id===%d" % first)
        out['handSameSet'] = await pg.evaluate("()=>{const ids=[...document.querySelectorAll('#rack .tile')].map(e=>+e.dataset.id).sort((a,b)=>a-b); return JSON.stringify(ids)===JSON.stringify(window.__rmb.W.hand.slice().sort((a,b)=>a-b))}")
        out['errors']=errs
        print(json.dumps(out, ensure_ascii=False, indent=1))
        # 화면 크기별
        for (w,h,name) in [(360,740,'s360'),(430,932,'s430'),(844,390,'land'),(1280,800,'pc')]:
            await pg.set_viewport_size({'width':w,'height':h}); await pg.wait_for_timeout(700); await pg.screenshot(path=name+'.png')
        await b.close()
asyncio.run(main())
