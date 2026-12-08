# Play a level's reference solution with real mouse and keyboard input, then run it and report the result.
# python tools/autoplay.py <level> [<level> ...]   (dev server on :5199; screenshots go to shots/auto-<level>-*.png)
import sys, json, asyncio
from playwright.async_api import async_playwright

ORDER = ['road', 'highway', 'rail', 'path', 'bus', 'station', 'pier', 'airport']
import os
DEBUG = os.environ.get("DEBUG") == "1"
SAFE = (330, 140, 1270, 740)  # screen rect clear of the HUD panels

async def play(b, lvl):
    pg = await b.new_page(viewport={"width": 1600, "height": 900})
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    await pg.goto("http://localhost:5199/")
    await pg.evaluate("localStorage.clear()")
    await pg.reload(); await pg.wait_for_timeout(1200)
    await pg.evaluate(f"(async () => {{ const m = await import('/src/game/levels/index.ts'); app.startLevel(m.levelById({lvl}), false); }})()")
    await pg.wait_for_timeout(900)
    await pg.screenshot(path=f"shots/auto-{lvl}-brief.png")
    await pg.click(".modal .btn.primary"); await pg.wait_for_timeout(500)
    d = await pg.evaluate("({sol: app.game.def.solution, tools: app.game.def.tools})")
    avail = [t for t in ORDER if t in d["tools"]]

    async def at(wx, wy):
        x, y = await pg.evaluate(f"app.r.worldToScreen({wx},{wy})")
        if not (SAFE[0] < x < SAFE[2] and SAFE[1] < y < SAFE[3]):
            await pg.evaluate(f"(() => {{ const g = app.game; g.camTarget = {{ ...g.camTarget, x: {wx}, y: {wy} }}; }})()")
            await pg.wait_for_function("(() => { const g = app.game, c = app.r.cam; return Math.hypot(c.x - g.camTarget.x, c.y - g.camTarget.y) < 0.005; })()", polling=50)
            x, y = await pg.evaluate(f"app.r.worldToScreen({wx},{wy})")
        return x, y

    async def click(wx, wy):
        x, y = await at(wx, wy)
        await pg.mouse.move(x, y); await pg.wait_for_timeout(40)
        await pg.mouse.click(x, y); await pg.wait_for_timeout(90)

    async def tool(t):
        await pg.keyboard.press(str(avail.index(t) + 1)); await pg.wait_for_timeout(60)

    for st in d["sol"]:
        if "draw" in st:
            await tool(st["draw"])
            if bool(st.get("raised")) != await pg.evaluate("app.game.raised"):
                await pg.keyboard.press("q"); await pg.wait_for_timeout(60)
            for p in st["pts"]: await click(*p)
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(60)
        elif "stop" in st:
            await tool(st["stop"]); await click(*st["at"])
        else:
            await pg.keyboard.press("l"); await pg.wait_for_timeout(60)
            for p in st["stops"]: await click(*p)
            await pg.keyboard.press("Enter"); await pg.wait_for_timeout(150)
            lid = await pg.evaluate("Math.max(...app.game.plan.lines.keys())")
            if st["line"] == "intercity":
                await pg.click(f"[data-ic='{lid}']"); await pg.wait_for_timeout(150)
            for _ in range(st["vehicles"] - 1):
                await pg.click(f"[data-v='{lid}'][data-d='1']"); await pg.wait_for_timeout(60)
        if DEBUG: print("  step", json.dumps(st), "cost", await pg.evaluate("app.game.cost()"))

    if await pg.evaluate("app.game.raised"): await pg.keyboard.press("q")
    built = await pg.evaluate("({cost: app.game.cost(), lines: app.game.plan.lines.size, stops: app.game.plan.stops.size})")
    await pg.evaluate("(() => { const g = app.game, w = g.world; g.camTarget = { ...g.camTarget, x: w.W / 2, y: w.H / 2 }; })()")
    await pg.wait_for_timeout(800)
    await pg.screenshot(path=f"shots/auto-{lvl}-built.png")
    await pg.click("[data-a=start]"); await pg.wait_for_timeout(600)
    warn = await pg.evaluate("document.querySelector('.modal h2')?.textContent || null")
    if warn:
        await pg.screenshot(path=f"shots/auto-{lvl}-warn.png")
        await pg.click(".modal [data-a=go]"); await pg.wait_for_timeout(400)
    await pg.click("[data-s='8']")
    await pg.wait_for_timeout(9000)
    await pg.screenshot(path=f"shots/auto-{lvl}-run.png")
    await pg.wait_for_function("app.game.phase === 'done'", polling=1000, timeout=180000)
    await pg.wait_for_timeout(3500)
    await pg.screenshot(path=f"shots/auto-{lvl}-result.png")
    r = await pg.evaluate("(() => { const r = app.game.result; return { success: r.success, stars: r.stars, cost: r.cost, onTime: r.onTime, total: r.total }; })()")
    print(lvl, json.dumps({"built": built, "warning": warn, "result": r, "errors": errs[:3]}))
    await pg.close()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--use-angle=d3d11", "--enable-gpu"])
        for lvl in sys.argv[1:]: await play(b, int(lvl))
        await b.close()

asyncio.run(main())
