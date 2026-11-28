/* =========================================================
   Lumea v6 – Erweiterungen (alles lokal im Browser)
   1) Neue lokale KI: haargenaues Freistellen (Matting), Körperteile,
      Bild-Auffüllen (Inpainting)
   2) Mode v6: Kleidung folgt Körperteilen, Kontur und Licht
   3) Hintergrund v6: eigenes Foto, Person frei platzieren, Licht-
      und Farbangleichung, Lichtsaum, Körnung, Bodenschatten
   4) Nagelstudio v6: Erkennung auch auf Ganzkörperfotos, 50 Vorlagen
      als Zonen zum Umfärben, gespeicherte Designs
   ========================================================= */
'use strict';
const L6={ort:null,sess:{},m:null,parts:null,prep:null};
const clamp01=v=>v<0?0:v>1?1:v;
const s2l=new Float32Array(256);for(let i=0;i<256;i++){const c=i/255;s2l[i]=c<=.04045?c/12.92:Math.pow((c+.055)/1.055,2.4)}
function l2s(v){v=v<=0?0:v>=1?1:v;return 255*(v<=.0031308?v*12.92:1.055*Math.pow(v,1/2.4)-.055)}
const L2S=new Uint8ClampedArray(4096);for(let i=0;i<4096;i++)L2S[i]=Math.round(l2s(i/4095));
const l2s8=v=>L2S[v<=0?0:v>=1?4095:(v*4095)|0];
function pxOf(c){return c.getContext('2d',{willReadFrequently:true}).getImageData(0,0,c.width,c.height).data}
function alphaOf(c,w,h){ // Alpha eines Masken-Canvas in Größe w×h als Float32
  const t=mk(w,h),g=t.getContext('2d',{willReadFrequently:true});g.imageSmoothingQuality='high';g.drawImage(c,0,0,w,h);const d=g.getImageData(0,0,w,h).data,o=new Float32Array(w*h);for(let i=0;i<w*h;i++)o[i]=d[i*4+3]/255;return o}
function boxF(a,w,h,r){return d3Box(a,w,h,Math.max(1,Math.round(r)))}
function blurF(a,w,h,r){r=Math.max(1,Math.round(r/1.7));return boxF(boxF(a,w,h,r),w,h,r)}
function grayOf(px,n){const g=new Float32Array(n);for(let i=0;i<n;i++)g[i]=(px[i*4]*.299+px[i*4+1]*.587+px[i*4+2]*.114)/255;return g}

/* ---------- ONNX Runtime ---------- */
async function ortGet(){
  if(L6.ort)return L6.ort;
  const ort=await import(relURL('mp/ort.wasm.min.mjs'));
  ort.env.wasm.wasmPaths=relURL('mp/');
  ort.env.wasm.numThreads=(self.crossOriginIsolated?Math.min(4,navigator.hardwareConcurrency||2):1);
  ort.env.wasm.simd=true;L6.ort=ort;return ort}
async function ortSession(key,files,label){
  if(L6.sess[key])return L6.sess[key];
  const p=(async()=>{const ort=await ortGet();const bytes=await fetchBytes(files,label);aiStatus(label.replace(/ \(.*/,'')+' startet…');
    const s=await ort.InferenceSession.create(bytes,{executionProviders:['wasm'],graphOptimizationLevel:'all'});aiStatus('');return s})();
  L6.sess[key]=p;try{return await p}catch(e){delete L6.sess[key];aiStatus('');throw e}}

/* ---------- Matting (Robust Video Matting, MobileNetV3) ---------- */
// liefert Alpha (0..1) und entfärbten Vordergrund (Haarkanten ohne alten Hintergrund)
async function matteOf(src){
  const s=await ortSession('matte',['mp/matte.m.wasm'],'Freistell-KI (15 MB, nur beim ersten Mal)');const ort=L6.ort;
  const w=src.width,h=src.height,n=w*h,px=pxOf(src);const x=new Float32Array(3*n);
  for(let i=0;i<n;i++){x[i]=px[i*4]/255;x[n+i]=px[i*4+1]/255;x[2*n+i]=px[i*4+2]/255}
  aiStatus('Person wird haargenau freigestellt…');await new Promise(r=>setTimeout(r,20));
  const dr=new ort.Tensor('float32',new Float32Array([Math.min(1,512/Math.max(w,h))]),[1]);
  let r=[0,1,2,3].map(()=>new ort.Tensor('float32',new Float32Array(1),[1,1,1,1]));let out=null;
  const T0=new ort.Tensor('float32',x,[1,3,h,w]);
  for(let it=0;it<3;it++){out=await s.run({src:T0,r1i:r[0],r2i:r[1],r3i:r[2],r4i:r[3],downsample_ratio:dr});r=[out.r1o,out.r2o,out.r3o,out.r4o]}
  aiStatus('');const a=Float32Array.from(out.pha.data),f=out.fgr.data;const fg=new Uint8ClampedArray(n*4);
  for(let i=0;i<n;i++){const al=a[i];fg[i*4]=al>.02?f[i]*255:px[i*4];fg[i*4+1]=al>.02?f[n+i]*255:px[i*4+1];fg[i*4+2]=al>.02?f[2*n+i]*255:px[i*4+2];fg[i*4+3]=255}
  // nur die zusammenhängenden großen Flächen behalten (Rauschen weg)
  return {a,fg,w,h}}
// Füße: weicher Bodenschatten des Originals nicht mitnehmen
function matteFeetClean(m){const ps=AI.res.pose&&AI.res.pose.pts;if(!ps)return;const ft=[27,28,29,30,31,32].map(k=>ps[k]).filter(p=>p&&p.v>.4);if(!ft.length)return;const W=m.w,H=m.h;let fy=0,fx0=1e9,fx1=-1e9;for(const p of ft){fy=Math.max(fy,p.y);fx0=Math.min(fx0,p.x);fx1=Math.max(fx1,p.x)}
  const lg=[25,26].map(k=>ps[k]).filter(p=>p&&p.v>.3);const legL=lg.length?Math.max(20,fy-Math.min(...lg.map(p=>p.y))):Math.max(20,fx1-fx0);const span=Math.max(20,Math.min(fx1-fx0,legL*.5));const yA=fy-legL*.6,yB=fy+span*.15;// Bein-/Fußkapseln aus der Pose: nur dort darf unten Person sein (Schatten zwischen den Füßen fällt weg)
  const cap=mk(W,H),cg=cx(cap);cg.strokeStyle='#fff';cg.lineCap='round';cg.lineJoin='round';cg.filter='blur('+Math.max(1,legL*.03).toFixed(1)+'px)';
  for(const [kn,an,he,fi] of [[25,27,29,31],[26,28,30,32]]){const q=[kn,an,he,fi].map(k=>ps[k]);if(!q[1]||q[1].v<.3)continue;cg.lineWidth=legL*.2;cg.beginPath();q.forEach((p,j)=>{if(!p)return;j?cg.lineTo(p.x,p.y):cg.moveTo(p.x,p.y)});cg.stroke();
    cg.lineWidth=legL*.17;cg.beginPath();cg.moveTo(q[2].x,q[2].y);cg.lineTo(q[3].x,q[3].y);cg.stroke()}
  const CA=alphaOf(cap,W,H);
  for(let y=Math.max(0,Math.floor(yA));y<H;y++)for(let x=0;x<W;x++){const i=y*W+x;const wq=Math.min(1,Math.max(0,(y-yA)/(legL*.12)));let a=m.a[i]*(1-wq)+Math.min(m.a[i],CA[i]*1.2)*wq;if(y>yB)a=0;else{const k=Math.min(1,(y-yA)/(yB-yA));const lo=.3*k,hi=Math.min(.95,lo+.45+.25*(1-k));a=Math.max(0,Math.min(1,(a-lo)/(hi-lo)));a=a*a*(3-2*a)}m.a[i]=a}}
async function matteCur(){if(L6.m&&L6.m.ver===S.ver&&L6.m.w===S.W)return L6.m;const m=await matteOf(S.photo);m.ver=S.ver;try{if(AI.res.pose&&AI.res.geo===S.geoVer)matteFeetClean(m)}catch(e){}L6.m=m;return m}

/* ---------- Körperteile (BodyPix MobileNet, 24 Teile) ---------- */
const PG=[[0,1],[2,3],[4,5],[6,7],[8,9],[10],[11],[12,13],[14,15],[16,17],[18,19],[20,21],[22],[23]];
const PN={head:0,uarmL:1,uarmR:2,larmL:3,larmR:4,handL:5,handR:6,torso:7,ulegL:8,ulegR:9,llegL:10,llegR:11,footL:12,footR:13};
const isArm=l=>l>=1&&l<=4,isHand=l=>l===5||l===6,isLeg=l=>l>=8&&l<=11,isFoot=l=>l===12||l===13;
async function partsOf(src,alpha){
  const s=await ortSession('parts',['mp/parts.m.wasm'],'Körperteil-KI (13 MB, nur beim ersten Mal)');const ort=L6.ort;
  const W=src.width,H=src.height;const sc=Math.min(1,801/Math.max(W,H));const iw=Math.max(33,Math.round(W*sc/16)*16+1),ih=Math.max(33,Math.round(H*sc/16)*16+1);
  const c=mk(iw,ih),g=c.getContext('2d',{willReadFrequently:true});g.imageSmoothingQuality='high';g.drawImage(src,0,0,iw,ih);const px=g.getImageData(0,0,iw,ih).data;const n=iw*ih,x=new Float32Array(3*n);
  for(let i=0;i<n;i++){x[i]=px[i*4]/127.5-1;x[n+i]=px[i*4+1]/127.5-1;x[2*n+i]=px[i*4+2]/127.5-1}
  aiStatus('Körperteile werden erkannt…');await new Promise(r=>setTimeout(r,20));
  const out=await s.run({sub_2:new ort.Tensor('float32',x,[1,3,ih,iw])});aiStatus('');
  const hm=out.float_part_heatmaps,gw=hm.dims[3],gh=hm.dims[2],HD=hm.data;
  // Arbeitsauflösung: max. 640 px
  const ws=Math.min(1,640/Math.max(W,H)),w=Math.max(8,Math.round(W*ws)),h=Math.max(8,Math.round(H*ws)),m=w*h;
  const wc=mk(w,h),wg=wc.getContext('2d',{willReadFrequently:true});wg.imageSmoothingQuality='high';wg.drawImage(src,0,0,w,h);const gray=grayOf(wg.getImageData(0,0,w,h).data,m);
  const G=PG.length,P=[];for(let k=0;k<G;k++)P.push(new Float32Array(m));
  const gn=gw*gh;
  for(let y=0;y<h;y++){const gy=Math.min(gh-1,Math.max(0,(y+.5)/h*(ih-1)/16)),y0=gy|0,y1=Math.min(gh-1,y0+1),fy=gy-y0;
    for(let xx=0;xx<w;xx++){const gx=Math.min(gw-1,Math.max(0,(xx+.5)/w*(iw-1)/16)),x0=gx|0,x1=Math.min(gw-1,x0+1),fx=gx-x0;const i=y*w+xx;
      let mx=-1e9;const v=new Array(G);
      for(let k=0;k<G;k++){let best=-1e9;for(const pp of PG[k]){const o=pp*gn;const val=(HD[o+y0*gw+x0]*(1-fx)+HD[o+y0*gw+x1]*fx)*(1-fy)+(HD[o+y1*gw+x0]*(1-fx)+HD[o+y1*gw+x1]*fx)*fy;if(val>best)best=val}v[k]=best;if(best>mx)mx=best}
      let sum=0;for(let k=0;k<G;k++){v[k]=Math.exp(v[k]-mx);sum+=v[k]}for(let k=0;k<G;k++)P[k][i]=v[k]/sum}}
  // Kanten an das Foto anschmiegen (Guided Filter je Teil)
  const R=Math.max(2,Math.round(Math.max(w,h)/160));
  for(let k=0;k<G;k++)P[k]=d3Guided(gray,P[k],w,h,R,2e-3);
  const lab=new Uint8Array(m);
  // Alpha der Person auf Arbeitsauflösung
  const aw=new Float32Array(m);for(let y=0;y<h;y++)for(let xx=0;xx<w;xx++){const X=Math.min(W-1,Math.floor((xx+.5)/w*W)),Y=Math.min(H-1,Math.floor((y+.5)/h*H));aw[y*w+xx]=alpha[Y*W+X]}
  for(let i=0;i<m;i++){if(aw[i]<.35){lab[i]=255;continue}let b=0,bv=-1;for(let k=0;k<G;k++)if(P[k][i]>bv){bv=P[k][i];b=k}lab[i]=b}
  return {lab,w,h,W,H}}
// Teil-Label an Bildkoordinate (nächster Nachbar auf Arbeitsauflösung)
function labAt(pt,X,Y){const x=Math.min(pt.w-1,Math.floor((X+.5)*pt.w/pt.W)),y=Math.min(pt.h-1,Math.floor((Y+.5)*pt.h/pt.H));return pt.lab[y*pt.w+x]}
async function partsCur(){const m=await matteCur();if(L6.parts&&L6.parts.ver===S.ver&&L6.parts.W===S.W)return L6.parts;const p=await partsOf(S.photo,m.a);p.ver=S.ver;L6.parts=p;return p}

/* ---------- Bild auffüllen (MI-GAN, 512×512) ---------- */
// img: Canvas, hole: Float32Array/Uint8Array (W*H, >0.5 = Loch). Gibt neuen Canvas zurück.
async function fillHoles(img,hole){
  const W=img.width,H=img.height;let x0=W,y0=H,x1=-1,y1=-1;
  for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(hole[y*W+x]>.5){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}
  const out=copyCanvas(img);if(x1<0)return out;
  const s=await ortSession('fill',['mp/fill.m.wasm'],'Auffüll-KI (27 MB, nur beim ersten Mal)');const ort=L6.ort;
  // Ausschnitt mit Kontext, quadratisch
  const bw=x1-x0+1,bh=y1-y0+1;let side=Math.max(bw,bh)*1.9+32;side=Math.min(Math.max(side,192),Math.max(W,H));
  const cxm=(x0+x1)/2,cym=(y0+y1)/2;let sx=Math.round(cxm-side/2),sy=Math.round(cym-side/2);const sw=Math.round(Math.min(side,W)),sh=Math.round(Math.min(side,H));
  sx=Math.max(0,Math.min(W-sw,sx));sy=Math.max(0,Math.min(H-sh,sy));
  const N=512,c=mk(N,N),g=c.getContext('2d',{willReadFrequently:true});g.imageSmoothingQuality='high';g.drawImage(img,sx,sy,sw,sh,0,0,N,N);const px=g.getImageData(0,0,N,N).data;
  const hm=new Float32Array(N*N);for(let y=0;y<N;y++){const Y0=sy+Math.floor(y*sh/N),Y1=sy+Math.min(sh-1,Math.ceil((y+1)*sh/N));for(let x=0;x<N;x++){const X0=sx+Math.floor(x*sw/N),X1=sx+Math.min(sw-1,Math.ceil((x+1)*sw/N));let v=0;for(let yy=Y0;yy<=Math.min(H-1,Y1);yy+=Math.max(1,(Y1-Y0)>>1))for(let xx=X0;xx<=Math.min(W-1,X1);xx+=Math.max(1,(X1-X0)>>1))if(hole[yy*W+xx]>.5)v=1;hm[y*N+x]=v}}
  // Loch leicht vergrößern (gegen Reste)
  const hd=boxF(hm,N,N,2);const n=N*N,x=new Float32Array(4*n);
  for(let i=0;i<n;i++){const m=hd[i]>.01?1:0;hm[i]=m;x[i]=.5-m;for(let k=0;k<3;k++)x[(k+1)*n+i]=m?0:px[i*4+k]/127.5-1}
  aiStatus('Bild wird aufgefüllt…');await new Promise(r=>setTimeout(r,20));
  const o=await s.run({x:new ort.Tensor('float32',x,[1,4,N,N])});aiStatus('');const y=o[s.outputNames[0]].data;
  const id=g.createImageData(N,N);for(let i=0;i<n;i++){for(let k=0;k<3;k++)id.data[i*4+k]=y[k*n+i]*127.5+127.5;id.data[i*4+3]=255}
  g.putImageData(id,0,0);
  // zurück in Originalgröße, nur im (weich gezeichneten) Loch
  const big=mk(sw,sh),bg=big.getContext('2d',{willReadFrequently:true});bg.imageSmoothingQuality='high';bg.drawImage(c,0,0,sw,sh);const fd=bg.getImageData(0,0,sw,sh).data;
  const og=out.getContext('2d',{willReadFrequently:true});const od=og.getImageData(sx,sy,sw,sh),O=od.data;
  const hl=new Float32Array(sw*sh);for(let yy=0;yy<sh;yy++)for(let xx=0;xx<sw;xx++)hl[yy*sw+xx]=hole[(sy+yy)*W+sx+xx]>.5?1:0;
  const hs=blurF(boxF(hl,sw,sh,1.5),sw,sh,2);
  for(let i=0;i<sw*sh;i++){const a=Math.min(1,hs[i]*2.2);if(a<=0)continue;for(let k=0;k<3;k++)O[i*4+k]=O[i*4+k]*(1-a)+fd[i*4+k]*a}
  og.putImageData(od,sx,sy);return out}

/* ---------- Bildrauschen schätzen (für passende Körnung) ---------- */
function noiseSigma(px,w,h){const n=w*h,g=grayOf(px,n),b=boxF(g,w,h,1);const v=[];
  for(let y=2;y<h-2;y+=2)for(let x=2;x<w-2;x+=2){const i=y*w+x;const gx=g[i+1]-g[i-1],gy=g[i+w]-g[i-w];if(Math.abs(gx)+Math.abs(gy)<.03)v.push(Math.abs(g[i]-b[i]))}
  if(v.length<50)return .006;v.sort((a,b)=>a-b);return Math.max(.002,Math.min(.05,v[v.length>>1]*1.48*1.15))}
function gauss(R){let u=R(),v=R();return Math.sqrt(-2*Math.log(u+1e-9))*Math.cos(6.2832*v)}

/* =========================================================
   Mode v6: Kleidung folgt den erkannten Körperteilen
   ========================================================= */
async function modePrep(){
  if(L6.prep&&L6.prep.ver===S.ver&&L6.prep.W===S.W)return L6.prep;
  const m=await matteCur(),pt=await partsCur();const seg=AI.res.seg;const F=bodyFrame();
  const W=S.W,H=S.H,n=W*H,px=pxOf(S.photo);const sw=F?F.sw:Math.max(W,H)/4;
  aiStatus('Licht und Falten werden gemessen…');await new Promise(r=>setTimeout(r,15));
  const lab=new Uint8Array(n);for(let y=0;y<H;y++){const yy=Math.min(pt.h-1,Math.floor((y+.5)*pt.h/H))*pt.w;for(let x=0;x<W;x++)lab[y*W+x]=pt.lab[yy+Math.min(pt.w-1,Math.floor((x+.5)*pt.w/W))]}
  // Rumpf-Label, das in herabhängende Arme blutet, wieder dem Arm zuordnen (Geometrie aus der Pose)
  if(F){const arms=[-1,1].map(sd=>armPts(F,sd)).filter(Boolean);const ps=F.ps;const quad=[ps[12],ps[11],ps[23],ps[24]];
    const cxq=(quad[0].x+quad[1].x+quad[2].x+quad[3].x)/4,cyq=(quad[0].y+quad[1].y+quad[2].y+quad[3].y)/4;const Q=quad.map(p=>({x:cxq+(p.x-cxq)*1.04,y:cyq+(p.y-cyq)*1.04}));
    const inQ=(x,y)=>{let c=false;for(let a=0,b=3;a<4;b=a++){const A=Q[a],B=Q[b];if(((A.y>y)!==(B.y>y))&&(x<(B.x-A.x)*(y-A.y)/(B.y-A.y)+A.x))c=!c}return c};
    if(arms.length)for(let y=0;y<H;y+=1)for(let x=0;x<W;x++){const i=y*W+x;const l0=lab[i];if(!(l0===PN.torso||isLeg(l0))||inQ(x,y))continue;if(isLeg(l0)){const t=((x-F.Nk.x)*F.d.x+(y-F.Nk.y)*F.d.y)/F.tl;if(t>.9)continue}let best=null;for(let k=0;k<arms.length;k++){const p=polyProj(arms[k],x,y);if(!best||p.d<best.d)best={p,k}}
      if(best&&best.p.d<sw*.13&&best.p.f>.12)lab[i]=best.p.f>.5?PN.larmL:PN.uarmL}}
  const Y=new Float32Array(n);for(let i=0;i<n;i++)Y[i]=.2126*s2l[px[i*4]]+.7152*s2l[px[i*4+1]]+.0722*s2l[px[i*4+2]];
  const gray=grayOf(px,n);
  const skin=seg?alphaOf(seg.skin,W,H):new Float32Array(n);
  let hair=seg?alphaOf(seg.hair,W,H):new Float32Array(n);hair=d3Guided(gray,hair,W,H,Math.max(2,Math.round(sw*.012)),1e-3);
  const face=seg?alphaOf(seg.faceSkin,W,H):new Float32Array(n);
  // Licht: Retinex (starke Kanten = Farbwechsel, werden entfernt; weiche Verläufe = Licht/Körperform)
  const sh=shadingRetinex(Y,m.a,W,H);
  // feine Falten: Verhältnis zur kantenerhaltend geglätteten Helligkeit
  const Ys=new Float32Array(n);for(let i=0;i<n;i++)Ys[i]=Math.sqrt(Y[i]);
  const base=d3Guided(gray,Ys,W,H,Math.max(2,Math.round(sw*.02)),4e-3);const fine=blurF(Ys,W,H,Math.max(1,sw*.004));
  const S0=new Float32Array(n),G=sh,src=new Uint8Array(n);let P_Gs=null;
  const ed=new Float32Array(n);for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++){const i=y*W+x;const gx=Math.log(base[i+1]+.03)-Math.log(base[i-1]+.03),gy=Math.log(base[i+W]+.03)-Math.log(base[i-W]+.03);ed[i]=Math.hypot(gx,gy)}
  const edb=blurF(ed.map(v=>v>.12?1:0),W,H,Math.max(2,sw*.012));
  // dünne Linien (Aufdruck, Nähte, Spitze) von breiten Falten trennen
  const fine2=blurF(Ys,W,H,Math.max(2,sw*.014));const thin=new Float32Array(n);for(let i=0;i<n;i++)thin[i]=Math.abs(fine[i]-fine2[i])/(fine2[i]+.08);const thinB=blurF(blurF(thin,W,H,Math.max(2,sw*.03)),W,H,Math.max(2,sw*.03));L6.thinB=thinB;
  for(let i=0;i<n;i++){const sk=skin[i]>.5;src[i]=sk?1:2;const r=(fine[i]+.05)/(base[i]+.05);const tk=Math.max(.08,Math.min(1,1-(thinB[i]-.007)/.014));const w=tk*Math.max(0,1-edb[i]*2.5)*(m.a[i]>.5?1:0)*Math.min(1,base[i]/.25);S0[i]=1+(Math.max(.78,Math.min(1.22,r*r))-1)*w}
  // Stark gemusterte alte Kleidung (Leo, Streifen, Karo): deren Struktur ist kein Faltenwurf → dämpfen
  {const swb=F?F.sw:Math.max(W,H)*.15;const dv=new Float32Array(n);for(let i=0;i<n;i++)dv[i]=Math.abs(S0[i]-1);const A=blurF(dv,W,H,swb*.05);
    for(let i=0;i<n;i++){const k=Math.max(.12,Math.min(1,1-(A[i]-.025)/.035));S0[i]=1+(S0[i]-1)*k}}
  // Übergänge alte Kleidung ↔ Haut (z. B. alter Ärmelsaum) sind Materialkanten, keine Schatten: dort weich ausgleichen
  {const swb=F?F.sw:Math.max(W,H)*.15;const sk=new Float32Array(n);for(let i=0;i<n;i++)sk[i]=src[i]===1?1:0;const skb=blurF(sk,W,H,swb*.035);const Gs=blurF(G,W,H,swb*.12);
    for(let i=0;i<n;i++){if(m.a[i]<.3)continue;const b=Math.min(1,4*skb[i]*(1-skb[i])*1.4);if(b<.04)continue;G[i]=G[i]*(1-b)+Gs[i]*b;S0[i]=1+(S0[i]-1)*(1-b)}
    P_Gs=Gs}
  // Aufdrucke/feine Muster der alten Kleidung (Schrift, Leo, Linien): hohe Feinkontrast-Energie → dort nur weiches Licht verwenden
  {const swb=F?F.sw:Math.max(W,H)*.15;const Yb=blurF(Y,W,H,Math.max(2,swb*.014));const D=new Float32Array(n);for(let i=0;i<n;i++)D[i]=Math.abs(Y[i]-Yb[i])/(Yb[i]+.03);const E=blurF(D,W,H,swb*.045);
    for(let i=0;i<n;i++){if(m.a[i]<.3)continue;const k=Math.max(0,Math.min(1,(E[i]-.07)/.09));if(k<=0)continue;G[i]=G[i]*(1-k)+P_Gs[i]*k;S0[i]=1+(S0[i]-1)*(1-k*.9)}}
  let m1=0,c1=0;for(let i=0;i<n;i+=3)if(m.a[i]>.5){m1+=Y[i];c1++}m1=c1?m1/c1:.2;const m2=m1;
  // Belichtung: Gesichtshaut als Referenz
  let fy=0,fc=0;for(let i=0;i<n;i+=2)if(face[i]>.6){fy+=Y[i];fc++}const expo=fc>40?Math.max(.45,Math.min(1.5,fy/fc/.26)):Math.max(.5,Math.min(1.4,(m1*.5+m2*.5)/.18));
  // Lichtrichtung (Bild): wo ist die Person großflächig heller?
  let lx=0,ly=0;if(F){for(let y=0;y<H;y+=4)for(let x=0;x<W;x+=4){const i=y*W+x;if(m.a[i]<.5)continue;const dx=(x-F.Nk.x)/sw,dy=(y-F.Nk.y)/sw;lx+=dx*(G[i]-1);ly+=dy*(G[i]-1)}}
  const ll=Math.hypot(lx,ly);const light=ll>1e-6?{x:lx/ll,y:ly/ll}:{x:-.5,y:-.86};
  const sigma=noiseSigma(px,W,H);aiStatus('');
  L6.prep={ver:S.ver,W,H,lab,Y,skin,hair,face,S0,G,Gs:P_Gs,src,expo,light,sigma,a:m.a,px,F};return L6.prep}

function shadingRetinex(Y,A,W,H){
  const sc=Math.min(1,300/Math.max(W,H)),w=Math.max(8,Math.round(W*sc)),h=Math.max(8,Math.round(H*sc)),n=w*h;
  const Ls=new Float32Array(n),M=new Float32Array(n),cnt=new Float32Array(n);
  for(let y=0;y<H;y++){const yy=Math.min(h-1,(y*sc)|0);for(let x=0;x<W;x++){const j=yy*w+Math.min(w-1,(x*sc)|0),i=y*W+x;Ls[j]+=Math.log(Y[i]+.004);M[j]+=A[i];cnt[j]++}}
  for(let j=0;j<n;j++){Ls[j]/=cnt[j]||1;M[j]=(M[j]/(cnt[j]||1))>.6?1:0}
  const L=boxF(Ls,w,h,1);const tau=.11;
  // Divergenz der (bereinigten) Gradienten
  const gx=new Float32Array(n),gy=new Float32Array(n);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;if(x<w-1&&M[i]&&M[i+1]){const g=L[i+1]-L[i];gx[i]=Math.abs(g)<tau?g:0}if(y<h-1&&M[i]&&M[i+w]){const g=L[i+w]-L[i];gy[i]=Math.abs(g)<tau?g:0}}
  const S=new Float32Array(n);let mean=0,c=0;for(let i=0;i<n;i++)if(M[i]){mean+=L[i];c++}mean=c?mean/c:0;for(let i=0;i<n;i++)S[i]=M[i]?0:0;
  for(let it=0;it<400;it++){for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;if(!M[i])continue;let sum=0,k=0;
      if(x>0&&M[i-1]){sum+=S[i-1]+gx[i-1];k++}if(x<w-1&&M[i+1]){sum+=S[i+1]-gx[i];k++}if(y>0&&M[i-w]){sum+=S[i-w]+gy[i-w];k++}if(y<h-1&&M[i+w]){sum+=S[i+w]-gy[i];k++}
      if(k)S[i]=S[i]*-.0+sum/k}}
  let sm=0;c=0;for(let i=0;i<n;i++)if(M[i]){sm+=S[i];c++}sm=c?sm/c:0;
  const E=new Float32Array(n);for(let i=0;i<n;i++)E[i]=M[i]?Math.exp(S[i]-sm):1;
  // außerhalb der Person auffüllen (für Ränder), dann glätten und hochskalieren
  const Eb=blurF(E.map((v,i)=>v*M[i]),w,h,3),Mb=blurF(M,w,h,3);for(let i=0;i<n;i++)if(!M[i])E[i]=Mb[i]>.01?Eb[i]/Mb[i]:1;
  const Es=boxF(E,w,h,1);const out=d3Resample(Es,w,h,W,H);for(let i=0;i<W*H;i++)out[i]=Math.max(.45,Math.min(1.7,out[i]));return out}
// Arm-/Bein-Polylinie: nächster Punkt -> Anteil entlang der Linie (0 = Schulter/Hüfte, 1 = Hand/Knöchel) und Abstand
function polyProj(P,x,y){let best=1e18,pos=0,acc=0,tot=0,sg=1;for(let k=0;k<P.length-1;k++)tot+=dist(P[k],P[k+1]);
  for(let k=0;k<P.length-1;k++){const a=P[k],b=P[k+1],vx=b.x-a.x,vy=b.y-a.y,L2=vx*vx+vy*vy||1,L=Math.sqrt(L2);let t=((x-a.x)*vx+(y-a.y)*vy)/L2;const tt=k===0?Math.max(-.6,Math.min(1,t)):Math.max(0,k===P.length-2?Math.min(1.4,t):Math.min(1,t));
    const qx=a.x+vx*tt,qy=a.y+vy*tt,d=(x-qx)*(x-qx)+(y-qy)*(y-qy);if(d<best){best=d;pos=(acc+tt*L);sg=((x-a.x)*vy-(y-a.y)*vx)>0?1:-1}acc+=L}
  return {f:pos/(tot||1),px:pos,tot,d:Math.sqrt(best),c:Math.sqrt(best)*sg}}
const NECK6={rund:{w:.17,d:.1,p:'u'},v:{w:.15,d:.42,p:'v'},u:{w:.21,d:.32,p:'u'},carre:{w:.24,d:.22,p:'sq'},herz:{st:.15,heart:1},boot:{w:.34,d:.07,p:'u'},rolli:{roll:1},neckholder:{st:.12,halter:1},schulterfrei:{st:.1},oneshoulder:{diag:1},kragen:{w:.14,d:.2,p:'v'},traeger:{st:.13,straps:1}};
const SLEEVE6={ohne:0,fluegel:.13,kurz:.3,puff:.3,ellbogen:.52,dreiviertel:.78,lang:1.02,glocke:1.02,ballon:1.02,fledermaus:1.02};
const SLEEVE_EASE={puff:.5,glocke:.35,ballon:.45,fledermaus:.6,fluegel:.5};
function topEdgeFn(neck){const N=NECK6[neck]||NECK6.rund;const n0=-.065;
  if(N.roll)return s=>Math.abs(s)<.17?-.32:-9;
  if(N.diag)return s=>s>.12?-9:.1-(s+.5)/.62*.16;
  if(N.st!=null)return s=>N.heart?N.st-.05*Math.max(0,Math.cos(Math.abs(s)/.18*Math.PI/2))+.06*Math.exp(-Math.pow(s/.05,2)):N.st;
  return s=>{const x=Math.abs(s)/N.w;if(x>=1)return -9;const pr=N.p==='v'?1-x:N.p==='sq'?(x<.82?1:(1-x)/.18):Math.sqrt(1-x*x);return n0+N.d*pr}}
function garmentKind(it){return GARMENTS.find(G=>G[0]===it.type)[2]}

function garmentCoverage(P,F,it,arms,legs){
  const W=P.W,H=P.H,lab=P.lab,A=P.a;const kind=garmentKind(it);const sw=F.sw,tl=F.tl;
  const cov=new Float32Array(W*H);
  const isTop=kind==='top'||kind==='dress',isDress=kind==='dress';
  const N=NECK6[it.neck]||NECK6.rund;const straight=isTop&&N.st!=null;
  const sleeveF=isTop&&!straight?(SLEEVE6[it.sleeve]??.3):0;const topE=topEdgeFn(it.neck);
  const len=it.len??1;let hemT=isTop?(isDress?.64:(it.type==='blazer'||it.type==='jacke'?(len||1.15):len)):9;
  const waistT=kind==='bottom'?(it.type==='rock'?.84:.88):isDress?.6:9;
  const ease=it.fit==='eng'?0:it.fit==='oversize'?.13:.035;
  // Unterteil: Bein-Anteil (Hüfte→Knie = 0..0.5, Knie→Knöchel = 0.5..1)
  const pants=it.type==='hose'||it.type==='jumpsuit';const st=it.pants;
  const legLen=pants?(st==='shorts'?.17:st==='culotte'?.72:Math.min(1.05,(it.len??2)/2)):0;
  // Rock-/Kleid-Silhouette (über Beine und Hintergrund)
  let skirtPoly=null,skirtHem=null;
  if(!pants&&(kind==='bottom'||isDress)){const sp=skirtPoly6(P,F,it,isDress,waistT);skirtPoly=sp.poly;skirtHem=sp.tHem}
  let pantPolys=null;if(pants&&['weit','schlag','culotte','jogger','gerade'].includes(st)){const lo=lowerPoly(F,it,false);pantPolys=lo.polys.slice(0,2)}
  // Weite: Körperbreite je Höhe messen und Umriss nach außen erweitern (nur über Hintergrund)
  const E=mk(W,H),eg=cx(E);eg.fillStyle='#fff';
  if(isTop){const at=F.at;const side=(sg)=>{const pts=[];let last=0;
      for(let t=-.02;t<=hemT+.001;t+=.025){let hw=0;for(let s=.05;s<1.3;s+=.012){const q=at(t,sg*s*sw);const X=Math.round(q.x),Y=Math.round(q.y);if(X<0||Y<0||X>=W||Y>=H)break;const l=lab[Y*W+X];if(l===PN.torso&&A[Y*W+X]>.5)hw=s;else if(l===255&&s>hw+.08)break}
        if(hw<.1)hw=last||.3;if(t<.16)hw=Math.min(hw,.62+Math.max(0,t)*.4);last=hw;pts.push([t,hw])}
      // glätten + Weite
      const sm=pts.map((p,i)=>{let a=0,c=0;for(let k=-2;k<=2;k++){const q=pts[Math.max(0,Math.min(pts.length-1,i+k))];a+=q[1];c++}return [p[0],a/c]});
      let drape=0;return sm.map(([t,hw])=>{let w=hw*(1+ease)+(ease?sw*.0:0)/sw+(ease>0?.012:0);if(it.fit==='oversize'){if(t>.25)drape=Math.max(drape,w);w=Math.max(w,drape*.98)}return at(t,sg*w*sw)})};
    const L=side(-1),R=side(1);eg.beginPath();[...L,...R.reverse()].forEach((q,i)=>i?eg.lineTo(q.x,q.y):eg.moveTo(q.x,q.y));eg.closePath();eg.fill()}
  if(isTop&&sleeveF>0){for(const Ap of arms){const r=resample(Ap,30);const pts=r.pts.slice(0,Math.max(2,Math.round(30*Math.min(1,sleeveF))+1));
      const ws=pts.map((p,i)=>{const a=r.pts[Math.max(0,i-1)],b=r.pts[Math.min(30,i+1)];let dx=b.x-a.x,dy=b.y-a.y;const l=Math.hypot(dx,dy)||1;dx/=l;dy/=l;let wmax=0;
        for(const sg of [-1,1]){let w=0;for(let s=1;s<sw*.4;s+=1.5){const X=Math.round(p.x-dy*s*sg),Y=Math.round(p.y+dx*s*sg);if(X<0||Y<0||X>=W||Y>=H)break;if(isArm(lab[Y*W+X]))w=s;else if(s>w+4)break}wmax=Math.max(wmax,w)}
        const f=i/30;let e=1+ease*1.4;const se=SLEEVE_EASE[it.sleeve]||0;if(it.sleeve==='puff'&&f<.32)e+=se*Math.sin(Math.min(1,f/.3)*Math.PI);if(it.sleeve==='glocke'&&f>.6)e+=(f-.6)*2.2;if(it.sleeve==='ballon'&&f>.55)e+=se*Math.sin(Math.min(1,(f-.55)/.45)*Math.PI);if(it.sleeve==='fluegel')e+=f*2.5;if(it.sleeve==='fledermaus')e+=(1-f)*1.2;
        return Math.min(sw*.2,Math.max(sw*.06,wmax))*e});
      for(let k=0;k<pts.length-1;k++){const a=pts[k],b=pts[k+1];const L=dist(a,b);const st=Math.max(1,Math.ceil(L/2));for(let j=0;j<st;j++){const f=j/st;eg.beginPath();eg.arc(a.x+(b.x-a.x)*f,a.y+(b.y-a.y)*f,ws[k]+(ws[k+1]-ws[k])*f,0,7);eg.fill()}}}}
  if(skirtPoly){eg.beginPath();skirtPoly.forEach((q,i)=>i?eg.lineTo(q.x,q.y):eg.moveTo(q.x,q.y));eg.closePath();eg.fill()}
  if(pantPolys)for(const pp of pantPolys){eg.beginPath();pp.forEach((q,i)=>i?eg.lineTo(q.x,q.y):eg.moveTo(q.x,q.y));eg.closePath();eg.fill()}
  const Ea=alphaOf(E,W,H);
  // Begrenzungsrahmen
  let x0=W,y0=H,x1=0,y1=0;for(let y=0;y<H;y+=2)for(let x=0;x<W;x+=2){const i=y*W+x;if(Ea[i]>0||(A[i]>.3&&lab[i]!==255)){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}}
  x0=Math.max(0,x0-3);y0=Math.max(0,y0-3);x1=Math.min(W-1,x1+3);y1=Math.min(H-1,y1+3);
  const at0=F.Nk,d=F.d,e=F.e;const armLenPx=arms.map(a=>{let L=0;for(let k=0;k<a.length-1;k++)L+=dist(a[k],a[k+1]);return L});
  const straps=N.straps&&isTop,halter=N.halter&&isTop;
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const i=y*W+x;const l=lab[i];const dx=x-at0.x,dy=y-at0.y;const t=(dx*d.x+dy*d.y)/tl,s=(dx*e.x+dy*e.y)/sw;let c=0;
    if(isTop){const te=topE(s);let inT=Math.min(clamp01((t-te)*tl+.5),clamp01((hemT+.025*(1-Math.min(1,s*s/.36))-t)*tl+.5));
      if(straps&&t>-.12&&t<te+.02){const ds=Math.abs(Math.abs(s)-.2);inT=Math.max(inT,clamp01((.032-ds)*sw+.5))}
      if(halter&&t>-.2&&t<te+.02){const ds=Math.abs(Math.abs(s)-(.07+(t+.2)/(te+.2)*.12));inT=Math.max(inT,clamp01((.045-ds)*sw+.5))}
      if(l===PN.torso||(isLeg(l)&&t<hemT+.05)){c=inT*A[i]}
      else if(isArm(l)&&sleeveF>0){let best=null;for(let k=0;k<arms.length;k++){const p=polyProj(arms[k],x,y);if(!best||p.d<best.d)best={...p,k}}
        const endPx=sleeveF*best.tot-best.px;c=Math.min(clamp01(endPx+.5),clamp01((t-te)*tl+.5))*A[i]}
      else if(l===PN.head&&N.roll&&t>-.32&&Math.abs(s)<.17&&P.face[i]<.4)c=A[i];
      else if(l===255||A[i]<.5){c=Math.max(c,Ea[i]*inT*(isArm(l)?0:1))}
      if(isArm(l)&&sleeveF>0)c=Math.max(c,Ea[i]*(A[i]<.5?1:0));
      if(isDress&&t>=hemT-.05){// Rockteil
        let cs=0;if(l===PN.torso||isLeg(l)||l===255||A[i]<.5||isFoot(l))cs=Ea[i];if(l===PN.torso&&t<1.2)cs=Math.max(cs,A[i]*clamp01((t-waistT)*tl+.5));c=Math.max(c,cs*clamp01((t-hemT+.05)*tl*2))}}
    else{ // Unterteil
      const inW=clamp01((t-waistT)*tl+.5);
      if(l===PN.torso)c=inW*A[i];
      else if(isLeg(l)){if(pants){let best=null;for(const Lg of legs){const p=polyProj(Lg,x,y);if(!best||p.d<best.d)best=p}c=clamp01(legLen*best.tot-best.px+.5)*A[i]}else c=Ea[i]*(A[i])}
      if(!pants&&(l===255||A[i]<.5||isFoot(l)))c=Math.max(c,Ea[i]*inW);
      if(pants&&(l===255||A[i]<.5))c=Math.max(c,Ea[i]*inW*.0);
      if(!pants&&l===PN.torso)c=Math.max(c,Ea[i]*inW)}
    cov[i]=c}
  const hm=handMask(P);for(let i=0;i<W*H;i++)if(hm[i]>0)cov[i]*=1-hm[i];
  // Treppen der Teilegrenzen glätten, Außenkontur bleibt scharf
  const sm=blurF(cov,W,H,Math.max(1.2,W/pPartsW()));for(let i=0;i<W*H;i++){if(cov[i]>0||sm[i]>0){const lim=Math.max(A[i],Ea[i]);cov[i]=Math.min(lim,cov[i]>.98&&sm[i]>.9?1:sm[i]*1.04)}}
  return {cov,x0,y0,x1,y1,hemT,waistT,sleeveF,topE,kind}}
function measureHW(P,F,t,sg,pred){const W=P.W,H=P.H;let hw=0;for(let s=.04;s<1.6;s+=.01){const q=F.at(t,sg*s*F.sw);const X=Math.round(q.x),Y=Math.round(q.y);if(X<0||Y<0||X>=W||Y>=H)break;const l=P.lab[Y*W+X];if(pred(l)&&P.a[Y*W+X]>.5)hw=s;else if(l===255&&s>hw+.1)break}return hw}
function skirtPoly6(P,F,it,isDress,waistT){
  const sw=F.sw,at=F.at;const body=l=>l===PN.torso||isLeg(l);
  const legPt=(leg,u)=>{const [Hh,K,A]=leg;if(u<=.5){const f=u/.5;return {x:Hh.x+(K.x-Hh.x)*f,y:Hh.y+(K.y-Hh.y)*f}}const f=Math.min(1.3,(u-.5)/.5);return {x:K.x+(A.x-K.x)*f,y:K.y+(A.y-K.y)*f}};
  const u=Math.max(.12,Math.min(1.08,(it.len??1)/2));const hp=[legPt(F.legL,u),legPt(F.legR,u)];
  const tH=hp.map(q=>((q.x-F.Nk.x)*F.d.x+(q.y-F.Nk.y)*F.d.y)/F.tl);const tHem=Math.max(waistT+.2,(tH[0]+tH[1])/2);
  const spread=Math.abs((hp[0].x-hp[1].x)*F.e.x+(hp[0].y-hp[1].y)*F.e.y)/2/sw;
  const fl={bleistift:.97,aline:1.38,teller:1.85,plissee:1.45,meerjungfrau:1.7,tuell:2.2,wickel:1.28}[it.skirt]||1.3;
  const side=sg=>{const wW=Math.max(.3,measureHW(P,F,waistT,sg,body));let hip=0;for(const t of [.95,1.02,1.1])hip=Math.max(hip,measureHW(P,F,t,sg,body));hip=Math.max(hip,wW*1.05,.42);
    const pts=[];const tHip=Math.min(tHem,1.08);const N=28;
    for(let k=0;k<=N;k++){const t=waistT+(tHem-waistT)*k/N;let w;
      if(t<=tHip){const f=(t-waistT)/Math.max(.01,tHip-waistT);w=wW+(hip-wW)*Math.sin(f*Math.PI/2)}
      else{const f=(t-tHip)/Math.max(.01,tHem-tHip);if(it.skirt==='meerjungfrau'){w=f<.6?hip*(1-.06*f):hip*(.96+(fl-.96)*Math.pow((f-.6)/.4,1.6))}else w=hip*(1+(fl-1)*Math.pow(f,it.skirt==='tuell'?.75:1.05))}
      w=Math.max(w,t>1.1?spread+.14:0)*(it.fit==='oversize'?1.08:1)+(it.fit==='eng'?0:.01);
      pts.push(at(t,sg*w*sw))}
    return pts};
  const L=side(-1),R=side(1);const hem=[];const a=L[L.length-1],b=R[R.length-1];for(let i=1;i<20;i++){const f=i/20;const m=at(tHem+.035,0);let p={x:(1-f)*(1-f)*a.x+2*f*(1-f)*m.x+f*f*b.x,y:(1-f)*(1-f)*a.y+2*f*(1-f)*m.y+f*f*b.y};
    if(it.skirt==='teller'||it.skirt==='tuell'){const wv=Math.sin(f*Math.PI*9)*sw*.02;p={x:p.x+F.d.x*wv,y:p.y+F.d.y*wv}}hem.push(p)}
  return {poly:[...L,...hem,...R.reverse()],tHem}}
function handMask(P){if(P.hm)return P.hm;const W=P.W,H=P.H;const c=mk(W,H),g=cx(c);g.fillStyle='#fff';g.strokeStyle='#fff';g.lineCap='round';g.lineJoin='round';
  for(const hd of (AI.res.hand||[])){if(!hd||!hd[9])continue;const hs=dist(hd[0],hd[9]);g.lineWidth=hs*.32;for(const ch of [[0,1,2,3,4],[0,5,6,7,8],[9,10,11,12],[13,14,15,16],[0,17,18,19,20],[5,9,13,17,0]]){g.beginPath();ch.forEach((k,j)=>j?g.lineTo(hd[k].x,hd[k].y):g.moveTo(hd[k].x,hd[k].y));g.stroke()}
    g.beginPath();[0,1,5,9,13,17].forEach((k,j)=>j?g.lineTo(hd[k].x,hd[k].y):g.moveTo(hd[k].x,hd[k].y));g.closePath();g.fill()}
  const a=alphaOf(c,W,H);const sk=P.skin;for(let i=0;i<W*H;i++)a[i]=a[i]>0?Math.min(1,a[i]*(.25+.75*Math.min(1,sk[i]*1.6))):0;P.hm=a;return a}
function pPartsW(){return L6.parts?L6.parts.w:640}

// Faltenhöhe (prozedural) in Körperkoordinaten
let fh_c=0;
function foldHeight(it,kind,t,s,armF,seed){let h=0;
  if(kind!=='bottom'){const hm=(it.len??1);// Zugfalten Achsel → Taille, Stauchung am Saum
    for(const sg of [-1,1]){const ax=.42*sg,at_=.27,bx=.12*sg,bt=.66;const vx=bx-ax,vt=bt-at_,L=Math.hypot(vx,vt);const u=((s-ax)*vx+(t-at_)*vt)/(L*L);if(u>0&&u<1){const dp=((s-ax)*vt-(t-at_)*vx)/L;h+=.55*Math.exp(-dp*dp/.0016)*Math.sin(u*Math.PI)}}
    const w=kind==='top'?clamp01((t-(hm-.3))/.3):0;if(w>0)h+=w*.45*Math.sin(s*23+Math.sin(s*7+seed)*1.4)*(.6+.4*Math.sin(t*31+seed));
    if(armF!=null){const c=fh_c;const fade=Math.max(0,1-Math.pow(c/.16,2));
      // Ellenbogen: V-förmige Stauchfalten; Unterarm/Oberarm: schräge, unregelmäßige Zugfalten
      const el=Math.exp(-Math.pow((armF-.5)/.1,2));h+=.45*el*fade*Math.sin(armF*55+Math.abs(c)*38+seed+Math.sin(c*29+seed)*1.2);
      h+=.18*fade*Math.sin(armF*21+c*(26+8*Math.sin(armF*9+seed))+seed*2)*(.5+.5*Math.sin(armF*7+c*11+seed*3))}}
  else{h+=.35*Math.sin(s*14+Math.sin(t*5+seed))*clamp01((t-1.05)/.4)}
  return h}

function renderGarment6(out,P,F,it,dz,arms,legs,seedIdx){
  const W=P.W,H=P.H;const cv=garmentCoverage(P,F,it,arms,legs);const cov=cv.cov;const {x0,y0,x1,y1}=cv;const bw=x1-x0+1,bh=y1-y0+1;if(bw<4||bh<4)return null;
  const M=MAT[it.mat]||MAT.baumwolle;const sw=F.sw;
  // Albedo: Farbe/Muster + Stoffstruktur + Details, ausgerichtet am Körper
  const ac=mk(bw,bh),ag=cx(ac);ag.translate(-x0,-y0);
  if(it.mode==='pattern'){const pat=makePattern(it.pattern,it.c1,it.c2,1);const pt=ag.createPattern(pat,'repeat');const s=F.sw/300*it.scale*1.4;try{pt.setTransform(new DOMMatrix().translate(F.Nk.x,F.Nk.y).rotate(Math.atan2(F.e.y,F.e.x)*57.3).scale(s))}catch(e){}ag.fillStyle=pt}else ag.fillStyle=it.c1;
  ag.fillRect(x0,y0,bw,bh);
  if(M.tex>0||it.mat==='spitze'||it.mat==='pailletten'){const tile=fabricTile(it.mat,it.c1,Math.max(.3,F.sw/420));const pt=ag.createPattern(tile,'repeat');try{pt.setTransform(new DOMMatrix().rotate(Math.atan2(F.e.y,F.e.x)*57.3))}catch(e){}
    ag.save();ag.globalCompositeOperation=it.mat==='spitze'?'source-over':'overlay';ag.globalAlpha=it.mat==='spitze'?.5:Math.min(.9,M.tex*1.6+.12);ag.fillStyle=pt;ag.fillRect(x0,y0,bw,bh);ag.restore()}
  const info={tHem:cv.hemT,b:cv.kind!=='bottom'?{neckTop:[F.at(-.06,-sw*.15),F.at(-.06,sw*.15)],neckDepth:F.at(.2,0)}:null,lo:cv.kind!=='top'?{waist:cv.waistT,legs:it.type==='hose'||it.type==='jumpsuit',hem:null}:null};
  try{drawDetails(ag,F,{it,info})}catch(e){}
  const AL=ag.getImageData(0,0,bw,bh).data;
  // Volumen (Rundung zum Rand hin)
  const cb=new Float32Array(bw*bh);for(let y=0;y<bh;y++)for(let x=0;x<bw;x++)cb[y*bw+x]=cov[(y+y0)*W+x+x0];const vol=blurF(cb,bw,bh,sw*.06);
  // Teilegrenzen (Arm vor Körper) leicht abdunkeln = Stoffschatten
  const pe=new Float32Array(bw*bh);for(let y=1;y<bh-1;y++)for(let x=1;x<bw-1;x++){const i=(y+y0)*W+x+x0;if(cov[i]<.5)continue;const a=P.lab[i],b=P.lab[i+1],c=P.lab[i+W];const gA=isArm(a)?1:a===PN.torso?2:0,gB=isArm(b)?1:b===PN.torso?2:0,gC=isArm(c)?1:c===PN.torso?2:0;if(gA&&((gB&&gB!==gA)||(gC&&gC!==gA))){let near=!arms.length;for(const Ap of arms){if(polyProj(Ap,x+x0,y+y0).d<sw*.28){near=true;break}}if(near)pe[y*bw+x]=1}}
  const peb=blurF(pe,bw,bh,Math.max(1.5,sw*.012));
  const kind=cv.kind;const fold=dz.fold,lightK=dz.light;const spec=M.spec*(.35+it.gloss*1.3);const alphaM=M.alpha||1;
  const lt=P.light;const lte={s:lt.x*F.e.x+lt.y*F.e.y,t:lt.x*F.d.x+lt.y*F.d.y};
  const R=seeded(17+seedIdx*31);const sig=P.sigma*255*.9;const seed=seedIdx*1.7+.3;
  const O=out.getImageData(x0,y0,bw,bh),D=O.data;const orig=P.px;
  const eps=.004;
  for(let y=0;y<bh;y++)for(let x=0;x<bw;x++){const li=y*bw+x,X=x+x0,Y=y+y0,i=Y*W+X;const c=cov[i];if(c<=.003)continue;
    const dx=X-F.Nk.x,dy=Y-F.Nk.y;const t=(dx*F.d.x+dy*F.d.y)/F.tl,s=(dx*F.e.x+dy*F.e.y)/sw;
    const onBody=P.a[i]>.5&&P.lab[i]!==255;let sh;
    let armF=null,armC=0;if(isArm(P.lab[i])&&arms.length){let b=null;for(const Ap of arms){const p=polyProj(Ap,X,Y);if(!b||p.d<b.d)b=p}armF=b.f;armC=b.c/sw;fh_c=armC}
    const overLeg=onBody&&kind!=='top'&&it.type!=='hose'&&it.type!=='jumpsuit'&&(isLeg(P.lab[i])||isFoot(P.lab[i])||t>cv.waistT+.25);
    if(onBody){const sk=P.src[i]===1;const s0=P.S0[i];const fk=overLeg?fold*.15:sk?fold*.25:fold*.85;const gg=overLeg&&P.Gs?P.G[i]*.35+P.Gs[i]*.65:P.G[i];sh=Math.pow(s0,fk)*Math.pow(gg,lightK*1.1)}
    else sh=Math.pow(P.G[Math.min(W*H-1,i)]||1,lightK*.6);
    // prozedurale Falten (stärker, wo darunter Haut ist)
    const amp=(onBody&&P.src[i]===1?1:.6)*fold*.12;
    if(amp>0){const h0=foldHeight(it,kind,t,s,armF,seed),hs=foldHeight(it,kind,t,s+eps,armF,seed),ht=foldHeight(it,kind,t+eps*1.3,s,armF!=null?armF+eps:null,seed);
      sh*=1+amp*(((hs-h0)/eps)*(-lte.s)+((ht-h0)/(eps*1.3))*(-lte.t))*.05+amp*h0*.35}
    // Rock: Faltenwurf ab Taille
    if((it.type==='rock'||it.type==='kleid'||it.type==='jumpsuit')&&kind!=='top'&&t>cv.waistT&&it.skirt!=='bleistift'){const fN=({aline:9,teller:16,plissee:34,meerjungfrau:10,tuell:14,wickel:8})[it.skirt]||8;const wc=F.at(cv.waistT,0);const ang=Math.atan2((X-wc.x)*F.e.x+(Y-wc.y)*F.e.y,(X-wc.x)*F.d.x+(Y-wc.y)*F.d.y);const dd=Math.hypot(X-wc.x,Y-wc.y)/sw;sh*=1+Math.sin(ang*fN*1.6+Math.sin(ang*3)*1.2)*.07*Math.min(1,Math.max(0,(dd-.2)*1.2))*(it.skirt==='plissee'?1.3:1)}
    const v=vol[li];sh*=.72+.28*Math.pow(v,.55);sh*=1-.28*peb[li];
    if(M.velvet)sh*=.82+.3*Math.pow(1-v,2);
    sh*=P.expo;
    let r=Math.min(.8,s2l[AL[li*4]])*sh,g=Math.min(.8,s2l[AL[li*4+1]])*sh,b=Math.min(.8,s2l[AL[li*4+2]])*sh;
    if(spec>0&&onBody&&P.Y[i]>.02){const hl=(overLeg?0:Math.pow(Math.max(0,P.S0[i]-1.02)*3,1.5)*spec*.9)+Math.pow(Math.max(0,(overLeg&&P.Gs?P.Gs[i]:P.G[i])-1.05),2)*spec*.6;r+=hl*.9;g+=hl*.9;b+=hl*.9}
    if(M.sparkle&&R()<.015){const s_=.4+R()*.8;r+=s_;g+=s_;b+=s_}
    const nz=gauss(R)*sig;let R8=l2s8(r)+nz,G8=l2s8(g)+nz,B8=l2s8(b)+nz;
    const al=c*alphaM;const o=li*4;D[o]=D[o]*(1-al)+R8*al;D[o+1]=D[o+1]*(1-al)+G8*al;D[o+2]=D[o+2]*(1-al)+B8*al}
  out.putImageData(O,x0,y0);
  return cv}

function renderDesign(dz){
  const pv=livePreviewCanvas(S.photo);const P=L6.prep;
  if(!P||P.ver!==S.ver||P.W!==S.W){modePrep().then(()=>liveChanged()).catch(e=>{console.error(e);toast('KI-Fehler: '+(e.message||e))});return pv}
  F_CAP=2.2;const F=bodyFrame();F_CAP=1.15;if(!F||!dz.items.length)return pv;
  const g=pv.getContext('2d',{willReadFrequently:true});
  const arms=[-1,1].map(sd=>armPts(F,sd)).filter(Boolean).map(a=>{const sh=a[0],el=a[1],wr=a[2];return [{x:sh.x+(sh.x-el.x)*.25,y:sh.y+(sh.y-el.y)*.25},sh,el,wr].slice(1)});
  const legs=[F.legL,F.legR];
  const items=dz.items.slice().sort((a,b)=>{const o=x=>garmentKind(x)==='bottom'?0:1;return dz.tuck?o(b)-o(a):o(a)-o(b)});
  const covAll=new Float32Array(P.W*P.H);
  items.forEach((it,k)=>{const cv=renderGarment6(g,P,F,it,dz,arms,legs,k);if(cv)for(let i=0;i<covAll.length;i++)if(cv.cov[i]>covAll[i])covAll[i]=cv.cov[i]});
  // Haare vor der Kleidung, Schatten der Kleidungskanten auf die Haut
  const W=P.W,H=P.H,O=g.getImageData(0,0,W,H),D=O.data,src=P.px;
  const lt=P.light,off=Math.round(F.sw*.012);const sh=new Float32Array(W*H);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){const X=Math.round(x-lt.x*off),Y=Math.round(y-lt.y*off);if(X>=0&&Y>=0&&X<W&&Y<H)sh[y*W+x]=covAll[Y*W+X]}
  const shb=blurF(sh,W,H,Math.max(2,F.sw*.018));
  for(let i=0;i<W*H;i++){const o=i*4;const c=covAll[i];
    if(c<.99&&P.a[i]>.3&&shb[i]>.01&&!(P.hm&&P.hm[i]>.05)&&!isHand(P.lab[i])){const k=1-.3*dz.shadow*shb[i]*(1-c);D[o]*=k;D[o+1]*=k;D[o+2]*=k}
    const hr=P.hair[i];if(hr>.05&&c>0){const a=Math.min(1,hr*1.15)*c;D[o]=D[o]*(1-a)+src[o]*a;D[o+1]=D[o+1]*(1-a)+src[o+1]*a;D[o+2]=D[o+2]*(1-a)+src[o+2]*a}}
  g.putImageData(O,0,0);
  return pv}
// Designer braucht die neue KI-Vorbereitung
const _aiEnsure0=aiEnsure;
aiEnsure=async function(kind){if(kind==='m6'){if(AI.res.geo!==S.geoVer){AI.res={geo:S.geoVer};AI.fm=null;AI.fmKey=null}await _aiEnsure0('pose');await _aiEnsure0('seg');await modePrep();AI.res.m6=true;return true}return _aiEnsure0(kind)};

/* =========================================================
   Hintergrund v6: Person in ein eigenes Foto einsetzen
   ========================================================= */
function rgb2lab(r,g,b){const R=s2l[r],G=s2l[g],B=s2l[b];let x=(R*.4124+G*.3576+B*.1805)/.95047,y=R*.2126+G*.7152+B*.0722,z=(R*.0193+G*.1192+B*.9505)/1.08883;
  const f=t=>t>.008856?Math.cbrt(t):7.787*t+16/116;x=f(x);y=f(y);z=f(z);return [116*y-16,500*(x-y),200*(y-z)]}
function lab2rgb(L,a,b,o,k){let y=(L+16)/116,x=a/500+y,z=y-b/200;const fi=t=>{const t3=t*t*t;return t3>.008856?t3:(t-16/116)/7.787};x=fi(x)*.95047;y=fi(y);z=fi(z)*1.08883;
  o[k]=l2s8(x*3.2406+y*-1.5372+z*-.4986);o[k+1]=l2s8(x*-.9689+y*1.8758+z*.0415);o[k+2]=l2s8(x*.0557+y*-.204+z*1.057)}
function regionStats(d,w,h,x0,y0,x1,y1,wfn){let n=0,mL=0,ma=0,mb=0,sL=0;x0=Math.max(0,x0|0);y0=Math.max(0,y0|0);x1=Math.min(w-1,x1|0);y1=Math.min(h-1,y1|0);const st=Math.max(1,Math.round(Math.sqrt((x1-x0+1)*(y1-y0+1)/40000)));
  for(let y=y0;y<=y1;y+=st)for(let x=x0;x<=x1;x+=st){const i=(y*w+x)*4;const wt=wfn?wfn(x,y,i):1;if(wt<=0)continue;const L=rgb2lab(d[i],d[i+1],d[i+2]);n+=wt;mL+=L[0]*wt;ma+=L[1]*wt;mb+=L[2]*wt;sL+=L[0]*L[0]*wt}
  if(n<1)return null;mL/=n;ma/=n;mb/=n;return {L:mL,a:ma,b:mb,sd:Math.sqrt(Math.max(1,sL/n-mL*mL))}}

const PLACE0=()=>({x:.5,y:1,scale:1,flip:false,harm:.7,wrap:.5,shadow:.65,blur:0,grain:1,lightX:null});
async function placeStart(bgCanvas){
  // Quelle = aktuelles Foto (mit Person)
  busy(true,'Person wird haargenau freigestellt…');
  try{await aiEnsure('pose');const m=await matteCur();
    const W=S.W,H=S.H;let x0=W,y0=H,x1=-1,y1=-1;for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(m.a[y*W+x]>.08){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}
    if(x1<0)throw new Error('Keine Person gefunden');
    const pad=4;x0=Math.max(0,x0-pad);y0=Math.max(0,y0-pad);x1=Math.min(W-1,x1+pad);y1=Math.min(H-1,y1+pad);const pw=x1-x0+1,ph=y1-y0+1;
    const pc=mk(pw,ph),pg=pc.getContext('2d',{willReadFrequently:true});const id=pg.createImageData(pw,ph);
    for(let y=0;y<ph;y++)for(let x=0;x<pw;x++){const i=(y+y0)*W+x+x0,o=(y*pw+x)*4;id.data[o]=m.fg[i*4];id.data[o+1]=m.fg[i*4+1];id.data[o+2]=m.fg[i*4+2];id.data[o+3]=m.a[i]*255}
    pg.putImageData(id,0,0);
    const ps=AI.res.pose&&AI.res.pose.pts;const feet=ps?[27,28,29,30,31,32].map(k=>ps[k]).filter(p=>p&&p.v>.45&&p.y<H-3):[];
    const cutBottom=y1>=H-3;const src={c:pc,w:pw,h:ph,x0,y0,cutBottom,feet:feet.map(p=>({x:p.x-x0,y:p.y-y0})),sigma:noiseSigma(pxOf(S.photo),W,H),orig:copyCanvas(S.photo)};
    const bg=bgCanvas;const B=bg.width,BH=bg.height;
    const P=PLACE0();P.src=src;P.bg=bg;P.bgSigma=noiseSigma(pxOf(bg),B,BH);
    // Startgröße: ganze Person ~ 70 % Bildhöhe, angeschnittene Person füllt von unten
    P.scale=cutBottom?Math.min(BH*.88/ph,B*.9/pw):Math.min(BH*.7/ph,B*.8/pw);P.x=.5;P.y=cutBottom?1:.92;
    snapshot();L6.place=P;S.photo=mk(B,BH);S.W=B;S.H=BH;S.orig=copyCanvas(bg);S.mask=null;S.bg={type:'none'};S.geoVer++;
    placeRender(true);touch();fitView();busy(false);return true}
  catch(e){console.error(e);busy(false);toast('Einsetzen nicht möglich: '+(e.message||e));return false}}

function placeRect(P){const s=P.scale,src=P.src;const pw=src.w*s,ph=src.h*s;const X=P.x*P.bg.width,Y=P.y*P.bg.height;return {x:X-pw/2,y:Y-ph,w:pw,h:ph,X,Y}}
let _plBlur=null;
function placeRender(full){
  const P=L6.place;if(!P)return;const bg=P.bg,W=bg.width,H=bg.height;const g=S.photo.getContext('2d',{willReadFrequently:true});
  // Hintergrund (optional weicher = Schärfentiefe)
  let base=bg;if(P.blur>0){const k=P.blur.toFixed(2);if(!_plBlur||_plBlur.k!==k||_plBlur.bg!==bg)_plBlur={k,bg,c:blurCanvas(bg,Math.max(W,H)*.012*P.blur)};base=_plBlur.c}
  g.globalCompositeOperation='copy';g.drawImage(base,0,0);g.globalCompositeOperation='source-over';
  const r=placeRect(P);
  const lay=mk(W,H),lg=lay.getContext('2d',{willReadFrequently:true});lg.imageSmoothingQuality='high';
  lg.save();if(P.flip){lg.translate(r.x+r.w,r.y);lg.scale(-1,1);lg.drawImage(P.src.c,0,0,r.w,r.h)}else lg.drawImage(P.src.c,r.x,r.y,r.w,r.h);lg.restore();
  if(!full){g.drawImage(lay,0,0);return}
  const bx0=Math.max(0,Math.floor(r.x)),by0=Math.max(0,Math.floor(r.y)),bx1=Math.min(W,Math.ceil(r.x+r.w)),by1=Math.min(H,Math.ceil(r.y+r.h));const bw=bx1-bx0,bh=by1-by0;if(bw<2||bh<2)return;
  const bd=pxOf(base);
  // Licht- und Farbumgebung rund um die Person
  const env=regionStats(bd,W,H,r.x-r.w*.6,r.y-r.h*.1,r.x+r.w*1.6,r.y+r.h*1.05);
  const LD=lg.getImageData(bx0,by0,bw,bh),D=LD.data;
  const per=regionStats(D,bw,bh,0,0,bw-1,bh-1,(x,y,i)=>D[i+3]>200?1:0);
  // Lichtrichtung im Hintergrund: hellere Seite
  const left=regionStats(bd,W,H,r.x-r.w*.8,r.y,r.x,r.y+r.h),right=regionStats(bd,W,H,r.x+r.w,r.y,r.x+r.w*1.8,r.y+r.h),top=regionStats(bd,W,H,r.x-r.w*.5,0,r.x+r.w*1.5,Math.max(1,r.y));
  let lx=left&&right?(right.L-left.L)/30:0;lx=Math.max(-1,Math.min(1,lx));if(P.lightX!=null)lx=P.lightX;P._lx=lx;
  const k=P.harm;
  if(env&&per){const dL=(env.L-per.L),da=(env.a-per.a),db=(env.b-per.b);const cs=Math.max(.75,Math.min(1.25,env.sd/per.sd));
    for(let y=0;y<bh;y++)for(let x=0;x<bw;x++){const o=(y*bw+x)*4;if(D[o+3]===0)continue;const L=rgb2lab(D[o],D[o+1],D[o+2]);
      let L2=per.L+(L[0]-per.L)*(1+(cs-1)*k*.5)+dL*k*.45;const gx=((x+bx0)-(r.x+r.w/2))/r.w;L2*=1+gx*lx*.12*k;
      lab2rgb(Math.max(0,Math.min(100,L2)),L[1]+da*k*.42,L[2]+db*k*.42,D,o)}}
  // Lichtsaum: Licht des Hintergrunds legt sich um die Kanten
  if(P.wrap>0){const al=new Float32Array(bw*bh);for(let i=0;i<bw*bh;i++)al[i]=D[i*4+3]/255;const ab=blurF(al,bw,bh,Math.max(2,Math.max(r.w,r.h)*.012));
    const bb=blurCanvas(base,Math.max(W,H)*.02);const BB=bb.getContext('2d',{willReadFrequently:true}).getImageData(bx0,by0,bw,bh).data;
    for(let i=0;i<bw*bh;i++){const a=al[i];if(a<=0)continue;const w=Math.min(1,Math.max(0,(1-ab[i])*2.2))*a*P.wrap*.75;if(w<=0)continue;const o=i*4;for(let c=0;c<3;c++){const s=255-(255-D[o+c])*(255-BB[o+c])/255;D[o+c]=D[o+c]*(1-w)+s*w}}}
  // Körnung angleichen
  const sp=P.src.sigma*Math.min(1,P.scale),sb=P.bgSigma*(P.blur>0?.6:1);const add=Math.sqrt(Math.max(0,sb*sb-sp*sp))*255*P.grain;
  if(add>.3){const R=seeded(7);for(let i=0;i<bw*bh;i++){const o=i*4;if(!D[o+3])continue;const nz=gauss(R)*add;D[o]+=nz;D[o+1]+=nz*.97;D[o+2]+=nz*1.03}}
  // Schärfe angleichen: vergrößerte Person ist weicher als der Hintergrund -> leicht nachschärfen; verkleinerte bleibt
  lg.putImageData(LD,bx0,by0);
  // Schatten
  if(P.shadow>0&&!P.src.cutBottom&&P.src.feet.length){const sc=P.scale;const ft=P.src.feet.map(p=>({x:P.flip?r.x+r.w-p.x*sc:r.x+p.x*sc,y:r.y+p.y*sc}));
    let fx0=1e9,fx1=-1e9,fy=0;for(const p of ft){fx0=Math.min(fx0,p.x);fx1=Math.max(fx1,p.x);fy=Math.max(fy,p.y)}const fcx=(fx0+fx1)/2;const span=Math.max(fx1-fx0,r.w*.25);
    const sh=mk(W,H),sg=cx(sh);
    // geworfener Schatten: Silhouette flach auf den Boden gelegt, vom Licht weg
    // Gegenlicht (Himmel/Hintergrund heller als die Umgebung der Person): Schatten fällt nach vorne zur Kamera;
    // sonst fällt er nach hinten und ist fast ganz verdeckt → nur ein schwacher, kurzer Rest
    const back=top&&env&&top.L>env.L+6;const shx=-lx*.9,sy=back?-.3:.12;sg.save();sg.setTransform(1,0,-shx*sy,sy,shx*sy*fy,(1-sy)*fy);sg.globalAlpha=(back?.5:.3)*P.shadow;
    const sil=mk(W,H),sl=cx(sil);sl.drawImage(lay,0,0);sl.globalCompositeOperation='source-in';sl.fillStyle='#000';sl.fillRect(0,0,W,H);sg.drawImage(sil,0,0);sg.restore();
    // Schatten wird mit Abstand zu den Füßen weicher und heller
    {const fade=sg.createLinearGradient(0,fy-r.h*.06,0,fy+(back?r.h*.3:-r.h*.12));fade.addColorStop(0,'rgba(0,0,0,1)');fade.addColorStop(1,'rgba(0,0,0,0)');sg.globalCompositeOperation='destination-in';sg.fillStyle=fade;sg.fillRect(0,0,W,H);sg.globalCompositeOperation='source-over'}
    const shb=blurCanvas(sh,Math.max(2,span*.1));
    // Kontaktschatten direkt unter den Füßen
    const cs=mk(W,H),cg=cx(cs);cg.save();cg.translate(fcx,fy);cg.scale(1,.16);const gr=cg.createRadialGradient(0,0,0,0,0,span*.85);gr.addColorStop(0,`rgba(0,0,0,${.6*P.shadow})`);gr.addColorStop(.6,`rgba(0,0,0,${.25*P.shadow})`);gr.addColorStop(1,'rgba(0,0,0,0)');cg.fillStyle=gr;cg.beginPath();cg.arc(0,0,span*.85,0,7);cg.fill();cg.restore();
    g.save();g.globalAlpha=.85;g.drawImage(shb,0,0);g.globalAlpha=1;g.drawImage(cs,0,0);g.restore()}
  g.drawImage(lay,0,0)}

let _plRAF=0,_plFull=0;
function placeUpdate(full){if(_plRAF)return;_plRAF=requestAnimationFrame(()=>{_plRAF=0;placeRender(false);touch();clearTimeout(_plFull);_plFull=setTimeout(()=>{placeRender(true);touch()},full?0:180)})}
function placeTool(){return {id:'bgPlace',name:'In eigenes Foto',ai:true,noCursor:true,
  panel:(el)=>buildPlace(el),
  down:(p)=>{const P=L6.place;if(!P||P.bg.width!==S.W)return;P._d={p,x:P.x,y:P.y}},
  move:(p)=>{const P=L6.place;if(!P||!P._d)return;const d=P._d;P.x=d.x+(p.x-d.p.x)/S.W;P.y=P.src.cutBottom?1:d.y+(p.y-d.p.y)/S.H;placeUpdate()},
  up:()=>{const P=L6.place;if(P){P._d=null;placeUpdate(true)}}}}
const _bgIn=h('input',{type:'file',accept:'image/*',hidden:''});document.body.appendChild(_bgIn);
_bgIn.addEventListener('change',e=>{const f=e.target.files[0];e.target.value='';if(!f)return;loadImageFile(f,async im=>{const m=SET.res,sc=Math.min(1,m/Math.max(im.naturalWidth,im.naturalHeight));const c=mk(im.naturalWidth*sc,im.naturalHeight*sc);const g=cx(c);g.imageSmoothingQuality='high';g.drawImage(im,0,0,c.width,c.height);
  const P=L6.place;if(P&&P.bg.width===S.W&&P.bg.height===S.H){// nur Hintergrund tauschen
    snapshot();P.bg=c;P.bgSigma=noiseSigma(pxOf(c),c.width,c.height);S.photo=mk(c.width,c.height);S.W=c.width;S.H=c.height;S.orig=copyCanvas(c);S.geoVer++;placeRender(true);touch();fitView()}
  else await placeStart(c);refreshPanel()})});
function buildPlace(el){const P=L6.place;const active=P&&P.bg.width===S.W&&P.bg.height===S.H;
  if(!active){el.append(note('<b>Setz dich in ein echtes Foto.</b> Wähle ein Bild (z. B. Strand, Stadt, Zimmer). Die Person wird haargenau freigestellt, Licht, Farbe und Körnung werden angeglichen und ein passender Schatten gesetzt. Danach mit dem Finger verschieben.'),
      h('div',{class:'btns'},btn('Hintergrundbild wählen',()=>_bgIn.click(),true,ICONS.bg)));return}
  el.append(note('Person mit dem Finger verschieben. Größe und Licht unten anpassen.'),
    slider('Größe',P.scale,P.scale*.25,P.scale*2.5,.001,v=>{P.scale=v;placeUpdate()},{fmt:v=>Math.round(v/P.scale*100)+' %'}),
    slider('Licht & Farbe angleichen',P.harm,0,1,.01,v=>{P.harm=v;placeUpdate()}),
    slider('Lichtsaum an den Kanten',P.wrap,0,1,.01,v=>{P.wrap=v;placeUpdate()}),
    slider('Lichtrichtung',P.lightX??P._lx??0,-1,1,.01,v=>{P.lightX=v;placeUpdate()},{center:true,fmt:v=>v<-.15?'links':v>.15?'rechts':'oben'}),
    P.src.cutBottom?note('Die Person ist im Foto unten angeschnitten, daher steht sie am unteren Bildrand und wirft keinen Bodenschatten.'):slider('Bodenschatten',P.shadow,0,1,.01,v=>{P.shadow=v;placeUpdate()}),
    slider('Hintergrund unscharf',P.blur,0,1.5,.01,v=>{P.blur=v;placeUpdate()}),
    slider('Körnung angleichen',P.grain,0,1.5,.01,v=>{P.grain=v;placeUpdate()}),
    h('div',{class:'btns'},btn('Spiegeln',()=>{P.flip=!P.flip;placeUpdate(true)}),btn('Anderes Bild',()=>_bgIn.click()),btn('Mitte',()=>{P.x=.5;placeUpdate(true)})))}

/* =========================================================
   Nagelstudio v6
   ========================================================= */
// 1) Hände auch klein im Ganzkörperfoto finden: Ausschnitte um die Handgelenke vergrößert prüfen
async function handsDeep(){
  const base=AI.res.hand||[];await _aiEnsure0('pose');const ps=AI.res.pose&&AI.res.pose.pts;if(!ps)return base;
  const task=await createTask('hand');const found=base.slice();const W=S.W,H=S.H;
  for(const [w,ix,px] of [[15,19,17],[16,20,18]]){const Wr=ps[w];if(!Wr||Wr.v<.25)continue;
    if(found.some(hd=>hd&&hd[0]&&dist(hd[0],Wr)<dist(ps[11],ps[12])*.25))continue;
    const I=ps[ix]&&ps[ix].v>.2?ps[ix]:Wr;const hs=Math.max(dist(Wr,I)*2.6,dist(ps[11],ps[12])*.42,24);
    const c={x:Wr.x+(I.x-Wr.x)*.6,y:Wr.y+(I.y-Wr.y)*.6};const side=hs*2.1;
    const sx=c.x-side/2,sy=c.y-side/2;const N=384;const cv=mk(N,N),g=cv.getContext('2d');g.fillStyle='#808080';g.fillRect(0,0,N,N);g.imageSmoothingQuality='high';g.drawImage(S.photo,sx,sy,side,side,0,0,N,N);
    for(const rot of [0,1,3,2]){let r;try{const c2=rot?(()=>{const t=mk(N,N),tg=t.getContext('2d');tg.translate(N/2,N/2);tg.rotate(rot*Math.PI/2);tg.drawImage(cv,-N/2,-N/2);return t})():cv;r=task.detect(c2)}catch(e){r=null}
      if(r&&r.landmarks&&r.landmarks.length){const hd0=r.handedness||r.handednesses||[];const l=r.landmarks[0];
        const pts=l.map(p=>{let X=p.x*N-N/2,Y=p.y*N-N/2;const a=-rot*Math.PI/2;const ox=X*Math.cos(a)-Y*Math.sin(a)+N/2,oy=X*Math.sin(a)+Y*Math.cos(a)+N/2;return {x:sx+ox/N*side,y:sy+oy/N*side,z:(p.z||0)*side}});
        pts.side=(hd0[0]&&hd0[0][0]&&hd0[0][0].categoryName)||'';if(dist(pts[0],Wr)<hs*1.2){found.push(pts);break}}}}
  return found}
const _aiEnsure1=aiEnsure;
aiEnsure=async function(kind){if(kind==='hand'){if(AI.res.geo!==S.geoVer){AI.res={geo:S.geoVer};AI.fm=null;AI.fmKey=null}if(AI.res.handDeep&&AI.res.hand!==undefined)return AI.res.hand;await _aiEnsure1('hand');try{aiStatus('Hände werden gesucht…');AI.res.hand=await handsDeep();AI.res.handDeep=true}catch(e){console.error(e)}finally{aiStatus('')}return AI.res.hand}return _aiEnsure1(kind)};

// 2) 50 Vorlagen als Zonen ("Malen nach Zahlen"). Koordinaten: x = Nagelhaut→Spitze (0..Lt), y = quer (-hw..hw)
const NZ_PAL=['#f4d9d4','#fbf8f4','#111111','#c8102e','#e8708a','#f2b8c6','#e8c25a','#c0c0c8','#5b2a86','#2a4a9a','#2f8a6a','#8fd3ff','#ff7a59','#ffd36b','#6e0f22','#e6c3a8','#8a5a44','#b8a1ff','#ffffff','#2e1c16','#a3e4d7','#f7a8c8','#d2485e','#3a3a3a'];
function NZ(Lt,hw){const P=()=>new Path2D();const X=u=>u*Lt,Yv=v=>v*hw;const z={
  all:()=>{const p=P();p.rect(-hw,-hw*1.4,Lt+hw*2,hw*2.8);return p},
  tip:(d,c=.5)=>{const p=P();const x=X(1-d);p.moveTo(x,-hw*1.4);p.quadraticCurveTo(x-Lt*d*c*2,0,x,hw*1.4);p.lineTo(Lt+hw,hw*1.4);p.lineTo(Lt+hw,-hw*1.4);p.closePath();return p},
  vtip:(d)=>{const p=P();p.moveTo(Lt+hw,-hw*1.4);p.lineTo(X(1-d),0);p.lineTo(Lt+hw,hw*1.4);p.closePath();return p},
  moon:(r)=>{const p=P();p.ellipse(0,0,X(r),hw*.78,0,-Math.PI/2,Math.PI/2);p.closePath();return p},
  band:(u0,u1)=>{const p=P();p.rect(X(u0),-hw*1.4,X(u1)-X(u0),hw*2.8);return p},
  vband:(v0,v1)=>{const p=P();p.rect(-hw,Yv(v0),Lt+hw*2,Yv(v1)-Yv(v0));return p},
  diag:(u,w,k=1)=>{const p=P();const a=X(u),b=X(w);p.moveTo(a-hw*k,-hw*1.4);p.lineTo(a+b-hw*k,-hw*1.4);p.lineTo(a+b+hw*k,hw*1.4);p.lineTo(a+hw*k,hw*1.4);p.closePath();return p},
  half:(side)=>{const p=P();p.rect(-hw,side<0?-hw*1.4:0,Lt+hw*2,hw*1.4);return p},
  dhalf:()=>{const p=P();p.moveTo(-hw,-hw*1.4);p.lineTo(Lt+hw,-hw*1.4);p.lineTo(Lt+hw,hw*1.4);p.closePath();return p},
  dot:(u,v,r)=>{const p=P();p.arc(X(u),Yv(v),r*hw,0,7);return p},
  dots:(list,r)=>{const p=P();for(const [u,v] of list){p.moveTo(X(u)+r*hw,Yv(v));p.arc(X(u),Yv(v),r*hw,0,7)}return p},
  heart:(u,v,s)=>{const p=P();const x=X(u),y=Yv(v),r=s*hw;// Spitze zeigt zur Nagelhaut
    p.moveTo(x-r*.9,y);p.bezierCurveTo(x-r*.2,y-r*.15,x+r*.2,y-r*1.1,x+r*.75,y-r*.55);p.bezierCurveTo(x+r*1.1,y-r*.2,x+r*.9,y+r*.05,x+r*.6,y);p.bezierCurveTo(x+r*.9,y-r*.05,x+r*1.1,y+r*.2,x+r*.75,y+r*.55);p.bezierCurveTo(x+r*.2,y+r*1.1,x-r*.2,y+r*.15,x-r*.9,y);p.closePath();return p},
  star:(u,v,s,n=5,inn=.45)=>{const p=P();for(let k=0;k<n*2;k++){const a=-Math.PI/2+k*Math.PI/n,r=(k%2?inn:1)*s*hw;const x=X(u)+Math.sin(a)*r,y=Yv(v)+Math.cos(a)*r;k?p.lineTo(x,y):p.moveTo(x,y)}p.closePath();return p},
  petals:(u,v,s,n=5)=>{const p=P();for(let k=0;k<n;k++){const a=k*2*Math.PI/n;const cx_=X(u)+Math.cos(a)*s*hw*.55,cy_=Yv(v)+Math.sin(a)*s*hw*.55;p.moveTo(cx_+s*hw*.42,cy_);p.ellipse(cx_,cy_,s*hw*.42,s*hw*.3,a,0,7)}return p},
  wave:(u,amp,f,below)=>{const p=P();p.moveTo(-hw,below?hw*1.4:-hw*1.4);for(let k=0;k<=24;k++){const v=-1.4+2.8*k/24;p.lineTo(X(u)+Math.sin(v*f)*amp*Lt,v*hw)}p.lineTo(below?-hw:Lt+hw,hw*1.4);p.lineTo(below?-hw:Lt+hw,-hw*1.4);p.closePath();return p},
  chevron:(u,w)=>{const p=P();const a=X(u),b=X(u+w);p.moveTo(a,-hw*1.4);p.lineTo(a+hw*.9,0);p.lineTo(a,hw*1.4);p.lineTo(b,hw*1.4);p.lineTo(b+hw*.9,0);p.lineTo(b,-hw*1.4);p.closePath();return p},
  tri:(pts)=>{const p=P();pts.forEach(([u,v],k)=>k?p.lineTo(X(u),Yv(v)):p.moveTo(X(u),Yv(v)));p.closePath();return p},
  blobs:(seed,n,r)=>{const R=seeded(seed);const p=P();for(let k=0;k<n;k++){const x=X(.1+R()*.85),y=Yv(R()*2-1),rr=r*hw*(.6+R()*.8);p.moveTo(x+rr,y);for(let a=0;a<=6.3;a+=.5){const q=rr*(.75+R()*.45);p.lineTo(x+Math.cos(a)*q,y+Math.sin(a)*q)}p.closePath()}return p},
  rings:(seed,n,r)=>{const R=seeded(seed);const p=P();for(let k=0;k<n;k++){const x=X(.12+R()*.8),y=Yv(R()*2-1),rr=r*hw*(.6+R()*.7);for(let j=0;j<4;j++){const a0=j*1.6+R(),a1=a0+.9;p.moveTo(x+Math.cos(a0)*rr,y+Math.sin(a0)*rr);p.arc(x,y,rr,a0,a1);p.arc(x,y,rr*.72,a1,a0,true);p.closePath()}}return p},
  stripes:(n,w,ang=0,off=0)=>{const p=P();for(let k=0;k<n;k++){const u=(k+.5+off)/n;const x=X(u);const d=Math.tan(ang)*hw*1.4;p.moveTo(x-w*Lt/2-d,-hw*1.4);p.lineTo(x+w*Lt/2-d,-hw*1.4);p.lineTo(x+w*Lt/2+d,hw*1.4);p.lineTo(x-w*Lt/2+d,hw*1.4);p.closePath()}return p},
  check:(n)=>{const p=P();const s=hw*2/n;for(let i=-1;i<Lt/s+1;i++)for(let j=-n;j<n;j++)if((i+j)%2===0)p.rect(i*s,j*s/1,s,s);return p},
  leaf:(u,v,s,ang)=>{const p=P();const x=X(u),y=Yv(v),r=s*hw;const c=Math.cos(ang),sn=Math.sin(ang);const T=(a,b)=>[x+a*c-b*sn,y+a*sn+b*c];const [a0,b0]=T(-r,0),[a1,b1]=T(0,-r*.45),[a2,b2]=T(r,0),[a3,b3]=T(0,r*.45);p.moveTo(a0,b0);p.quadraticCurveTo(a1,b1,a2,b2);p.quadraticCurveTo(a3,b3,a0,b0);p.closePath();return p},
  bolt:(u,s)=>{const p=P();const x=X(u),r=s*hw;[[x-r*1.2,-r*.2],[x-r*.1,-r*.6],[x+.05*r,-r*.15],[x+r*1.2,r*.25],[x+r*.1,r*.6],[x-.05*r,r*.12]].forEach(([a,b],k)=>k?p.lineTo(a,b):p.moveTo(a,b));p.closePath();return p},
  arc:(u,r0,r1)=>{const p=P();p.arc(X(u),0,r1*hw,-Math.PI/2,Math.PI/2);p.arc(X(u),0,r0*hw,Math.PI/2,-Math.PI/2,true);p.closePath();return p},
  cherry:(u,v,s)=>{const p=P();for(const dv of [-.35,.35]){p.moveTo(X(u)+s*hw*.35,Yv(v+dv*s));p.arc(X(u),Yv(v+dv*s),s*hw*.35,0,7)}return p}};return z}
// [Name, Zonen-Funktion (z)=>[[Pfad, Standardfarbe],...]]
const NZ_DESIGNS=[
 ['Klassik French',z=>[[z.all(),'#f4d9d4'],[z.tip(.24),'#fbf8f4']]],
 ['French farbig',z=>[[z.all(),'#f4d9d4'],[z.tip(.26),'#c8102e']]],
 ['Tiefes French',z=>[[z.all(),'#f6e3de'],[z.tip(.42,.7),'#111111']]],
 ['V-French',z=>[[z.all(),'#f4d9d4'],[z.vtip(.45),'#e8708a']]],
 ['Doppel-French',z=>[[z.all(),'#f4d9d4'],[z.tip(.32),'#e8c25a'],[z.tip(.2),'#fbf8f4']]],
 ['Halbmond',z=>[[z.all(),'#6e0f22'],[z.moon(.32),'#f4d9d4']]],
 ['Halbmond + Spitze',z=>[[z.all(),'#fbf8f4'],[z.moon(.3),'#111111'],[z.tip(.2),'#111111']]],
 ['Zweifarbig längs',z=>[[z.all(),'#f2b8c6'],[z.half(1),'#5b2a86']]],
 ['Zweifarbig diagonal',z=>[[z.all(),'#8fd3ff'],[z.dhalf(),'#fbf8f4']]],
 ['Drei Blöcke',z=>[[z.all(),'#ffd36b'],[z.band(.33,.66),'#ff7a59'],[z.band(.66,1.2),'#c8102e']]],
 ['Querstreifen',z=>[[z.all(),'#fbf8f4'],[z.stripes(4,.09),'#2a4a9a']]],
 ['Längsstreifen',z=>[[z.all(),'#111111'],[z.vband(-.12,.12),'#e8c25a'],[z.vband(-.6,-.45),'#e8c25a'],[z.vband(.45,.6),'#e8c25a']]],
 ['Diagonal-Streifen',z=>[[z.all(),'#f2b8c6'],[z.stripes(4,.08,.6),'#fbf8f4']]],
 ['Ein Streifen gold',z=>[[z.all(),'#111111'],[z.diag(.45,.07),'#e8c25a']]],
 ['Chevron',z=>[[z.all(),'#a3e4d7'],[z.chevron(.45,.14),'#fbf8f4']]],
 ['Doppel-Chevron',z=>[[z.all(),'#2e1c16'],[z.chevron(.3,.1),'#e6c3a8'],[z.chevron(.6,.1),'#e8c25a']]],
 ['Punkte',z=>[[z.all(),'#c8102e'],[z.dots([[.25,-.45],[.25,.45],[.5,0],[.75,-.45],[.75,.45]],.18),'#fbf8f4']]],
 ['Mini-Punkte',z=>[[z.all(),'#fbf8f4'],[z.dots([[.15,0],[.3,-.5],[.3,.5],[.45,0],[.6,-.5],[.6,.5],[.75,0],[.9,-.5],[.9,.5]],.1),'#111111']]],
 ['Großer Punkt',z=>[[z.all(),'#f4d9d4'],[z.dot(.55,0,.55),'#c8102e']]],
 ['Punkt-Spitze',z=>[[z.all(),'#f4d9d4'],[z.tip(.22),'#111111'],[z.dot(.45,0,.18),'#111111']]],
 ['Herz',z=>[[z.all(),'#f7a8c8'],[z.heart(.5,0,.6),'#c8102e']]],
 ['Herzchen',z=>[[z.all(),'#fbf8f4'],[z.heart(.3,-.35,.3),'#e8708a'],[z.heart(.62,.35,.3),'#c8102e']]],
 ['Herz-French',z=>[[z.all(),'#f4d9d4'],[z.tip(.24),'#c8102e'],[z.heart(.45,0,.35),'#c8102e']]],
 ['Stern',z=>[[z.all(),'#2a4a9a'],[z.star(.5,0,.6),'#e8c25a']]],
 ['Sternenhimmel',z=>[[z.all(),'#111111'],[z.star(.3,-.3,.3),'#e8c25a'],[z.star(.65,.35,.25),'#fbf8f4'],[z.dots([[.5,-.5],[.82,-.2],[.2,.45]],.06),'#fbf8f4']]],
 ['Mond & Sterne',z=>[[z.all(),'#2e1c16'],[z.arc(.4,.35,.55),'#e8c25a'],[z.star(.75,.2,.22),'#fbf8f4']]],
 ['Blume',z=>[[z.all(),'#8fd3ff'],[z.petals(.52,0,.75),'#fbf8f4'],[z.dot(.52,0,.2),'#ffd36b']]],
 ['Gänseblümchen',z=>[[z.all(),'#f2b8c6'],[z.petals(.35,-.25,.45,6),'#fbf8f4'],[z.dot(.35,-.25,.12),'#ffd36b'],[z.petals(.7,.35,.38,6),'#fbf8f4'],[z.dot(.7,.35,.1),'#ffd36b']]],
 ['Blätter',z=>[[z.all(),'#fbf8f4'],[z.leaf(.4,-.2,.4,.6),'#2f8a6a'],[z.leaf(.65,.25,.4,-.5),'#2f8a6a']]],
 ['Kirschen',z=>[[z.all(),'#fbf8f4'],[z.cherry(.6,0,.6),'#c8102e'],[z.leaf(.35,.1,.25,.3),'#2f8a6a']]],
 ['Blitz',z=>[[z.all(),'#111111'],[z.bolt(.52,.55),'#ffd36b']]],
 ['Regenbogen',z=>[[z.all(),'#a3e4d7'],[z.arc(.0,.75,.95),'#c8102e'],[z.arc(.0,.55,.75),'#ff7a59'],[z.arc(.0,.35,.55),'#ffd36b']]],
 ['Wellen',z=>[[z.all(),'#8fd3ff'],[z.wave(.5,.06,3),'#2a4a9a'],[z.wave(.75,.05,4),'#fbf8f4']]],
 ['Welle Spitze',z=>[[z.all(),'#f4d9d4'],[z.wave(.72,.05,3.5),'#5b2a86']]],
 ['Karo',z=>[[z.all(),'#fbf8f4'],[z.check(3),'#111111']]],
 ['Leo',z=>[[z.all(),'#e6c3a8'],[z.blobs(11,9,.22),'#8a5a44'],[z.rings(11,9,.3),'#2e1c16']]],
 ['Schildpatt',z=>[[z.all(),'#8a5a44'],[z.blobs(5,8,.35),'#2e1c16'],[z.blobs(9,6,.18),'#e8c25a']]],
 ['Zebra',z=>[[z.all(),'#fbf8f4'],[z.stripes(5,.06,.5),'#111111'],[z.stripes(5,.035,-.4,.5),'#111111']]],
 ['Kuh-Muster',z=>[[z.all(),'#fbf8f4'],[z.blobs(3,4,.45),'#111111']]],
 ['Dreiecke',z=>[[z.all(),'#fbf8f4'],[z.tri([[.2,-1.2],[.6,-1.2],[.4,.2]]),'#e8708a'],[z.tri([[.5,1.2],[.95,1.2],[.72,-.1]]),'#5b2a86']]],
 ['Geometrie',z=>[[z.all(),'#f4d9d4'],[z.tri([[0,-1.2],[.7,-1.2],[0,.6]]),'#e8c25a'],[z.diag(.55,.05,.8),'#111111']]],
 ['Colorblock',z=>[[z.all(),'#e8708a'],[z.tri([[.4,-1.3],[1.2,-1.3],[1.2,.9]]),'#ff7a59'],[z.tri([[-.1,.3],[-.1,1.3],[.9,1.3]]),'#ffd36b']]],
 ['Ombré 3 Töne',z=>[[z.all(),'#f2b8c6'],[z.band(.4,.7),'#e8708a'],[z.band(.7,1.2),'#d2485e']]],
 ['Galaxy',z=>[[z.all(),'#2e1c16'],[z.blobs(21,5,.5),'#5b2a86'],[z.blobs(22,4,.3),'#2a4a9a'],[z.dots([[.2,.3],[.45,-.5],[.7,.1],[.85,-.3]],.05),'#fbf8f4']]],
 ['Marmor',z=>[[z.all(),'#fbf8f4'],[z.diag(.25,.03,.9),'#7d7584'],[z.diag(.6,.02,-.7),'#7d7584'],[z.diag(.45,.012,.4),'#e8c25a']]],
 ['Aura',z=>[[z.all(),'#b8a1ff'],[z.dot(.5,0,.65),'#f7a8c8'],[z.dot(.5,0,.3),'#fbf8f4']]],
 ['Tipp + Mond',z=>[[z.all(),'#f6e3de'],[z.moon(.25),'#e8c25a'],[z.tip(.18),'#e8c25a']]],
 ['Rahmen',z=>[[z.all(),'#c8102e'],[z.vband(-.62,.62),'#fbf8f4'],[z.band(.12,.85),'#fbf8f4']]],
 ['Weihnachten',z=>[[z.all(),'#c8102e'],[z.tip(.25),'#fbf8f4'],[z.star(.42,0,.32,6,.4),'#fbf8f4']]],
 ['Valentin',z=>[[z.all(),'#f6e3de'],[z.heart(.35,-.3,.28),'#c8102e'],[z.heart(.55,.3,.24),'#e8708a'],[z.heart(.78,-.15,.2),'#c8102e']]],
];
function nzZones(id,Lt,hw){const d=NZ_DESIGNS[id];return d?d[1](NZ(Lt,hw)):[]}
// Zonen-Design auf den Nagel zeichnen (in nailDesign-Koordinaten)
const _nailDesign0=nailDesign;
nailDesign=function(g,d,P,Lt,hw,Ln,seed){if(typeof d==='string'&&d.startsWith('z:')){const id=+d.slice(2);const zs=nzZones(id,Lt,hw);const cols=(P.zc&&P.zc[id])||[];zs.forEach(([p,c],k)=>{g.fillStyle=cols[k]||c;g.fill(p)});return}return _nailDesign0(g,d,P,Lt,hw,Ln,seed)};
// Farben je Nagel und je Zone
renderNails=function(np){
  const pv=livePreviewCanvas(S.photo),g=cx(pv);const list=nailList();const src=nailPhotoData();
  for(const n of list){if(!nailOn(n))continue;const des=np.per[n.key]||(np.accent&&n.fi===3?np.accentDesign:np.design);const pc=np.pc&&np.pc[n.key];const P2=pc?Object.assign({},np,pc):np;drawNail(g,n,P2,src,des)}
  if(S.tool&&S.tool.id==='nailEdit'){g.save();for(const n of list){const sel=np.sel===n.key;g.save();g.translate(n.base.x,n.base.y);g.rotate(n.ang);g.setLineDash(sel?[]:[4,4]);g.lineWidth=Math.max(1.5,S.W/500);g.strokeStyle=sel?'#ffd36b':nailOn(n)?'rgba(255,255,255,.9)':'rgba(255,90,90,.9)';nailShapePath(g,n.w/2,n.Ln,nailTotal(n,np),np.shape);g.stroke();g.restore()}g.restore()}
  return pv};
// gespeicherte Designs (nur auf diesem Gerät)
function nzSaved(){try{return JSON.parse(localStorage.getItem('lumea.nails')||'[]')}catch(e){return []}}
function nzSave(list){try{localStorage.setItem('lumea.nails',JSON.stringify(list))}catch(e){toast('Speichern nicht möglich')}}
function nzThumb(cv,id,cols,shape){const g=cx(cv),W=cv.width,H=cv.height;g.clearRect(0,0,W,H);
  const gr=g.createLinearGradient(0,0,W,0);gr.addColorStop(0,'#c58f74');gr.addColorStop(.5,'#e8bda2');gr.addColorStop(1,'#c08a70');g.fillStyle=gr;g.beginPath();g.roundRect?g.roundRect(W*.2,H*.18,W*.6,H*1.2,W*.3):g.rect(W*.2,H*.18,W*.6,H);g.fill();
  const n={base:{x:W/2,y:H*.86},u:{x:0,y:-1},ang:-Math.PI/2,w:W*.46,Ln:H*.36,fi:1,hi:0};const zc={};zc[id]=cols;drawNail(g,n,Object.assign(NAIL0(),{design:'z:'+id,shape:shape||'mandel',len:.45,shade:0,zc}),null,'z:'+id)}
// Malen nach Zahlen: Editor
function openZoneEditor(id,onDone,init){
  const p=S.nailP;const W=280,H=440;const hw=W*.42,Lt=H*.86;const cols=(init||(p.zc&&p.zc[id])||nzZones(id,Lt,hw).map(z=>z[1])).slice();let cur=0;let color=NZ_PAL[3];
  const cv=h('canvas',{width:W,height:H,class:'nailed',style:'touch-action:none;max-height:46vh;width:auto;display:block;margin:0 auto'});const g=cx(cv);
  const toNail=(x,y)=>({x:H*.93-y,y:x-W/2}); // Bild -> Nagelkoordinaten
  function draw(){g.clearRect(0,0,W,H);g.save();g.translate(W/2,H*.93);g.rotate(-Math.PI/2);g.save();nailShapePath(g,hw,Lt*.8,Lt,p.shape||'mandel');g.clip();const zs=nzZones(id,Lt,hw);zs.forEach(([pa,c],k)=>{g.fillStyle=cols[k]||c;g.fill(pa)});
    // Nummern
    g.restore();g.strokeStyle='rgba(255,255,255,.85)';g.lineWidth=2;nailShapePath(g,hw,Lt*.8,Lt,p.shape||'mandel');g.stroke();g.restore();
    const ctr=zoneCenters();g.font='700 15px -apple-system,system-ui,sans-serif';g.textAlign='center';g.textBaseline='middle';
    ctr.forEach((q,k)=>{if(!q)return;g.fillStyle=k===cur?'#ffd36b':'rgba(20,18,24,.78)';g.beginPath();g.arc(q.x,q.y,11,0,7);g.fill();g.fillStyle=k===cur?'#111':'#fff';g.fillText(String(k+1),q.x,q.y+.5)})}
  function zoneAt(x,y){const zs=nzZones(id,Lt,hw);const t=mk(W,H),tg=t.getContext('2d',{willReadFrequently:true});tg.translate(W/2,H*.93);tg.rotate(-Math.PI/2);nailShapePath(tg,hw,Lt*.8,Lt,p.shape||'mandel');tg.clip();
    zs.forEach(([pa],k)=>{tg.fillStyle=`rgb(${k+1},0,0)`;tg.fill(pa)});const d=tg.getImageData(Math.round(x),Math.round(y),1,1).data;return d[3]>0?d[0]-1:-1}
  let _ctr=null;function zoneCenters(){if(_ctr)return _ctr;const zs=nzZones(id,Lt,hw);const t=mk(W,H),tg=t.getContext('2d',{willReadFrequently:true});tg.translate(W/2,H*.93);tg.rotate(-Math.PI/2);nailShapePath(tg,hw,Lt*.8,Lt,p.shape||'mandel');tg.clip();zs.forEach(([pa],k)=>{tg.fillStyle=`rgb(${k+1},0,0)`;tg.fill(pa)});
    const d=tg.getImageData(0,0,W,H).data;const acc=zs.map(()=>({x:0,y:0,n:0}));for(let y=0;y<H;y+=2)for(let x=0;x<W;x+=2){const o=(y*W+x)*4;if(d[o+3]&&d[o]>0){const a=acc[d[o]-1];a.x+=x;a.y+=y;a.n++}}
    _ctr=acc.map(a=>a.n?{x:a.x/a.n,y:a.y/a.n}:null);return _ctr}
  cv.addEventListener('pointerdown',e=>{const r=cv.getBoundingClientRect();const x=(e.clientX-r.left)/r.width*W,y=(e.clientY-r.top)/r.height*H;const k=zoneAt(x,y);if(k>=0){cur=k;cols[k]=color;draw();refreshList()}});
  const list=h('div',{class:'seg'});function refreshList(){list.innerHTML='';nzZones(id,Lt,hw).forEach((z,k)=>list.append(h('button',{class:k===cur?'on':'',style:`border-left:14px solid ${cols[k]||z[1]}`,onclick:()=>{cur=k;draw();refreshList()}},String(k+1))))}
  const s=sheet(`<h2>${esc(NZ_DESIGNS[id][0])} · Malen nach Zahlen</h2>`);const card=s.querySelector('.card2');card.classList.add('wide');
  card.append(note('Tippe eine Zahl (oder direkt die Fläche) und dann eine Farbe. Jede Fläche lässt sich einzeln umfärben.'),cv,h('div',{class:'row'},h('span',{class:'lbl'},'Fläche'),list),
    swatches('Farbe',NZ_PAL,color,c=>{color=c;cols[cur]=c;draw()}),
    h('div',{class:'btns'},btn('Zurücksetzen',()=>{const d=nzZones(id,Lt,hw).map(z=>z[1]);d.forEach((c,k)=>cols[k]=c);draw()}),
      btn('Speichern',()=>{const l=nzSaved();l.unshift({id,cols:cols.slice(),shape:p.shape,len:p.len,finish:p.finish,name:NZ_DESIGNS[id][0]+' '+(l.length+1),t:Date.now()});nzSave(l.slice(0,60));toast('Design gespeichert');},false),
      btn('Auf die Nägel',()=>{onDone(cols.slice());s.remove()},true)));
  refreshList();draw()}
// Nagel-Panel v6
function nailApplyAll(fn){const p=S.nailP;p.per={};p.pc={};fn(p);p.on=true;liveChanged()}
buildNails=function(e){
  const p=S.nailP;p.pc=p.pc||{};p.zc=p.zc||{};p.tap=p.tap||'paint';p.brush=p.brush||{kind:'color',c:'#c8102e'};
  if(!AI.res.hand||!AI.res.hand.length){e.append(note('<b>Keine Hand erkannt.</b> Am besten klappt es, wenn die Hände gut zu sehen sind (auch im Ganzkörperfoto). Die Pinsel unten funktionieren immer.'));return}
  if(!p.on){p.on=true;liveChanged()}
  const st=nailStats();
  e.append(note(`<b>${st.on} Nägel erkannt</b>${st.hidden?` · ${st.hidden} ausgeblendet`:''}. Wähle unten eine Farbe oder Vorlage und <b>tippe auf einen Nagel</b>, um nur diesen zu färben. „Alle Nägel“ färbt alle auf einmal.`),
    seg('Antippen',[['paint','färbt den Nagel'],['toggle','blendet ein/aus']],p.tap,v=>{p.tap=v}));
  const cur=h('div',{class:'note'});const showCur=()=>{cur.innerHTML=p.brush.kind==='color'?`Ausgewählt: <span style="display:inline-block;width:14px;height:14px;border-radius:50%;vertical-align:-2px;background:${p.brush.c}"></span> Lack`:`Ausgewählt: Vorlage „${esc(NZ_DESIGNS[p.brush.id][0])}“`};showCur();
  const qk=h('div',{class:'hs'});NAIL_QUICK.forEach(([c,nm])=>{const b=h('button',{class:'card sm txt',onclick:()=>{p.brush={kind:'color',c};showCur();qk.querySelectorAll('.card').forEach(x=>x.classList.toggle('on',x===b))}},h('div',{class:'th',style:`background:radial-gradient(circle at 35% 30%,rgba(255,255,255,.55),transparent 30%),${c}`}),nm);qk.appendChild(b)});
  const pick=h('input',{type:'color',value:'#c8102e'});pick.addEventListener('input',()=>{p.brush={kind:'color',c:pick.value};showCur()});
  e.append(h('div',{class:'lbl2'},'Lackfarbe'),qk,h('div',{class:'row'},h('span',{class:'lbl'},'Eigene Farbe'),h('span',{class:'sw pick'},pick)),cur,
    h('div',{class:'btns'},btn('Alle Nägel',()=>{const b=p.brush;nailApplyAll(q=>{if(b.kind==='color'){q.design='lack';q.c1=b.c}else{q.design='z:'+b.id}})},true),
      btn('Farben der Vorlage ändern',()=>{const id=p.brush.kind==='zone'?p.brush.id:0;openZoneEditor(id,cols=>{p.zc[id]=cols;p.brush={kind:'zone',id};showCur();liveChanged()})})));
  // 50 Vorlagen
  const grid=h('div',{class:'hs'});NZ_DESIGNS.forEach(([nm],i)=>{const cv=h('canvas',{width:96,height:128});const b=h('button',{class:'card sm',onclick:()=>{p.brush={kind:'zone',id:i};showCur();grid.querySelectorAll('.card').forEach(x=>x.classList.toggle('on',x===b))}},h('div',{class:'th'},cv),nm);grid.append(b);setTimeout(()=>nzThumb(cv,i,(p.zc[i])||nzZones(i,10,10).map(z=>z[1]),p.shape),20+i*8)});
  e.append(h('div',{class:'lbl2'},`${NZ_DESIGNS.length} Vorlagen – antippen, dann Nagel antippen oder „Alle Nägel“`),grid);
  // gespeicherte Designs
  const sv=nzSaved();if(sv.length){const sg=h('div',{class:'hs'});sv.forEach((d,i)=>{const cv=h('canvas',{width:96,height:128});const b=h('button',{class:'card sm',onclick:()=>{p.zc[d.id]=d.cols;p.brush={kind:'zone',id:d.id};if(d.shape)p.shape=d.shape;if(d.len!=null)p.len=d.len;if(d.finish)p.finish=d.finish;nailApplyAll(q=>{q.design='z:'+d.id});showCur();refreshPanel()}},h('div',{class:'th'},cv),d.name||'Design');sg.append(b);setTimeout(()=>nzThumb(cv,d.id,d.cols,d.shape),20+i*10)});
    e.append(h('div',{class:'lbl2'},'Meine Designs – antippen = auf alle Nägel'),sg,h('div',{class:'btns'},btn('Meine Designs löschen',()=>{if(confirm('Alle gespeicherten Nageldesigns löschen?')){nzSave([]);refreshPanel()}})))}
  e.append(seg('Form',NAIL_SHAPES.map(([k,l])=>[k,l]),p.shape,v=>{p.shape=v;liveChanged()}),slider('Länge',p.len,0,1.4,.01,v=>{p.len=v;liveChanged()}),
    seg('Finish',NAIL_FINISH.map(([k,l])=>[k,l]),p.finish,v=>{p.finish=v;liveChanged()}),slider('Glanz',p.gloss,0,1,.01,v=>{p.gloss=v;liveChanged()}),slider('Licht aus dem Foto',p.shade,0,1,.01,v=>{p.shade=v;liveChanged()}),
    h('div',{class:'btns'},btn('Nagel anpassen',()=>selectTool(TOOLS.nails.find(x=>x.id==='nailEdit'))),btn('Alles zurücksetzen',()=>{p.per={};p.pc={};p.off={};liveChanged();refreshPanel()})))};
function nailTap(pt){if(!S.live||S.live.kind!=='nails')return;const p=S.nailP;const n=nailHit(pt);if(!n)return;
  if(p.tap==='toggle'){p.off[n.key]=nailOn(n);liveChanged();refreshPanel();return}
  p.off[n.key]=false;const b=p.brush||{kind:'color',c:'#c8102e'};if(b.kind==='color'){p.per[n.key]='lack';p.pc[n.key]={c1:b.c}}else{p.per[n.key]='z:'+b.id;delete p.pc[n.key]}liveChanged()}
const _mkTools0=mkTools;
mkTools=function(){const t=_mkTools0();
  const i=t.fashion.findIndex(x=>x&&x.id==='designer');if(i>=0)t.fashion[i]=liveTool('designer','Designer','design',['pose','seg','hand','m6'],(e)=>buildDesigner(e));
  const j=t.nails.findIndex(x=>x&&x.id==='nailA');if(j>=0){t.nails[j].down=nailTap}
  t.bg.unshift(placeTool());return t};
TOOLS=mkTools();
// Speicher dieses Geräts möglichst dauerhaft halten (Browser darf ihn dann nicht automatisch leeren)
try{if(navigator.storage&&navigator.storage.persist)navigator.storage.persisted().then(p=>{if(!p)navigator.storage.persist()})}catch(e){}
// 3) Nagel wirklich im Foto finden (Farbe/Helligkeit gegenüber der Fingerhaut), statt nur zu schätzen
const _nailList0=nailList;
let _nlCache=null;
nailList=function(){const base=_nailList0();const hs=AI.res.hand;if(!hs)return base;const key=S.ver+':'+JSON.stringify(S.nailP.adj)+':'+base.length;
  if(_nlCache&&_nlCache.key===key)return _nlCache.list.map(n=>({...n}));
  const px=nailPhotoData();const W=S.W,H=S.H;
  const lab=(x,y)=>{x=Math.round(x);y=Math.round(y);if(x<0||y<0||x>=W||y>=H)return null;const i=(y*W+x)*4;return rgb2lab(px[i],px[i+1],px[i+2])};
  const out=base.map(n=>{const hd=hs[n.hi];const [t,d,p,m]=NAIL_FINGERS[n.fi];const T=hd[t],D=hd[d],Pp=hd[p];const L=dist(T,D);if(L<3)return n;
    const u={x:(T.x-D.x)/L,y:(T.y-D.y)/L},nv={x:-u.y,y:u.x};const fw=n.wN/.74;
    // Hautreferenz: Mittelglied
    let sr=[0,0,0],sc=0;for(let a=.25;a<=.75;a+=.1)for(let b=-.25;b<=.25;b+=.125){const q={x:Pp.x+(D.x-Pp.x)*a+nv.x*b*fw,y:Pp.y+(D.y-Pp.y)*a+nv.y*b*fw};const c=lab(q.x,q.y);if(c){sr[0]+=c[0];sr[1]+=c[1];sr[2]+=c[2];sc++}}
    if(!sc)return n;sr=sr.map(v=>v/sc);
    const st=Math.max(.5,L/34);const A0=-.1*L,A1=L*1.25,B=fw*.62;const nx=Math.ceil((A1-A0)/st),ny=Math.ceil(2*B/st);if(nx*ny>40000)return n;
    const dv=new Float32Array(nx*ny);const vals=[];
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const a=A0+i*st,b=-B+j*st;const c=lab(D.x+u.x*a+nv.x*b,D.y+u.y*a+nv.y*b);if(!c){dv[j*nx+i]=0;continue}
      const dl=c[0]-sr[0],da=c[1]-sr[1],db=c[2]-sr[2];const v=Math.sqrt(dl*dl*.5+da*da*1.3+db*db*1.3);dv[j*nx+i]=v;vals.push(v)}
    // Otsu-Schwelle
    vals.sort((a,b)=>a-b);const mx=vals[vals.length-1]||1;const hist=new Array(32).fill(0);for(const v of vals)hist[Math.min(31,Math.floor(v/mx*32))]++;let best=0,thr=0,tot=vals.length,sum=0;for(let k=0;k<32;k++)sum+=k*hist[k];let wB=0,sB=0;
    for(let k=0;k<32;k++){wB+=hist[k];if(!wB)continue;const wF=tot-wB;if(!wF)break;sB+=k*hist[k];const mB=sB/wB,mF=(sum-sB)/wF;const bt=wB*wF*(mB-mF)*(mB-mF);if(bt>best){best=bt;thr=(k+1)/32*mx}}
    thr=Math.max(thr,7);
    // Zusammenhängende Fläche um die erwartete Nagelmitte
    const seedA=L*.62,seedB=(n.shift||0);const si=Math.round((seedA-A0)/st),sj=Math.round((seedB+B)/st);const on=new Uint8Array(nx*ny);for(let k=0;k<nx*ny;k++){const j=(k/nx)|0;const b=-B+j*st;on[k]=dv[k]>thr&&Math.abs(b)<fw*.5?1:0}
    let start=-1,bd=1e9;for(let j=Math.max(0,sj-4);j<Math.min(ny,sj+5);j++)for(let i=Math.max(0,si-5);i<Math.min(nx,si+6);i++){const k=j*nx+i;if(on[k]){const dd=(i-si)**2+(j-sj)**2;if(dd<bd){bd=dd;start=k}}}
    const fail=()=>{const ok=n.face>.15&&n.vis&&(n.fi===0||L>n.wN*1.05);return {...n,vis:ok,seg:false}};
    if(start<0)return fail();
    const lab2=new Uint8Array(nx*ny),stack=[start];lab2[start]=1;let cnt=0,sa=0,sb=0,amin=1e9,amax=-1e9,bmin=1e9,bmax=-1e9,sumd=0;
    while(stack.length){const k=stack.pop();cnt++;const i=k%nx,j=(k/nx)|0;const a=A0+i*st,b=-B+j*st;sa+=a;sb+=b;sumd+=dv[k];amin=Math.min(amin,a);amax=Math.max(amax,a);bmin=Math.min(bmin,b);bmax=Math.max(bmax,b);
      for(const q of [i>0?k-1:-1,i<nx-1?k+1:-1,j>0?k-nx:-1,j<ny-1?k+nx:-1])if(q>=0&&on[q]&&!lab2[q]){lab2[q]=1;stack.push(q)}}
    const area=cnt*st*st,len=amax-amin+st,wid=bmax-bmin+st;
    const ok=wid>fw*.32&&wid<fw*1.0&&len>wid*.55&&len<wid*2.4&&area>len*wid*.45&&amin>-.05*L&&amax<L*1.3&&amax>L*.78&&amin<L*.75;
    if(!ok)return fail();
    const bc=(bmin+bmax)/2;const tipA=Math.min(amax,L*1.08);const tip={x:D.x+u.x*tipA+nv.x*bc,y:D.y+u.y*tipA+nv.y*bc};
    const Ln=Math.max(len*.95,wid*.7),w=wid*1.02;const A=n.A||{};const ang=Math.atan2(u.y,u.x)+(A.rot||0);const uu={x:Math.cos(ang),y:Math.sin(ang)};const LnA=Ln*(A.len||1),wA=w*(A.w||1);
    const baseP={x:tip.x-uu.x*LnA+(A.dx||0),y:tip.y-uu.y*LnA+(A.dy||0)};
    return {...n,base:baseP,u:uu,ang,w:wA,Ln:LnA,tip,vis:true,seg:true,wN:w,Lraw:Ln}});
  _nlCache={key,list:out};return out.map(n=>({...n}))};
// Handrücken oder Handfläche? Seite der Hand aus der Körper-Pose (zuverlässiger als das Handmodell)
handFacing=function(hd){const P0=hd[0],P5=hd[5],P17=hd[17];const a={x:P5.x-P0.x,y:P5.y-P0.y},b={x:P17.x-P0.x,y:P17.y-P0.y};const z=(a.x*b.y-a.y*b.x)/((Math.hypot(a.x,a.y)*Math.hypot(b.x,b.y))||1);
  let right=null;const ps=AI.res.pose&&AI.res.pose.pts;if(ps&&ps[15]&&ps[16]){const dl=dist(ps[15],P0),dr=dist(ps[16],P0);const ref=dist(ps[11],ps[12])*.6;if(Math.min(dl,dr)<ref)right=dr<dl}
  if(right===null)right=hd.side==='Right';
  const back=right?z:-z;return Math.max(-1,Math.min(1,back*1.6))};
