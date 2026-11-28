/* =========================================================
   Lumea v7 – Qualitäts-Überarbeitung (alles lokal im Browser)
   1) Kleidung: echte Stoffe umfärben / neues Stoffmuster, Falten,
      Licht und Struktur bleiben aus dem Foto erhalten
   2) Nägel: Nagelplatte genau finden, Lack mit echtem Glanz
   3) Hintergrund: Größe, Perspektive, Licht und Farbe automatisch
      an die neue Szene angleichen
   ========================================================= */
'use strict';
const M7={};
const m7lin=v=>s2l[v];
function m7px(c){return c.getContext('2d',{willReadFrequently:true}).getImageData(0,0,c.width,c.height)}
function m7alpha(c,W,H){const t=mk(W,H),g=t.getContext('2d',{willReadFrequently:true});g.imageSmoothingQuality='high';g.drawImage(c,0,0,W,H);const d=g.getImageData(0,0,W,H).data,o=new Float32Array(W*H);for(let i=0;i<W*H;i++)o[i]=d[i*4+3]/255;return o}
const m7box=(a,w,h,r)=>d3Box(a,w,h,Math.max(1,Math.round(r)));
// Guided Filter mit Farbbild als Führung (He et al.), p wird kantentreu am Foto ausgerichtet
function m7guidedRGB(I,w,h,p,r,eps){
  const n=w*h,R=I[0],G=I[1],B=I[2];const bx=a=>m7box(a,w,h,r);
  const mul=(a,b)=>{const o=new Float32Array(n);for(let i=0;i<n;i++)o[i]=a[i]*b[i];return o};
  const mR=bx(R),mG=bx(G),mB=bx(B),mP=bx(p);
  const vRR=bx(mul(R,R)),vRG=bx(mul(R,G)),vRB=bx(mul(R,B)),vGG=bx(mul(G,G)),vGB=bx(mul(G,B)),vBB=bx(mul(B,B));
  const pR=bx(mul(R,p)),pG=bx(mul(G,p)),pB=bx(mul(B,p));
  const aR=new Float32Array(n),aG=new Float32Array(n),aB=new Float32Array(n),b=new Float32Array(n);
  for(let i=0;i<n;i++){
    const rr=vRR[i]-mR[i]*mR[i]+eps,rg=vRG[i]-mR[i]*mG[i],rb=vRB[i]-mR[i]*mB[i],gg=vGG[i]-mG[i]*mG[i]+eps,gb=vGB[i]-mG[i]*mB[i],bb=vBB[i]-mB[i]*mB[i]+eps;
    const cR=pR[i]-mR[i]*mP[i],cG=pG[i]-mG[i]*mP[i],cB=pB[i]-mB[i]*mP[i];
    // Inverse der symmetrischen 3x3-Kovarianz
    const i00=gg*bb-gb*gb,i01=rb*gb-rg*bb,i02=rg*gb-rb*gg,i11=rr*bb-rb*rb,i12=rb*rg-rr*gb,i22=rr*gg-rg*rg;
    const det=rr*i00+rg*i01+rb*i02;const id=1/det;
    aR[i]=(cR*i00+cG*i01+cB*i02)*id;aG[i]=(cR*i01+cG*i11+cB*i12)*id;aB[i]=(cR*i02+cG*i12+cB*i22)*id;
    b[i]=mP[i]-aR[i]*mR[i]-aG[i]*mG[i]-aB[i]*mB[i]}
  const AR=bx(aR),AG=bx(aG),AB=bx(aB),BB=bx(b),q=new Float32Array(n);
  for(let i=0;i<n;i++){const v=AR[i]*R[i]+AG[i]*G[i]+AB[i]*B[i]+BB[i];q[i]=v<0?0:v>1?1:v}
  return q}
// 3D-Farbhistogramm (16 Stufen je Kanal), geglättet und normiert
function m7hist(px,n,wfn){const h=new Float32Array(4096);let s=0;
  for(let i=0;i<n;i++){const w=wfn(i);if(w<=0)continue;h[((px[i*4]>>4)<<8)|((px[i*4+1]>>4)<<4)|(px[i*4+2]>>4)]+=w;s+=w}
  // 3D-Glättung (Nachbarn)
  const o=new Float32Array(4096);
  for(let r=0;r<16;r++)for(let g=0;g<16;g++)for(let b=0;b<16;b++){let a=0,c=0;
    for(let dr=-1;dr<=1;dr++)for(let dg=-1;dg<=1;dg++)for(let db=-1;db<=1;db++){const R=r+dr,G=g+dg,B=b+db;if(R<0||G<0||B<0||R>15||G>15||B>15)continue;const wt=(dr||dg||db)?.35:1;a+=h[(R<<8)|(G<<4)|B]*wt;c+=wt}
    o[(r<<8)|(g<<4)|b]=a/c}
  let t=0;for(let i=0;i<4096;i++){o[i]+=s*1e-6+1e-9;t+=o[i]}for(let i=0;i<4096;i++)o[i]/=t;return {h:o,n:s}}
const m7bin=(px,i)=>((px[i*4]>>4)<<8)|((px[i*4+1]>>4)<<4)|(px[i*4+2]>>4);
function m7bhatta(a,b){let s=0;for(let i=0;i<4096;i++)s+=Math.sqrt(a.h[i]*b.h[i]);return s}

// Löcher in einer Maske schließen: alles <.5, was nicht mit sicherem 'Nicht-Stoff' verbunden ist
function m7fillHoles(g,W,H,isOut){const n=W*H,seen=new Uint8Array(n),st=new Int32Array(n);let sp=0;
  for(let i=0;i<n;i++)if(g[i]<.5&&isOut(i)){seen[i]=1;st[sp++]=i}
  while(sp){const i=st[--sp];const x=i%W,y=(i/W)|0;const nb=[x>0?i-1:-1,x<W-1?i+1:-1,y>0?i-W:-1,y<H-1?i+W:-1];for(const j of nb)if(j>=0&&!seen[j]&&g[j]<.5){seen[j]=1;st[sp++]=j}}
  for(let i=0;i<n;i++)if(g[i]<.5&&!seen[i])g[i]=1}
// Kantengenaues Alpha durch Farb-Entmischung: Pixel = a*Stoff + (1-a)*Nachbarklasse (Haut, Haare, Hintergrund, Rest)
// cls: Liste Float32Array (1 = sicher diese Klasse), Stoff = m>.97
function m7unmix(m,px,W,H,r,cls,bw){const n=W*H;
  const mean=(sel)=>{const c=m7box(sel,W,H,r);const M=[0,1,2].map(k=>{const a=new Float32Array(n);for(let i=0;i<n;i++)a[i]=sel[i]*px[i*4+k]/255;return m7box(a,W,H,r)});return {c,M}};
  const F=mean(Float32Array.from(m,v=>v>.97?1:0));const O=cls.map(mean);
  const band=m7box(Float32Array.from(m,v=>v>.5?1:0),W,H,bw);const o=Float32Array.from(m);
  for(let i=0;i<n;i++){if(band[i]<=0||m[i]>.5||F.c[i]<.01)continue;
    const f0=F.M[0][i]/F.c[i],f1=F.M[1][i]/F.c[i],f2=F.M[2][i]/F.c[i];const v0=px[i*4]/255,v1=px[i*4+1]/255,v2=px[i*4+2]/255;
    let best=1e9,ba=m[i];
    for(const C of O){if(C.c[i]<.01)continue;const b0=C.M[0][i]/C.c[i],b1=C.M[1][i]/C.c[i],b2=C.M[2][i]/C.c[i];
      const d0=f0-b0,d1=f1-b1,d2=f2-b2;const dd=d0*d0+d1*d1+d2*d2;if(dd<.006)continue;
      let a=((v0-b0)*d0+(v1-b1)*d1+(v2-b2)*d2)/dd;a=a<0?0:a>1?1:a;
      const e0=v0-(b0+a*d0),e1=v1-(b1+a*d1),e2=v2-(b2+a*d2);const res=e0*e0+e1*e1+e2*e2;if(res<best){best=res;ba=a}}
    if(best<.0025){const t=Math.min(1,Math.max(0,(ba-.35)/.5));o[i]=Math.max(m[i],t*t*(3-2*t))}}
  return o}
// Maske um 1-2 px wachsen lassen, wo die Farbe zum Stoff daneben passt (Saumkanten)
function m7grow(m,px,W,H,mat,it){const n=W*H;let a=m;
  for(let t=0;t<it;t++){const o=Float32Array.from(a);
    for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++){const i=y*W+x;if(a[i]>.9||mat[i]<.3)continue;
      let best=a[i];for(const j of [i-1,i+1,i-W,i+W]){if(a[j]<.9)continue;
        const d=Math.abs(px[i*4]-px[j*4])+Math.abs(px[i*4+1]-px[j*4+1])+Math.abs(px[i*4+2]-px[j*4+2]);const s=Math.max(0,1-d/95);if(s>best)best=s}
      o[i]=best}
    a=o}
  return a}
/* ---------- Kleidung finden: genaue Kanten, Oberteil / Unterteil ---------- */
async function m7Garments(){
  const key=S.ver+':'+S.W+'x'+S.H;if(M7.gar&&M7.gar.key===key)return M7.gar;
  await aiEnsure('seg');try{await aiEnsure('pose')}catch(e){}
  const sg=AI.res.seg;if(!sg)throw new Error('keine Segmentierung');
  const W=S.W,H=S.H,n=W*H;const id=m7px(S.photo),px=id.data;
  aiStatus('Kleidung wird genau vermessen…');await new Promise(r=>setTimeout(r,20));
  const C=m7alpha(sg.clothes,W,H),K=m7alpha(sg.skin,W,H),Hh=m7alpha(sg.hair,W,H),Ac=m7alpha(sg.acc,W,H);
  let mat=null;try{mat=Float32Array.from((await matteCur()).a)}catch(e){mat=m7alpha(sg.person,W,H)}
  // Farbmodelle aus sicheren Bereichen
  const hG=m7hist(px,n,i=>C[i]>.9&&mat[i]>.9?1:0),hS=m7hist(px,n,i=>K[i]>.85?1:0),hH=m7hist(px,n,i=>Hh[i]>.85?1:0),hB=m7hist(px,n,i=>mat[i]<.05?1:0),hA=m7hist(px,n,i=>Ac[i]>.85?1:0);
  // Unsicherheitsband um die Kante der KI-Maske
  const Cb=m7box(C,W,H,Math.max(2,Math.round(Math.max(W,H)/220)));
  const g=new Float32Array(n);
  for(let i=0;i<n;i++){const c=Cb[i];
    if(c<.02&&C[i]<.02){g[i]=0;continue}
    if(c>.93){g[i]=1;continue}
    const b=m7bin(px,i);const fl=.03;
    const pg=hG.h[b]*(C[i]+fl),ps=hS.h[b]*(K[i]+fl),ph=hH.h[b]*(Hh[i]+fl),pb=hB.h[b]*Math.max(0,.9-mat[i]),pa=hA.h[b]*(Ac[i]+fl);
    g[i]=pg/(pg+ps+ph+pb+pa+1e-12)}
  // Flächen, die die KI klar als Kleidung sieht, nicht pixelweise durchlöchern (Muster wie Leo-Print)
  {const rr=Math.max(4,Math.round(Math.max(W,H)/70));const gm=m7box(g,W,H,rr);for(let i=0;i<n;i++)if(Cb[i]>.5&&gm[i]>.6){const t=Math.min(1,(gm[i]-.6)/.25);g[i]=Math.max(g[i],t)}}
  // eingeschlossene Lücken (zwischen Arm und Körper): links und rechts nahe Person
  const encl=new Uint8Array(n);{const r=Math.max(6,Math.round(W/35));for(let y=0;y<H;y++){let last=-1e9;const L=new Int32Array(W);for(let x=0;x<W;x++){if(mat[y*W+x]>.9)last=x;L[x]=x-last}last=1e9;for(let x=W-1;x>=0;x--){if(mat[y*W+x]>.9)last=x;if(L[x]<=r&&last-x<=r&&L[x]>0&&last-x>0)encl[y*W+x]=1}}}
  // Wo die Kleidungs-KI sehr sicher ist und weder Haut noch Haar sieht, gilt Stoff – auch wenn die Farbe dem Hintergrund gleicht (weißer Stoff im Schatten)
  for(let i=0;i<n;i++){if(C[i]<.75||K[i]>.15||Hh[i]>.15||Ac[i]>.3)continue;if(mat[i]>.5||encl[i]){const v=(C[i]-.75)/.15;const t=v>1?1:v;g[i]=Math.max(g[i],t);if(encl[i])mat[i]=Math.max(mat[i],t)}}
  // Lücken, die die KI übersehen hat (z. B. Stoff im Schatten zwischen Arm und Körper): innerhalb der Person, nicht Haut/Haar,
  // stoffähnliche Farbe und mit dem Kleidungsstück verbunden
  {const cand=new Uint8Array(n),val=new Float32Array(n);for(let i=0;i<n;i++){if(g[i]>.3||K[i]>.3||Hh[i]>.3||Ac[i]>.3)continue;const b=m7bin(px,i);
      const pg=hG.h[b],po=hS.h[b]+hH.h[b]+hA.h[b];if(!(pg>4e-4&&pg>3*po)&&!(mat[i]<.3&&C[i]>.6&&encl[i]&&po<pg+hB.h[b]))continue;
      // vom Matting fälschlich als Hintergrund gesehen? nur wenn die Farbe klar Stoff und nicht Hintergrund ist
      if(mat[i]<.3){if(!(pg>5*hB.h[b]||(C[i]>.6&&encl[i])))continue;cand[i]=2}else cand[i]=1;val[i]=Math.max(pg/(pg+po),mat[i]<.3&&C[i]>.6&&encl[i]?C[i]:0)}
    const st=[];for(let i=0;i<n;i++)if(g[i]>.5){const x=i%W;if((x>0&&cand[i-1])||(x<W-1&&cand[i+1])||(i>=W&&cand[i-W])||(i<n-W&&cand[i+W]))st.push(i)}
    while(st.length){const k=st.pop();const x=k%W;for(const j of [x>0?k-1:-1,x<W-1?k+1:-1,k-W,k+W]){if(j<0||j>=n||!cand[j])continue;const c2=cand[j]===2;cand[j]=0;if(c2){mat[j]=Math.max(mat[j],val[j]>.7?1:val[j])}g[j]=Math.max(g[j],Math.min(mat[j],val[j]>.7?1:val[j]));st.push(j)}}}
  // Personen-Kontur aus dem Matting (haargenau), Kanten an Foto anschmiegen
  for(let i=0;i<n;i++)g[i]=Math.min(g[i],mat[i]);
  m7fillHoles(g,W,H,i=>mat[i]<.5||K[i]>.6||Hh[i]>.6||Ac[i]>.6);
  const I=[new Float32Array(n),new Float32Array(n),new Float32Array(n)];for(let i=0;i<n;i++){I[0][i]=px[i*4]/255;I[1][i]=px[i*4+1]/255;I[2][i]=px[i*4+2]/255}
  const rG=Math.max(2,Math.round(Math.max(W,H)/400));
  let all=m7guidedRGB(I,W,H,g,rG,4e-4);
  for(let i=0;i<n;i++){let v=Math.min(all[i],mat[i]);v=(v-.08)/.84;all[i]=v<0?0:v>1?1:v*v*(3-2*v)}
  // Haut, die die KI sicher sieht (Finger vor der Hose), nie mitfärben, wenn die Farbe eher Haut ist
  for(let i=0;i<n;i++){if(K[i]<.6||all[i]<.01)continue;const bb=m7bin(px,i);if(hS.h[bb]>hG.h[bb])all[i]=Math.min(all[i],1-K[i])}
  {const cls=[Float32Array.from(K,(v,i)=>v>.8&&all[i]<.1?1:0),Float32Array.from(Hh,(v,i)=>v>.8&&all[i]<.1?1:0),Float32Array.from(mat,v=>v<.05?1:0),Float32Array.from(all,(v,i)=>v<.03&&K[i]<.8&&Hh[i]<.8&&mat[i]>.05?1:0)];
    all=m7unmix(all,px,W,H,Math.max(4,Math.round(Math.max(W,H)/120)),cls,Math.max(2,Math.round(Math.max(W,H)/220)))}for(let i=0;i<n;i++)all[i]=Math.min(all[i],mat[i]);
  all=m7grow(all,px,W,H,mat,2);
  // Oberteil / Unterteil trennen
  const P=AI.res.pose&&AI.res.pose.pts;let top=null,bot=null,onePiece=false,split=null;
  if(P&&P[11]&&P[12]&&P[23]&&P[24]&&P[23].v>.3&&P[24].v>.3){
    const shY=(P[11].y+P[12].y)/2,hipY=(P[23].y+P[24].y)/2,torso=Math.max(10,hipY-shY);
    const kn=[P[25],P[26]].filter(p=>p&&p.v>.3);const kneeY=kn.length?kn.reduce((a,p)=>a+p.y,0)/kn.length:hipY+torso*.9;
    const tA=shY+torso*.12,tB=hipY-torso*.3,bA=hipY+(kneeY-hipY)*.25,bB=kneeY;
    const sT=m7hist(px,n,i=>{const y=(i/W)|0;return y>tA&&y<tB&&all[i]>.95?1:0}),sB=m7hist(px,n,i=>{const y=(i/W)|0;return y>bA&&y<bB&&all[i]>.95?1:0});
    if(sB.n<n*.002||sT.n<n*.002){onePiece=sB.n<n*.002}
    else{const bc=m7bhatta(sT,sB);split={bc:+bc.toFixed(3),hipY:Math.round(hipY)};
      if(bc>.93)onePiece=true;else{
        const pt=new Float32Array(n);const sc=torso*.18;
        // Farb-Log-Verhältnis regional glätten: ein Muster (z. B. Leo-Flecken) entscheidet als Fläche, nicht pro Pixel
        const lr=new Float32Array(n),wm=new Float32Array(n);
        for(let i=0;i<n;i++){if(all[i]<.5)continue;const b=m7bin(px,i);let v=Math.log(sT.h[b]+1e-7)-Math.log(sB.h[b]+1e-7);v=v>6?6:v<-6?-6:v;lr[i]=v;wm[i]=1}
        const rr0=Math.max(4,Math.round(torso/9));const sl=m7box(lr,W,H,rr0),sw=m7box(wm,W,H,rr0);
        const armC=mk(W,H),ag=cx(armC);ag.strokeStyle='#fff';ag.lineCap='round';ag.lineWidth=torso*.13;
        for(const [a,b,c] of [[11,13,15],[12,14,16]]){const q=[P[a],P[b],P[c]];if(!q[1]||q[1].v<.3)continue;ag.beginPath();ag.moveTo(q[0].x,q[0].y);ag.lineTo(q[1].x,q[1].y);if(q[2]&&q[2].v>.3)ag.lineTo(q[2].x,q[2].y);ag.stroke()}
        const armA=m7alpha(armC,W,H);
        for(let i=0;i<n;i++){if(all[i]<.01){pt[i]=0;continue}const y=(i/W)|0;const pl=armA[i]*4-(y-(hipY-torso*.2))/(sc*1.6);const l=(sw[i]>.01?sl[i]/sw[i]:0)*2.5+pl;pt[i]=1/(1+Math.exp(-l))}
        const s=m7guidedRGB(I,W,H,Float32Array.from(pt,v=>v>.5?1:0),Math.max(3,Math.round(Math.max(W,H)/120)),1e-3);
        top=new Float32Array(n);bot=new Float32Array(n);
        const rr=Math.max(4,Math.round(Math.max(W,H)/50));const nb=m7box(Float32Array.from(pt,(v,i)=>v<.5&&all[i]>.5?1:0),W,H,rr),nt=m7box(Float32Array.from(pt,(v,i)=>v>=.5&&all[i]>.5?1:0),W,H,rr);
        for(let i=0;i<n;i++){let t=(s[i]-.3)/.4;t=t<0?0:t>1?1:t*t*(3-2*t);if(nb[i]<.002)t=1;else if(nt[i]<.002)t=0;top[i]=all[i]*t;bot[i]=all[i]*(1-t)}}}}
  aiStatus('');
  // Kanten am Foto ausrichten (Kantentreue, keine Fransen)
  {const I=[new Float32Array(n),new Float32Array(n),new Float32Array(n)];for(let i=0;i<n;i++){I[0][i]=px[i*4]/255;I[1][i]=px[i*4+1]/255;I[2][i]=px[i*4+2]/255}
    const rg=Math.max(2,Math.round(Math.max(W,H)/350));const snap=m=>{if(!m)return m;const g=m7guidedRGB(I,W,H,m,rg,2e-3);for(let i=0;i<n;i++){let v=(g[i]-.1)/.8;v=v<0?0:v>1?1:v;g[i]=Math.min(v*v*(3-2*v),mat[i])}return g};
    all=snap(all);if(top&&top!==all)top=snap(top);if(bot&&bot!==all)bot=snap(bot)}
  M7.gar={key,all,top,bot,onePiece,split,W,H};return M7.gar}

/* ---------- Stoff umfärben: Licht, Falten und Struktur bleiben ---------- */
function m7hexLin(h){const c=hex2rgb(h);return [s2l[c[0]],s2l[c[1]],s2l[c[2]]]}
const m7Y=(r,g,b)=>.2126*r+.7152*g+.0722*b;
function m7softClip(v){const k=.9;return v<k?v:k+(1-k)*(1-Math.exp(-(v-k)/(1-k)))}
// mask: Float32Array (W*H); opt: {color:'#hex', pattern:Canvas|null, keep:0..1 (altes Muster), sheen:0..1, amt:0..1}
function m7Recolor(mask,opt){
  const W=S.W,H=S.H,n=W*H;const src=m7px(S.photo),sp=src.data;
  let x0=W,y0=H,x1=-1,y1=-1;for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(mask[y*W+x]>.01){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}
  const out=copyCanvas(S.photo);if(x1<0)return out;
  const pad=Math.max(6,Math.round(Math.max(W,H)/60));x0=Math.max(0,x0-pad);y0=Math.max(0,y0-pad);x1=Math.min(W-1,x1+pad);y1=Math.min(H-1,y1+pad);const w=x1-x0+1,h=y1-y0+1,m=w*h;
  const Y=new Float32Array(m),M=new Float32Array(m);const lin=new Float32Array(m*3);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const k=y*w+x,i=((y+y0)*W+x+x0);const r=s2l[sp[i*4]],g=s2l[sp[i*4+1]],b=s2l[sp[i*4+2]];lin[k*3]=r;lin[k*3+1]=g;lin[k*3+2]=b;Y[k]=m7Y(r,g,b);M[k]=mask[i]}
  // mittlere Helligkeit des alten Stoffs (robust)
  const vals=[];for(let k=0;k<m;k+=3)if(M[k]>.9)vals.push(Y[k]);vals.sort((a,b)=>a-b);
  const q=f=>vals.length?vals[Math.min(vals.length-1,Math.floor(vals.length*f))]:.2;
  const muY=Math.max(.004,q(.5));
  // Rauschen im dunklen Stoff unterdrücken, ohne Falten zu verlieren
  const dark=muY<.06;
  const Ys=dark?(()=>{const b=m7box(Y,w,h,1);const o=new Float32Array(m);for(let k=0;k<m;k++)o[k]=.45*Y[k]+.55*b[k];return o})():Y;
  // Muster des alten Stoffs: niederfrequente Schattierung (Falten/Licht) vs. Detail
  const keep=opt.keep==null?1:opt.keep;
  let Ylow=null;if(keep<1||muY>.3){const mm=new Float32Array(m),yy=new Float32Array(m);for(let k=0;k<m;k++){mm[k]=M[k]>.5?1:0;yy[k]=Ys[k]*mm[k]}
    const r=Math.max(3,Math.round(Math.max(W,H)/90));const a=m7box(yy,w,h,r),b=m7box(mm,w,h,r);Ylow=new Float32Array(m);for(let k=0;k<m;k++)Ylow[k]=b[k]>.05?a[k]/b[k]:muY}
  const T=opt.color?m7hexLin(opt.color):[.5,.5,.5];let pat=null;
  if(opt.pattern){const pc=mk(w,h),pg=cx(pc);pg.drawImage(opt.pattern,-x0,-y0);pat=m7px(pc).data}
  // Kontrast-Anpassung: auf sehr dunklem Stoff ist Glanz additiv -> beim Aufhellen etwas zurücknehmen
  const amt=opt.amt==null?1:opt.amt;
  // lokale Stofffarbe (nur sichere Stoffpixel) für die Kanten: dort wird nur der Stoffanteil ersetzt
  const rr=Math.max(2,Math.round(Math.max(W,H)/300));const wF=Float32Array.from(M,v=>v>.95?1:0);const cF=m7box(wF,w,h,rr);
  const FL=[0,1,2].map(c=>{const t=new Float32Array(m);for(let k=0;k<m;k++)t[k]=lin[k*3+c]*wF[k];return m7box(t,w,h,rr)});
  // Kantenpixel neu einschätzen: Pixel = Stoff*a + Umgebung*(1-a). a aus der Farbe schätzen und die Kante aus neuem Stoff + echter Umgebung neu aufbauen.
  // So verschwinden helle Säume und Farbreste der alten Kleidung am Rand.
  {const r2=Math.max(3,Math.round(Math.max(W,H)/110));for(let pass=0;pass<2;pass++){const wf=Float32Array.from(M,v=>v>.9?1:0),wb=Float32Array.from(M,v=>v<.03?1:0);const cf=m7box(wf,w,h,r2),cb=m7box(wb,w,h,r2);
    const F2=[0,1,2].map(c=>{const t=new Float32Array(m);for(let k=0;k<m;k++)t[k]=lin[k*3+c]*wf[k];return m7box(t,w,h,r2)}),B2=[0,1,2].map(c=>{const t=new Float32Array(m);for(let k=0;k<m;k++)t[k]=lin[k*3+c]*wb[k];return m7box(t,w,h,r2)});
    for(let k=0;k<m;k++){if(M[k]>.97||cf[k]<.03||cb[k]<.03)continue;const f=[F2[0][k]/cf[k],F2[1][k]/cf[k],F2[2][k]/cf[k]],b=[B2[0][k]/cb[k],B2[1][k]/cb[k],B2[2][k]/cb[k]];
      const d0=f[0]-b[0],d1=f[1]-b[1],d2=f[2]-b[2],dd=d0*d0+d1*d1+d2*d2;if(dd<.006)continue;const p0=lin[k*3]-b[0],p1=lin[k*3+1]-b[1],p2=lin[k*3+2]-b[2];
      let ae=(p0*d0+p1*d1+p2*d2)/dd;ae=Math.max(0,Math.min(1,ae));const q0=p0-ae*d0,q1=p1-ae*d1,q2=p2-ae*d2;if(q0*q0+q1*q1+q2*q2>.12*dd)continue;
      const t=Math.min(1,Math.max(0,(ae-.5)/.4));const v=t*t*(3-2*t);if(v>M[k])M[k]=v}}}
  // geglättete Maske für Kanten ohne Farbunterschied (weißer Stoff vor hellem Hintergrund): keine Treppenstufen
  const Ms=m7box(m7box(M,w,h,1),w,h,1);
  const AE=new Float32Array(m).fill(-1),BC=new Float32Array(m*3),FC=new Float32Array(m*3);
  {const r2=Math.max(3,Math.round(Math.max(W,H)/110)),rb=Math.max(2,Math.round(r2/3));const wf=Float32Array.from(M,v=>v>.9?1:0),wb=Float32Array.from(M,v=>v<.03?1:0);
    const cf=m7box(wf,w,h,r2),cb=m7box(wb,w,h,r2),cbs=m7box(wb,w,h,rb);
    const bx=(wt,r)=>[0,1,2].map(c=>{const t=new Float32Array(m);for(let k=0;k<m;k++)t[k]=lin[k*3+c]*wt[k];return m7box(t,w,h,r)});const F2=bx(wf,r2),B2=bx(wb,r2),Bs=bx(wb,rb);
    for(let k=0;k<m;k++){if(M[k]>.97||cf[k]<.03||cb[k]<.03)continue;const f=[F2[0][k]/cf[k],F2[1][k]/cf[k],F2[2][k]/cf[k]];
      const b=cbs[k]>.08?[Bs[0][k]/cbs[k],Bs[1][k]/cbs[k],Bs[2][k]/cbs[k]]:[B2[0][k]/cb[k],B2[1][k]/cb[k],B2[2][k]/cb[k]];
      const d0=f[0]-b[0],d1=f[1]-b[1],d2=f[2]-b[2],dd=d0*d0+d1*d1+d2*d2;
      if(dd<.006){if(Ms[k]<.03)continue;AE[k]=Ms[k];for(let c=0;c<3;c++){BC[k*3+c]=b[c];FC[k*3+c]=f[c]}continue}
      const p0=lin[k*3]-b[0],p1=lin[k*3+1]-b[1],p2=lin[k*3+2]-b[2];
      const ar=(p0*d0+p1*d1+p2*d2)/dd;const q0=p0-ar*d0,q1=p1-ar*d1,q2=p2-ar*d2;if(q0*q0+q1*q1+q2*q2>.15*dd){
        // heller Saum am Stoffrand (Lichtkante des alten Stoffs): gehört zum Stoff
        const Yp=m7Y(lin[k*3],lin[k*3+1],lin[k*3+2]),Yf=m7Y(f[0],f[1],f[2]),Yb=m7Y(b[0],b[1],b[2]);if(!(Yf>Yb*1.15&&Yp>=Yf*.93))continue;AE[k]=1;for(let c=0;c<3;c++){BC[k*3+c]=b[c];FC[k*3+c]=f[c]}continue}
      let ae=Math.max(0,Math.min(1,ar));if(ae<.03&&M[k]<.03)continue;{const t=Math.min(1,Math.max(0,(ae-.12)/.6));ae=t*t*(3-2*t)}AE[k]=ae;BC[k*3]=b[0];BC[k*3+1]=b[1];BC[k*3+2]=b[2];FC[k*3]=f[0];FC[k*3+1]=f[1];FC[k*3+2]=f[2]}}
  // Sprenkel glätten: Kantenanteil leicht weichzeichnen
  {const A=Float32Array.from(AE,(v,k)=>v>=0?v:Math.min(1,M[k])),As=m7box(A,w,h,1);const As2=m7box(As,w,h,1);for(let k=0;k<m;k++)if(AE[k]>=0)AE[k]=.2*AE[k]+.8*As2[k]}

  const od=out.getContext('2d',{willReadFrequently:true}).getImageData(x0,y0,w,h),o=od.data;
  const col=(k,yv,tr,tg,tb,tY)=>{let r=yv/muY;if(Ylow){const rl=Ylow[k]/muY;r=Math.exp(keep*Math.log(Math.max(1e-3,r))+(1-keep)*Math.log(Math.max(1e-3,rl)))}
    const lift=Math.log(tY/muY);let gam=lift>0?1/(1+.12*lift):1;if(dark&&lift>0)gam*=.6;if(muY>.4)gam*=1+3.2*(muY-.4);if(keep>=1&&Ylow&&muY>.3&&lift<0){const rl=Math.max(1e-3,Ylow[k]/muY),rd=Math.max(1e-3,yv/Math.max(1e-4,Ylow[k]));r=Math.pow(rl,gam)*Math.pow(rd,gam*1.7)}else r=Math.pow(Math.max(1e-4,r),gam);if(r>1){const cap=muY>.4?.35:dark?.45:1.2;r=1+(r-1)/(1+(r-1)/cap)}
    let nr=tr*r,ng=tg*r,nb=tb*r;const mx=Math.max(nr,ng,nb);if(mx>.9){const Yn=m7Y(nr,ng,nb);const t=Math.min(1,(mx-.9)/.6);nr+=(Yn-nr)*t*.6;ng+=(Yn-ng)*t*.6;nb+=(Yn-nb)*t*.6}
    return [m7softClip(nr),m7softClip(ng),m7softClip(nb)]};
  for(let k=0;k<m;k++){if(AE[k]>=0){const ae=AE[k];if(ae<.02)continue;
      let tr=T[0],tg=T[1],tb=T[2];if(pat){tr=s2l[pat[k*4]];tg=s2l[pat[k*4+1]];tb=s2l[pat[k*4+2]]}const tY=Math.max(.002,m7Y(tr,tg,tb));
      const yf=m7Y(FC[k*3],FC[k*3+1],FC[k*3+2]);const NF=col(k,ae>.6?Math.min(yf*1.2,Math.max(Ys[k],yf*.35)):yf,tr,tg,tb,tY);const i=k*4;
      for(let c=0;c<3;c++){const L=lin[k*3+c],rec=BC[k*3+c]+(NF[c]-BC[k*3+c])*ae;o[i+c]=l2s8(Math.max(0,L+(rec-L)*amt))}continue}
    const a=M[k]*amt;if(a<.004)continue;
    let tr=T[0],tg=T[1],tb=T[2];if(pat){tr=s2l[pat[k*4]];tg=s2l[pat[k*4+1]];tb=s2l[pat[k*4+2]]}
    const tY=Math.max(.002,m7Y(tr,tg,tb));const i=k*4;const L0=lin[k*3],L1=lin[k*3+1],L2=lin[k*3+2];
    const N=col(k,Ys[k],tr,tg,tb,tY);let n0,n1,n2;
    if(M[k]>.97||cF[k]<.02){n0=L0+(N[0]-L0)*a;n1=L1+(N[1]-L1)*a;n2=L2+(N[2]-L2)*a}
    else{// Kante: Pixel = Stoff*a + Rest*(1-a) -> nur Stoffanteil austauschen
      const f0=FL[0][k]/cF[k],f1=FL[1][k]/cF[k],f2=FL[2][k]/cF[k];const NF=col(k,m7Y(f0,f1,f2),tr,tg,tb,tY);
      let ae=a;for(const [L,f,nf] of [[L0,f0,NF[0]],[L1,f1,NF[1]],[L2,f2,NF[2]]])if(f>nf+1e-4)ae=Math.min(ae,L/(f-nf));
      const e0=L0+ae*(NF[0]-f0),e1=L1+ae*(NF[1]-f1),e2=L2+ae*(NF[2]-f2);
      const i0=L0+(N[0]-L0)*a,i1=L1+(N[1]-L1)*a,i2=L2+(N[2]-L2)*a;const t=Math.min(1,Math.max(0,(M[k]-.85)/.12));
      n0=Math.max(0,e0+(i0-e0)*t);n1=Math.max(0,e1+(i1-e1)*t);n2=Math.max(0,e2+(i2-e2)*t)}
    o[i]=l2s8(n0);o[i+1]=l2s8(n1);o[i+2]=l2s8(n2)}
  // Kanten wie in echten Fotos leicht weich: Randpixel mit ihren Nachbarn mitteln (entfernt Sprenkel und Treppen)
  {const band=new Uint8Array(m);for(let k=0;k<m;k++){const v=AE[k]>=0?AE[k]:M[k];if(v>.02&&v<.98)band[k]=1}const bb=m7box(Float32Array.from(band),w,h,1);const src=Uint8ClampedArray.from(o);
    for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const k=y*w+x;if(bb[k]<=0)continue;for(let c=0;c<3;c++){let t=0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const q=((y+dy)*w+x+dx)*4+c;t+=s2l[src[q]]*(dx||dy?1:2)}o[k*4+c]=l2s8(t/10)}}}
  out.getContext('2d').putImageData(od,x0,y0);return out}

/* Stoffmuster folgen den Falten: Muster leicht entlang der Schattierung verschieben */
function m7PatternCanvas(kind,c1,c2,scale,mask){
  const W=S.W,H=S.H;const t=makePattern(kind,c1,c2,scale||1);const pc=mk(W,H),pg=cx(pc);pg.fillStyle=pg.createPattern(t,'repeat');pg.fillRect(0,0,W,H);
  // Verschiebung aus der Helligkeit (Falten wölben das Muster)
  const sp=m7px(S.photo).data,n=W*H;const Y=new Float32Array(n);for(let i=0;i<n;i++)Y[i]=m7Y(s2l[sp[i*4]],s2l[sp[i*4+1]],s2l[sp[i*4+2]]);
  const r=Math.max(2,Math.round(Math.max(W,H)/140));const Yb=m7box(Y,W,H,r);
  const src=m7px(pc).data,od=new ImageData(W,H),o=od.data;const amp=Math.max(W,H)/90;
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){const i=y*W+x;if(mask&&mask[i]<.01)continue;
    const gx=(Yb[y*W+Math.min(W-1,x+1)]-Yb[y*W+Math.max(0,x-1)]),gy=(Yb[Math.min(H-1,y+1)*W+x]-Yb[Math.max(0,y-1)*W+x]);const l=Yb[i]+.02;
    const sx=Math.min(W-1,Math.max(0,Math.round(x-gx/l*amp))),sy=Math.min(H-1,Math.max(0,Math.round(y-gy/l*amp)));const j=(sy*W+sx)*4;o[i*4]=src[j];o[i*4+1]=src[j+1];o[i*4+2]=src[j+2];o[i*4+3]=255}
  const c=mk(W,H);c.getContext('2d').putImageData(od,0,0);return c}

/* =========================================================
   Nägel v7: Nagelplatte im Foto suchen, nur echte Nägel lackieren
   ========================================================= */
function m7lumC(px,X,Y){X=X|0;Y=Y|0;if(X<0||Y<0||X>=S.W||Y>=S.H)return null;const j=(Y*S.W+X)*4;const r=px[j],g=px[j+1],b=px[j+2];return [.299*r+.587*g+.114*b,Math.max(r,g,b)-Math.min(r,g,b),r,g,b]}
function m7NailRefine(list){const px=nailPhotoData();
  for(const n of list){if(n.A&&(n.A.dx||n.A.dy))continue;const u=n.u,nv={x:-u.y,y:u.x};const hw=n.w/2,Ln=n.Ln;
    const P=(lx,ly)=>({x:n.base.x+u.x*lx+nv.x*ly,y:n.base.y+u.y*lx+nv.y*ly});
    // Hautreferenz: Finger hinter dem Nagel
    const sk=[];const st=Math.max(.5,hw/6);
    for(let lx=-Ln*1.3;lx<-Ln*.25;lx+=st)for(let ly=-hw*.35;ly<=hw*.35;ly+=st){const p=P(lx,ly);const v=m7lumC(px,p.x,p.y);if(v)sk.push(v)}
    if(sk.length<6){n.ev=0;continue}
    const mL=sk.reduce((a,v)=>a+v[0],0)/sk.length,mC=sk.reduce((a,v)=>a+v[1],0)/sk.length;
    const sL=Math.max(5,Math.sqrt(sk.reduce((a,v)=>a+(v[0]-mL)**2,0)/sk.length)),sC=Math.max(4,Math.sqrt(sk.reduce((a,v)=>a+(v[1]-mC)**2,0)/sk.length));
    const score=(p)=>{const v=m7lumC(px,p.x,p.y);if(!v)return -3;if(v[0]<mL-3*sL)return -3;return Math.max(-2,Math.min(4,(v[0]-mL)/sL))*.8+Math.max(-2,Math.min(4,(mC-v[1])/sC))*.6};
    // Schablonensuche: Ellipse verschieben, beste Übereinstimmung
    let best=-9,bdx=0,bdy=0;const sx=Math.max(.5,Ln/8),sy=Math.max(.5,hw/5);
    for(let dx=-Ln*.45;dx<=Ln*.3;dx+=sx)for(let dy=-hw*.45;dy<=hw*.45;dy+=sy){let s=0,c=0;
      for(let a=-.8;a<=.8;a+=.4)for(let b=-.75;b<=.75;b+=.375){s+=score(P(Ln*.5+dx+a*Ln*.5,dy+b*hw));c++}
      s/=c;s-=(Math.abs(dy)/hw)*.4+(Math.abs(dx)/Ln)*.25;if(s>best){best=s;bdx=dx;bdy=dy}}
    n.ev=best;n.evShift=[bdx,bdy];
    if(best>.35){n.base={x:n.base.x+u.x*bdx+nv.x*bdy,y:n.base.y+u.y*bdx+nv.y*bdy};n.tip&&(n.tip={x:n.tip.x+u.x*bdx+nv.x*bdy,y:n.tip.y+u.y*bdx+nv.y*bdy})}
    n.vis0=n.vis;n.vis=best>.6||(n.vis&&best>.35)}
  return list}

/* Nagelplatte um einen Punkt finden (Antippen oder automatischer Vorschlag).
   Farbmodelle Nagel/Umgebung werden abwechselnd verfeinert (GrabCut-ähnlich), Kanten am Foto ausgerichtet.
   Rückgabe: {a: Float32Array(w*h), x0,y0,w,h, area, score} oder null */
function m7NailSeg(px0,X,Y,R){
  const W=S.W,H=S.H;R=Math.max(8,R);const x0=Math.max(0,Math.floor(X-R*1.6)),y0=Math.max(0,Math.floor(Y-R*1.6)),x1=Math.min(W,Math.ceil(X+R*1.6)),y1=Math.min(H,Math.ceil(Y+R*1.6));
  const w=x1-x0,h=y1-y0,n=w*h;if(w<6||h<6)return null;
  const px=new Uint8ClampedArray(n*4);for(let y=0;y<h;y++){const o=((y+y0)*W+x0)*4;px.set(px0.subarray(o,o+w*4),y*w*4)}
  const sx=X-x0,sy=Y-y0;const D=(i)=>Math.hypot(i%w-sx,((i/w)|0)-sy);
  const Lm=new Float32Array(n);for(let i=0;i<n;i++)Lm[i]=px[i*4]*.3+px[i*4+1]*.59+px[i*4+2]*.11;const Ls=m7box(Lm,w,h,1);const Gm=new Float32Array(n);
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const i=y*w+x;Gm[i]=Math.hypot(Ls[i+1]-Ls[i-1],Ls[i+w]-Ls[i-w])}
  const gs=Array.from(Gm).sort((p,q)=>p-q);const gT=Math.max(6,gs[Math.floor(n*.9)]);
  let fgW=new Float32Array(n),bgW=new Float32Array(n);
  for(let i=0;i<n;i++){const d=D(i);if(d<R*.2)fgW[i]=1;else if(d>R*1.05&&d<R*1.5)bgW[i]=1}
  let reg=null,post=null;
  for(let it=0;it<4;it++){
    const hf=m7hist(px,n,i=>fgW[i]),hb=m7hist(px,n,i=>bgW[i]);post=new Float32Array(n);
    for(let i=0;i<n;i++){const b=m7bin(px,i);const d=D(i);const pr=d<R*.35?.85:d<R*.7?.55:d<R*1.05?.3:.1;const a=hf.h[b]*pr,c=hb.h[b]*(1-pr);post[i]=a/(a+c+1e-12)}
    post=m7box(post,w,h,1);
    // Zusammenhängende Fläche am Startpunkt
    reg=new Uint8Array(n);const st=[];const s0=Math.round(sy)*w+Math.round(sx);if(post[s0]<.5){let best=-1,bi=s0;for(let i=0;i<n;i++)if(D(i)<R*.25&&post[i]>best){best=post[i];bi=i}if(best<.5)return null;st.push(bi)}else st.push(s0);reg[st[0]]=1;
    while(st.length){const i=st.pop();const x=i%w,y=(i/w)|0;for(const j of [x>0?i-1:-1,x<w-1?i+1:-1,y>0?i-w:-1,y<h-1?i+w:-1])if(j>=0&&!reg[j]&&post[j]>.5&&D(j)<R*1.4&&(Gm[j]<gT||D(j)<R*.3)){reg[j]=1;st.push(j)}}
    // Modelle neu schätzen
    const rf=Float32Array.from(reg),dil=m7box(rf,w,h,Math.max(2,R*.15)),ero=m7box(rf,w,h,2);
    fgW=new Float32Array(n);bgW=new Float32Array(n);for(let i=0;i<n;i++){if(ero[i]>.95)fgW[i]=1;if(dil[i]>0&&dil[i]<.5)bgW[i]=1}
    if(fgW.reduce((a,b)=>a+b,0)<4)for(let i=0;i<n;i++)if(reg[i])fgW[i]=1}
  // Löcher schließen, glätten
  const rf=Float32Array.from(reg);m7fillHoles(rf,w,h,i=>{const x=i%w,y=(i/w)|0;return x===0||y===0||x===w-1||y===h-1});
  let sm=m7box(rf,w,h,Math.max(1,R*.06));for(let i=0;i<n;i++){let v=(sm[i]-.3)/.4;sm[i]=v<0?0:v>1?1:v}
  const I=[0,1,2].map(k=>{const a=new Float32Array(n);for(let i=0;i<n;i++)a[i]=px[i*4+k]/255;return a});
  const a=m7guidedRGB(I,w,h,sm,Math.max(1,Math.round(R*.05)),6e-4);
  for(let i=0;i<n;i++){let v=(a[i]-.25)/.5;a[i]=v<0?0:v>1?1:v*v*(3-2*v)}
  // freier Nagelrand (French/weiße Spitze) angrenzend dazunehmen, dann konvexe Hülle (Nägel sind konvex)
  {let mL=0,c=0;for(let i=0;i<n;i++)if(a[i]>.8){mL+=Lm[i];c++}mL/=c||1;const near=m7box(Float32Array.from(a,v=>v>.5?1:0),w,h,Math.max(2,R*.25));
   const wt=new Uint8Array(n);for(let i=0;i<n;i++)if(a[i]<.5){const mx=Math.max(px[i*4],px[i*4+1],px[i*4+2]),mn=Math.min(px[i*4],px[i*4+1],px[i*4+2]);if(Lm[i]>Math.max(mL+12,200)&&mx-mn<40)wt[i]=1}
   // nur weiße Flächen, die nicht in den hellen Hintergrund übergehen (Rand des Ausschnitts nicht berühren)
   const lab=new Int32Array(n).fill(-1);let nl=0;const bad=[],adj=[];
   for(let i=0;i<n;i++){if(!wt[i]||lab[i]>=0)continue;const st=[i];lab[i]=nl;let b=false,ad=false,cnt=0;while(st.length){const k=st.pop();cnt++;const x=k%w,y=(k/w)|0;if(x===0||y===0||x===w-1||y===h-1||D(k)>R*1.5)b=true;if(near[k]>0)ad=true;
     for(const j of [x>0?k-1:-1,x<w-1?k+1:-1,y>0?k-w:-1,y<h-1?k+w:-1])if(j>=0&&wt[j]&&lab[j]<0){lab[j]=nl;st.push(j)}}bad.push(b);adj.push(ad);nl++}
   if(M7.whiteTip!==false)for(let i=0;i<n;i++)if(lab[i]>=0&&!bad[lab[i]]&&adj[lab[i]])a[i]=1;
   const pts=[];for(let y=0;y<h;y++){let l=-1,r=-1;for(let x=0;x<w;x++)if(a[y*w+x]>.5){if(l<0)l=x;r=x}if(l>=0){pts.push([l,y],[r+1,y],[l,y+1],[r+1,y+1])}}
   if(pts.length>=3){pts.sort((p,q)=>p[0]-q[0]||p[1]-q[1]);const cr=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);const lo=[],up=[];
     for(const p of pts){while(lo.length>=2&&cr(lo[lo.length-2],lo[lo.length-1],p)<=0)lo.pop();lo.push(p)}for(let i=pts.length-1;i>=0;i--){const p=pts[i];while(up.length>=2&&cr(up[up.length-2],up[up.length-1],p)<=0)up.pop();up.push(p)}
     const hull=lo.slice(0,-1).concat(up.slice(0,-1));let ha=0;for(let i=0;i<hull.length;i++){const p=hull[i],q=hull[(i+1)%hull.length];ha+=p[0]*q[1]-q[0]*p[1]}ha=Math.abs(ha)/2;
     let ar=0;for(let i=0;i<n;i++)if(a[i]>.5)ar++;
     if(ha<ar*1.35){const c2=mk(w,h),g2=c2.getContext('2d',{willReadFrequently:true});g2.fillStyle='#fff';g2.beginPath();hull.forEach((p,i)=>i?g2.lineTo(p[0],p[1]):g2.moveTo(p[0],p[1]));g2.closePath();g2.fill();
       const hd=g2.getImageData(0,0,w,h).data;for(let i=0;i<n;i++){const hv=hd[i*4+3]/255;a[i]=Math.max(a[i]*(hv>0?1:0),hv)}}}}
  // Kontur runden und weich machen (keine eckigen Polygone): Form leicht glätten, dann 1-px-Kantenweiche
  {const r1=Math.max(1,Math.round(R*.07));let b=m7box(m7box(a,w,h,r1),w,h,r1);for(let i=0;i<n;i++){let v=(b[i]-.4)/.2;b[i]=v<0?0:v>1?1:v*v*(3-2*v)}
    b=m7box(b,w,h,1);for(let i=0;i<n;i++)a[i]=b[i]}
  // Bewertung: Fläche, Kompaktheit, Kontrast der Kante
  let area=0,per=0,cx=0,cy=0;for(let i=0;i<n;i++){area+=a[i];cx+=a[i]*(i%w);cy+=a[i]*((i/w)|0)}
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const i=y*w+x;if((a[i]>.5)!==(a[i+1]>.5))per++;if((a[i]>.5)!==(a[i+w]>.5))per++}
  const comp=per>0?4*Math.PI*area/(per*per):0;let fin=0,fo=0,cin=0,co=0;
  for(let i=0;i<n;i++){const L=px[i*4]*.3+px[i*4+1]*.59+px[i*4+2]*.11;if(a[i]>.9){fin+=L;cin++}else if(a[i]<.05&&D(i)<R*1.4){fo+=L;co++}}
  const touches=(()=>{let t=0;for(let x=0;x<w;x++){if(a[x]>.5||a[(h-1)*w+x]>.5)t++}for(let y=0;y<h;y++){if(a[y*w]>.5||a[y*w+w-1]>.5)t++}return t})();
  let es=0,ec=0;for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const i=y*w+x;if(a[i]>.3&&a[i]<.7){es+=Gm[i];ec++}}const edge=ec?es/ec/gT:0;
  return {a,x0,y0,w,h,area,comp,touches,edge,R,cx:cx/area+x0,cy:cy/area+y0,score:comp*Math.min(1.5,edge)*(touches?0:1)*(area>R*R*.08&&area<R*R*2.2?1:0)}}
// mehrere Größen probieren, beste Nagelform nehmen
function m7NailBest(px,X,Y,R){let best=null;for(const k of [.55,.8,1.1]){const s=m7NailSeg(px,X,Y,R*k);if(s&&(!best||s.score>best.score))best=s}return best}

// Lack auf eine Nagelmaske: Farbe des Lacks, Licht und Glanz aus dem echten Nagel
// opt: {color, design:Canvas|null (Bildkoordinaten), keep:0..1 altes Muster, gloss:0..1}
function m7PaintNail(out,seg,opt){
  const {a,x0,y0,w,h}=seg,n=w*h;const g=out.getContext('2d',{willReadFrequently:true});const id=g.getImageData(x0,y0,w,h),o=id.data;
  const src=S.photo.getContext('2d',{willReadFrequently:true}).getImageData(x0,y0,w,h).data;
  const lin=new Float32Array(n*3),Y=new Float32Array(n);for(let i=0;i<n;i++){const r=s2l[src[i*4]],gg=s2l[src[i*4+1]],b=s2l[src[i*4+2]];lin[i*3]=r;lin[i*3+1]=gg;lin[i*3+2]=b;Y[i]=m7Y(r,gg,b)}
  // Grundhelligkeit des Nagels (ohne Glanzlichter)
  const vals=[];for(let i=0;i<n;i++)if(a[i]>.8)vals.push(Y[i]);if(vals.length<3)return;vals.sort((p,q)=>p-q);const mu=vals[vals.length>>1],hi=vals[Math.floor(vals.length*.97)];
  const R=Math.sqrt(seg.area);
  // weiche Schattierung (Wölbung) und Glanz getrennt
  const am=Float32Array.from(a,v=>v>.5?1:0);const ym=new Float32Array(n);for(let i=0;i<n;i++)ym[i]=Math.min(Y[i],mu*1.6)*am[i];
  const rS=Math.max(1,Math.round(R*.12));const bs=m7box(ym,w,h,rS),bc=m7box(am,w,h,rS);
  const keep=opt.keep==null?.35:opt.keep;let dz=null;if(opt.design){const c=mk(w,h);cx(c).drawImage(opt.design,-x0,-y0);dz=c.getContext('2d').getImageData(0,0,w,h).data}
  const T=m7hexLin(opt.color||'#b3122e');const gloss=opt.gloss==null?.8:opt.gloss;
  // Glanzrichtung: hellste Stelle des echten Nagels
  let gx=0,gy=0,gw=0;for(let i=0;i<n;i++)if(a[i]>.8&&Y[i]>=hi*.98){gx+=i%w;gy+=(i/w)|0;gw++}gx/=gw||1;gy/=gw||1;
  // Nagelachse für künstliche Wölbung und Glanzstreifen (Lack glänzt immer, auch wenn der Naturnagel matt war)
  let AX=null;const synth=new Float32Array(n);try{AX=m7SegAxis(seg);const L=(gx+x0-AX.c.x)*-AX.u.y+(gy+y0-AX.c.y)*AX.u.x;AX.side=gw&&Math.abs(L)>AX.wid*.08?Math.sign(L):-1}catch(e){AX=null}
  for(let i=0;i<n;i++){const al=a[i];if(al<.003)continue;
    let tr=T[0],tg=T[1],tb=T[2],ta=1;if(dz){ta=dz[i*4+3]/255;if(ta>0){tr=s2l[dz[i*4]];tg=s2l[dz[i*4+1]];tb=s2l[dz[i*4+2]]}}
    const base=bc[i]>.05?bs[i]/bc[i]:mu;let sh=base/mu;sh=Math.max(.55,Math.min(1.35,sh));
    const det=Math.max(1e-4,Math.min(Y[i],mu*1.6))/Math.max(1e-4,base);if(opt.clean)sh=Math.max(.8,Math.min(1.12,Math.pow(sh,.5)));else sh*=Math.pow(det,keep);
    if(AX){const dx=i%w+x0-AX.c.x,dy=((i/w)|0)+y0-AX.c.y;const q=(-dx*AX.u.y+dy*AX.u.x)/(AX.wid/2+1e-3),l=(dx*AX.u.x+dy*AX.u.y)/(AX.len/2+1e-3);sh*=1-.28*Math.min(1,q*q)-.08*Math.min(1,l*l);
      const hq=(q-AX.side*.38)/.17,hl=l/.62;synth[i]=Math.exp(-hq*hq-hl*hl*hl*hl)}
    let nr=tr*sh,ng=tg*sh,nb=tb*sh;
    // Glanz: echte Lichter des Nagels übernehmen (additiv), Lack verstärkt sie
    const sp=Math.max(0,Y[i]-Math.max(base*1.25,mu*1.3));const spec=Math.min(.55,(opt.clean?0:sp*(.8+gloss*.9))+synth[i]*gloss*.2*(.5+m7Y(tr,tg,tb)));
    nr+=spec;ng+=spec;nb+=spec;
    nr=m7softClip(nr);ng=m7softClip(ng);nb=m7softClip(nb);
    const A=al*ta;const L0=s2l[o[i*4]],L1=s2l[o[i*4+1]],L2=s2l[o[i*4+2]];
    o[i*4]=l2s8(L0+(nr-L0)*A);o[i*4+1]=l2s8(L1+(ng-L1)*A);o[i*4+2]=l2s8(L2+(nb-L2)*A)}
  g.putImageData(id,x0,y0)}

// Hauptachse einer Nagelmaske (für Designs wie French: Richtung zur Spitze)
function m7SegAxis(s,u){let sw=0,mx=0,my=0;const {a,w,h}=s;for(let i=0;i<w*h;i++){const v=a[i];if(v<.5)continue;sw+=v;mx+=v*(i%w);my+=v*((i/w)|0)}mx/=sw;my/=sw;
  let xx=0,yy=0,xy=0;for(let i=0;i<w*h;i++){const v=a[i];if(v<.5)continue;const dx=i%w-mx,dy=((i/w)|0)-my;xx+=v*dx*dx;yy+=v*dy*dy;xy+=v*dx*dy}
  let ang=.5*Math.atan2(2*xy,xx-yy);let ax={x:Math.cos(ang),y:Math.sin(ang)};if(u&&ax.x*u.x+ax.y*u.y<0)ax={x:-ax.x,y:-ax.y};
  // Ausdehnung entlang/quer der Achse
  let l0=1e9,l1=-1e9,q0=1e9,q1=-1e9;for(let i=0;i<w*h;i++){if(a[i]<.5)continue;const dx=i%w-mx,dy=((i/w)|0)-my;const l=dx*ax.x+dy*ax.y,q=-dx*ax.y+dy*ax.x;if(l<l0)l0=l;if(l>l1)l1=l;if(q<q0)q0=q;if(q>q1)q1=q}
  return {c:{x:mx+s.x0,y:my+s.y0},u:ax,len:l1-l0+1,wid:q1-q0+1,l0}}
// Automatisch: an jedem Finger die echte Nagelplatte suchen (nur sichere Treffer werden lackiert)
function m7AutoNails(list){const key=S.ver+':'+list.map(n=>n.key+Math.round(n.tip.x)).join();if(M7.auto&&M7.auto.key===key)return M7.auto.map;
  const px=nailPhotoData();const map={};
  for(const n of list){const u=n.u,nv={x:-u.y,y:u.x},wN=n.wN||n.w;let best=null;
    for(const fl of [-.15,.15,.45,-.45])for(const fq of [0,-.35,.35]){const X=n.base.x+u.x*n.Ln*(.5+fl)+nv.x*wN*fq,Y=n.base.y+u.y*n.Ln*(.5+fl)+nv.y*wN*fq;
      for(const k of [.45,.65]){const s=m7NailSeg(px,X,Y,wN*k*1.4);if(!s)continue;const rel=s.area/(wN*wN);if(rel<.25||rel>2.4)continue;
        const sc=s.score*(1-Math.min(.5,Math.hypot(s.cx-X,s.cy-Y)/wN*.3));if(!best||sc>best.sc)best=Object.assign(s,{sc})}}
    if(best&&best.sc>.55){best.ax=m7SegAxis(best,u);map[n.key]=best}}
  M7.auto={key,map};return map}
// Lack/Design für einen per Maske gefundenen Nagel zeichnen
function m7NailFromSeg(out,s,P,design){const F=nailFinish(P);let col=P.c1,dz=null;
  if(design&&design!=='lack'){const ax=s.ax;const hw=ax.wid/2,Ln=ax.len;const c=mk(S.W,S.H),g=cx(c);g.translate(ax.c.x-ax.u.x*Ln/2,ax.c.y-ax.u.y*Ln/2);g.rotate(Math.atan2(ax.u.y,ax.u.x));
    g.save();g.beginPath();g.rect(-hw,-hw*1.4,Ln+hw*2,hw*2.8);g.clip();try{nailDesign(g,design,P,Ln,hw,Ln,77)}catch(e){g.fillStyle=col;g.fillRect(-hw,-hw*1.4,Ln+hw*2,hw*2.8)}g.restore();dz=c}
  m7PaintNail(out,s,{color:col,design:dz,keep:P.keepOld?1:.35,clean:!!P.clean,gloss:P.finish==='matt'?0:F.spec*(P.gloss??.85)})}

/* =========================================================
   Hintergrund v7: Person glaubwürdig in ein anderes Foto setzen
   ========================================================= */
function m7stats(px,W,H,sel,step){step=step||1;let n=0,Y=0,lY=0,lY2=0,r=0,g=0,b=0;
  for(let y=0;y<H;y+=step)for(let x=0;x<W;x+=step){const i=y*W+x;const w=sel(x,y,i);if(w<=0)continue;const R=s2l[px[i*4]],G=s2l[px[i*4+1]],B=s2l[px[i*4+2]];const yy=m7Y(R,G,B);n+=w;Y+=w*yy;r+=w*R;g+=w*G;b+=w*B;const l=Math.log(yy+.004);lY+=w*l;lY2+=w*l*l}
  if(n<1)return null;const m=lY/n;return {n,Y:Y/n,r:r/n,g:g/n,b:b/n,lY:m,sdl:Math.sqrt(Math.max(1e-6,lY2/n-m*m))}}
// Schärfe: mittlerer Gradientenbetrag relativ zur Helligkeit
function m7sharp(px,W,H,sel){let s=0,n=0;for(let y=1;y<H-1;y+=2)for(let x=1;x<W-1;x+=2){const i=y*W+x;if(sel&&!sel(x,y,i))continue;const L=k=>px[k*4]*.3+px[k*4+1]*.59+px[k*4+2]*.11;s+=Math.abs(L(i+1)-L(i-1))+Math.abs(L(i+W)-L(i-W));n++}return n?s/n:0}
async function m7PlaceSource(){
  await aiEnsure('pose');const m0=await matteCur();const W=S.W,H=S.H,n=W*H;const px=m7px(S.photo).data;
  // nur die Hauptperson(en): kleine oder am Bildrand abgeschnittene Nebenfiguren weglassen
  const m={a:Float32Array.from(m0.a),fg:m0.fg,w:m0.w,h:m0.h};{const lab=new Int32Array(n).fill(-1),info=[];let L=0;
    for(let i=0;i<n;i++){if(m.a[i]<.5||lab[i]>=0)continue;const st=[i];lab[i]=L;let c=0,edge=false,x0=W,x1=0;while(st.length){const k=st.pop();c++;const x=k%W,y=(k/W)|0;if(x<x0)x0=x;if(x>x1)x1=x;if(x===0||x===W-1)edge=true;
      for(const j of [x>0?k-1:-1,x<W-1?k+1:-1,y>0?k-W:-1,y<H-1?k+W:-1])if(j>=0&&lab[j]<0&&m.a[j]>=.5){lab[j]=L;st.push(j)}}info.push({c,edge});L++}
    const big=Math.max(...info.map(o=>o.c));const keep=info.map(o=>o.c>big*.25&&!(o.edge&&o.c<big*.6));
    // weiche Ränder gehören zur nächstgelegenen Fläche: Abstand über Box-Filter der behaltenen Maske
    const km=new Float32Array(n);for(let i=0;i<n;i++)km[i]=lab[i]>=0&&keep[lab[i]]?1:0;const near=m7box(km,W,H,Math.max(3,Math.round(Math.max(W,H)/150)));
    for(let i=0;i<n;i++){if(lab[i]>=0){if(!keep[lab[i]])m.a[i]=0}else if(near[i]<=0)m.a[i]=0}}
  let x0=W,y0=H,x1=-1,y1=-1;for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(m.a[y*W+x]>.06){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}
  if(x1<0)throw new Error('Keine Person gefunden');
  // Licht der alten Umgebung (Ring um die Person) und Licht auf der Person
  const env=m7stats(px,W,H,(x,y,i)=>m.a[i]<.02?1:0,2),per=m7stats(px,W,H,(x,y,i)=>m.a[i]>.95?1:0,2);
  const sharp=m7sharp(px,W,H,(x,y,i)=>m.a[i]>.98);
  const ps=AI.res.pose&&AI.res.pose.pts;const feet=ps?[27,28,29,30,31,32].map(k=>ps[k]).filter(p=>p&&p.v>.45&&p.y<H-3):[];
  return {m,W,H,px,bb:{x0,y0,x1,y1},env,per,sharp,cutBottom:y1>=H-3,feet,orig:copyCanvas(S.photo)}}
// opt: {scale (Faktor zur Startgröße), x,y (0..1 Fußpunkt), harm 0..1, blur 0..1, shadow 0..1, wrap 0..1, grain 0..1}
function m7PlaceRender(src,bg,opt){
  const BW=bg.width,BH=bg.height,W=src.W,H=src.H;const {x0,y0,x1,y1}=src.bb;const pw=x1-x0+1,ph=y1-y0+1;
  // Startgröße: gleicher Bildausschnitt wie im Originalfoto (Person füllt denselben Anteil der Bildhöhe)
  let s0=BH/H;if(pw*s0>BW*.98)s0=BW*.98/pw;const s=s0*(opt.scale||1);
  const fx=opt.x!=null?opt.x*BW:BW*((x0+x1)/2/W);const fy=opt.y!=null?opt.y*BH:(src.cutBottom?BH:BH*(y1/H));
  const dx=fx-((x0+x1)/2-x0)*s,dy=fy-ph*s;// linke obere Ecke der Person im Ziel
  const bpx=m7px(bg).data;
  // Hintergrund-Umgebung an der Zielstelle
  const rx0=dx-pw*s*.5,rx1=dx+pw*s*1.5,ry0=dy,ry1=dy+ph*s;
  const envB=m7stats(bpx,BW,BH,(x,y)=>x>=rx0&&x<=rx1&&y>=ry0&&y<=ry1?1:0,2)||m7stats(bpx,BW,BH,()=>1,4);
  const allB=m7stats(bpx,BW,BH,()=>1,4);
  // Schärfentiefe: Hintergrund etwas weicher, wenn die Person unschärfer ist als die Szene
  const out=mk(BW,BH),og=out.getContext('2d',{willReadFrequently:true});
  const shB=m7sharp(bpx,BW,BH),shP=src.sharp*Math.min(1,s);let blurR=(opt.blur==null?.5:opt.blur)*Math.max(0,Math.log((shB+1)/(shP+1)))*BW/260;
  blurR=Math.min(BW/80,Math.max(0,blurR));if(opt.blurPx!=null)blurR=opt.blurPx;
  if(blurR>.6){og.filter='blur('+blurR.toFixed(1)+'px)';og.drawImage(bg,-blurR*2,-blurR*2,BW+blurR*4,BH+blurR*4);og.filter='none'}else og.drawImage(bg,0,0);
  const base=m7px(out).data;
  // Person skaliert in Zielgröße (Vordergrund ohne alte Hintergrundfarbe aus dem Matting)
  const tw=Math.max(1,Math.round(pw*s)),th=Math.max(1,Math.round(ph*s));
  const pc=mk(pw,ph),pg=pc.getContext('2d',{willReadFrequently:true});const pid=pg.createImageData(pw,ph);
  for(let y=0;y<ph;y++)for(let x=0;x<pw;x++){const i=(y+y0)*W+x+x0,o=(y*pw+x)*4;pid.data[o]=src.m.fg[i*4];pid.data[o+1]=src.m.fg[i*4+1];pid.data[o+2]=src.m.fg[i*4+2];pid.data[o+3]=src.m.a[i]*255}
  pg.putImageData(pid,0,0);const tc=mk(tw,th),tg=tc.getContext('2d',{willReadFrequently:true});tg.imageSmoothingQuality='high';tg.drawImage(pc,0,0,tw,th);
  const T=tg.getImageData(0,0,tw,th),td=T.data;
  // Licht & Farbe angleichen (im linearen Licht)
  const k=opt.harm==null?.75:opt.harm;const pe=src.per,se=src.env;
  // a) Belichtung: Person relativ zur Umgebung so hell wie vorher
  const expo=Math.pow((envB.Y+.01)/(se.Y+.01),.55*k);
  // b) Lichtfarbe: Farbstich der neuen Szene (Grauwelt beider Fotos, gemischt mit lokaler Umgebung)
  const cast=(st)=>{const m=(st.r+st.g+st.b)/3+1e-4;return [st.r/m,st.g/m,st.b/m]};
  const srcAll=m7stats(src.px,W,H,()=>1,4);const cB=cast({r:allB.r*.5+envB.r*.5,g:allB.g*.5+envB.g*.5,b:allB.b*.5+envB.b*.5}),cS=cast(srcAll);
  const wb=[0,1,2].map(c=>Math.pow(cB[c]/cS[c],.4*k));
  // c) Kontrast: weiche Szene -> Person weicher, harte Szene -> etwas härter
  const con=Math.max(.7,Math.min(1.15,Math.pow((envB.sdl+.05)/(se.sdl+.05),.35*k)));const pm=pe?pe.lY:0;
  // d) Lichtrichtung: welche Seite der Szene ist heller
  const L=m7stats(bpx,BW,BH,(x,y)=>x>=rx0&&x<dx+tw*.3&&y>=ry0&&y<=ry1?1:0,3),R=m7stats(bpx,BW,BH,(x,y)=>x>dx+tw*.7&&x<=rx1&&y>=ry0&&y<=ry1?1:0,3);
  let lx=L&&R?Math.log((R.Y+.02)/(L.Y+.02)):0;lx=Math.max(-.6,Math.min(.6,lx))*k;
  const satOf=(px,W,H,sel)=>{let s=0,n=0;for(let y=0;y<H;y+=3)for(let x=0;x<W;x+=3){const i=y*W+x;if(!sel(x,y,i))continue;const a=px[i*4],b=px[i*4+1],c=px[i*4+2];const mx=Math.max(a,b,c);if(mx<20)continue;s+=(mx-Math.min(a,b,c))/mx;n++}return n?s/n:.2};
  const satB=satOf(bpx,BW,BH,(x,y)=>x>=rx0&&x<=rx1&&y>=ry0&&y<=ry1),satS=satOf(src.px,W,H,(x,y,i)=>src.m.a[i]<.02);
  const satK=Math.max(.72,Math.min(1.08,Math.pow((satB+.05)/(satS+.05),.45*k)));
  for(let y=0;y<th;y++)for(let x=0;x<tw;x++){const o=(y*tw+x)*4;if(td[o+3]===0)continue;
    {const Y0=m7Y(s2l[td[o]],s2l[td[o+1]],s2l[td[o+2]]);if(satK!==1){for(let c=0;c<3;c++){const v=s2l[td[o+c]];td[o+c]=l2s8(Y0+(v-Y0)*satK)}}}
    let r=s2l[td[o]],g=s2l[td[o+1]],b=s2l[td[o+2]];const Y=m7Y(r,g,b)+1e-5;
    const lyn=Math.exp(pm+(Math.log(Y+.004)-pm)*con)-.004;let f=Math.max(0,lyn)/Y*expo*(1+lx*((x/tw)-.5)*.5);
    r*=f*wb[0];g*=f*wb[1];b*=f*wb[2];td[o]=l2s8(m7softClip(r));td[o+1]=l2s8(m7softClip(g));td[o+2]=l2s8(m7softClip(b))}
  // e) Lichtsaum: Licht der Szene umfließt die Kanten
  const wrap=opt.wrap==null?.6:opt.wrap;
  if(wrap>0){const al=new Float32Array(tw*th);for(let i=0;i<tw*th;i++)al[i]=td[i*4+3]/255;const rr=Math.max(2,Math.round(Math.max(tw,th)*.012));const ab=m7box(m7box(al,tw,th,rr),tw,th,rr);
    for(let y=0;y<th;y++)for(let x=0;x<tw;x++){const i=y*tw+x,a=al[i];if(a<=0)continue;const X=Math.round(dx+x),Y=Math.round(dy+y);if(X<0||Y<0||X>=BW||Y>=BH)continue;const w=Math.min(1,Math.max(0,(1-ab[i])*2))*wrap*.55;if(w<=.002)continue;const j=(Y*BW+X)*4;
      for(let c=0;c<3;c++){const p=s2l[td[i*4+c]],q=s2l[base[j+c]];td[i*4+c]=l2s8(p+(Math.max(p,q)-p)*w*.8+(q-p)*w*.2)}}}
  // f) Körnung/Rauschen angleichen
  const grain=opt.grain==null?1:opt.grain;const nB=noiseSigma(base,BW,BH),nP=noiseSigma(td,tw,th);const add=Math.sqrt(Math.max(0,nB*nB-nP*nP))*255*grain;
  if(add>.4){const Rn=seeded(11);for(let i=0;i<tw*th;i++){if(!td[i*4+3])continue;const z=gauss(Rn)*add;td[i*4]+=z;td[i*4+1]+=z;td[i*4+2]+=z}}
  tg.putImageData(T,0,0);
  // g) Bodenschatten: Kontaktschatten + weicher Schatten unter den Füßen
  const sh=opt.shadow==null?.8:opt.shadow;
  if(sh>0&&!src.cutBottom&&src.feet.length){let fx0=1e9,fx1=-1e9,fyy=0;for(const p of src.feet){const X=dx+(p.x-x0)*s,Y=dy+(p.y-y0)*s;fx0=Math.min(fx0,X);fx1=Math.max(fx1,X);fyy=Math.max(fyy,Y)}
    const span=Math.max(fx1-fx0,tw*.3),cxm=(fx0+fx1)/2;const amb=Math.min(.7,.45+envB.Y);
    og.save();og.translate(cxm,fyy+th*.004);og.scale(1,.13);let gr=og.createRadialGradient(0,0,0,0,0,span*.95);gr.addColorStop(0,`rgba(0,0,0,${.42*sh*amb})`);gr.addColorStop(.55,`rgba(0,0,0,${.18*sh*amb})`);gr.addColorStop(1,'rgba(0,0,0,0)');og.fillStyle=gr;og.beginPath();og.arc(0,0,span*.95,0,7);og.fill();og.restore();
    og.save();og.globalCompositeOperation='multiply';for(const p of src.feet){const X=dx+(p.x-x0)*s,Y=dy+(p.y-y0)*s;const r=tw*.06;const g2=og.createRadialGradient(X,Y,0,X,Y,r);g2.addColorStop(0,`rgba(40,35,30,${.55*sh})`);g2.addColorStop(1,'rgba(255,255,255,0)');og.fillStyle=g2;og.fillRect(X-r,Y-r,r*2,r*2)}og.restore()}
  og.drawImage(tc,dx,dy);
  return {canvas:out,rect:{x:dx,y:dy,w:tw,h:th},blurR,expo,wb,con,lx,satK}}

/* =========================================================
   Einbau in die App (v7)
   ========================================================= */
// --- KI-Vorbereitung für Kleidung ---
{const _ae7=aiEnsure;aiEnsure=async function(kind){if(kind==='m7'){await _ae7('pose').catch(()=>{});await _ae7('seg');await m7Garments();AI.res.m7=true;return true}return _ae7(kind)}}

// --- Kleidung umfärben ---
const M7P0=()=>({part:'top',mode:'color',c1:'#c8102e',c2:'#f4efe6',pattern:'streifen',scale:1,amt:1,lift:0,keep:1});
S.m7=M7P0();
function m7PartMask(p){const g=M7.gar;if(!g)return null;if(g.onePiece||!g.split||p.part==='all')return g.all;return p.part==='bot'?g.bot:g.top}
function m7RenderMode(){const p=S.m7,mask=m7PartMask(p);if(!mask)return S.photo;let pat=null;
  if(p.mode==='pattern'){const k=[p.pattern,p.c1,p.c2,p.scale,p.part,S.ver].join('|');if(!M7.pat||M7.pat.k!==k)M7.pat={k,c:m7PatternCanvas(p.pattern,p.c1,p.c2,p.scale,mask)};pat=M7.pat.c}
  let lift=p.lift||0;const c=m7Recolor(mask,{color:p.c1,pattern:pat,keep:p.keep,amt:p.amt,lift});return c}
LIVE_R.mode7=()=>m7RenderMode();LIVE_RESET.mode7=()=>{const p=S.m7;S.m7=Object.assign(M7P0(),{part:p.part,c1:p.c1,c2:p.c2,pattern:p.pattern,mode:p.mode})};
function buildMode7(e){const p=S.m7,g=M7.gar;S.m7.amt=S.m7.amt||1;if(!S.live.changed)liveChanged();
  if(g&&g.split&&!g.onePiece)e.append(seg('Teil',[['top','Oberteil'],['bot','Unterteil'],['all','Alles']],p.part,v=>{p.part=v;liveChanged()}));
  else e.append(note('Ein durchgehendes Kleidungsstück erkannt (z. B. Kleid oder Overall).'));
  e.append(seg('Art',[['color','Farbe'],['pattern','Muster']],p.mode,v=>{p.mode=v;liveChanged();refreshPanel()}));
  if(p.mode==='pattern')e.append(patternCards(p.pattern,c=>{p.pattern=c;liveChanged()},p.c1,p.c2));
  e.append(swatches(p.mode==='pattern'?'Farbe 1':'Farbe',FABRIC,p.c1,c=>{p.c1=c;liveChanged();redrawPatThumbs(p.c1,p.c2)}));
  if(p.mode==='pattern')e.append(swatches('Farbe 2',FABRIC,p.c2,c=>{p.c2=c;liveChanged();redrawPatThumbs(p.c1,p.c2)}),slider('Mustergröße',p.scale,.3,4,.05,v=>{p.scale=v;liveChanged()}));
  e.append(slider('Stärke',p.amt,0,1,.01,v=>{p.amt=v;liveChanged()}),slider('Altes Muster behalten',p.keep,0,1,.01,v=>{p.keep=v;liveChanged()}),
    note('Falten, Licht und Schatten kommen aus deinem Foto, deshalb sieht der Stoff echt aus. Ein neuer <b>Schnitt</b> (z. B. aus Hose wird Rock) geht lokal nicht, dafür gibt es den Weg „Mit Gemini“. Stellen, die fehlen, malst du mit dem Stoff-Pinsel nach.'))}

// --- Nägel: antippen statt raten ---
S.n7={list:[],c1:'#c8102e',gloss:.85,finish:'gloss',design:'lack',clean:true};
function m7NailR(X,Y){let best=null,bd=1e18;try{for(const n of nailList()){const d=Math.hypot(n.tip.x-X,n.tip.y-Y);if(d<bd){bd=d;best=n}}}catch(e){}
  const wN=best?(best.wN||best.w):0;M7.lastWN=wN&&bd<wN*4?wN:0;M7.lastU=M7.lastWN?best.u:null;return M7.lastWN?wN*2:Math.max(S.W,S.H)/20}
function m7RenderNails(){const out=copyCanvas(S.photo);const p=S.n7;
  for(const it of p.list){const s=it.seg;if(!s.ax)s.ax=m7SegAxis(s);const P=Object.assign({},S.nailP,{c1:it.c1,finish:it.finish,gloss:it.gloss,clean:it.clean});
    try{m7NailFromSeg(out,s,P,it.design||'lack')}catch(e){m7PaintNail(out,s,{color:it.c1,gloss:it.gloss,clean:it.clean})}}
  return out}
LIVE_R.nail7=()=>m7RenderNails();LIVE_RESET.nail7=()=>{S.n7.list=[]};
// zwei Suchgrößen: Nagelkunst (Linien) zerteilt kleine Suchen in Teilstücke, die größere Suche findet dann den ganzen Nagel
// Unterschied Nagel zu Umgebung: Haut, die fälschlich als Nagel gefunden wird, hat kaum Kontrast zur Umgebung
function m7NailContrast(px,s){let a=[0,0,0],na=0,b=[0,0,0],nb=0;for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++){const v=s.a[y*s.w+x];const X=x+s.x0,Y=y+s.y0;if(X<0||Y<0||X>=S.W||Y>=S.H)continue;const j=(Y*S.W+X)*4;
    if(v>.8){a[0]+=px[j];a[1]+=px[j+1];a[2]+=px[j+2];na++}else if(v<.03){b[0]+=px[j];b[1]+=px[j+1];b[2]+=px[j+2];nb++}}
  if(!na||!nb)return 99;return Math.hypot(a[0]/na-b[0]/nb,a[1]/na-b[1]/nb,a[2]/na-b[2]/nb)}
// Nagelform glätten: echte Nägel sind abgerundete Ovale. Aus der gefundenen Fläche Achse, Länge und Breite nehmen,
// eine weiche Nagelform (Superellipse) zeichnen und eine weiße/helle freie Spitze (French) in Fingerrichtung mit abdecken.
function m7NailShape(px,s,u){const ax=m7SegAxis(s,u||undefined);let len=ax.len,wid=ax.wid;let c={x:ax.c.x,y:ax.c.y};const U=ax.u,Nv={x:-U.y,y:U.x};
  const Lp=(x,y)=>{x=Math.round(x);y=Math.round(y);if(x<0||y<0||x>=S.W||y>=S.H)return null;const j=(y*S.W+x)*4;return [px[j]*.3+px[j+1]*.59+px[j+2]*.11,Math.max(px[j],px[j+1],px[j+2])-Math.min(px[j],px[j+1],px[j+2])]};
  // freie Spitze: nur wenn die Fingerrichtung bekannt ist
  if(u){let ext=0;const step=Math.max(1,len/30);for(let t=0;t<len*.9;t+=step){const e={x:c.x+U.x*(len/2+t),y:c.y+U.y*(len/2+t)};let mL=0,mC=0,k=0;
      for(const q of [-.3,0,.3]){const v=Lp(e.x+Nv.x*wid*q,e.y+Nv.y*wid*q);if(!v){k=-1;break}mL+=v[0];mC+=v[1];k++}if(k<=0)break;mL/=k;mC/=k;
      const sA=Lp(e.x+Nv.x*wid*.8,e.y+Nv.y*wid*.8),sB=Lp(e.x-Nv.x*wid*.8,e.y-Nv.y*wid*.8);const side=Math.max(sA?sA[0]:0,sB?sB[0]:0);
if(mL>185&&mC<45&&mL>side+6)ext=t+step;else break}
    if(ext>len*.08){len+=ext;c={x:c.x+U.x*ext/2,y:c.y+U.y*ext/2}}}
  const pad=Math.ceil(Math.max(len,wid)*.7)+3;const x0=Math.max(0,Math.floor(c.x-pad)),y0=Math.max(0,Math.floor(c.y-pad)),x1=Math.min(S.W,Math.ceil(c.x+pad)),y1=Math.min(S.H,Math.ceil(c.y+pad));const w=x1-x0,h=y1-y0;
  const a=new Float32Array(w*h);const hl=len/2,hw=wid/2,ex=2.6,aa=1.2;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const dx=x+x0+.5-c.x,dy=y+y0+.5-c.y;const l=(dx*U.x+dy*U.y)/hl,q=(-dx*U.y+dy*U.x)/hw;
    const r=Math.pow(Math.pow(Math.abs(l),ex)+Math.pow(Math.abs(q),ex),1/ex);// 1 = Rand
    const dpx=(1-r)*Math.min(hl,hw);a[y*w+x]=Math.max(0,Math.min(1,.5+dpx/aa))}
  // bis zur echten Nagelkante: Form etwas größer zeichnen und den Rand nur dort behalten, wo die Farbe noch Nagel ist (nicht Haut)
  {let ni=[0,0,0],nn=0,no=[0,0,0],nc=0;const pxAt=(X,Y)=>{const j=(Y*S.W+X)*4;return [px[j],px[j+1],px[j+2]]};
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){const v=a[y*w+x];const X=x+x0,Y=y+y0;const p=pxAt(X,Y);if(v>.9){ni[0]+=p[0];ni[1]+=p[1];ni[2]+=p[2];nn++}}
    const grow=Math.max(2,Math.min(hl,hw)*.22);const a2=new Float32Array(w*h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){const dx=x+x0+.5-c.x,dy=y+y0+.5-c.y;const l=(dx*U.x+dy*U.y)/(hl+grow),q=(-dx*U.y+dy*U.x)/(hw+grow);const r=Math.pow(Math.pow(Math.abs(l),ex)+Math.pow(Math.abs(q),ex),1/ex);a2[y*w+x]=Math.max(0,Math.min(1,.5+(1-r)*Math.min(hl,hw)/aa))}
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;if(a2[i]>.02&&a2[i]<.02+1e-9)continue;const dx=x+x0+.5-c.x,dy=y+y0+.5-c.y;const l=(dx*U.x+dy*U.y)/(hl+grow*2.2),q=(-dx*U.y+dy*U.x)/(hw+grow*2.2);const r=Math.pow(Math.pow(Math.abs(l),ex)+Math.pow(Math.abs(q),ex),1/ex);
      if(a2[i]<.01&&r<1.15){const p=pxAt(x+x0,y+y0);no[0]+=p[0];no[1]+=p[1];no[2]+=p[2];nc++}}
    if(nn&&nc){ni=ni.map(v=>v/nn);no=no.map(v=>v/nc);const dd=Math.hypot(ni[0]-no[0],ni[1]-no[1],ni[2]-no[2]);
      if(dd>25){const T=new Float32Array(w*h);for(let i=0;i<w*h;i++){if(a2[i]<=a[i])continue;const p=pxAt(i%w+x0,((i/w)|0)+y0);const di=Math.hypot(p[0]-ni[0],p[1]-ni[1],p[2]-ni[2]),dO=Math.hypot(p[0]-no[0],p[1]-no[1],p[2]-no[2]);let t=(dO/(di+dO+1e-3)-.35)/.3;T[i]=t<0?0:t>1?1:t}
        const Ts=m7box(T,w,h,1);for(let i=0;i<w*h;i++)if(a2[i]>a[i])a[i]=Math.max(a[i],Math.min(a2[i],Ts[i]*1.15))}}}
  // Form nur übernehmen, wenn sie zur gefundenen Fläche passt
  let inter=0,uni=0;for(let y=0;y<h;y++)for(let x=0;x<w;x++){const X=x+x0-s.x0,Y=y+y0-s.y0;const sv=X>=0&&Y>=0&&X<s.w&&Y<s.h?s.a[Y*s.w+X]:0;const fv=a[y*w+x];inter+=Math.min(sv>.5?1:0,fv>.5?1:0);uni+=Math.max(sv>.5?1:0,fv>.5?1:0)}
  let area=0;for(let i=0;i<w*h;i++)area+=a[i];
  const iou=uni?inter/uni:0;if(iou<.6)return s;
  return Object.assign({},s,{a,x0,y0,w,h,area,ax:null,shaped:true})}
// zweite Suche "alles, was nicht Haut/Umgebung ist": hält gemusterte Nägel (helle Linien auf dunklem Lack) zusammen
function m7km(cols,k){if(cols.length<k)return cols.slice();let C=[];for(let i=0;i<k;i++)C.push(cols[Math.floor((i+.5)*cols.length/k)].slice());
  for(let it=0;it<8;it++){const S0=C.map(()=>[0,0,0,0]);for(const c of cols){let b=0,bd=1e18;C.forEach((q,j)=>{const d=(c[0]-q[0])**2+(c[1]-q[1])**2+(c[2]-q[2])**2;if(d<bd){bd=d;b=j}});S0[b][0]+=c[0];S0[b][1]+=c[1];S0[b][2]+=c[2];S0[b][3]++}
    C=C.map((q,j)=>S0[j][3]?[S0[j][0]/S0[j][3],S0[j][1]/S0[j][3],S0[j][2]/S0[j][3]]:q)}return C}
function m7NailSeg2(px0,X,Y,R,own){const W=S.W,H=S.H;const x0=Math.max(0,Math.floor(X-R*1.8)),y0=Math.max(0,Math.floor(Y-R*1.8)),x1=Math.min(W,Math.ceil(X+R*1.8)),y1=Math.min(H,Math.ceil(Y+R*1.8));const w=x1-x0,h=y1-y0,n=w*h;if(w<6||h<6)return null;
  const P=i=>{const j=(((i/w)|0)+y0)*W*4+((i%w)+x0)*4;return [px0[j],px0[j+1],px0[j+2]]};const D=i=>Math.hypot(i%w+x0-X,((i/w)|0)+y0-Y);
  const ring=[],core=[];for(let i=0;i<n;i+=1){const d=D(i);if(d>R*1.35&&d<R*1.75&&(i%2===0)&&(!own||own(i%w+x0,((i/w)|0)+y0)))ring.push(P(i));else if(d<R*.3)core.push(P(i))}if(ring.length<20||core.length<4)return null;
  const sub=(L,m)=>{if(L.length<=m)return L;const o=[],st=L.length/m;for(let k=0;k<m;k++)o.push(L[Math.floor(k*st)]);return o};const Co=M7.nnSeg===false?m7km(ring,4):sub(ring,500),Ci=M7.nnSeg===false?m7km(core,3):sub(core,150);const md=(c,L)=>{let b=1e18;for(const q of L){const d=(c[0]-q[0])**2+(c[1]-q[1])**2+(c[2]-q[2])**2;if(d<b)b=d}return Math.sqrt(b)};
  let pr=new Float32Array(n);for(let i=0;i<n;i++){if(D(i)>R*1.5)continue;const c=P(i);const a=md(c,Ci),b=md(c,Co);pr[i]=b/(a+b+1e-3)}
  pr=m7box(pr,w,h,1);const reg=new Uint8Array(n);const s0=Math.round(Y-y0)*w+Math.round(X-x0);if(pr[s0]<.5)return null;const st=[s0];reg[s0]=1;
  while(st.length){const i=st.pop();const x=i%w,y=(i/w)|0;for(const j of [x>0?i-1:-1,x<w-1?i+1:-1,y>0?i-w:-1,y<h-1?i+w:-1])if(j>=0&&!reg[j]&&pr[j]>.5&&D(j)<R*1.45&&(!own||own(j%w+x0,((j/w)|0)+y0))){reg[j]=1;st.push(j)}}
  const a=Float32Array.from(reg);m7fillHoles(a,w,h,i=>{const x=i%w,y=(i/w)|0;return x===0||y===0||x===w-1||y===h-1});
  let area=0,touch=0;for(let i=0;i<n;i++){area+=a[i];if(a[i]>.5&&D(i)>R*1.4)touch++}
  return {a,x0,y0,w,h,area,touches:touch,R,score:touch>R*.6?0:1}}
// Region auf eine nagelgroße Ellipse entlang der Fingerachse begrenzen und dünne Ausläufer abschneiden
function m7NailClip(s,X,Y,wN,u){const {a,x0,y0,w,h}=s;if(!u)u={x:0,y:-1};const ux=u.x,uy=u.y;const A=wN*.85,B=wN*.62;
  let cx=X,cy=Y;for(let it=0;it<3;it++){let sx=0,sy=0,k=0;for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;if(a[i]<.5)continue;const dx=x+x0-cx,dy=y+y0-cy;const p=dx*ux+dy*uy,q=-dx*uy+dy*ux;if((p/A)**2+(q/B)**2>1.2)continue;sx+=x+x0;sy+=y+y0;k++}if(!k)break;cx=sx/k;cy=sy/k}
  const o=new Float32Array(w*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;if(a[i]<.5)continue;const dx=x+x0-cx,dy=y+y0-cy;const p=dx*ux+dy*uy,q=-dx*uy+dy*ux;if((p/A)**2+(q/B)**2<=1)o[i]=1}
  // Öffnen (Erosion+Dilatation) mit Radius ~ Nagelbreite/6
  const r=Math.max(1,Math.round(wN/6));const er=new Float32Array(w*h),dl=new Float32Array(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){let m=1;for(let dy=-r;dy<=r&&m;dy++)for(let dx=-r;dx<=r;dx++){if(dx*dx+dy*dy>r*r)continue;const xx=x+dx,yy=y+dy;if(xx<0||yy<0||xx>=w||yy>=h||o[yy*w+xx]<.5){m=0;break}}er[y*w+x]=m}
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){if(!er[y*w+x])continue;for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){if(dx*dx+dy*dy>r*r)continue;const xx=x+dx,yy=y+dy;if(xx>=0&&yy>=0&&xx<w&&yy<h)dl[yy*w+xx]=1}}
  // größte zusammenhängende Fläche mit dem Tipp-Punkt behalten
  const lab=new Int32Array(w*h).fill(-1);let best=-1,bc=0,id=0;const sz=[];for(let i=0;i<w*h;i++){if(!dl[i]||lab[i]>=0)continue;let c=0;const st=[i];lab[i]=id;while(st.length){const j=st.pop();c++;const x=j%w,y=(j/w)|0;for(const k of [x>0?j-1:-1,x<w-1?j+1:-1,y>0?j-w:-1,y<h-1?j+w:-1])if(k>=0&&dl[k]&&lab[k]<0){lab[k]=id;st.push(k)}}sz.push(c);if(c>bc){bc=c;best=id}id++}
  let area=0;for(let i=0;i<w*h;i++){dl[i]=lab[i]===best?1:0;area+=dl[i]}
  return Object.assign({},s,{a:dl,area})}
// Nagel per iterativer Farbtrennung (Nagel- gegen Umgebungsfarben, nächster Nachbar), danach Öffnen und Löcher füllen
function m7NailSeg3(px0,X,Y,R,own){const W=S.W,H=S.H;X=Math.round(X);Y=Math.round(Y);const x0=Math.max(0,X-2*R|0),y0=Math.max(0,Y-2*R|0),x1=Math.min(W,X+2*R|0),y1=Math.min(H,Y+2*R|0);const w=x1-x0,h=y1-y0,n=w*h;if(w<8||h<8)return null;
  const F=new Float32Array(n*3),D=new Float32Array(n),OW=new Uint8Array(n);for(let i=0;i<n;i++){const x=i%w+x0,y=((i/w)|0)+y0,j=(y*W+x)*4;F[i*3]=px0[j];F[i*3+1]=px0[j+1];F[i*3+2]=px0[j+2];D[i]=Math.hypot(x-X,y-Y);OW[i]=!own||own(x,y)?1:0}
  let fg=new Uint8Array(n),bg=new Uint8Array(n);for(let i=0;i<n;i++){fg[i]=D[i]<R*.3?1:0;bg[i]=D[i]>R*1.5&&OW[i]?1:0}
  const samp=(M,m)=>{const L=[];for(let i=0;i<n;i++)if(M[i])L.push(i);if(L.length<=m)return L;const o=[],st=L.length/m;for(let k=0;k<m;k++)o.push(L[Math.floor(k*st)]);return o};
  const nn=(i,L)=>{let b=1e18;const r=F[i*3],g=F[i*3+1],bb=F[i*3+2];for(const k of L){const d=(r-F[k*3])**2+(g-F[k*3+1])**2+(bb-F[k*3+2])**2;if(d<b)b=d}return Math.sqrt(b)};
  const s0=(Y-y0)*w+(X-x0);let m=null;const morph=(A,r,ero)=>{const o=new Uint8Array(n);for(let y=0;y<h;y++)for(let x=0;x<w;x++){let v=ero?1:0;out:for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){if(dx*dx+dy*dy>r*r)continue;const xx=x+dx,yy=y+dy;const a=(xx<0||yy<0||xx>=w||yy>=h)?0:A[yy*w+xx];if(ero&&!a){v=0;break out}if(!ero&&a){v=1;break out}}o[y*w+x]=v}return o};
  const comp=(A,seed)=>{const o=new Uint8Array(n);if(!A[seed])return o;const st=[seed];o[seed]=1;while(st.length){const i=st.pop();const x=i%w,y=(i/w)|0;for(const j of [x>0?i-1:-1,x<w-1?i+1:-1,y>0?i-w:-1,y<h-1?i+w:-1])if(j>=0&&A[j]&&!o[j]){o[j]=1;st.push(j)}}return o};
  const fill=A=>{const f=Float32Array.from(A);m7fillHoles(f,w,h,i=>{const x=i%w,y=(i/w)|0;return x===0||y===0||x===w-1||y===h-1});const o=new Uint8Array(n);for(let i=0;i<n;i++)o[i]=f[i]>.5?1:0;return o};
  for(let it=0;it<4;it++){const fs=samp(fg,200),bs=samp(bg,500);if(fs.length<4||bs.length<20)return null;
    let pr=new Float32Array(n);for(let i=0;i<n;i++){const a=nn(i,fs),b=nn(i,bs);pr[i]=b/(a+b+1e-3)}pr=m7box(pr,w,h,1);
    const t=new Uint8Array(n);for(let i=0;i<n;i++)t[i]=pr[i]>.5&&OW[i]?1:0;m=fill(comp(t,s0));if(!m[s0])return null;
    fg=morph(m,2,true);const dl=morph(m,4,false);for(let i=0;i<n;i++)bg[i]=!dl[i]&&OW[i]?1:0}
  const r=Math.max(2,Math.round(R/6.5));let o=morph(morph(m,r,true),r,false);if(o[s0])m=comp(o,s0);
  const md1=M7.nailGrow===0?m:morph(m,1,false);let a=new Float32Array(n);for(let i=0;i<n;i++)a[i]=md1[i];a=m7box(a,w,h,1);let area=0,touch=0;for(let i=0;i<n;i++){area+=m[i];if(m[i]&&D[i]>R*1.9)touch++}
  return {a,x0,y0,w,h,area,touches:touch,R,score:touch>R*.5?0:1}}
function m7NailPick(px,X,Y){const R=m7NailR(X,Y);const wN=M7.lastWN||R/2;const ok=s=>s&&s.area<2*wN*wN&&s.area>.2*wN*wN&&m7NailContrast(px,s)>8;
  let a=m7NailBest(px,X,Y,R);if(!ok(a)){a=m7NailBest(px,X,Y,R*.7);if(!ok(a))a=null}
  // gemusterte Nägel: zweite Suche, wenn sie mehr vom Nagel erfasst und plausibel bleibt
  let own=null;try{const L=nailList();if(L.length>1){const sd=(n,x,y)=>{const ax=n.tip.x-n.u.x*n.Ln*1.6,ay=n.tip.y-n.u.y*n.Ln*1.6,bx=n.tip.x+n.u.x*n.Ln*.3,by=n.tip.y+n.u.y*n.Ln*.3;const vx=bx-ax,vy=by-ay;let t=((x-ax)*vx+(y-ay)*vy)/(vx*vx+vy*vy);t=t<0?0:t>1?1:t;return Math.hypot(x-ax-t*vx,y-ay-t*vy)};
    let me=null,bd=1e18;for(const n of L){const d=sd(n,X,Y);if(d<bd){bd=d;me=n}}if(me)own=(x,y)=>{const dm=sd(me,x,y);for(const n of L)if(n!==me&&sd(n,x,y)<dm*.9)return false;return true}}}catch(e){}
  if(M7.seg3!==false){let c=null;try{let Rs=wN;try{const ws=nailList().map(n=>n.wN||n.w).filter(v=>v>0).sort((a,b)=>a-b);if(ws.length>2){const md=ws[ws.length>>1];Rs=Math.min(wN,md*1.15)}}catch(e){}Rs*=(M7.rsK||.75);c=m7NailSeg3(px,X,Y,Math.round(Rs),own);if(c&&c.score&&c.area>1.6*Rs*Rs){const c2=m7NailSeg3(px,X,Y,Math.round(Rs*.75),own);if(c2&&c2.score&&c2.area>.4*Rs*Rs)c=c2}}catch(e){console.warn(e)}M7.dbg=c&&{area:c.area,wN,score:c.score};
    if(c&&c.score&&c.area<2.2*wN*wN&&c.area>.3*wN*wN)return c}
  if(!a)return null;try{return m7NailShape(px,a,M7.lastU)}catch(e){return a}}
function m7NailTap(pt){if(!S.live||S.live.kind!=='nail7')return;const p=S.n7;const X=pt.x,Y=pt.y;
  // schon lackiert? -> nochmal tippen entfernt
  for(let i=p.list.length-1;i>=0;i--){const s=p.list[i].seg;const x=Math.round(X-s.x0),y=Math.round(Y-s.y0);if(x>=0&&y>=0&&x<s.w&&y<s.h&&s.a[y*s.w+x]>.5){p.list.splice(i,1);liveChanged();refreshPanel();return}}
  const px=m7px(S.photo).data;const s=m7NailPick(px,X,Y);
  if(!s||s.score<.25){toast('Hier ist kein Nagel klar zu erkennen. Etwas genauer tippen oder mit dem Lack-Pinsel malen.');return}
  // helle Natur- oder French-Nägel: Form und weiße Spitze sind lokal nicht sicher zu trennen -> lieber nichts Falsches malen
  {let L=0,C=0,k=0;for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++){if(s.a[y*s.w+x]<.8)continue;const X=x+s.x0,Y=y+s.y0;if(X>=S.W||Y>=S.H)continue;const j=(Y*S.W+X)*4;L+=px[j]*.3+px[j+1]*.59+px[j+2]*.11;C+=Math.max(px[j],px[j+1],px[j+2])-Math.min(px[j],px[j+1],px[j+2]);k++}
    if(k&&L/k>165&&C/k<70){toast('Heller Natur- oder French-Nagel: das kann die App nicht sauber umlackieren. Nimm dafür „An Gemini teilen“ → „Nägel lackieren“.');return}}
  p.list.push({seg:s,c1:p.c1,gloss:p.gloss,finish:p.finish,design:p.design,clean:p.clean});liveChanged();refreshPanel()}
function buildNails7(e){const p=S.n7;
  e.append(note('<b>Tippe jeden Nagel einzeln an.</b> Die App sucht dort die echte Nagelform und lackiert nur den Nagel, mit dem Licht aus deinem Foto. Nochmal tippen entfernt den Lack. Sehr helle Natur- oder French-Nägel kann die App nicht sicher umlackieren, dafür gibt es den Weg über „An Gemini teilen“ → „Nägel lackieren“.'),
    swatches('Farbe',NAILS,p.c1,c=>{p.c1=c;for(const it of p.list)it.c1=c;liveChanged()}),
    seg('Finish',[['gloss','Glanz'],['gel','Gel'],['matt','Matt']],p.finish,v=>{p.finish=v;for(const it of p.list)it.finish=v;liveChanged()}),
    slider('Glanz',p.gloss,0,1,.01,v=>{p.gloss=v;for(const it of p.list)it.gloss=v;liveChanged()}),
    seg('Altes Design',[['clean','entfernen'],['keep','durchscheinen']],p.clean?'clean':'keep',v=>{p.clean=v==='clean';for(const it of p.list)it.clean=p.clean;liveChanged()}),
    h('div',{class:'btns'},btn('Letzten entfernen',()=>{p.list.pop();liveChanged();refreshPanel()}),btn('Alle entfernen',()=>{p.list=[];liveChanged();refreshPanel()})),
    note(p.list.length?p.list.length+(p.list.length===1?' Nagel':' Nägel')+' lackiert.':'Noch kein Nagel lackiert.'))}

// --- Werkzeugliste umbauen ---
{const _mk6=mkTools;mkTools=function(){const t=_mk6();
  const mode7=Object.assign(liveTool('mode7','Kleidung umfärben','mode7',['seg','m7'],(e)=>buildMode7(e)),{});
  t.fashion=t.fashion.filter(x=>!(x&&x.id==='clothA'));{const di=t.fashion.findIndex(x=>x&&x.id==='designer');if(di>=0){const d=t.fashion.splice(di,1)[0];d.name='Kleidung entwerfen';t.fashion.unshift(d)}}t.fashion.unshift(mode7);
  const nail7=Object.assign(liveTool('nail7','Nägel antippen','nail7',['hand'],(e)=>buildNails7(e)),{noCursor:true,down:(p)=>m7NailTap(p),move:()=>{},up:()=>{}});
  t.nails=t.nails.filter(x=>!(x&&(x.id==='nailA'||x.id==='nailEdit')));t.nails.unshift(nail7);
  return t};TOOLS=mkTools()}

// --- Hintergrund: In eigenes Foto (v7) ---
placeStart=async function(bgCanvas){busy(true,'Person wird haargenau freigestellt…');
  try{const src=await m7PlaceSource();const {x0,y0,x1,y1}=src.bb;
    // schnelle Vorschau beim Verschieben: freigestellte Person als Bild
    const pw=x1-x0+1,ph=y1-y0+1;const pc=mk(pw,ph),pg=pc.getContext('2d');const id=pg.createImageData(pw,ph);
    for(let y=0;y<ph;y++)for(let x=0;x<pw;x++){const i=(y+y0)*src.W+x+x0,o=(y*pw+x)*4;id.data[o]=src.m.fg[i*4];id.data[o+1]=src.m.fg[i*4+1];id.data[o+2]=src.m.fg[i*4+2];id.data[o+3]=src.m.a[i]*255}pg.putImageData(id,0,0);src.pc=pc;
    snapshot();const P={v7:true,src,bg:bgCanvas,scale:1,x:null,y:null,harm:.75,blur:.5,wrap:.6,grain:1,shadow:.8};L6.place=P;
    S.photo=mk(bgCanvas.width,bgCanvas.height);S.W=bgCanvas.width;S.H=bgCanvas.height;S.orig=copyCanvas(bgCanvas);S.mask=null;S.bg={type:'none'};S.geoVer++;
    placeRender(true);touch();fitView();busy(false);return true}
  catch(e){console.error(e);busy(false);toast('Einsetzen nicht möglich: '+(e.message||e));return false}};
placeRender=function(full){const P=L6.place;if(!P||!P.v7)return;const g=S.photo.getContext('2d',{willReadFrequently:true});
  if(full||!P._last){const r=m7PlaceRender(P.src,P.bg,{scale:P.scale,x:P.x,y:P.y,harm:P.harm,blur:P.blur,wrap:P.wrap,grain:P.grain,shadow:P.shadow});
    if(P.x==null){P.x=(r.rect.x+r.rect.w/2)/P.bg.width;P.y=(r.rect.y+r.rect.h)/P.bg.height}P._last=r;g.globalCompositeOperation='copy';g.drawImage(r.canvas,0,0);g.globalCompositeOperation='source-over';return}
  // Vorschau beim Ziehen: Hintergrund + Person ohne Angleichung
  const BW=P.bg.width,BH=P.bg.height,src=P.src,{x0,x1,y1,y0}=src.bb;let s0=BH/src.H;if((x1-x0+1)*s0>BW*.98)s0=BW*.98/(x1-x0+1);const s=s0*P.scale;
  const tw=(x1-x0+1)*s,th=(y1-y0+1)*s;g.globalCompositeOperation='copy';g.drawImage(P.bg,0,0);g.globalCompositeOperation='source-over';g.drawImage(src.pc,P.x*BW-tw/2,P.y*BH-th,tw,th)};
buildPlace=function(el){const P=L6.place;const active=P&&P.v7&&P.bg.width===S.W&&P.bg.height===S.H;
  if(!active){el.append(note('<b>Setz dich in ein echtes Foto.</b> Wähle ein Bild (z. B. Strand, Park, Zimmer). Die Person wird haargenau freigestellt und in derselben Größe wie im Originalfoto eingesetzt. Helligkeit, Lichtfarbe, Kontrast, Schärfe und Körnung werden an das neue Foto angeglichen, dazu kommt ein Bodenschatten.'),
      h('div',{class:'btns'},btn('Hintergrundbild wählen',()=>_bgIn.click(),true,ICONS.bg)));return}
  const r=P._last;
  el.append(note('Person mit dem Finger verschieben. Am besten so, dass die Füße auf dem Boden stehen, wo auch andere Dinge im Bild stehen.'),
    slider('Größe',P.scale,.3,2,.01,v=>{P.scale=v;placeUpdate()},{fmt:v=>Math.round(v*100)+' %'}),
    slider('Licht & Farbe angleichen',P.harm,0,1,.01,v=>{P.harm=v;placeUpdate()}),
    slider('Lichtsaum an den Kanten',P.wrap,0,1,.01,v=>{P.wrap=v;placeUpdate()}),
    P.src.cutBottom?note('Die Person ist im Foto unten angeschnitten, daher steht sie am unteren Bildrand und wirft keinen Bodenschatten.'):slider('Bodenschatten',P.shadow,0,1,.01,v=>{P.shadow=v;placeUpdate()}),
    slider('Hintergrund unscharf',P.blur,0,1.5,.01,v=>{P.blur=v;placeUpdate()}),
    slider('Körnung angleichen',P.grain,0,1.5,.01,v=>{P.grain=v;placeUpdate()}),
    h('div',{class:'btns'},btn('Anderes Bild',()=>_bgIn.click()),btn('Originalgröße',()=>{P.scale=1;P.x=null;P.y=null;placeRender(true);touch();refreshPanel()})),
    note('Ehrliche Grenze: Die Richtung und Härte des Lichts auf der Person kann die App nicht ändern. Wähle deshalb ein Hintergrundfoto mit ähnlichem Licht (Sonne zu Sonne, bewölkt zu bewölkt).'))};

// --- Gemini-Weg: Vorlagen für echte Kleidung und Nägel ---
PV_TPL.splice(1,0,
 ['outfit','Outfit ändern','Ändere an diesem Foto nur die Kleidung: {wunsch}. Der neue Stoff soll völlig echt aussehen, mit natürlichen Falten, die zur Pose passen, mit demselben Licht, denselben Schatten und derselben Schärfe wie im übrigen Foto, sauberen Kanten an Haut und Haaren und ohne Reste der alten Kleidung. Nichts soll aufgeklebt oder gemalt wirken.'],
 ['naegel','Nägel lackieren','Lackiere an diesem Foto nur die Fingernägel: {wunsch}. Der Lack soll gleichmäßig und echt aussehen, mit natürlichem Glanzlicht passend zum Licht im Foto, sauberem Rand an der Nagelhaut und unveränderter Nagelform und -länge. Haut, Finger und Hände bleiben genau gleich.']);
pvPrompt=function(){const t=PV_TPL.find(x=>x[0]===PV.tpl)||PV_TPL[0];const w=PV.wish.trim();
  const def={szene:'etwas Stimmungsvolles, das zum Outfit passt',outfit:'ein schlichtes, elegantes Outfit, das zur Person passt',naegel:'ein klassisches Rot mit Glanz'}[PV.tpl]||'';
  let p=t[2].replace('{wunsch}',w||def);
  const edit=['licht','szene','outfit','naegel'].includes(PV.tpl);
  if(edit)p+=' Behalte exakt denselben Bildausschnitt, dasselbe Seitenverhältnis, die Pose, das Gesicht, die Körperform und die Position aller Personen bei.';
  if(PV.mode==='filter'&&PV.regions.some(r=>r.on))p+=' Die verpixelten Bereiche (Gesichter bzw. Kennzeichen) sind absichtlich unkenntlich gemacht: bitte genau so verpixelt lassen und nicht durch erfundene Gesichter oder Kennzeichen ersetzen.';
  if(w&&!['szene','outfit','naegel'].includes(PV.tpl))p+=' Was mir am Foto nicht gefällt und was du bitte genau so verbessern sollst: '+w;
  return p};


/* =========================================================
   Kleidung entwerfen → fotoecht über Gemini
   Die App zeigt den Entwurf am Körper (Skizze). Fotoecht setzt ihn Gemini ein:
   Bild 1 = dein Foto, Bild 2 = dein Entwurf, dazu eine genaue Beschreibung.
   ========================================================= */
const M7_COLN=[['#111111','Schwarz'],['#ffffff','Weiß'],['#c8102e','Rot'],['#1f3a7a','Dunkelblau'],['#2f6a4a','Dunkelgrün'],['#e8b54a','Senfgelb'],['#e85a8a','Pink'],['#7a4c9a','Lila'],['#d9c2a0','Beige'],['#6b6b6b','Grau'],['#3aa0d8','Hellblau'],['#f07030','Orange'],['#f4efe6','Cremeweiß'],['#5a1a2a','Bordeaux'],
  ['#fff3e6','Creme'],['#2a2a33','Anthrazit'],['#f2b8c6','Rosa'],['#8a5e3a','Braun'],['#c8a050','Gold'],['#c0c4cc','Silber'],['#7ab87a','Salbeigrün'],['#203050','Marineblau'],['#a0d8f0','Babyblau'],['#ffe680','Hellgelb'],['#e0c0f0','Flieder'],['#40e0d0','Türkis'],['#808000','Oliv'],['#ff6070','Korallenrot']];
function m7ColName(hex){if(!hex)return '';const r=parseInt(hex.slice(1,3),16),g=parseInt(hex.slice(3,5),16),b=parseInt(hex.slice(5,7),16);let bd=1e9,bn='';for(const [c,n] of M7_COLN){const R=parseInt(c.slice(1,3),16),G=parseInt(c.slice(3,5),16),B=parseInt(c.slice(5,7),16);const d=2*(R-r)**2+4*(G-g)**2+3*(B-b)**2;if(d<bd){bd=d;bn=n}}return bn}
function m7DesignText(dz){const L=(arr,k)=>(arr.find(x=>x[0]===k)||[,''])[1];const out=[];
  for(const it of dz.items){const G=GARMENTS.find(x=>x[0]===it.type)||[it.type,it.type,'top'];const kind=G[2];const p=[];
    p.push(G[1]+(it.fit&&it.fit!=='normal'?' ('+({eng:'eng anliegend',oversize:'oversize'}[it.fit]||it.fit)+')':''));
    if(kind!=='bottom'){if(it.neck)p.push('Ausschnitt '+L(NECKS,it.neck));if(it.sleeve)p.push('Ärmel '+L(SLEEVES,it.sleeve))}
    const len=it.len;
    if(kind==='top'&&len!=null)p.push('Länge '+(len<.6?'bauchfrei (Crop)':len<.9?'bis zur Taille':len<1.15?'bis zur Hüfte':'lang über die Hüfte'));
    if(it.type==='rock'||it.type==='kleid'){if(it.skirt)p.push('Rockform '+L(SKIRTS,it.skirt));p.push('Länge '+((len??1)<.55?'Mini':(len??1)<1.15?'knielang':(len??1)<1.7?'Midi':'Maxi'))}
    if(it.type==='hose'||it.type==='jumpsuit'){if(it.pants)p.push('Hosenform '+L(PANTS,it.pants))}
    if(it.mat)p.push('Stoff '+L(MATERIALS,it.mat));
    if(it.mode==='pattern'&&it.pattern)p.push('Muster '+(PAT_LABEL[it.pattern]||it.pattern)+' in '+m7ColName(it.c1)+' und '+m7ColName(it.c2));else p.push('Farbe '+m7ColName(it.c1));
    if(it.gloss>.5)p.push('glänzend');
    const det=Object.keys(it.details||{}).filter(k=>it.details[k]).map(k=>L(DETAILS,k));if(det.length)p.push('Details: '+det.join(', '));
    out.push(p.join(', '))}
  return out.join('; ')}
PV_TPL.push(['entwurf','Entwurf anziehen','Bild 1 ist mein Foto. Bild 2 zeigt dieselbe Person mit einem groben, am Handy gezeichneten Entwurf für ein neues Outfit. Ziehe der Person in Bild 1 genau dieses Outfit fotoecht an: {wunsch}. Schnitt, Länge, Farben und Muster sollen dem Entwurf entsprechen, aber der Stoff soll völlig echt aussehen: mit natürlichen Falten, die zur Pose passen, mit demselben Licht, denselben Schatten und derselben Schärfe wie im übrigen Foto, sauberen Kanten an Haut und Haaren und ohne Reste der alten Kleidung. Nichts soll aufgeklebt oder gemalt wirken. Gib nur das bearbeitete Bild 1 zurück.']);
{const _pp=pvPrompt;pvPrompt=function(){if(PV.tpl!=='entwurf')return _pp();const t=PV_TPL.find(x=>x[0]==='entwurf');const w=PV.wish.trim();
  let p=t[2].replace('{wunsch}',PV.desc||'wie im Entwurf');if(w)p+=' Zusätzlich wünsche ich mir: '+w+'.';
  p+=' Behalte exakt denselben Bildausschnitt, dasselbe Seitenverhältnis, die Pose, das Gesicht, die Körperform und die Position aller Personen bei.';
  if(PV.mode==='filter'&&PV.regions.some(r=>r.on))p+=' Die verpixelten Bereiche (Gesichter bzw. Kennzeichen) sind absichtlich unkenntlich gemacht: bitte genau so verpixelt lassen und nicht durch erfundene Gesichter oder Kennzeichen ersetzen.';
  return p}}
// Teilen-Dialog: mit Entwurf als zweitem Bild
{const _open=pvOpenShare;pvOpenShare=async function(opt){
  if(!(opt&&opt.design)){PV.extra=null;PV.desc='';if(PV.tpl==='entwurf')PV.tpl='outfit'}
  const p=_open();
  // Chip „Entwurf anziehen“ nur zeigen, wenn ein Entwurf mitgeht; Entwurfs-Vorschau einblenden
  await nextFrame();const ms=document.querySelectorAll('.modal');const s=ms[ms.length-1];
  if(s){const chip=[...s.querySelectorAll('.pvtpl .chip')].find(x=>/Entwurf/.test(x.textContent));if(chip&&!PV.extra)chip.remove();
    if(PV.extra){const wrap=s.querySelector('.pvwrap');const box=h('div',{class:'pvdraft',style:'display:flex;gap:10px;align-items:center'});const cv=h('canvas',{style:'width:96px;border-radius:10px;flex:none'});
      box.append(cv,h('div',{class:'note',html:'<b>Bild 2: dein Entwurf.</b> Er geht mit, damit Gemini Schnitt, Farbe und Muster sieht. Gesichter sind darin genauso verpixelt.'}));wrap.after(box);
      const drawT=()=>{const d=m7DraftFor(PV.src);const c=PV.mode==='filter'?pvApply(d,PV.regions,PV.style):d;cv.width=c.width;cv.height=c.height;cx(cv).drawImage(c,0,0)};
      drawT();s.addEventListener('click',()=>setTimeout(drawT,60));s.addEventListener('pointerup',()=>setTimeout(drawT,60));const iv=setInterval(()=>{if(!document.body.contains(s)){clearInterval(iv);return}if(PV.done){drawT();clearInterval(iv)}},300)}}
  return p}}
function m7DraftFor(src){const d=PV.extra;if(!d)return null;const c=mk(src.width,src.height),g=cx(c);g.imageSmoothingQuality='high';g.drawImage(d,0,0,c.width,c.height);return c}
{const _share=pvShare;pvShare=async function(s){if(!PV.extra)return _share(s);
  const src=PV.src;const filtered=PV.mode==='filter';const d0=m7DraftFor(src);const out=filtered?pvApply(src,PV.regions,PV.style):src;const dr=filtered?pvApply(d0,PV.regions,PV.style):d0;const prompt=pvPrompt();
  try{await navigator.clipboard.writeText(prompt)}catch(e){}
  const b1=await pvBlob(out,'image/jpeg',.92),b2=await pvBlob(dr,'image/jpeg',.9);const t=Date.now();const n1='lumea-gemini-'+t+'-1-foto.jpg',n2='lumea-gemini-'+t+'-2-entwurf.jpg';
  if(filtered&&PV.regions.some(r=>r.on)){try{const ob=await pvBlob(src,'image/png');await pvSave({id:t,orig:ob,w:src.width,h:src.height,regions:PV.regions.filter(r=>r.on),style:PV.style,tpl:PV.tpl})}catch(e){console.warn(e);toast('Original konnte nicht lokal gemerkt werden')}}
  const files=[new File([b1],n1,{type:'image/jpeg'}),new File([b2],n2,{type:'image/jpeg'})];
  let can=false;try{can=!!(navigator.canShare&&navigator.canShare({files}))}catch(e){}
  if(can){try{await navigator.share({files,text:prompt});s.remove();PV.extra=null;toast('Text ist kopiert – in Gemini einfügen');return}catch(e){if(e&&e.name==='AbortError')return}}
  s.remove();PV.extra=null;await saveBlob(b1,n1);await saveBlob(b2,n2);
  sheet(`<h2>Bilder sind gesichert</h2><p class="note">Dieses Gerät kann nicht zwei Bilder auf einmal teilen. Öffne Gemini selbst, lade <b>beide</b> gesicherten Bilder hoch (zuerst das Foto, dann den Entwurf) und füge den kopierten Text ein.</p><p class="note" style="white-space:pre-wrap;user-select:text;-webkit-user-select:text">${esc(prompt)}</p><div class="btns"><a class="btn pri" href="https://gemini.google.com/app" target="_blank" rel="noopener noreferrer">Gemini öffnen</a><button class="btn" data-close>Fertig</button></div>`)}}
async function m7DesignToGemini(){
  if(!S.live||S.live.kind!=='design'||!S.dz.items.length){toast('Erst ein Kleidungsstück entwerfen');return}
  let draft;try{draft=LIVE_R.design()}catch(e){console.warn(e);toast('Entwurf konnte nicht gezeichnet werden');return}
  const desc=m7DesignText(S.dz);
  PV.extra=copyCanvas(draft);PV.desc=desc;PV.tpl='entwurf';PV.wish='';
  // Foto ohne Entwurf teilen: Live-Vorschau kurz beiseitelegen, damit nichts ins Foto gebacken wird
  const L=S.live,pv=S.previewSrc;S.live=null;S.previewSrc=null;let pr;try{pr=pvOpenShare({design:true})}finally{S.live=L;S.previewSrc=pv;requestRender()}
  await pr}
{const _bd=buildDesigner;buildDesigner=function(e){_bd(e);if(!S.dz||!S.dz.items.length||!bodyFrame())return;
  const box=h('div',{class:'priv',style:'margin-top:8px'});box.innerHTML='<div><b>Fotoecht machen:</b> Hier siehst du deinen Entwurf als Skizze am Körper. Damit er wie ein echtes Foto aussieht, schickt Lumea dein Foto und den Entwurf an Gemini. Gesichter bleiben dabei auf Wunsch verpixelt und werden beim Zurückholen wieder eingesetzt.</div>';
  const row=h('div',{class:'btns',style:'margin-top:8px'},btn('Mit Gemini fotoecht anziehen',()=>m7DesignToGemini(),true));
  e.prepend(box,row)}}

/* =========================================================
   KI-Assistent v7: Tippfehler und freie Formulierungen, ehrliche Rückmeldung, lesbares Fenster
   ========================================================= */
{const st=document.createElement('style');st.textContent='.modal .card2.glass{background:rgba(20,17,25,.97)}.modal{background:rgba(5,4,8,.72)}';document.head.appendChild(st)}
// mehr freie Formulierungen
AS_KW.bright.push('luminos','luminoasa','lumineaza','mai deschis','mai clar','luminozitate','hell','mehr licht','heller machen','chiaro','piu chiaro','luminosita','schiarisci','illumina','piu luce');
AS_STR.find(x=>x[1]===.5)[0].push('ceva','un pic','putin mai','un po','un poco','ein wenig','ein bisschen');
AS_KW.bright.push('dunkel','zu dunkel','intunecat','intunecata','intunecos','prea intunecat','scura','scuro','troppo scura','buia','buio');
AS_KW.makeup.push('make up','machiaj','trucca','truccata');AS_KW.remove.push('raus','rausnehmen','entferne','wegmachen','sterge-l','toglilo');AS_KW.smile.push('zambesc','zambeasca','zambeste','sorridere','sorridi','grinsen','lachen');
Object.assign(AS_COL,{verzi:'#2f8a4a',verdi:'#2f8a4a',rosii:'#c8102e',albastri:'#1f4fb0',albastre:'#1f4fb0',negri:'#111111',negre:'#111111',azzurri:'#5ab0f0',neri:'#111111',bianchi:'#ffffff',rossi:'#c8102e',rosse:'#c8102e',blaue:'#1f4fb0',rote:'#c8102e',grune:'#2f8a4a',schwarze:'#111111'});
AS_KW.nails.push('smalto','nagellack','lac de unghii','oja','ojă','manichiura','pedichiura');
AS_KW.slim.push('bauch','flacher','flach','burta','burtica','pancia','piatta','dimagrisci');
AS_KW.bg.push('hintergrund','im hintergrund','fundal','in spate','sfondo','dietro');
// Wortschatz für Tippfehler-Korrektur
const AS_VOC=(()=>{const v=new Set();const addW=s=>String(s).split(/\s+/).forEach(w=>{w=w.replace(/[^a-z0-9-]/g,'');if(w.length>=4)v.add(w)});
  Object.values(AS_KW).forEach(l=>l.forEach(addW));Object.keys(AS_COL).forEach(addW);
  for(const T of [AS_SCENE,AS_NAILD,AS_SHAPE,AS_MAT,AS_LEN,AS_STR])T.forEach(([ws])=>ws.forEach(addW));
  ['balayage','ombre','strahnen','glanz','gloss','lucios','lucido','glitzer','schimmer','sclipici','brillantini','katze','pisica','gatto','augen','ochi','occhi','natur','natural','naturale','sommer','estate','glam','abend','seara','sera','schmal','subtire','sottile','lunga','lunghe','scurte','corte'].forEach(addW);return [...v]})();
function asLev(a,b,max){if(Math.abs(a.length-b.length)>max)return max+1;let p=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){const c=[i];let mn=i;for(let j=1;j<=b.length;j++){c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(a[i-1]===b[j-1]?0:1));if(c[j]<mn)mn=c[j]}if(mn>max)return max+1;p=c}return p[b.length]}
function asFix(w){if(w.length<5||AS_VOC.includes(w)||/^#|^\d/.test(w))return w;const max=w.length>=8?2:1;let best=w,bd=max+1;for(const v of AS_VOC){if(v[0]!==w[0]&&max<2)continue;const d=asLev(w,v,max);if(d<bd||(d===bd&&v.length===w.length)){bd=d;best=v}}return bd<=max?best:w}
{const _n=asNorm;asNorm=function(s){let t=_n(s);t=t.replace(/ schwarz ?- ?weiss| schwarz weiss/g,' schwarzweiss').replace(/ bianco e nero/g,' bianconero').replace(/ alb (si |-)?negru/g,' alb-negru').replace(/ ma (?=[a-z]{4,})/g,' mai ').replace(/ sa par /g,' sa arat ').replace(/ fata mai (subtire|ingusta)/g,' gesicht schmaler').replace(/ (viso|faccia) piu (sottile|magro|stretto)/g,' gesicht schmaler').replace(/ (schmaleres|schlankeres|dunneres) gesicht/g,' gesicht schmaler').replace(/ piu(?=[a-z])/g,' piu ');return ' '+t.trim().split(' ').map(asFix).join(' ')+' '}}
// ehrliche Rückmeldung bei gemalten Hintergründen
const AS_BGNOTE={de:(n)=>`Hinweis: Das ist ein gemalter, unscharfer Hintergrund mit ${n}-Stimmung, kein echtes Foto von einem Ort. Für einen echten Ort: unter „Hintergrund“ → „In eigenes Foto“ ein Foto wählen, oder „An Gemini teilen“ → „Hintergrund / Szene“.`,
  ro:(n)=>`Atenție: este un fundal pictat, estompat, cu atmosferă de ${n}, nu o fotografie reală a unui loc. Pentru un loc real: la „Fundal” → „În propria fotografie” alege o poză, sau „Trimite la Gemini” → „Fundal / scenă”.`,
  it:(n)=>`Nota: è uno sfondo dipinto e sfocato con atmosfera ${n}, non una vera foto di un luogo. Per un luogo reale: in „Sfondo” → „Nella tua foto” scegli una foto, oppure „Condividi con Gemini” → „Sfondo / scena”.`};
{const _run=asRun;asRun=async function(text){const r=await _run(text);try{const t=asNorm(text);const sc=asPick(t,AS_SCENE);
  if(sc!=null&&r.length&&r[0].includes(asT('bg'))&&S.bg&&S.bg.type==='scene'){const nm=sc>=20?PLACES[sc-20]:(asT('bg'));const tr=typeof trStr==='function'?trStr(nm):nm;r.push((AS_BGNOTE[asLang()]||AS_BGNOTE.de)(tr))}}catch(e){}return r}}

// --- Verstehen: Absichten bestimmen (gleiche Reihenfolge wie asRun), für Rückfragen und Tests ---
const AS_SPLIT=/ und | dann | sowie | si | apoi | e | ed | poi | anche |,| plus /;
function asIntents(text){const out=[];const parts=asNorm(text).split(AS_SPLIT).map(x=>' '+x.trim()+' ').filter(x=>x.trim());
  for(const t of parts){const col=asColor(t);let k=null;
    if(asHas(t,AS_KW.undo))k='undo';else if(asHas(t,AS_KW.save))k='save';else if(asHas(t,AS_KW.holo))k='holo';else if(asHas(t,AS_KW.nails))k='nails';
    else if(['dress','tshirt','hoodie','pulli','blazer','jacke','rock','hose','top','bluse','korsett'].some(g=>asHas(t,AS_KW[g])))k='dress';
    else if(asHas(t,AS_KW.bg)||asPick(t,AS_SCENE)!=null&&!asHas(t,AS_KW.hair.concat(AS_KW.makeup,AS_KW.beauty,AS_KW.lips,AS_KW.shadow,AS_KW.blush))){k=asHas(t,AS_KW.remove)&&asPick(t,AS_SCENE)==null?'remove':asHas(t,AS_KW.blur)?'blur':'bg'}
    else for(const c of ['hair','lips','shadow','liner','lashes','blush','brows','iris','teeth','blemish','beauty','makeup','skin','slim','legs','smile']){if(asHas(t,AS_KW[c])){k=c;break}}
    if(!k&&asHas(t,AS_KW.face)&&asHas(t,['schmal','subtire','sottile','slim','dunn']))k='face';
    if(!k)for(const c of ['bw','vintage','warm','bright'])if(asHas(t,AS_KW[c])){k=c;break}
    if(!k&&col&&asHas(t,['augen','ochi','occhi']))k='iris';
    if(k==='makeup'&&asHas(t,AS_KW.beauty))k='beauty';
    if(k)out.push(k);else if(col)out.push('?color');else if(t.trim().length>2)out.push('?')}
  return out}

// Rückfrage statt „nicht verstanden“
const AS_ASK={de:{col:'Wofür soll die Farbe sein?',gen:'Das habe ich noch nicht sicher verstanden. Meinst du eines davon? Tippe an oder schreib es etwas anders.',parts:{lips:'Lippen',hair:'Haare',nails:'Nägel',dress:'Kleid',bg:'Hintergrund',bright:'heller',beauty:'schöner machen',slim:'schlanker'}},
  ro:{col:'Pentru ce să fie culoarea?',gen:'Nu sunt încă sigur ce vrei. Te referi la una dintre acestea? Atinge sau scrie altfel.',parts:{lips:'buze',hair:'păr',nails:'unghii',dress:'rochie',bg:'fundal',bright:'mai luminos',beauty:'mai frumoasă',slim:'mai slabă'}},
  it:{col:'Per cosa dev’essere il colore?',gen:'Non ho ancora capito bene. Intendi una di queste? Tocca o scrivilo in un altro modo.',parts:{lips:'labbra',hair:'capelli',nails:'unghie',dress:'vestito',bg:'sfondo',bright:'più luminoso',beauty:'più bella',slim:'più magra'}}};
function asAskChips(opts){setTimeout(()=>{const log=document.querySelector('.aslog');const inp=document.querySelector('.asin');const go=document.querySelector('.asrow .btn');if(!log||!inp||!go)return;
  const row=h('div',{style:'display:flex;flex-wrap:wrap;gap:6px;margin:2px 0 6px;flex:none'});opts.forEach(o=>row.append(h('button',{class:'chip',onclick:()=>{inp.value=o;go.click();row.remove()}},o)));log.append(row);log.scrollTop=1e9;requestAnimationFrame(()=>{log.scrollTop=1e9;row.scrollIntoView({block:'end'})})},60)}
{const _run=asRun;asRun=async function(text){const r=await _run(text);if(!S.photo||!(r.length===1&&r[0]===asT('none')))return r;
  const A=AS_ASK[asLang()]||AS_ASK.de;const I=asIntents(text);const t=asNorm(text);const col=asColor(t);
  let cname='';if(col){for(const k in AS_COL)if(AS_COL[k]===col&&t.includes(' '+k)){cname=k;break}}
  if(I.includes('?color')&&cname){asAskChips(['lips','hair','nails','dress'].map(k=>A.parts[k]+' '+cname));return [A.col]}
  asAskChips(['lips','hair','nails','dress','bg','bright','beauty'].map(k=>A.parts[k]));return [A.gen]}}

/* =========================================================
   Eigene Hintergrund-Vorlagen: bleiben auf dem Gerät (IndexedDB), überstehen Updates
   ========================================================= */
const BGT={db:null,list:null};
function bgtDB(){if(BGT.db)return BGT.db;BGT.db=new Promise((res,rej)=>{const r=indexedDB.open('lumea-vorlagen',1);r.onupgradeneeded=()=>r.result.createObjectStore('bg',{keyPath:'id'});r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});return BGT.db}
async function bgtTx(mode,fn){const db=await bgtDB();return new Promise((res,rej)=>{const tx=db.transaction('bg',mode);const st=tx.objectStore('bg');const out=fn(st);tx.oncomplete=()=>res(out&&out.result!==undefined?out.result:out);tx.onerror=()=>rej(tx.error)})}
async function bgtList(){if(BGT.list)return BGT.list;try{const all=await bgtTx('readonly',st=>st.getAll());BGT.list=(all||[]).sort((a,b)=>a.id-b.id)}catch(e){console.warn(e);BGT.list=[]}return BGT.list}
async function bgtAdd(canvas,name){const blob=await pvBlob(canvas,'image/jpeg',.92);const k=160/Math.max(canvas.width,canvas.height);const t=mk(Math.round(canvas.width*k),Math.round(canvas.height*k));const g=cx(t);g.imageSmoothingQuality='high';g.drawImage(canvas,0,0,t.width,t.height);
  const rec={id:Date.now(),name:name||'Vorlage',blob,thumb:t.toDataURL('image/jpeg',.8)};await bgtTx('readwrite',st=>st.put(rec));BGT.list=null;try{navigator.storage&&navigator.storage.persist&&navigator.storage.persist()}catch(e){}return rec}
async function bgtRename(id,name){const L=await bgtList();const r=L.find(x=>x.id===id);if(!r)return;r.name=name;await bgtTx('readwrite',st=>st.put(r));BGT.list=null}
async function bgtDel(id){await bgtTx('readwrite',st=>st.delete(id));BGT.list=null}
async function bgtCanvas(rec){const im=await pvImg(rec.blob);const m=SET.res,sc=Math.min(1,m/Math.max(im.width,im.height));const c=mk(im.width*sc,im.height*sc);const g=cx(c);g.imageSmoothingQuality='high';g.drawImage(im,0,0,c.width,c.height);return c}
async function bgtUse(rec){const c=await bgtCanvas(rec);const P=L6.place;
  if(P&&P.v7&&P.bg.width===S.W&&P.bg.height===S.H){snapshot();P.bg=c;P.bgSigma=noiseSigma(pxOf(c),c.width,c.height);S.photo=mk(c.width,c.height);S.W=c.width;S.H=c.height;S.orig=copyCanvas(c);S.geoVer++;placeRender(true);touch();fitView();refreshPanel();return true}
  const ok=await placeStart(c);refreshPanel();return ok}
function bgtNameSheet(title,val,ok){const s=sheet(`<h2>${esc(title)}</h2><input class="bgtname" type="text" maxlength="40" style="width:100%;font-size:16px;padding:12px;border-radius:12px;border:1px solid var(--stroke);background:rgba(255,255,255,.06);color:inherit"><div class="btns"><button class="btn pri bgtok">Speichern</button><button class="btn" data-close>Abbrechen</button></div>`);
  const i=s.querySelector('.bgtname');i.value=val||'';setTimeout(()=>{i.focus();i.select()},150);const go=()=>{const v=i.value.trim();if(!v){i.focus();return}s.remove();ok(v)};s.querySelector('.bgtok').onclick=go;i.addEventListener('keydown',e=>{if(e.key==='Enter')go()});return s}
function bgtEditSheet(rec){const s=sheet(`<h2>${esc(rec.name)}</h2><img src="${rec.thumb}" style="max-height:160px;border-radius:12px;align-self:center"><div class="btns"><button class="btn bgtren">Umbenennen</button><button class="btn bgtdel">Löschen</button><button class="btn" data-close>Fertig</button></div><div class="bgtconf"></div>`);
  s.querySelector('.bgtren').onclick=()=>{s.remove();bgtNameSheet('Vorlage umbenennen',rec.name,async v=>{await bgtRename(rec.id,v);toast('Umbenannt in „'+v+'“');refreshPanel()})};
  s.querySelector('.bgtdel').onclick=()=>{const c=s.querySelector('.bgtconf');c.innerHTML='';c.append(note('Vorlage „'+rec.name+'“ wirklich löschen? Das lässt sich nicht rückgängig machen.'),h('div',{class:'btns'},btn('Ja, löschen',async()=>{await bgtDel(rec.id);s.remove();toast('Vorlage gelöscht');refreshPanel()},true),btn('Nein',()=>{c.innerHTML=''})))}}
const _bgtIn=h('input',{type:'file',accept:'image/*',hidden:''});document.body.appendChild(_bgtIn);
_bgtIn.addEventListener('change',e=>{const f=e.target.files[0];e.target.value='';if(!f)return;loadImageFile(f,im=>{const m=Math.max(SET.res,2048),sc=Math.min(1,m/Math.max(im.naturalWidth,im.naturalHeight));const c=mk(im.naturalWidth*sc,im.naturalHeight*sc);const g=cx(c);g.imageSmoothingQuality='high';g.drawImage(im,0,0,c.width,c.height);
  bgtList().then(L=>bgtNameSheet('Name für die Vorlage','Vorlage '+(L.length+1),async v=>{await bgtAdd(c,v);toast('Vorlage „'+v+'“ gespeichert');refreshPanel()}))})});
function bgtSection(){const box=h('div',{class:'bgtbox',style:'display:flex;flex-direction:column;gap:8px'});box.append(h('div',{class:'lbl2'},'Meine Vorlagen'));
  const row=h('div',{class:'hs'});box.append(row);
  bgtList().then(L=>{row.innerHTML='';
    for(const r of L){const card=h('div',{class:'card sm txt',style:'position:relative;cursor:pointer'});const im=h('img',{src:r.thumb,alt:'',style:'width:100%;height:100%;object-fit:cover;border-radius:10px'});const th=h('div',{class:'th'},im);
      const more=h('button',{class:'bgtmore','aria-label':'Vorlage bearbeiten',style:'position:absolute;top:4px;right:4px;width:30px;height:30px;border-radius:15px;border:0;background:rgba(0,0,0,.6);color:#fff;font-size:18px;line-height:1'},'⋯');
      more.onclick=ev=>{ev.stopPropagation();bgtEditSheet(r)};card.onclick=async()=>{busy(true,'Vorlage wird geladen…');try{await bgtUse(r)}finally{busy(false)}};card.append(th,h('span',{},r.name),more);row.append(card)}
    if(!L.length)row.append(note('Noch keine eigenen Vorlagen. Speichere ein Foto, z. B. dein Lieblingsrestaurant, dann ist es hier immer mit einem Tipp da.'))});
  const P=L6.place;const active=P&&P.v7&&P.bg.width===S.W&&P.bg.height===S.H;
  box.append(h('div',{class:'btns'},btn('Foto als Vorlage speichern',()=>_bgtIn.click()),active?btn('Diesen Hintergrund merken',()=>bgtList().then(L=>bgtNameSheet('Name für die Vorlage','Vorlage '+(L.length+1),async v=>{await bgtAdd(P.bg,v);toast('Vorlage „'+v+'“ gespeichert');refreshPanel()}))):null));
  return box}
{const _bp=buildPlace;buildPlace=function(el){_bp(el);el.append(bgtSection())}}
// Assistent: eigene Vorlagen per Name
function bgtNorm(s){return ' '+String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/ß/g,'ss').replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim()+' '}
async function bgtFind(text){const L=await bgtList();if(!L.length)return null;const t=bgtNorm(text);let best=null,bs=0;
  for(const r of L){const n=bgtNorm(r.name);const ws=n.trim().split(' ').filter(w=>w.length>=3&&!['mein','meine','meinen','mea','meu','mio','mia','vorlage','hintergrund','fundal','sfondo'].includes(w));
    let sc=t.includes(n)?100:0;if(!sc&&ws.length){const hit=ws.filter(w=>t.includes(' '+w)).length;if(hit===ws.length)sc=10*hit}if(sc>bs){bs=sc;best=r}}return best}
{const _run=asRun;asRun=async function(text){if(!S.photo)return _run(text);
  try{const t=asNorm(text);const parts=t.split(AS_SPLIT);
    for(const p of parts){const r=await bgtFind(p);if(!r)continue;const other=parts.filter(x=>x!==p).join(' , ');
      busy(true,'Vorlage wird geladen…');let ok=false;try{ok=await bgtUse(r)}finally{busy(false)}
      const msg={de:'Erledigt: Hintergrund „'+r.name+'“ (deine Vorlage). Mit dem Finger verschieben, Größe unten anpassen.',ro:'Gata: fundal „'+r.name+'” (șablonul tău). Mută cu degetul, mărimea jos.',it:'Fatto: sfondo „'+r.name+'” (il tuo modello). Sposta con il dito, dimensione sotto.'}[asLang()]||'';
      const rest=other.trim()?await _run(other):[];return [ok?msg:'Die Vorlage „'+r.name+'“ ließ sich nicht einsetzen.'].concat(rest.filter(x=>x!==asT('none')))}}catch(e){console.warn(e)}
  return _run(text)}}

/* =========================================================
   Foto wählen auf Android: Auswahl zwischen Galerie (mit Alben) und Ordnern/Dateien
   Hintergrund: accept="image/*" öffnet auf neueren Android-Handys die schlanke Foto-Auswahl.
   Leeres accept öffnet den System-Dateiauswähler mit Ordnern und der Samsung-Galerie-App samt Alben.
   ========================================================= */
const M7_ANDROID=/Android/i.test(navigator.userAgent)||/[?&]android=1/.test(location.search);
{const _click=HTMLInputElement.prototype.click;
 HTMLInputElement.prototype.click=function(){const el=this;
  if(!M7_ANDROID||el.type!=='file'||!/image/.test(el.accept||'')||el._m7direct)return _click.call(el);
  const L={de:['Foto wählen','Woher soll das Bild kommen?','Galerie &amp; Alben','Oben auf <b>„Alben“</b> tippen, um ein Album zu öffnen.','Ordner &amp; Dateien (alle Alben)','Falls oben kein „Alben“ steht: hier links oben auf <b>☰</b> tippen und <b>„Galerie“</b> wählen. Dort sind alle Alben wie in der Galerie-App.','Abbrechen'],
   ro:['Alege poza','De unde vine poza?','Galerie și albume','Sus apasă pe <b>„Albume”</b> ca să deschizi un album.','Foldere și fișiere (toate albumele)','Dacă sus nu scrie „Albume”: apasă aici stânga sus pe <b>☰</b> și alege <b>„Galerie”</b>. Acolo sunt toate albumele ca în aplicația Galerie.','Anulează'],
   it:['Scegli foto','Da dove prendi la foto?','Galleria e album','In alto tocca <b>„Album”</b> per aprire un album.','Cartelle e file (tutti gli album)','Se in alto non c’è „Album”: qui tocca in alto a sinistra <b>☰</b> e scegli <b>„Galleria”</b>. Lì trovi tutti gli album come nell’app Galleria.','Annulla']}[(typeof LANG!=='undefined'&&LANG)||'de']||[];
  const s=sheet(`<h2>${L[0]}</h2><p class="note">${L[1]}</p>
   <button class="btn pri m7g" style="width:100%;justify-content:flex-start;padding:14px">🖼️&nbsp; ${L[2]}</button>
   <p class="note" style="margin:-2px 4px 6px">${L[3]}</p>
   <button class="btn m7f" style="width:100%;justify-content:flex-start;padding:14px">📁&nbsp; ${L[4]}</button>
   <p class="note" style="margin:-2px 4px 6px">${L[5]}</p>
   <div class="btns"><button class="btn" data-close>${L[6]}</button></div>`);
  s.querySelector('.m7g').onclick=()=>{s.remove();_click.call(el)};
  s.querySelector('.m7f').onclick=()=>{s.remove();const a=el.accept;el.accept='';_click.call(el);setTimeout(()=>{el.accept=a},500)}}}
// Wer eine Nicht-Bild-Datei aus „Ordner & Dateien“ wählt, bekommt eine klare Meldung (loadImageFile/pvImg melden bereits Fehler).
