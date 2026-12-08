# Usage: python tools/layout.py [levels...]  — fails if bottom HUD panels overlap or leave the screen
import sys, asyncio
from playwright.async_api import async_playwright

LEVELS = [int(a) for a in sys.argv[1:]] or [1, 11, 27, 43, 50]
SIZES = [(1280, 720), (1366, 768), (1600, 900), (1920, 1080)]
JS = """() => {
  const els = [...document.querySelectorAll('#side > .panel:not(.hidden), #toolbar > .panel, #go > *')];
  const r = els.map((e) => { const b = e.getBoundingClientRect(); return { n: e.id || e.className, l: b.left, r: b.right, t: b.top, b: b.bottom }; });
  const bad = [];
  for (const a of r) if (a.l < 0 || a.r > innerWidth || a.b > innerHeight) bad.push(`${a.n} off screen`);
  for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) {
    const a = r[i], b = r[j];
    if (a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1) bad.push(`${a.n} overlaps ${b.n}`);
  }
  return bad;
}"""

async def main():
    fails = 0
    async with async_playwright() as p:
        b = await p.chromium.launch()
        for w, h in SIZES:
            pg = await b.new_page(viewport={"width": w, "height": h})
            for lv in LEVELS:
                await pg.goto(f"http://localhost:5199/?level={lv}&sol=1")
                await pg.wait_for_timeout(1500)
                bad = await pg.evaluate(JS)
                print(f"{w}x{h} L{lv}: {'ok' if not bad else '; '.join(bad)}")
                fails += bool(bad)
            await pg.close()
        await b.close()
    sys.exit(1 if fails else 0)

asyncio.run(main())
