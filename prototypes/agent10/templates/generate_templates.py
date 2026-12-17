# Agent 10 design tooling (UX10.2 G). Regenerates the static template SVGs in this folder. Not production code.
# Usage: python3 prototypes/agent10/templates/generate_templates.py
import os
OUT=os.path.dirname(os.path.abspath(__file__))
W,H=447.3,596.4; X0,X1=36,411.3; MM=2.8346
K,G2,R,T='#000000','#595959','#999999','#e6e6e6'
F="Helvetica, Arial, sans-serif"
def esc(s): return s.replace('&','&amp;').replace('<','&lt;').replace('>','&gt;')
class P:
    def __init__(s,fn,name,title,sub):
        s.fn=fn; s.e=[]; s.name=name; s.title=title
        s.t(X0,34,'TEMPLATE · '+name.upper(),8.5,G2,ls=0.6)
        s.t(X1,34,'Page 1 of 1',8,G2,anchor='end')
        s.t(X0,56,title,15,K,bold=True)
        s.t(X0,70,sub,8.5,G2)
        s.l(X0,76,X1,76,K,1)
        s.t(X0,578,'Template · ordinary PDF document · Page 1 of 1',8,G2)
    def t(s,x,y,txt,size=9,fill=K,bold=False,anchor='start',ital=False,ls=0):
        a=f' font-weight="bold"' if bold else ''
        a+=f' font-style="italic"' if ital else ''
        a+=f' letter-spacing="{ls}"' if ls else ''
        s.e.append(f'<text x="{x:.1f}" y="{y:.1f}" font-size="{size}" fill="{fill}" text-anchor="{anchor}"{a}>{esc(txt)}</text>')
    def l(s,x1,y1,x2,y2,c=R,w=0.5,dash=None):
        d=f' stroke-dasharray="{dash}"' if dash else ''
        s.e.append(f'<line x1="{x1:.2f}" y1="{y1:.2f}" x2="{x2:.2f}" y2="{y2:.2f}" stroke="{c}" stroke-width="{w}"{d}/>')
    def r(s,x,y,w,h,c=K,sw=0.75,fill='none',dash=None):
        d=f' stroke-dasharray="{dash}"' if dash else ''
        s.e.append(f'<rect x="{x:.2f}" y="{y:.2f}" width="{w:.2f}" height="{h:.2f}" fill="{fill}" stroke="{c}" stroke-width="{sw}"{d}/>')
    def c(s,x,y,r_,fill=R): s.e.append(f'<circle cx="{x:.2f}" cy="{y:.2f}" r="{r_}" fill="{fill}"/>')
    def lab(s,x,y,txt): s.t(x,y,txt.upper(),8,K,bold=True,ls=0.4)
    def lines(s,x1,x2,y1,y2,step):
        y=y1+step
        while y<=y2+0.01: s.l(x1,y,x2,y); y+=step
    def dots(s,x1,x2,y1,y2,step):
        y=y1+step
        while y<y2:
            x=x1+step
            while x<x2: s.c(x,y,0.6); x+=step
            y+=step
    def save(s):
        body='\n'.join(s.e)
        svg=f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 447.3 596.4" width="447.3" height="596.4" font-family="{F}">
<!-- Agent 10 static design prototype. Synthetic content only. Not production output, not a functioning control, no device integration. Spec: docs/agent10/ACADEMIC-TEMPLATES.md -->
<title>{esc(s.title)} (template prototype)</title>
<rect x="0" y="0" width="447.3" height="596.4" fill="#ffffff"/>
{body}
</svg>
'''
        open(os.path.join(OUT,s.fn),'w').write(svg)
TOP=86; BOT=550
LINE=7*MM  # 7 mm ruling

def t01(fn,mirror):
    p=P(fn,'Maths working' + (' (left-handed)' if mirror else ''),'Mathematics working','Name ________________   Date __________   Topic ____________________')
    rc=84; nc=22
    if not mirror: xn0,xw0,xw1,xr0=X0,X0+nc,X1-rc,X1-rc
    else: xr0,xw0,xw1,xn0=X0,X0+rc,X1-nc,X1-nc
    p.lab(xn0+2 if not mirror else xn0+2,TOP+8,'No.')
    p.lab(xw0+6,TOP+8,'Working')
    p.lab(xr0+6,TOP+8,'Reason')
    p.l(X0,TOP+13,X1,TOP+13,K,0.75)
    p.dots(xw0,xw1,TOP+13,BOT,5*MM)
    y=TOP+13
    while y+LINE<=BOT:
        y+=LINE; p.l(xr0+4,y,xr0+rc-4,y)
    for x in ([xw0,xw1] if not mirror else [xw0,xw1]): p.l(x,TOP+13,x,BOT,R,0.5)
    for i in range(1,9): p.t(xn0+nc/2,TOP+13+i*28-10,str(i),8,G2,anchor='middle')
    p.t(X0,BOT+14,'Dot grid 5 mm · reason lines 7 mm · '+('reason column on the left for left-handed writers' if mirror else 'reason column on the right (default)'),8,G2,ital=True)
    p.save()

def t02():
    p=P('T02-physics-problem.svg','Physics problem','Physics problems','Name ________________   Date __________   Topic ____________________')
    y=TOP
    p.lab(X0,y+8,'Given');p.lab(250,y+8,'Find')
    p.r(X0,y+12,205,104); p.r(250,y+12,X1-250,44)
    for i,h in enumerate(['Quantity','Symbol','Value','Unit']): p.t(X0+4+i*51,y+23,h,8,G2)
    for k in range(1,5): p.l(X0+4,y+12+12+k*18,X0+201,y+12+12+k*18)
    p.lab(250,y+70,'Diagram'); p.r(250,y+74,X1-250,42,R,0.75,dash='3 2')
    y+=126
    p.lab(X0,y+8,'Formula and rearrangement'); p.r(X0,y+12,X1-X0,48); p.lines(X0+6,X1-6,y+12,y+58,LINE)
    y+=70
    p.lab(X0,y+8,'Substitution (with units)'); p.r(X0,y+12,X1-X0,130); p.lines(X0+6,X1-6,y+12,y+138,LINE)
    y+=152
    p.lab(X0,y+8,'Result with unit')
    p.r(X0,y+12,250,34,K,1.25); p.t(X0+258,y+26,'Significant figures: ____',8.5,G2); p.t(X0+258,y+40,'Units consistent?  yes / no',8.5,G2)
    y+=56
    p.lab(X0,y+8,'What it means'); p.lines(X0,X1,y+8,BOT-4,LINE)
    p.save()

def t03():
    p=P('T03-biology-notes.svg','Biology notes','Biology notes','Name ________________   Date __________   Topic ____________________')
    cue=120
    p.lab(X0,TOP+8,'Key terms'); p.lab(X0+cue+8,TOP+8,'Diagram')
    p.r(X0+cue+8,TOP+12,X1-X0-cue-8,170,R,0.75,dash='3 2')
    for i in range(1,7): p.t(X1-70,TOP+12+i*24,f'{i} ________',8,G2)
    for i in range(1,8):
        yy=TOP+12+i*24; p.l(X0,yy,X0+cue-6,yy)
    y=TOP+196
    p.l(X0,y,X1,y,K,0.75)
    p.lab(X0,y+12,'Notes'); p.l(X0+cue,y+4,X0+cue,BOT-70,R,0.5)
    p.t(X0,y+24,'Questions / cues',8,G2,ital=True)
    p.lines(X0+cue+6,X1,y+14,BOT-72,LINE)
    p.l(X0,BOT-64,X1,BOT-64,K,0.75); p.lab(X0,BOT-52,'Summary'); p.lines(X0,X1,BOT-50,BOT,LINE)
    p.save()

def t04():
    p=P('T04-graph-paper.svg','Graph paper','Graph paper','Title ______________________   x-axis ____________   y-axis ____________')
    gx0,gy0=X0,TOP+4; n=int((X1-X0)//(5*MM)); m=int((BOT-gy0)//(5*MM))
    gw=n*5*MM; gh=m*5*MM
    for i in range(n+1):
        x=gx0+i*5*MM; major=i%5==0
        p.l(x,gy0,x,gy0+gh,R if major else T,0.5 if major else 0.4)
    for j in range(m+1):
        yy=gy0+j*5*MM; major=j%5==0
        p.l(gx0,yy,gx0+gw,yy,R if major else T,0.5 if major else 0.4)
    p.t(X0,gy0+gh+12,'Minor 5 mm (grey 0.9) · major 25 mm (grey 0.6) · axes left blank for you to draw',8,G2,ital=True)
    p.save()

def t05():
    p=P('T05-scientific-diagram.svg','Scientific diagram','Scientific diagram','Name ________________   Date __________   Specimen / setup ____________')
    fw=255
    p.lab(X0,TOP+8,'Drawing'); p.r(X0,TOP+12,fw,380,K,0.75)
    p.t(X0+4,TOP+386,'Scale bar: |———| = ____',8,G2)
    p.lab(X0+fw+12,TOP+8,'Labels')
    for i in range(10):
        yy=TOP+30+i*34; p.t(X0+fw+12,yy,f'{i+1}',9,K,bold=True); p.l(X0+fw+24,yy+2,X1,yy+2)
    p.t(X0+fw+12,TOP+372,'Draw leader lines with a ruler;',8,G2,ital=True); p.t(X0+fw+12,TOP+383,'number them 1–10.',8,G2,ital=True)
    y=TOP+404
    p.lab(X0,y+8,'Caption'); p.l(X0+50,y+9,X1,y+9)
    p.lab(X0,y+30,'Magnification / notes'); p.lines(X0,X1,y+32,BOT,LINE)
    p.save()

def t06():
    p=P('T06-cornell-notes.svg','Cornell notes','Cornell notes','Subject ____________   Date __________   Topic ____________________')
    cue=50*MM*0.85
    p.lab(X0,TOP+8,'Cues and questions'); p.lab(X0+cue+8,TOP+8,'Notes')
    p.l(X0+cue,TOP+12,X0+cue,BOT-100,K,0.75)
    p.lines(X0+cue+6,X1,TOP+12,BOT-102,LINE); p.lines(X0,X0+cue-6,TOP+12,BOT-102,LINE*2)
    p.l(X0,BOT-94,X1,BOT-94,K,0.75); p.lab(X0,BOT-82,'Summary (in your own words)'); p.lines(X0,X1,BOT-80,BOT,LINE)
    p.save()

def t07():
    p=P('T07-formula-sheet.svg','Formula sheet','Formula sheet','Subject ____________   Unit / chapter ____________________')
    cols=[('Formula',120),('Symbols mean',120),('Units',55),('When to use',80.3)]
    x=X0; p.r(X0,TOP+4,X1-X0,BOT-TOP-4,K,0.75)
    for i,(h,w) in enumerate(cols):
        p.lab(x+4,TOP+17,h)
        if i: p.l(x,TOP+4,x,BOT,R,0.5)
        x+=w
    p.l(X0,TOP+23,X1,TOP+23,K,0.75)
    yy=TOP+23; 
    while yy+38<=BOT: yy+=38; p.l(X0,yy,X1,yy)
    p.t(X0,BOT+14,'Copy formulas only from your course material or a checked source.',8,G2,ital=True)
    p.save()

def t08():
    p=P('T08-lab-report.svg','Laboratory report','Laboratory report','Name ________________   Date __________   Experiment ____________________')
    y=TOP
    def sec(label,h,ruled=True):
        nonlocal y
        p.lab(X0,y+8,label)
        if ruled: p.lines(X0,X1,y+8,y+8+h,LINE)
        y+=h+14
    sec('Aim',LINE); sec('Hypothesis',LINE)
    p.lab(X0,y+8,'Variables'); tw=X1-X0
    p.r(X0,y+12,tw,52)
    for i,hh in enumerate(['Independent','Dependent','Controlled']): 
        p.t(X0+4+i*tw/3,y+23,hh,8,G2)
        if i: p.l(X0+i*tw/3,y+12,X0+i*tw/3,y+64,R,0.5)
    y+=74
    sec('Method (numbered steps)',3*LINE)
    p.lab(X0,y+8,'Results'); rw=210; p.r(X0,y+12,rw,96)
    for i in range(1,6): p.l(X0,y+12+i*16,X0+rw,y+12+i*16)
    for i in range(1,3): p.l(X0+i*rw/3,y+12,X0+i*rw/3,y+108,R,0.5)
    p.lab(X0+rw+10,y+8,'Graph'); gx=X0+rw+10; gw=X1-gx
    for i in range(int(gw//(5*MM))+1): p.l(gx+i*5*MM,y+12,gx+i*5*MM,y+108,T,0.4)
    k=0; yy=y+12
    while yy<=y+108: p.l(gx,yy,gx+int(gw//(5*MM))*5*MM,yy,T,0.4); yy+=5*MM
    y+=120
    sec('Conclusion',2*LINE); sec('Evaluation (errors, improvements)',2*LINE)
    p.save()

def t09():
    p=P('T09-exam-revision.svg','Exam revision','Exam revision','Subject ____________   Topic ____________________   Exam date __________')
    y=TOP
    p.lab(X0,y+8,'How confident am I?  (tick one)')
    lv=['Not started','Learning','Practising','Secure','Mastered']; w=(X1-X0)/5
    for i,s in enumerate(lv):
        p.r(X0+i*w+4,y+16,9,9); p.t(X0+i*w+17,y+24,s,8.5)
    y+=40
    p.lab(X0,y+8,'Key points'); p.lines(X0,X1,y+8,y+8+6*LINE,LINE)
    y+=6*LINE+22
    p.lab(X0,y+8,'Formulas and terms to remember'); p.r(X0,y+12,X1-X0,64,R,0.75,dash='3 2')
    y+=88
    for q in range(1,3):
        p.lab(X0,y+8,f'Practice question {q}'); p.t(X1,y+8,'Score ___ / ___',8.5,G2,anchor='end')
        p.r(X0,y+12,X1-X0,72); p.lines(X0+6,X1-6,y+12,y+82,LINE); y+=92
    p.lab(X0,y+8,'Review again on'); p.t(X0+90,y+8,'__________   __________   __________',9,G2)
    p.save()

def t10():
    p=P('T10-practice-exam-sheet.svg','Practice exam sheet','Practice exam working sheet','Name ________________   Date __________   Paper ____________________')
    p.lab(X0,TOP+8,'Q'); p.lab(X0+28,TOP+8,'Working and final response'); p.lab(X1-40,TOP+8,'Marks')
    p.l(X0,TOP+13,X1,TOP+13,K,0.75)
    p.l(X0+24,TOP+13,X0+24,BOT,R,0.5); p.l(X1-44,TOP+13,X1-44,BOT,R,0.5)
    yy=TOP+13; q=0
    while yy+LINE<=BOT:
        yy+=LINE; p.l(X0+28,yy,X1-48,yy)
    for k in range(4):
        by=TOP+13+k*112
        p.l(X0,by,X1,by,K,0.75)
        p.r(X1-38,by+6,30,16); p.t(X1-23,by+30,'/ ___',8,G2,anchor='middle')
    p.t(X0,BOT+14,'Write the question number in the left column. Marking keys are separate documents.',8,G2,ital=True)
    p.save()

def t11():
    p=P('T11-flashcard-blanks.svg','Flashcards','Flashcard blanks (fronts)','Deck ____________________   Subject ____________')
    cw=(X1-X0-12)/2; ch=(BOT-TOP-24)/3
    for r_ in range(3):
        for c_ in range(2):
            x=X0+c_*(cw+12); y=TOP+6+r_*(ch+9)
            p.r(x,y,cw,ch,R,0.75,dash='4 2')
            p.t(x+8,y+14,'No. ____',8,G2); p.t(x+cw-8,y+14,'Type ____________',8,G2,anchor='end')
            p.t(x+8,y+ch-8,'Topic ______________',8,G2)
    p.t(X0,BOT+14,'Dashed lines are cut guides if printed. Backs go on a separate page, columns mirrored.',8,G2,ital=True)
    p.save()

def t12():
    p=P('T12-daily-study-plan.svg','Daily study plan','Daily study plan','Date __________   Day ____________')
    y=TOP
    p.lab(X0,y+8,'Top 3 goals today')
    for i in range(3):
        yy=y+24+i*20; p.r(X0,yy-9,9,9); p.l(X0+16,yy+1,X1,yy+1)
    y+=86
    p.lab(X0,y+8,'Time'); p.lab(X0+48,y+8,'Plan'); p.lab(X1-60,y+8,'Done')
    p.l(X0,y+13,X1,y+13,K,0.75)
    for i in range(13):
        hh=15+i//2; mm='00' if i%2==0 else '30'
        yy=y+13+i*22
        p.t(X0,yy+14,f'{hh}:{mm}',9,K if i%2==0 else G2)
        p.l(X0+44,yy+22,X1,yy+22)
        p.r(X1-52,yy+6,9,9)
    y+=13+13*22+12
    p.lab(X0,y+8,'Reflection: what went well, what to change'); p.lines(X0,X1,y+8,BOT,LINE)
    p.save()

t01('T01-maths-working.svg',False); t01('T01b-maths-working-left-handed.svg',True)
t02();t03();t04();t05();t06();t07();t08();t09();t10();t11();t12()
print(sorted(os.listdir(OUT)))
