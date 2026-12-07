"""Tile screenshots into one image: python tools/montage.py out.png a.png b.png c.png d.png"""
import sys
from PIL import Image
out, files = sys.argv[1], sys.argv[2:]
cols = 2
ims = [Image.open(f).convert('RGB') for f in files]
w, h = ims[0].size[0] // 2, ims[0].size[1] // 2
rows = (len(ims) + cols - 1) // cols
sheet = Image.new('RGB', (w * cols, h * rows), (20, 24, 36))
for i, im in enumerate(ims):
    sheet.paste(im.resize((w, h), Image.LANCZOS), ((i % cols) * w, (i // cols) * h))
sheet.save(out)
