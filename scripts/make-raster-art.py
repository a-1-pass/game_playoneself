from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter
import random, math

OUT = Path(__file__).resolve().parents[1] / 'assets'
OUT.mkdir(exist_ok=True)

def field(name, base, light, dark, flower):
    r = random.Random(28)
    n = 768
    small = Image.new('RGB', (48,48))
    small.putdata([tuple(max(0,min(255,v+r.randint(-7,7))) for v in base) for _ in range(48*48)])
    im = small.resize((n,n), Image.Resampling.BICUBIC).convert('RGBA')
    d = ImageDraw.Draw(im, 'RGBA')
    # Repeat edge decorations across tile boundaries.
    def wrapped(x,y,fn):
        for ox in (-n,0,n):
            for oy in (-n,0,n):
                if -45 < x+ox < n+45 and -45 < y+oy < n+45: fn(x+ox,y+oy)
    for i in range(2600):
        x,y=r.randrange(n),r.randrange(n)
        col=light if i%3 else dark
        d.line((x,y,x+r.randint(1,5),y-r.randint(0,2)),fill=(*col,42),width=1)
    for i in range(120):
        x,y=r.randrange(n),r.randrange(n)
        def tuft(x,y):
            d.ellipse((x-8,y-2,x+9,y+3),fill=(*dark,65))
            for dx,h in [(-7,5),(-3,9),(1,12),(5,8),(8,5)]:
                d.polygon([(x-2,y),(x+dx,y-h),(x+3,y)],fill=(*light,115))
        wrapped(x,y,tuft)
    for i in range(32):
        x,y=r.randrange(n),r.randrange(n)
        def bloom(x,y):
            d.line((x,y+2,x-1,y-6),fill=(*dark,150),width=2)
            for dx,dy in [(0,-4),(4,-1),(2,3),(-3,3),(-4,-1)]:
                d.ellipse((x+dx-2,y-7+dy-2,x+dx+2,y-7+dy+2),fill=(*flower,210))
            d.ellipse((x-2,y-9,x+2,y-5),fill=(255,211,95,255))
        wrapped(x,y,bloom)
    for i in range(20):
        x,y=r.randrange(n),r.randrange(n)
        def stone(x,y):
            d.ellipse((x-9,y-2,x+10,y+4),fill=(*dark,85))
            d.polygon([(x-7,y),(x-4,y-6),(x+3,y-8),(x+8,y-2),(x+5,y+2),(x-4,y+2)],fill=(*light,150))
            d.line((x-4,y-5,x+2,y-6,x+5,y-3),fill=(230,239,218,95),width=1)
        wrapped(x,y,stone)
    im.convert('RGB').save(OUT / (name+'.png'),optimize=True)

field('forest',(111,171,71),(164,210,103),(61,115,51),(255,226,146))
field('crypt',(76,70,105),(121,109,153),(46,41,72),(180,155,235))
field('tundra',(132,178,196),(205,226,231),(80,133,158),(232,247,255))

# High-resolution raster interface icons.
S=192
def icon(name, kind, color):
    im=Image.new('RGBA',(S,S))
    d=ImageDraw.Draw(im)
    ink=(40,48,53,255)
    def ellipse(box,fill,outline=None,w=1): d.ellipse(box,fill=fill,outline=outline,width=w)
    def poly(points,fill): d.polygon(points,fill=fill)
    if kind=='coin':
        ellipse((29,29,163,170),(139,83,29,255),ink,7)
        ellipse((29,20,163,154),color,ink,7)
        ellipse((46,37,146,137),None,(255,233,160,255),5)
        poly([(96,48),(119,87),(96,120),(73,87)],(255,231,151,255))
    elif kind=='pause':
        for x in (54,108):
            d.rounded_rectangle((x,42,x+30,150),radius=9,fill=color,outline=ink,width=5)
    elif kind=='heart':
        pts=[(96,159),(31,94),(28,63),(41,43),(64,37),(82,44),(96,60),(111,44),(130,37),(152,44),(164,63),(161,94)]
        poly(pts,ink)
        poly([(96,149),(39,91),(36,65),(48,49),(66,46),(82,53),(96,71),(113,53),(130,46),(149,50),(156,66),(153,89)],color)
        d.line((48,66,56,56,70,54),fill=(255,220,204,255),width=5)
    elif kind=='play':
        poly([(53,30),(153,96),(53,162)],ink)
        poly([(61,44),(141,96),(61,148)],color)
    elif kind=='gear':
        for a in range(0,360,45):
            t=math.radians(a); x=96+58*math.cos(t); y=96+58*math.sin(t)
            ellipse((x-16,y-16,x+16,y+16),ink)
        ellipse((38,38,154,154),color,ink,6)
        ellipse((72,72,120,120),(43,62,64,255),ink,4)
    elif kind=='star':
        pts=[]
        for j in range(10):
            a=-math.pi/2+j*math.pi/5; rad=72 if j%2==0 else 33
            pts.append((96+rad*math.cos(a),96+rad*math.sin(a)))
        poly(pts,ink)
        pts=[(96+(x-96)*.89,96+(y-96)*.89) for x,y in pts]
        poly(pts,color)
    else:
        poly([(96,23),(153,77),(96,168),(39,77)],ink)
        poly([(96,32),(144,78),(96,155),(48,78)],color)
        poly([(96,32),(96,78),(48,78)],(220,249,238,255))
        poly([(96,78),(144,78),(96,155)],(46,137,151,255))
    im.resize((64,64),Image.Resampling.LANCZOS).save(OUT/('icon-'+name+'.png'),optimize=True)

for n,k,c in [
    ('coin','coin',(246,183,66,255)),('pause','pause',(245,226,172,255)),
    ('heart','heart',(238,92,91,255)),('play','play',(91,193,132,255)),
    ('settings','gear',(146,185,178,255)),('star','star',(255,197,75,255)),
    ('gem','gem',(94,200,198,255)),('skill','star',(255,171,65,255))]:
    icon(n,k,c)

# A landscape illustration for the title card.
im=Image.new('RGB',(1200,360))
d=ImageDraw.Draw(im)
for y in range(360):
    t=y/360
    d.line((0,y,1200,y),fill=tuple(int(a*(1-t)+b*t) for a,b in zip((89,174,188),(241,217,148))))
d.ellipse((814,30,924,140),fill=(255,230,153))
for x,y,scale in [(70,49,1),(390,27,.7),(1000,71,.8)]:
    for dx,dy,rx,ry in [(0,0,50,12),(24,-9,25,16),(-25,-5,24,12)]:
        d.ellipse((x+(dx-rx)*scale,y+(dy-ry)*scale,x+(dx+rx)*scale,y+(dy+ry)*scale),fill=(222,235,201))
r=random.Random(7)
for y,col,amp in [(177,(91,147,135),36),(215,(64,125,101),29),(264,(49,103,75),23),(315,(39,82,60),16)]:
    pts=[(x,y+amp*math.sin(x/115+y)+amp*.4*math.sin(x/51)) for x in range(0,1201,5)]
    d.polygon(pts+[(1200,360),(0,360)],fill=col)
    for x in range(0,1200, r.randint(20,32)):
        yy=y+amp*math.sin(x/115+y)+amp*.4*math.sin(x/51)+8
        h=r.randint(10,27)
        d.polygon([(x,yy-h),(x-h*.35,yy),(x+h*.35,yy)],fill=tuple(max(0,v-12) for v in col))
im.save(OUT/'title-landscape.png',optimize=True)
