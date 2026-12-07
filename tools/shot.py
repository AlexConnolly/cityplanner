# Usage: python tools/shot.py URL out.png [w h] [wait_ms] [js]
import sys, asyncio
from playwright.async_api import async_playwright
async def main():
    url, out = sys.argv[1], sys.argv[2]
    w = int(sys.argv[3]) if len(sys.argv) > 3 else 1600
    h = int(sys.argv[4]) if len(sys.argv) > 4 else 1000
    wait = int(sys.argv[5]) if len(sys.argv) > 5 else 1500
    js = sys.argv[6] if len(sys.argv) > 6 else None
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--use-angle=d3d11", "--enable-gpu"])
        pg = await b.new_page(viewport={"width": w, "height": h})
        logs = []
        pg.on("console", lambda m: logs.append(f"{m.type}: {m.text}"))
        pg.on("pageerror", lambda e: logs.append(f"PAGEERROR: {e}"))
        await pg.goto(url)
        await pg.wait_for_timeout(wait)
        if js:
            r = await pg.evaluate(js)
            if r is not None: print("JS:", r)
            await pg.wait_for_timeout(500)
        await pg.screenshot(path=out)
        for l in logs[-30:]: print(l)
        await b.close()
asyncio.run(main())
