# Drive the game: python tools/play.py <level> <out-prefix> [steps-json]
# steps: [["drag", wx0, wy0, wx1, wy1], ["click", wx, wy], ["key", "q"], ["start"], ["shot", "name"], ["wait", ms]]
import sys, json, asyncio
from playwright.async_api import async_playwright

async def main():
    lvl = int(sys.argv[1]); out = sys.argv[2]
    steps = json.loads(sys.argv[3]) if len(sys.argv) > 3 else []
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--use-angle=d3d11", "--enable-gpu", "--autoplay-policy=no-user-gesture-required"])
        pg = await b.new_page(viewport={"width": 1600, "height": 900})
        logs = []
        pg.on("console", lambda m: logs.append(f"{m.type}: {m.text}") if m.type in ("error", "warning") else None)
        pg.on("pageerror", lambda e: logs.append(f"PAGEERROR: {e}"))
        await pg.goto("http://localhost:5199/")
        await pg.wait_for_timeout(1500)
        await pg.evaluate(f"localStorage.clear(); const L = app.constructor; ")
        await pg.evaluate(f"(async () => {{ const m = await import('/src/game/levels/index.ts'); app.startLevel(m.levelById({lvl}), false); }})()")
        await pg.wait_for_timeout(800)
        async def scr(wx, wy):
            return await pg.evaluate(f"app.r.worldToScreen({wx},{wy})")
        for st in steps:
            k = st[0]
            if k == "closemodal":
                await pg.click(".modal .btn.primary"); await pg.wait_for_timeout(400)
            elif k == "drag":
                a = await scr(st[1], st[2]); c = await scr(st[3], st[4])
                await pg.mouse.move(a[0], a[1]); await pg.mouse.down()
                n = 20
                for i in range(1, n + 1):
                    await pg.mouse.move(a[0] + (c[0]-a[0])*i/n, a[1] + (c[1]-a[1])*i/n); await pg.wait_for_timeout(16)
                if len(st) > 5 and st[5] == "hold":
                    continue
                await pg.mouse.up()
            elif k == "rdrag":
                a = await scr(st[1], st[2]); c = await scr(st[3], st[4])
                await pg.mouse.move(a[0], a[1]); await pg.mouse.down(button="right")
                for i in range(1, 11):
                    await pg.mouse.move(a[0] + (c[0]-a[0])*i/10, a[1] + (c[1]-a[1])*i/10); await pg.wait_for_timeout(16)
                await pg.mouse.up(button="right")
            elif k == "move":
                a = await scr(st[1], st[2]); await pg.mouse.move(a[0], a[1])
            elif k == "click":
                a = await scr(st[1], st[2]); await pg.mouse.click(a[0], a[1])
            elif k == "key":
                await pg.keyboard.press(st[1])
            elif k == "start":
                await pg.evaluate("app.tryStart()")
            elif k == "speed":
                await pg.evaluate(f"app.game.speed = {st[1]}")
            elif k == "wait":
                await pg.wait_for_timeout(st[1])
            elif k == "until_done":
                for _ in range(400):
                    ph = await pg.evaluate("app.game.phase")
                    if ph == "done": break
                    await pg.wait_for_timeout(250)
                await pg.wait_for_timeout(2500)
            elif k == "eval":
                r = await pg.evaluate(st[1]); print("EVAL:", r)
            elif k == "shot":
                await pg.screenshot(path=f"{out}-{st[1]}.png")
        for l in logs[-20:]: print(l)
        await b.close()
asyncio.run(main())
