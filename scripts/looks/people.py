#!/usr/bin/env python3
"""Draws the everyday people of the original looks: one body and face, told apart by the table PEOPLE.

  python3 scripts/looks/people.py    writes look-<name>.svg here and the points of their faces in
                                     frontend/src/lib/avatars/peopleFaces.json
  node scripts/looks/render.mjs      then turns the drawings into the pictures the stage uses

The same table always gives the same files. See docs/Original-Looks.md.
"""
import json
import os
import random

INK='#2a1a14'; SKIN='#d79a6e'; SHADE='#b97a50'; HAIR='#2b1c17'; HAIR2='#4a3128'
OUT=os.path.dirname(os.path.abspath(__file__))
FACES=os.path.join(OUT,'../../frontend/src/lib/avatars/peopleFaces.json')
def P(d,fill='none',s=INK,w=8,x=''): return f'<path d="{d}" fill="{fill}" stroke="{s}" stroke-width="{w}" stroke-linejoin="round" stroke-linecap="round" {x}/>'
def F(d,fill,x=''): return f'<path d="{d}" fill="{fill}" {x}/>'
def hand(x,y,rot,flip=1,c=SKIN,fist=False):
    # Palm at 0,0, fingers up. Lines first in ink, then in skin, so the fingers stay apart.
    if fist: fingers=[((-17,-8),(-19,-54)),((-5,-12),(-6,-64)),((8,-10),(8,-60)),((20,-4),(22,-46))]; th=((-18,14),(-40,-22))
    else: fingers=[((-18,-10),(-30,-62)),((-5,-14),(-8,-76)),((9,-12),(15,-70)),((21,-4),(36,-50))]; th=((-18,14),(-54,-14))
    g=f'<g transform="translate({x} {y}) rotate({rot}) scale({flip} 1)">'
    L=lambda a,b,s,w:P(f'M{a[0]} {a[1]} L{b[0]} {b[1]}',s=s,w=w)
    palm='M-27 -14 Q0 -26 28 -10 Q34 22 18 42 L-16 42 Q-34 20 -27 -14Z'
    ink=g+P(palm,c,w=15)+''.join(L(a,b,INK,32) for a,b in fingers)+L(*th,INK,34)+'</g>'
    o=g+''.join(L(a,b,c,18) for a,b in fingers)+L(*th,c,20)+F(palm,c)
    o+=P('M-14 12 Q0 22 18 8',s=SHADE,w=4)+'</g>'
    return ink,o
FACE='M334 270 C330 330 336 385 358 425 C380 464 415 486 450 486 C485 486 520 464 542 425 C564 385 570 330 566 270 C566 190 510 165 450 165 C390 165 334 190 334 270Z'
def curls(cs,seed,r=1):
    random.seed(seed); a=''.join(f'<circle cx="{x}" cy="{y}" r="{q+7}" fill="{INK}"/>' for x,y,q in cs)
    a+=''.join(f'<circle cx="{x}" cy="{y}" r="{q}" fill="{HAIR}"/>' for x,y,q in cs)
    for x,y,q in cs:
        for _ in range(2):
            t=random.random()*360; k=q*.55; px,py=x+random.uniform(-.25,.25)*q,y+random.uniform(-.25,.25)*q
            a+=P(f'M{px-k:.1f} {py:.1f} A{k:.1f} {k:.1f} 0 1 1 {px:.1f} {py+k:.1f}',s=HAIR2,w=4,x=f'transform="rotate({t:.0f} {px:.1f} {py:.1f})"')
    return a
def hair(kind):
    if kind=='curly':
        back=[(338,232,34),(322,276,28),(326,318,22),(562,232,34),(578,276,28),(574,318,22),(352,186,40),(392,150,42),(450,134,46),(508,150,42),(548,186,40)]
        front=[(362,214,27),(396,196,27),(432,186,28),(470,186,28),(506,196,27),(540,214,27)]
        return curls(back,3), curls(front,7).replace(f'fill="{INK}"','fill="none"')
    top=P('M330 334 C314 270 316 214 338 182 C366 138 408 128 450 128 C492 128 534 138 562 182 C584 214 586 270 570 334 L554 330 C557 292 552 266 538 246 C500 224 400 224 362 246 C348 266 343 292 346 330Z',HAIR)
    if kind=='slick':
        top=P('M330 334 C314 262 312 196 350 154 C392 112 520 116 556 160 C586 200 584 262 570 334 L554 330 C557 292 554 262 540 238 C500 206 420 204 366 238 C348 264 343 292 346 330Z',HAIR)
        for i in range(5): top+=P(f'M{372+i*32} {226-6*min(i,4-i)} Q{388+i*30} 168 {420+i*26} 146',s=HAIR2,w=5)
    else:
        random.seed(5)
        for _ in range(34):
            x=random.uniform(372,520); y=random.uniform(158,216); top+=P(f'M{x:.0f} {y:.0f} q3 -7 7 -8',s=HAIR2,w=4)
    return '',top
def beard(kind):
    if kind=='none': return ''
    low={'short':0,'full':18,'stubble':-2}[kind]
    d=(f'M335 318 C334 385 350 434 378 464 C400 {486+low} 425 {497+low} 450 {497+low} C475 {497+low} 500 {486+low} 522 464 C550 434 566 385 565 318 '
       'L551 332 C550 366 540 390 512 400 C492 384 466 380 450 390 C434 380 408 384 388 400 C360 390 350 366 349 332Z')
    hole='M396 420 C420 406 436 404 450 409 C464 404 480 406 504 420 C492 444 474 450 450 450 C426 450 408 444 396 420Z'
    if kind=='stubble': return '<g clip-path="url(#f)">'+F(d+hole,'#6b452f','fill-rule="evenodd" opacity=".38"')+'</g>'+P(FACE)
    o=F(d+hole,HAIR,'fill-rule="evenodd"')+P(f'M335 318 C334 385 350 434 378 464 C400 {486+low} 425 {497+low} 450 {497+low} C475 {497+low} 500 {486+low} 522 464 C550 434 566 385 565 318',w=8)
    o+=F('M438 449 h24 l-6 18 h-12Z',HAIR)
    random.seed(9)
    n=40 if kind=='full' else 26
    for _ in range(n):
        t=random.uniform(-1,1); x=450+t*88; y=470+low*.6-abs(t)**2*48+random.uniform(-9,9)
        o+=P(f'M{x:.0f} {y:.0f} q{-4*t:.0f} 6 {-7*t:.0f} 10',s=HAIR2,w=4)
    return o
def head(k):
    back,front=hair(k['hair']); smile=k.get('smile',10)
    o='<g>'+back
    for s in (1,-1):
        o+=f'<g transform="translate(450 0) scale({s} 1) translate(-450 0)">'+P('M338 292 C312 276 304 300 310 330 C314 356 328 368 342 358Z',SKIN)+P('M326 308 Q316 320 328 340',s=SHADE,w=5)+'</g>'
    o+=P(FACE,SKIN)+f'<clipPath id="f"><path d="{FACE}"/></clipPath><g clip-path="url(#f)">'
    o+=F('M560 170 L600 500 L450 500 C530 450 548 360 532 240Z',SHADE,'opacity=".55"')
    o+='<ellipse cx="376" cy="362" rx="24" ry="14" fill="#d4774f" opacity=".35"/><ellipse cx="520" cy="362" rx="22" ry="14" fill="#c9683f" opacity=".35"/></g>'
    o+=beard(k['beard'])+front
    # Eyes: almond, with a heavy upper lid.
    for cx in (402,498):
        o+=F(f'M{cx-29} 310 Q{cx} 276 {cx+29} 310 Q{cx} 338 {cx-29} 310Z','#fffaf2')
        o+=f'<circle cx="{cx}" cy="308" r="14.5" fill="#5b3420"/><circle cx="{cx}" cy="308" r="7" fill="#1c100b"/><circle cx="{cx+5}" cy="302" r="4.5" fill="#fff"/>'
        o+=P(f'M{cx-30} 311 Q{cx} 275 {cx+30} 311',w=8)+P(f'M{cx-20} 319 Q{cx} 330 {cx+20} 319',s=SHADE,w=4)
    # Thick brows that nearly meet.
    o+=F('M357 272 Q388 240 436 262 Q440 270 434 277 Q392 262 360 280Z',HAIR)+F('M543 272 Q512 240 464 262 Q460 270 466 277 Q508 262 540 280Z',HAIR)
    o+=P('M441 318 Q434 348 426 360 Q424 376 440 374 Q450 382 461 374 Q476 376 474 360',s='#8f5836',w=6)
    if k.get('glasses'):
        for cx in (402,498): o+=P(f'M{cx-42} 286 Q{cx} 276 {cx+42} 286 Q{cx+44} 326 {cx+24} 342 Q{cx} 350 {cx-24} 342 Q{cx-44} 326 {cx-42} 286Z','#ffffff',s='#17120f',w=10,x='fill-opacity=".10"')
        o+=P('M443 294 Q450 288 457 294 M360 290 L336 298 M540 290 L564 298',s='#17120f',w=9)
    y=424
    o+=F(f'M416 {y+3} Q450 {y+smile+2} 484 {y+3} Q474 {y+21} 450 {y+21} Q426 {y+21} 416 {y+3}Z','#b8614a')
    o+=P(f'M404 {y} Q450 {y+2*smile} 496 {y}',w=6)
    return o+'</g>'
PLAID='<defs><pattern id="plaid" width="46" height="46" patternUnits="userSpaceOnUse"><rect width="46" height="46" fill="#e9ddc4"/><path d="M6 0h12v46h-12zM0 6h46v12h-46z" fill="#3f7f7d" opacity=".6"/><path d="M32 0h4v46h-4zM0 32h46v4h-46z" fill="#5b5148"/></pattern></defs>'
TORSO='M262 930 C268 800 252 700 250 640 C250 580 300 552 372 532 L528 532 C600 552 650 580 650 640 C648 700 632 800 638 930Z'
def outfit(k):
    n=k['wear']; c,dark=k['cloth']; o=P(TORSO,c)
    clip=f'<clipPath id="t"><path d="{TORSO}"/></clipPath>'
    sh=F('M660 540 L660 940 L560 940 C604 820 606 690 580 548Z',dark,'opacity=".7"')
    folds=P('M286 700 Q312 716 326 744 M290 850 Q330 846 352 822 M604 730 Q580 742 572 766',s=dark,w=6)
    inner=''
    if n=='tee': inner=sh+folds
    if n=='plaid':
        inner+=F(TORSO,'url(#plaid)')
        inner+=F('M392 520 L508 520 L450 680Z','#1f1d1f')+P('M392 520 L450 680 L508 520 M450 680 L450 940',w=7)
        inner+=''.join(f'<circle cx="462" cy="{q}" r="6" fill="#fff" stroke="{INK}" stroke-width="3"/>' for q in (724,800,876))+sh.replace('.7','.25')
    if n=='denim':
        inner+=F('M380 520 L520 520 L552 940 L348 940Z','#5f7fb3')+P('M400 590 v340 M432 600 v340 M468 600 v340 M500 590 v340',s='#4f6da0',w=5)
        inner+=P('M372 520 Q340 720 350 940 M528 520 Q560 720 550 940',w=8)+P('M360 560 Q326 720 334 940 M540 560 Q574 720 566 940',s='#d9a45a',w=3,x='stroke-dasharray="9 8"')
        inner+=P('M278 700 h54 v14 l-27 14 l-27 -14Z M572 700 h54 v14 l-27 14 l-27 -14Z',c,w=6)+sh.replace('.7','.45')
    if n=='hoodie': inner+=sh+folds+P('M450 590 L450 940',s='#9aa3b5',w=7)+P('M310 940 L330 830 Q450 806 570 830 L590 940',w=6)
    if n=='suit':
        inner+=F('M384 520 L516 520 L486 940 L414 940Z','#fbf7f0')+P('M450 600 V940',s='#cfc6b8',w=4)+''.join(f'<circle cx="450" cy="{q}" r="6" fill="{INK}"/>' for q in (680,760,840))
        inner+=P('M378 524 L340 610 L372 634 L346 654 L428 940 L300 940 L262 560Z',c,w=7)+P('M522 524 L560 610 L528 634 L554 654 L472 940 L600 940 L638 560Z',c,w=7)
        inner+=P('M572 700 l12 -22 l12 16 l14 -14 l6 24Z','#e3a7a6',w=5)
    o+=clip+f'<g clip-path="url(#t)">{inner}</g>'+P(TORSO)
    return o
def collar(k):
    n=k['wear']; c,dark=k['cloth']
    skin=F('M366 526 H534 V532 Q450 618 366 532Z',SKIN)
    if n=='tee': return skin+P('M366 532 Q450 618 534 532',s=INK,w=28)+P('M366 532 Q450 618 534 532',s=dark,w=14)
    if n=='plaid': return P('M380 520 L372 548 L418 622 L450 566Z','#e9ddc4',w=7)+P('M520 520 L528 548 L482 622 L450 566Z','#e9ddc4',w=7)
    if n=='denim': return skin+P('M384 530 Q450 598 516 530',s=INK,w=28)+P('M384 530 Q450 598 516 530',s='#5f7fb3',w=14)+P('M366 512 C330 540 326 590 352 640 L392 566Z','#c9c5c0',w=7)+P('M534 512 C570 540 574 590 548 640 L508 566Z','#c9c5c0',w=7)
    if n=='hoodie': return skin+P('M366 510 C322 540 326 600 400 624 L450 590 L500 624 C574 600 578 540 534 510 L520 548 Q450 604 380 548Z',c,w=8)+P('M414 616 v84 M486 616 v84',s='#d8dbe2',w=8)
    if n=='suit': return P('M384 516 L372 552 L440 590 L450 566 L460 590 L528 552 L516 516 Q450 570 384 516Z','#ffffff',w=6)+P('M446 578 L398 556 L398 606Z M454 578 L502 556 L502 606Z','#d98f94',w=7)+P('M440 566 h20 v26 h-20Z','#d98f94',w=6)
def butt(d,s,w): return P(d,s=s,w=w).replace('stroke-linecap="round"','stroke-linecap="butt"')
def bare_arm(d,h,sleeve,c):
    return P(d,w=76)+h[0]+P(d,s=SKIN,w=60)+h[1]+P(sleeve,w=98)+P(sleeve,s=c,w=82)
def sleeved_arm(d,h,wrist,cuff,c,band):
    # The wrist shows between the cuff and the whole hand.
    return P(wrist,w=66)+h[0]+P(wrist,s=SKIN,w=50)+h[1]+butt(d,INK,94)+butt(d,c,78)+butt(cuff[0],INK,102)+butt(cuff[1],band,86)
def arms(k):
    c,dark=k['cloth']; c='url(#plaid)' if k['wear']=='plaid' else c
    rest,raised=hand(216,836,178,-1,fist=True),hand(752,600,8)
    if k['wear']!='tee':
        band={'suit':'#ffffff','plaid':'#e9ddc4'}.get(k['wear'],dark)
        return (sleeved_arm('M286 622 C232 660 206 720 204 768',rest,'M204 760 L212 822',('M204 758 L206 796','M204 766 L206 788'),c,band),
                sleeved_arm('M614 622 C672 668 704 728 712 796 C728 764 738 728 742 696',raised,'M742 704 L750 626',('M741 706 L746 668','M742 698 L745 676'),c,band))
    a=bare_arm('M286 622 C232 660 206 720 204 770 C204 786 208 806 212 822',rest,'M286 622 C250 646 226 684 216 712',c)
    b=bare_arm('M614 622 C672 668 704 728 712 796 C732 752 744 700 748 636',raised,'M614 622 C656 654 684 690 698 724',c)
    if k.get('watch'): b+=P('M714 688 L774 698',w=24)+P('M718 689 L770 697',s='#4a515b',w=12)+f'<circle cx="744" cy="693" r="15" fill="#d9dde2" stroke="{INK}" stroke-width="6"/>'
    return a,b
def figure(k):
    a,b=arms(k)
    neck=P('M378 430 L374 540 Q450 604 526 540 L522 430Z',SKIN)+F('M380 456 Q450 524 520 456 L522 508 Q450 552 378 508Z',SHADE)
    back=''
    if k['wear']=='hoodie': back=P('M350 540 C330 480 380 470 450 470 C520 470 570 480 550 540Z',k['cloth'][1])
    legs=''
    if k.get('full'):
        legs=(P('M262 900 L270 1180 L282 1560 L410 1560 L446 1090 L454 1090 L490 1560 L618 1560 L630 1180 L638 900Z','#2f3a4d')
          +P('M450 1000 V1090',w=6)+P('M300 1000 Q330 1030 372 1026 M600 1000 Q570 1030 528 1026',s='#22293a',w=6)
          +P('M268 1552 H414 V1618 H236 Q232 1580 268 1552Z','#1d1a1a')+P('M632 1552 H486 V1618 H664 Q668 1580 632 1552Z','#1d1a1a')
          +P('M240 1606 H410 M490 1606 H660',s='#e8e2d8',w=7))
    return f'<g id="move-arm">{b}</g>'+a+legs+back+neck+outfit(k)+collar(k)+(P('M262 930 Q450 946 638 930',w=8) if k.get('full') else '')+head(k)
PEOPLE={
 'teal':dict(hair='short',beard='short',wear='tee',cloth=('#22505c','#173a44'),smile=8),
 'figure':dict(hair='short',beard='short',wear='tee',cloth=('#2b2a2d','#19181b'),full=True,watch=True,smile=8),
 'hoodie':dict(hair='short',beard='short',wear='hoodie',cloth=('#28335a','#1a2342'),smile=12),
 'glasses':dict(hair='curly',beard='full',glasses=True,wear='tee',cloth=('#b9b6b1','#918d88'),smile=9),
 'curls':dict(hair='curly',beard='full',wear='tee',cloth=('#3b3f48','#282b32'),smile=7),
 'check':dict(hair='curly',beard='stubble',wear='plaid',cloth=('#e9ddc4','#b9a988'),smile=16),
 'denim':dict(hair='short',beard='short',glasses=True,wear='denim',cloth=('#36588a','#23406a'),smile=11),
 'bowtie':dict(hair='slick',beard='short',wear='suit',cloth=('#26262b','#141417'),smile=13),
}
def q(p0,p1,p2,n=9): return [((1-t)**2*p0[0]+2*t*(1-t)*p1[0]+t*t*p2[0],(1-t)**2*p0[1]+2*t*(1-t)*p1[1]+t*t*p2[1]) for t in [i/(n-1) for i in range(n)]]
def main():
    maps={}
    for id,k in PEOPLE.items():
        s,tx,ty=(.55,202,-24) if k.get('full') else (.98,9,16)
        svg=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 930" width="900" height="930"><g transform="translate({tx} {ty}) scale({s})">{PLAID+figure(k)}</g></svg>'
        with open(f'{OUT}/look-{id}.svg','w') as f: f.write(svg+'\n')
        T=lambda ps:[[round(x*s+tx,1),round(y*s+ty,1)] for x,y in ps]
        y=424; sm=k['smile']; m=T(q((404,y),(450,y+2*sm),(496,y)))
        eye=lambda cx:dict(upper=T(q((cx-29,310),(cx,276),(cx+29,310))),lower=T(q((cx-29,310),(cx,338),(cx+29,310))),skinFromY=round(284*s+ty))
        low={'short':0,'full':18,'stubble':-8}[k['beard']]
        cub=lambda a,b,c,d,n=8:[tuple((1-t)**3*a[i]+3*t*(1-t)**2*b[i]+3*t*t*(1-t)*c[i]+t**3*d[i] for i in(0,1)) for t in [j/n for j in range(n)]]
        lo=497+(18 if low==18 else 0) if k['beard']!='stubble' else 486; mid=lo-11
        half=[(332,330)]+cub((334,345),(335,390),(350,434),(378,464))+cub((378,464),(400,mid),(425,lo),(450,lo))
        half=[(x-2,y+3) for x,y in half]; chin=half+[(450,lo+3)]+[(900-x,y) for x,y in half[::-1]]
        pt=lambda x,y:T([(x,y)])[0]; h=pt(450,310); pv=pt(450,500); arm=pt(614,622)
        maps[f'/brand-kit/derived/presenters/look-{id}.webp']=dict(width=900,height=930,mouthUpper=m,mouthLower=m,eyeRight=eye(402),eyeLeft=eye(498),
          head=dict(cx=h[0],cy=h[1],rx=round(165*s),ry=round(235*s),pivotX=pv[0],pivotY=pv[1]),
          body=[[0,pt(0,540)[1]],[900,pt(0,540)[1]]],chin=T(chin),
          moving=[dict(part='arm',over=False,pivot=arm,swingDeg=3,periodMs=2600)],
          drawn=dict(lid=[215,154,110],lash=[42,26,20],lashPx=round(7*s,1),teeth=[255,250,240],cavity=[92,28,24],tongue=[196,88,76]))
    with open(FACES,'w') as f: f.write('{\n'+',\n'.join(f'  {json.dumps(k)}: {json.dumps(v)}' for k,v in maps.items())+'\n}\n')

if __name__=='__main__': main()
