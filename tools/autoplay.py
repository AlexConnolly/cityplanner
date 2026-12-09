# Play a level's reference solution with real mouse and keyboard input, then run it and report the result.
# python tools/autoplay.py <level> [<level> ...]   (dev server on :5199; screenshots go to shots/auto-<level>-*.png)
# RETRY=1 first builds the level's trap (TRAP=<index>, default 0), which must fail or be refused at Start, then edits the design with Undo and builds the solution.
import sys, json, asyncio
from playwright.async_api import async_playwright

ORDER = ['road', 'highway', 'rail', 'path', 'cycle', 'bus', 'station', 'pier', 'airport', 'dock']
import os
DEBUG = os.environ.get("DEBUG") == "1"
RETRY = os.environ.get("RETRY") == "1"
TRAP = int(os.environ.get("TRAP", "0"))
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
    d = await pg.evaluate("({sol: app.game.def.solution, traps: app.game.def.traps || [], tools: app.game.def.tools})")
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

    async def drag(pts):
        # a raised road drawn click by click ramps down at every click, so draw it in one stroke like a player would
        cx, cy = sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)
        await pg.evaluate(f"(() => {{ const g = app.game; g.camTarget = {{ ...g.camTarget, x: {cx}, y: {cy} }}; }})()")
        await pg.wait_for_function("(() => { const g = app.game, c = app.r.cam; return Math.hypot(c.x - g.camTarget.x, c.y - g.camTarget.y) < 0.005; })()", polling=50)
        scr = [await pg.evaluate(f"app.r.worldToScreen({x},{y})") for x, y in pts]
        await pg.mouse.move(*scr[0]); await pg.mouse.down()
        for (x0, y0), (x1, y1) in zip(scr, scr[1:]):
            for k in range(1, 13): await pg.mouse.move(x0 + (x1 - x0) * k / 12, y0 + (y1 - y0) * k / 12)
        await pg.mouse.up(); await pg.wait_for_timeout(120)

    async def tool(t):
        await pg.keyboard.press(str(avail.index(t) + 1)); await pg.wait_for_timeout(60)

    async def build(steps):
        for st in steps:
            if "draw" in st:
                await tool(st["draw"])
                if bool(st.get("raised")) != await pg.evaluate("app.game.raised"):
                    await pg.keyboard.press("q"); await pg.wait_for_timeout(60)
                if st.get("raised") and len(st["pts"]) > 2: await drag(st["pts"])
                else:
                    for p in st["pts"]: await click(*p)
                    await pg.keyboard.press("Escape"); await pg.wait_for_timeout(60)
            elif "stop" in st:
                await tool(st["stop"]); await click(*st["at"])
            elif "incentive" in st:
                await pg.click("[data-hire]"); await pg.wait_for_timeout(100)
            else:
                await pg.keyboard.press("l"); await pg.wait_for_timeout(60)
                for p in st["stops"]: await click(*p)
                await pg.keyboard.press("Enter"); await pg.wait_for_timeout(150)
                lid = await pg.evaluate("app.game.plan.lines.size ? Math.max(...app.game.plan.lines.keys()) : null")
                if lid is None: continue
                if st["line"] == "intercity":
                    await pg.click(f"[data-ic='{lid}']"); await pg.wait_for_timeout(150)
                for _ in range(st["vehicles"] - 1):
                    await pg.click(f"[data-v='{lid}'][data-d='1']"); await pg.wait_for_timeout(60)
            if DEBUG: print("  step", json.dumps(st), "cost", await pg.evaluate("app.game.cost()"))

        if await pg.evaluate("app.game.raised"): await pg.keyboard.press("q")

    async def run(tag):
        built = await pg.evaluate("({cost: app.game.cost(), lines: app.game.plan.lines.size, stops: app.game.plan.stops.size})")
        await pg.evaluate("(() => { const g = app.game, w = g.world; g.camTarget = { ...g.camTarget, x: w.W / 2, y: w.H / 2 }; })()")
        await pg.wait_for_timeout(800)
        await pg.screenshot(path=f"shots/auto-{lvl}{tag}-built.png")
        block = await pg.evaluate("app.game.startBlock()")
        await pg.click("[data-a=start]"); await pg.wait_for_timeout(600)
        if block:
            return {"built": built, "blocked": block, "stillBuilding": await pg.evaluate("app.game.phase === 'build'")}
        warn = await pg.evaluate("document.querySelector('.modal h2')?.textContent || null")
        if warn:
            await pg.screenshot(path=f"shots/auto-{lvl}{tag}-warn.png")
            await pg.click(".modal [data-a=go]"); await pg.wait_for_timeout(400)
        await pg.click("[data-s='8']")
        await pg.wait_for_timeout(9000)
        await pg.screenshot(path=f"shots/auto-{lvl}{tag}-run.png")
        await pg.wait_for_function("app.game.phase === 'done'", polling=1000, timeout=180000)
        await pg.wait_for_timeout(3500)
        await pg.screenshot(path=f"shots/auto-{lvl}{tag}-result.png")
        r = await pg.evaluate("(() => { const r = app.game.result; return { success: r.success, stars: r.stars, cost: r.cost, onTime: r.onTime, total: r.total, why: r.failReasons }; })()")
        return {"built": built, "warning": warn, "result": r}

    out = {}
    if RETRY:
        base = await pg.evaluate("app.game.cost()")
        await build(d["traps"][TRAP] if len(d["traps"]) > TRAP else [])
        out["trap"] = await run("-trap")
        if "blocked" not in out["trap"]:
            await pg.click(".modal [data-a=edit]"); await pg.wait_for_timeout(500)
        for _ in range(80):
            if await pg.evaluate("app.game.cost()") <= base: break
            await pg.click("[data-a=undo]"); await pg.wait_for_timeout(60)
        out["undone"] = await pg.evaluate("app.game.cost()") <= base
    await build(d["sol"])
    out["solution"] = await run("")
    out["nextUnlocked"] = await pg.evaluate(f"(async () => {{ const u = performance.getEntriesByType('resource').map(e => e.name).find(n => n.includes('/src/game/progress.ts')); return (await import(u)).unlocked({lvl + 1}); }})()")
    out["nextButton"] = await pg.evaluate("!!document.querySelector('.modal [data-a=next]')")
    out["errors"] = errs[:3]
    print(lvl, json.dumps(out))
    await pg.close()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--use-angle=d3d11", "--enable-gpu"])
        for lvl in sys.argv[1:]: await play(b, int(lvl))
        await b.close()

asyncio.run(main())
