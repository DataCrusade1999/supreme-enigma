import numpy as np
src=open('paper.py',encoding='utf-8').read(); exec(src[:src.index('# Folded:')])
def relief(s,dark,light,name,q):
    """Black where the paper dips, white where it catches light: reads the same on any colour, no blend mode."""
    a=np.where(s<0,np.clip(-s,0,1)*dark,np.clip(s,0,1)*light); im=np.zeros((*s.shape,4),'u1'); im[...,:3]=np.where(s<0,0,255)[...,None]
    im[...,3]=(np.clip(a,0,1)*255).astype('u1'); Image.fromarray(im).save(name,quality=70,method=6,alpha_quality=q,exact=True)
s=shade(G(crumple(21,60,20)+crumple(22,320,6.5),1.1),.62); s=np.sign(s)*np.maximum(np.abs(s)-.06,0)
relief(s,.34,.20,'paper/crease.webp',80)
S=640; r=np.random.default_rng(4); n=lambda k:(lambda a:a/a.std())(G(r.standard_normal((S,S)),k,mode='wrap'))
t=n(.8)*.45+n(1.8)*.9+n(4.5)*.55; g=(np.roll(t,-1,0)-np.roll(t,1,0))*.8+(np.roll(t,-1,1)-np.roll(t,1,1))*.6; g/=g.std()
relief(np.clip(g/3,-1,1),.24,.24,'paper/grain-one.webp',60)
