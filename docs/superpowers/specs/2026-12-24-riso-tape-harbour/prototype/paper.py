import numpy as np
from scipy.ndimage import gaussian_filter as G, map_coordinates
from scipy.interpolate import LinearNDInterpolator
from PIL import Image
W,H=1440,2240
def noise(rng,shape,s): n=G(rng.standard_normal(shape),s,mode='wrap'); return n/n.std()
def crumple(seed,n,amp):
    """Random sheet heights joined by flat facets: what a crushed sheet looks like. Wraps top to bottom."""
    r=np.random.default_rng(seed); p=r.random((n,2))*[W,H]; h=r.standard_normal(n)*amp
    P=np.concatenate([p+[i*W,j*H] for i in(-1,0,1) for j in(-1,0,1)]); Z=np.tile(h,9)
    k=(P[:,0]>-W*.4)&(P[:,0]<W*1.4)&(P[:,1]>-H*.4)&(P[:,1]<H*1.4)
    y,x=np.mgrid[0:H:2,0:W:2]
    # Bend the sampling a little so creases are not ruler straight.
    q=np.random.default_rng(seed+1); dx=noise(q,x.shape,26)*5; dy=noise(q,x.shape,26)*5
    z=LinearNDInterpolator(P[k],Z[k])(x+dx,y+dy)
    return np.asarray(Image.fromarray(z.astype('f4')).resize((W,H),Image.BICUBIC))
def folds(seed,xs,ys,depth):
    r=np.random.default_rng(seed); y,x=np.mgrid[0:H,0:W].astype('f4'); z=np.zeros((H,W),'f4'); line=np.zeros((H,W),'f4')
    for i,c in enumerate(xs):
        wob=noise(r,(H,),40)*0.8; d=x-c-wob[:,None]; s=(-1)**i; z+=s*depth*(np.exp(-np.abs(d)/70)*26+np.exp(-np.abs(d)/5)*2.6); line=np.maximum(line,np.exp(-(d/1.5)**2))
    for i,c in enumerate(ys):
        wob=noise(r,(W,),40)*0.8; d=y-c-wob[None,:]; s=(-1)**(i+1); z+=s*depth*(np.exp(-np.abs(d)/70)*26+np.exp(-np.abs(d)/5)*2.6); line=np.maximum(line,np.exp(-(d/1.5)**2))
    return z,line
def shade(z,gain):
    gy=np.roll(z,-1,0)-np.roll(z,1,0); gx=np.roll(z,-1,1)-np.roll(z,1,1); gx[:,0]=gx[:,1]; gx[:,-1]=gx[:,-2]
    s=(gx*.6+gy*.8)*gain; return np.tanh(s)
def save(name,s,line,wear,seed,k=.30,q=82):
    # Highlights stay white; only shadows print, so the sheet still reads as white.
    m=1-np.clip(-s-.05,0,1)*k
    c=np.stack([m,m,m+.004],-1); c=1-(1-c)*[1.02,1.0,.9]
    Image.fromarray((np.clip(c,0,1)*255).astype('u1')).save(f'paper/{name}-shade.webp',quality=q,method=6)
    r=np.random.default_rng(seed); chip=noise(r,(H,W),1.1); patch=noise(r,(H,W),14)
    a=np.clip(line*1.5+chip*.42+patch*.32-1.05+wear,0,1)*(line>.02)
    a=np.clip(G(a,.45)*1.5,0,.92)
    im=np.full((H,W,4),255,'u1'); im[...,3]=(a*255).astype('u1'); Image.fromarray(im).save(f'paper/{name}-wear.webp',quality=70,method=6,alpha_quality=60)
def edges(z,t):
    l=np.abs(G(z,.8,order=2,axes=0) if False else np.hypot(np.gradient(np.gradient(z,axis=0),axis=0),np.gradient(np.gradient(z,axis=1),axis=1))); return np.clip(l/t,0,1)
# Folded: a poster opened out of an envelope.
z,l=folds(3,[W/2],[560,1120,1680],1.0); z=z+crumple(11,46,5)+G(crumple(12,150,2),2); save('folded',shade(G(z,.9),.62),l,.0,5)
# Crumpled: balled up, then flattened by hand.
c1=crumple(21,60,20); c2=crumple(22,320,6.5); z=c1+c2; save('crumpled',shade(G(z,1.1),.62),edges(G(c1,1),.55),-.25,6,.25)
# Worn: folded in thirds and carried around, with rubbed creases.
z,l=folds(7,[W/3,2*W/3],[373,747,1120,1493,1867],1.0); c1=crumple(31,90,9); save('worn',shade(G(z+c1,.9),.6),np.maximum(l,edges(G(c1,1),.6)*.75),.3,8)
# Cotton grain: tooth and short fibres. Tiles.
S=512; r=np.random.default_rng(1); t=noise(r,(S,S),.8)*.45+noise(r,(S,S),2.4)*.8+noise(r,(S,S),7)*.35
f=np.zeros((S,S)); 
for _ in range(240):
    x,y,a=r.random()*S,r.random()*S,r.random()*6.3; b=(r.random()-.5)*.09; v=r.choice([-1,1])
    for _ in range(int(14+r.random()*34)): f[int(y)%S,int(x)%S]+=v; x+=np.cos(a);y+=np.sin(a);a+=b
s=(np.roll(t,-1,0)-np.roll(t,1,0))*.8+(np.roll(t,-1,1)-np.roll(t,1,1))*.6; s=s/s.std()+G(f,.6,mode='wrap')*1.6
g=np.clip(.992+s*.0125,0,1); Image.fromarray((g*255).astype('u1')).save('paper/grain.webp',quality=88,method=6)
