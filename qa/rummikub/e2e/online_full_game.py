import asyncio, json, subprocess, sys
from playwright.async_api import async_playwright
N = int(sys.argv[1]) if len(sys.argv) > 1 else 2
PSQL = ['psql','-h','/tmp/pg','-p','5433','-U','postgres','-d','t1','-qtA','-v','ON_ERROR_STOP=1']
def rpc(body):
    p = json.loads(body)['p']
    lit = json.dumps(p).replace("'", "''")
    out = subprocess.run(PSQL + ['-c', f"set role anon; select public.app_rmb('{lit}'::jsonb)"], capture_output=True, text=True)
    return out.stdout.strip() or json.dumps({'success': False, 'message': out.stderr[:200]})
AUTO = """() => { const f = document.querySelector('iframe'); if (!f) return 'gone'; const w = f.contentWindow; const W = w.__rmb.W; if (!W) return 'wait';
  const d = w.RmbAI.decide({ hand: W.startHand.slice(), table: w.RmbEngine.cloneTable(W.startTable), melded: W.melded });
  if (d.type === 'play') { W.table = d.table; const u = new Set(); d.table.forEach(s => s.t.forEach(t => u.add(t))); W.hand = W.startHand.filter(t => !u.has(t)); w.__rmb.render(); return 'play'; }
  return 'draw'; }"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pages = []; leaks = []; errs = []
        for i in range(N):
            ctx = await b.new_context(viewport={'width':390,'height':844}, has_touch=True)
            emp = 'E%d' % (i+1)
            async def handle(route, emp=emp):
                body = route.request.post_data
                txt = await asyncio.get_event_loop().run_in_executor(None, rpc, body)
                # 정보 보호 검사: 응답에 남의 손패·풀이 있는지
                try:
                    j = json.loads(txt); g = (j or {}).get('game') or {}
                    if 'pool' in g: leaks.append('pool')
                    for h in g.get('hands', []):
                        if 'tiles' in h: leaks.append('hands.tiles')
                    if any(k in txt for k in ['"emp"', '"E1"', '"E2"', '"E3"', '"E4"']): leaks.append('emp-id')
                except Exception as e: errs.append('parse '+str(e))
                await route.fulfill(status=200, content_type='application/json', body=txt)
            await ctx.route('https://abcdtest.supabase.co/**', handle)
            pg = await ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto(f'http://127.0.0.1:8766/harness.html?emp={emp}'); pages.append(pg)
        await asyncio.sleep(2)
        f0 = pages[0].frame_locator('iframe')
        await f0.locator(f'#sizeSeg button[data-n="{N}"]').click()
        await f0.locator('#btnCreate').click(); await asyncio.sleep(1.5)
        code = await f0.locator('#roomCode').inner_text()
        for pg in pages[1:]:
            fl = pg.frame_locator('iframe'); await fl.locator('#codeIn').fill(code); await fl.locator('#btnJoin').click(); await asyncio.sleep(1)
        await asyncio.sleep(2)
        await pages[0].screenshot(path=f'online_room{N}.png')
        await f0.locator('#btnStart').click(); await asyncio.sleep(2.5)
        await pages[1].screenshot(path=f'online_game{N}.png')
        moves = 0
        for step in range(1500):
            done = 0
            for pg in pages:
                fl = pg.frame_locator('iframe')
                if await fl.locator('#result').is_visible(): done += 1; continue
                a = await pg.evaluate(AUTO)
                if a == 'play':
                    if await fl.locator('#btnPlay').is_disabled(): errs.append('play disabled: ' + await fl.locator('#msg').inner_text()); a = 'draw'
                    else: await fl.locator('#btnPlay').click(); moves += 1
                if a == 'draw':
                    await fl.locator('#btnDraw').click(); moves += 1
                    if await fl.locator('#ask').is_visible(): await fl.locator('#askYes').click()
                    await asyncio.sleep(0.4)
            if done == N: break
            await asyncio.sleep(0.25)
        titles = [await pg.frame_locator('iframe').locator('#resTitle').inner_text() for pg in pages]
        await pages[0].screenshot(path=f'online_result{N}.png')
        stats = subprocess.run(PSQL + ['-c', "select coalesce(sum(games),0)||'/'||coalesce(sum(wins),0) from rmb.stats"], capture_output=True, text=True).stdout.strip()
        print(json.dumps({'players': N, 'code': code, 'moves': moves, 'titles': titles, 'leaks': sorted(set(leaks)), 'errors': errs[:8], 'stats': stats}, ensure_ascii=False))
        await b.close()
asyncio.run(main())
