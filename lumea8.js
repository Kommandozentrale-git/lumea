/* =========================================================
   Lumea v8 – Paket A „Natürlichkeit“ (alles lokal im Browser)
   1) Echtheits-Check vor dem Sichern: verbogener Hintergrund,
      Plastik-Haut, übertriebene Proportionen, unpassende Körnung
   2) Lichtrichtung: Licht von links/rechts/oben/unten auf die Person
      setzen (aus der Tiefenkarte), passend zum neuen Hintergrund
   (Hintergrund-Schutz beim Formen, Hautporen und Stärke je Bereich
    stecken direkt in index.html)
   ========================================================= */
'use strict';

/* ---------- kleine Helfer ---------- */
function v8Scaled(src,long){const sc=Math.min(1,long/Math.max(src.width,src.height));const w=Math.max(8,Math.round(src.width*sc)),h=Math.max(8,Math.round(src.height*sc));
  const c=mk(w,h),g=c.getContext('2d',{willReadFrequently:true});g.imageSmoothingQuality='high';g.drawImage(src,0,0,w,h);return {c,w,h,sc,px:g.getImageData(0,0,w,h).data}}
function v8Gray(px,n){const g=new Float32Array(n);for(let i=0;i<n;i++)g[i]=px[i*4]*.299+px[i*4+1]*.587+px[i*4+2]*.114;return g}
function v8GradMag(G,w,h){const m=new Float32Array(w*h);for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const i=y*w+x;m[i]=Math.abs(G[i+1]-G[i-1])+Math.abs(G[i+w]-G[i-w])}return m}
async function v8SegPerson(canvas){ // Personen-Wahrscheinlichkeit (0..1) für beliebiges Bild
  const task=await createTask('seg');
  return new Promise((res,rej)=>{try{task.segment(canvas,(r)=>{try{const ms=r.confidenceMasks;const m=ms[0];const a=m.getAsFloat32Array();const o=new Float32Array(a.length);for(let i=0;i<a.length;i++)o[i]=1-a[i];
    const out={a:o,w:m.width,h:m.height};ms.forEach(x=>{try{x.close()}catch(e){}});res(out)}catch(e){rej(e)}})}catch(e){rej(e)}})}
function v8Resize(m,w,h){const o=new Float32Array(w*h);for(let y=0;y<h;y++){const yy=Math.min(m.h-1,Math.floor((y+.5)*m.h/h));for(let x=0;x<w;x++)o[y*w+x]=m.a[yy*m.w+Math.min(m.w-1,Math.floor((x+.5)*m.w/w))]}return o}
async function v8Faces(canvas){try{const t=await createTask('face');const r=t.detect(canvas);return (r.faceLandmarks||[]).map(l=>l.map(p=>({x:p.x*canvas.width,y:p.y*canvas.height})))}catch(e){return []}}
const v8d=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);

/* =========================================================
   1) Echtheits-Check
   ========================================================= */
// Liefert eine Liste von Funden {t:Titel, d:Erklärung, x,y,r (Bildkoordinaten), fix:Tipp}
async function chkRun(fin){
  const issues=[];const same=S.orig&&S.orig.width===fin.width&&S.orig.height===fin.height;
  const L=800,F=v8Scaled(fin,L),w=F.w,h=F.h,n=w*h,k=fin.width/w;
  const bgReplaced=(typeof hasCutout==='function'&&hasCutout()&&S.bg&&S.bg.type!=='none')||!!(typeof L6!=='undefined'&&L6.place);
  let O=null;if(same)O=v8Scaled(S.orig,L);
  const GF=v8Gray(F.px,n),GO=O?v8Gray(O.px,n):null;
  // Personen-Maske des Originals (für den Hintergrund-Vergleich)
  let pm=null;try{if(O){const m=await v8SegPerson(O.c);pm=v8Resize(m,w,h)}}catch(e){}

  /* 1. Hintergrund verbogen: Kanten im Hintergrund sind gegenüber dem Original verschoben */
  if(O&&pm&&!bgReplaced){
    const gmO=v8GradMag(GO,w,h),gmF=v8GradMag(GF,w,h);
    // Person großzügig ausschließen (dort darf sich etwas bewegen)
    const near=new Uint8Array(n),R=Math.round(Math.max(w,h)*.012);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(pm[y*w+x]>.35){for(let dy=-R;dy<=R;dy+=2)for(let dx=-R;dx<=R;dx+=2){const xx=x+dx,yy=y+dy;if(xx>=0&&yy>=0&&xx<w&&yy<h)near[yy*w+xx]=1}}
    const B=14,ST=10,SR=6,bad=[];
    for(let by=SR+1;by+B<h-SR-1;by+=ST)for(let bx=SR+1;bx+B<w-SR-1;bx+=ST){
      let ok=true,str=0;for(let y=by;y<by+B&&ok;y++)for(let x=bx;x<bx+B;x++){const i=y*w+x;if(near[i]){ok=false;break}str+=gmO[i]}
      if(!ok||str/(B*B)<14)continue;
      const sad=(dx,dy)=>{let s=0;for(let y=by;y<by+B;y++)for(let x=bx;x<bx+B;x++)s+=Math.abs(gmO[y*w+x]-gmF[(y+dy)*w+x+dx]);return s};
      const s0=sad(0,0);if(s0<str*.25)continue;
      let best=s0,bd=0;for(let dy=-SR;dy<=SR;dy++)for(let dx=-SR;dx<=SR;dx++){if(!dx&&!dy)continue;const s=sad(dx,dy);if(s<best){best=s;bd=Math.hypot(dx,dy)}}
      if(bd>=1&&best<s0*.62)bad.push({x:bx+B/2,y:by+B/2})}
    if(bad.length>=3){// größte Häufung finden
      let bestC=null,bc=0;for(const p of bad){let c=0,sx=0,sy=0;for(const q of bad)if(Math.hypot(p.x-q.x,p.y-q.y)<Math.max(w,h)*.12){c++;sx+=q.x;sy+=q.y}if(c>bc){bc=c;bestC={x:sx/c,y:sy/c}}}
      if(bc>=3)issues.push({id:'bend',t:'Hintergrund wirkt verbogen',d:'Linien oder Kanten im Hintergrund sind neben der Person verschoben. Das ist das häufigste Zeichen für eine Bearbeitung.',
        fix:'Beim Formen „Hintergrund: Gerade halten“ wählen oder die Stelle mit „Zurück“ bzw. „Original“ zurückmalen.',x:bestC.x*k,y:bestC.y*k,r:Math.max(w,h)*.08*k})}
  }

  /* 2.+3. Gesicht: Plastik-Haut und Proportionen */
  const ff=await v8Faces(F.c);const fo=O?await v8Faces(O.c):[];
  const hfAt=(G,cxp,cyp,s)=>{let e=0,m=0;const x0=Math.max(1,Math.round(cxp-s)),x1=Math.min(w-2,Math.round(cxp+s)),y0=Math.max(1,Math.round(cyp-s)),y1=Math.min(h-2,Math.round(cyp+s));
    for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const i=y*w+x;const l=G[i]*4-G[i-1]-G[i+1]-G[i-w]-G[i+w];e+=l*l;m++}return m?Math.sqrt(e/m):0};
  for(const f of ff.slice(0,2)){
    const fw=v8d(f[234],f[454]);if(fw<w*.06)continue;// zu kleines Gesicht: nicht beurteilbar
    const o=fo.find(q=>v8d(q[1],f[1])<fw*.35);
    // Haut: Wangen und Stirn
    const spots=[f[50],f[280],f[151]];const s=fw*.07;
    for(const p of spots){const hf=hfAt(GF,p.x,p.y,s);let ref=null;if(o){const q=o[f.indexOf(p)];ref=hfAt(GO,q.x,q.y,s)}
      const lowAbs=hf<1.1&&fw>w*.15;const lowRel=ref!=null&&ref>1.2&&hf<ref*.5;
      if(lowAbs||lowRel){issues.push({id:'skin',t:'Haut wirkt sehr glatt',d:'An dieser Stelle fehlen Poren und feine Struktur. Bei Vergrößerung sieht das nach Plastik aus.',
        fix:'Bei Haut den Regler „Struktur“ höher oder „Glätten“ etwas zurück. Mit dem Pinsel „Original“ lässt sich die Stelle auch zurückmalen.',x:p.x*k,y:p.y*k,r:fw*.18*k});break}}
    if(o){
      const fwq=q=>v8d(q[234],q[454]);
      const es=q=>Math.sqrt(((v8d(q[33],q[133])+v8d(q[362],q[263]))/2)*((v8d(q[159],q[145])+v8d(q[386],q[374]))/2))/fwq(q);
      const eyeCh=es(f)/es(o)-1;
      if(eyeCh>.09)issues.push({id:'eyes',t:'Augen deutlich vergrößert (+'+Math.round(eyeCh*100)+' %)',d:'Schon ab etwa 10 % fällt vielen auf, dass Augen vergrößert wurden.',fix:'In Gesicht formen den Regler „Augen“ auf höchstens etwa +40 stellen.',x:(f[33].x+f[263].x)/2*k,y:f[168].y*k,r:fw*.45*k});
      const jw=q=>v8d(q[172],q[397])/fwq(q);const fCh=jw(f)/jw(o)-1;
      if(fCh<-.1)issues.push({id:'slim',t:'Gesicht stark verschmälert ('+Math.round(fCh*100)+' %)',d:'Das Gesicht passt nicht mehr zu Hals und Schultern.',fix:'„Schmaler“ und „Kieferlinie“ etwas zurücknehmen.',x:f[152].x*k,y:(f[1].y+f[152].y)/2*k,r:fw*.6*k});
      const ma=q=>Math.sqrt(v8d(q[61],q[291])*v8d(q[0],q[17]))/fwq(q);const mCh=ma(f)/ma(o)-1;
      if(Math.abs(mCh)>.08)issues.push({id:'mouth',t:'Mund stark verändert ('+(mCh>0?'+':'')+Math.round(mCh*100)+' %)',d:'Der Mund wirkt im Verhältnis zum Gesicht ungewohnt.',fix:'In Gesicht formen „Lippen“ zurücknehmen.',x:f[13].x*k,y:f[13].y*k,r:fw*.3*k});
    }
  }

  /* 4. Körnung von Person und neuem Hintergrund passt nicht */
  if(bgReplaced){try{
      const pmF=v8Resize(await v8SegPerson(F.c),w,h);
      const med=(sel)=>{const v=[];for(let y=2;y<h-2;y+=2)for(let x=2;x<w-2;x+=2){const i=y*w+x;if(!sel(pmF[i]))continue;const gx=GF[i+1]-GF[i-1],gy=GF[i+w]-GF[i-w];if(Math.abs(gx)+Math.abs(gy)>10)continue;v.push(Math.abs(GF[i]*4-GF[i-1]-GF[i+1]-GF[i-w]-GF[i+w]))}
        if(v.length<200)return null;v.sort((a,b)=>a-b);return v[v.length>>1]};
      const np=med(a=>a>.8),nb=med(a=>a<.1);
      if(np!=null&&nb!=null&&np>.4&&nb>.4){const r=np/nb;if(r>1.9||r<.5)issues.push({id:'grain',t:r>1?'Person rauscht stärker als der Hintergrund':'Hintergrund rauscht stärker als die Person',d:'Person und Hintergrund haben unterschiedliche Körnung. Das verrät eine Fotomontage.',fix:'Hintergrund → „In eigenes Foto“ → „Körnung angleichen“ einschalten.',x:fin.width/2,y:fin.height/2,r:Math.max(fin.width,fin.height)*.3})}
    }catch(e){}}
  return issues;
}

// Stelle im Bild zeigen: hineinzoomen und einen Kreis aufleuchten lassen
function chkShow(it){
  const r=stage.getBoundingClientRect();const fit=S.view.fit||S.view.s;
  const s=Math.max(fit,Math.min(fit*8,Math.min(r.width,r.height)/(it.r*2.6)));
  S.view.s=s;S.view.x=r.width/2-it.x*s;S.view.y=r.height*.42-it.y*s;updZoom();
  const t0=performance.now();
  S.overlay={draw(g){const p=toScr(it.x,it.y),q=performance.now()-t0;const a=Math.max(0,1-q/4000);if(a<=0){S.overlay=null;return}
    g.save();g.lineWidth=3;g.strokeStyle=`rgba(255,90,120,${a})`;g.setLineDash([8,6]);g.beginPath();g.arc(p.x,p.y,it.r*s*(1+.06*Math.sin(q/160)),0,7);g.stroke();g.restore();requestRender()}};
  requestRender();
}

// In den „Sichern“-Dialog einhängen: Check läuft im Hintergrund, Sichern geht trotzdem sofort
(function(){
  const btnE=$('#bExport');if(!btnE)return;const orig=btnE.onclick;
  btnE.onclick=(e)=>{const before=new Set(document.querySelectorAll('.modal'));orig(e);
    const s=[...document.querySelectorAll('.modal')].find(m=>!before.has(m));if(!s)return;const h2=s.querySelector('h2');if(!h2||h2.textContent.trim()!=='Sichern')return;
    if(SET.check===false)return;
    const box=h('div',{class:'chk'},h('div',{class:'chkh'},h('span',{class:'spin'}),' Echtheits-Check läuft …'));h2.after(box);
    const fin=exportCanvas();
    setTimeout(async()=>{let list=[];try{list=await chkRun(fin)}catch(err){console.warn('Echtheits-Check',err);box.remove();return}
      if(!box.isConnected)return;box.innerHTML='';
      if(!list.length){box.append(h('div',{class:'chkh ok'},'✓ Echtheits-Check: nichts Auffälliges gefunden.'));return}
      box.append(h('div',{class:'chkh warn'},'Echtheits-Check: '+(list.length===1?'1 Stelle könnte die Bearbeitung verraten':list.length+' Stellen könnten die Bearbeitung verraten')));
      for(const it of list)box.append(h('div',{class:'chki'},h('div',{},h('b',{},it.t),h('span',{},it.d),h('em',{},it.fix)),h('button',{class:'btn',onclick:()=>{s.remove();chkShow(it)}},'Zeigen')));
    },60)};
})();

/* =========================================================
   Übersetzungen der neuen Texte (Rumänisch, Italienisch)
   ========================================================= */
Object.assign(I18N.ro,{
  'Stärke je Bereich':'Intensitate pe zone','Wangen & Kontur':'Obraji și contur','Alle Bereiche 100 %':'Toate zonele 100 %',
  'Gerade halten':'Păstrează drept','Mitziehen':'Deformează și fundalul',
  'Echtheits-Check läuft …':'Verificare de autenticitate …','✓ Echtheits-Check: nichts Auffälliges gefunden.':'✓ Verificare: nimic suspect.',
  'Zeigen':'Arată','Echtheits-Check':'Verificare de autenticitate','Stelle könnte die Bearbeitung verraten':'zonă ar putea trăda editarea','Stellen könnten die Bearbeitung verraten':'zone ar putea trăda editarea',
  'Augen deutlich vergrößert':'Ochi mult măriți','Gesicht stark verschmälert':'Față mult îngustată','Mund stark verändert':'Gură mult modificată','Hintergrund wirkt verbogen':'Fundalul pare îndoit','Haut wirkt sehr glatt':'Pielea pare prea netedă',
  'Person rauscht stärker als der Hintergrund':'Persoana are mai mult zgomot decât fundalul','Hintergrund rauscht stärker als die Person':'Fundalul are mai mult zgomot decât persoana',
  'Linien oder Kanten im Hintergrund sind neben der Person verschoben. Das ist das häufigste Zeichen für eine Bearbeitung.':'Liniile din fundal sunt deplasate lângă persoană. Acesta este cel mai frecvent semn de editare.',
  'Beim Formen „Hintergrund: Gerade halten“ wählen oder die Stelle mit „Zurück“ bzw. „Original“ zurückmalen.':'La modelare alege „Fundal: Păstrează drept” sau repictează zona cu „Înapoi” / „Original”.',
  'An dieser Stelle fehlen Poren und feine Struktur. Bei Vergrößerung sieht das nach Plastik aus.':'Aici lipsesc porii și textura fină. Mărit, arată ca plasticul.',
  'Bei Haut den Regler „Struktur“ höher oder „Glätten“ etwas zurück. Mit dem Pinsel „Original“ lässt sich die Stelle auch zurückmalen.':'La Piele mărește „Textură” sau redu „Netezire”. Poți repicta zona cu pensula „Original”.',
  'Schon ab etwa 10 % fällt vielen auf, dass Augen vergrößert wurden.':'Deja de la circa 10 % se observă că ochii au fost măriți.',
  'In Gesicht formen den Regler „Augen“ auf höchstens etwa +40 stellen.':'În Modelează fața pune „Ochi” la cel mult +40.',
  'Das Gesicht passt nicht mehr zu Hals und Schultern.':'Fața nu se mai potrivește cu gâtul și umerii.','„Schmaler“ und „Kieferlinie“ etwas zurücknehmen.':'Redu puțin „Mai îngust” și „Linia maxilarului”.',
  'Der Mund wirkt im Verhältnis zum Gesicht ungewohnt.':'Gura pare neobișnuită față de restul feței.','In Gesicht formen „Lippen“ zurücknehmen.':'În Modelează fața redu „Buze”.',
  'Person und Hintergrund haben unterschiedliche Körnung. Das verrät eine Fotomontage.':'Persoana și fundalul au granulație diferită. Asta trădează un fotomontaj.',
  'Hintergrund → „In eigenes Foto“ → „Körnung angleichen“ einschalten.':'Fundal → „În propria fotografie” → activează „Potrivește granulația”.',
});
Object.assign(I18N.it,{
  'Stärke je Bereich':'Intensità per zona','Wangen & Kontur':'Guance e contorno','Alle Bereiche 100 %':'Tutte le zone 100 %',
  'Gerade halten':'Tieni dritto','Mitziehen':'Deforma anche lo sfondo',
  'Echtheits-Check läuft …':'Controllo di autenticità …','✓ Echtheits-Check: nichts Auffälliges gefunden.':'✓ Controllo: niente di sospetto.',
  'Zeigen':'Mostra','Echtheits-Check':'Controllo di autenticità','Stelle könnte die Bearbeitung verraten':'punto potrebbe tradire il ritocco','Stellen könnten die Bearbeitung verraten':'punti potrebbero tradire il ritocco',
  'Augen deutlich vergrößert':'Occhi molto ingranditi','Gesicht stark verschmälert':'Viso molto assottigliato','Mund stark verändert':'Bocca molto modificata','Hintergrund wirkt verbogen':'Lo sfondo sembra piegato','Haut wirkt sehr glatt':'La pelle sembra troppo liscia',
  'Person rauscht stärker als der Hintergrund':'La persona ha più grana dello sfondo','Hintergrund rauscht stärker als die Person':'Lo sfondo ha più grana della persona',
  'Linien oder Kanten im Hintergrund sind neben der Person verschoben. Das ist das häufigste Zeichen für eine Bearbeitung.':'Le linee dello sfondo sono spostate accanto alla persona. È il segno più comune di un ritocco.',
  'Beim Formen „Hintergrund: Gerade halten“ wählen oder die Stelle mit „Zurück“ bzw. „Original“ zurückmalen.':'Quando modelli scegli „Sfondo: Tieni dritto” o ripassa la zona con „Indietro” / „Originale”.',
  'An dieser Stelle fehlen Poren und feine Struktur. Bei Vergrößerung sieht das nach Plastik aus.':'Qui mancano pori e texture fine. Ingrandito sembra plastica.',
  'Bei Haut den Regler „Struktur“ höher oder „Glätten“ etwas zurück. Mit dem Pinsel „Original“ lässt sich die Stelle auch zurückmalen.':'In Pelle alza „Texture” o abbassa „Leviga”. Puoi anche ripassare la zona con il pennello „Originale”.',
  'Schon ab etwa 10 % fällt vielen auf, dass Augen vergrößert wurden.':'Già dal 10 % circa si nota che gli occhi sono stati ingranditi.',
  'In Gesicht formen den Regler „Augen“ auf höchstens etwa +40 stellen.':'In Modella il viso porta „Occhi” al massimo a +40.',
  'Das Gesicht passt nicht mehr zu Hals und Schultern.':'Il viso non si accorda più con collo e spalle.','„Schmaler“ und „Kieferlinie“ etwas zurücknehmen.':'Riduci un po’ „Più sottile” e „Mandibola”.',
  'Der Mund wirkt im Verhältnis zum Gesicht ungewohnt.':'La bocca sembra strana rispetto al viso.','In Gesicht formen „Lippen“ zurücknehmen.':'In Modella il viso riduci „Labbra”.',
  'Person und Hintergrund haben unterschiedliche Körnung. Das verrät eine Fotomontage.':'Persona e sfondo hanno grana diversa. Questo tradisce un fotomontaggio.',
  'Hintergrund → „In eigenes Foto“ → „Körnung angleichen“ einschalten.':'Sfondo → „Nella tua foto” → attiva „Uniforma la grana”.',
});

/* =========================================================
   2) Lichtrichtung: Licht von einer Seite auf die Person setzen
   Tiefe (Depth Anything, lokal) -> Oberflächen-Richtung -> weiches Licht.
   Damit passt die Person zum Licht eines neuen Hintergrunds.
   ========================================================= */
const RL={key:'',w:0,h:0,nx:null,ny:null,nz:null,a:null,soft:-1};
S.relP={az:-35,el:35,amt:0,soft:.5,warm:0,person:true,shadow:.6};
async function rlPrep(){
  const key=S.ver+':'+S.W+'x'+S.H;if(RL.key===key&&RL.base)return;
  busy(true,'KI berechnet die Tiefe…');
  try{const src=S.photo;const est=await d3Estimate(src,518);
    const long=900,sc=Math.min(1,long/Math.max(S.W,S.H)),w=Math.round(S.W*sc),h=Math.round(S.H*sc);
    const sm=v8Scaled(src,long);const G=v8Gray(sm.px,w*h);for(let i=0;i<G.length;i++)G[i]/=255;
    let d=d3Resample(est.d,est.w,est.h,w,h);d=d3Guided(G,d,w,h,Math.max(2,Math.round(Math.max(w,h)/200)),1e-3);
    let a=null;try{const m=await matteCur();a=new Float32Array(w*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++){a[y*w+x]=m.a[Math.min(S.H-1,Math.round(y/sc))*S.W+Math.min(S.W-1,Math.round(x/sc))]}}catch(e){a=null}
    Object.assign(RL,{key,w,h,sc,base:d,a,soft:-1})}
  finally{busy(false)}}
function rlNormals(soft){if(RL.soft===soft&&RL.nx)return;const {w,h}=RL;let d=RL.base;const r=Math.max(1,Math.round(Math.max(w,h)*(.012+soft*.035)));d=blurF(blurF(d,w,h,r),w,h,r);
  const Z=Math.max(w,h)*1.8;const nx=new Float32Array(w*h),ny=new Float32Array(w*h),nz=new Float32Array(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;const hx=(d[y*w+Math.min(w-1,x+1)]-d[y*w+Math.max(0,x-1)])*.5*Z,hy=(d[Math.min(h-1,y+1)*w+x]-d[Math.max(0,y-1)*w+x])*.5*Z;
    const l=Math.hypot(hx,hy,1);nx[i]=-hx/l;ny[i]=-hy/l;nz[i]=1/l}
  let ab=null;if(RL.a){ab=blurF(RL.a,w,h,Math.max(2,Math.round(Math.max(w,h)*.006)));for(let i=0;i<ab.length;i++){const t=Math.min(1,Math.max(0,(ab[i]-.15)/.7));ab[i]=t*t*(3-2*t)*RL.a[i]}}
  Object.assign(RL,{nx,ny,nz,soft,ab})}
function renderRelight(p){
  const W=S.W,H=S.H;const out=livePreviewCanvas(S.photo);if(!RL.base||RL.key!==S.ver+':'+S.W+'x'+S.H||!(p.amt>0))return out;
  rlNormals(p.soft);const {w,h}=RL;
  const az=p.az*Math.PI/180,el=p.el*Math.PI/180,L=[Math.cos(az)*Math.cos(el),Math.sin(az)*Math.cos(el),Math.sin(el)];
  // az: 0 = von rechts, 90 = von unten, -90 = von oben, 180 = von links (Bildkoordinaten)
  const f=new Float32Array(w*h);let mean=0,mn=0;
  for(let i=0;i<w*h;i++){const s=RL.nx[i]*L[0]+RL.ny[i]*L[1]+RL.nz[i]*L[2];f[i]=s;const wt=RL.a?RL.a[i]:1;mean+=s*wt;mn+=wt}
  mean=mn?mean/mn:.5;
  // großflächiger Verlauf über die Person: die Lichtseite des ganzen Körpers wird heller (wie bei echtem Seitenlicht)
  let cxp=w/2,cyp=h/2,ext=Math.max(w,h)/2;if(RL.a){let sx=0,sy=0,sa=0,x0=w,x1=0,y0=h,y1=0;for(let y=0;y<h;y++)for(let x=0;x<w;x++){const a=RL.a[y*w+x];if(a>.5){sx+=x*a;sy+=y*a;sa+=a;if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}}if(sa){cxp=sx/sa;cyp=sy/sa;ext=Math.max(20,Math.hypot(x1-x0,y1-y0)/2)}}
  const pl=Math.hypot(L[0],L[1])||1,ux=L[0]/pl,uy=L[1]/pl,side=Math.cos(el);
  // Faktor-Karte: heller zur Lichtseite, dunkler auf der Schattenseite (Schatten weicher als Licht)
  const fac=new Float32Array(w*h);for(let i=0;i<w*h;i++){const x=i%w,y=(i/w)|0;const ramp=Math.max(-1,Math.min(1,((x-cxp)*ux+(y-cyp)*uy)/ext))*side;let v=(f[i]-mean)*.8+ramp*.3;v=v>.4?.4:v<-.4?-.4:v;v=v>0?v:v*p.shadow*1.25;let k=1+p.amt*v*1.25;if(p.person&&RL.ab)k=1+(k-1)*RL.ab[i];fac[i]=k<.55?.55:k>1.6?1.6:k}
  const fa=blurF(fac,w,h,1);
  const g=out.getContext('2d',{willReadFrequently:true});const id=g.getImageData(0,0,W,H),D=id.data;
  const warm=p.warm,tr=1+warm*.08,tb=1-warm*.08;
  for(let y=0;y<H;y++){const sy=Math.min(h-1,Math.max(0,(y+.5)*RL.sc-.5)),y0=sy|0,y1=Math.min(h-1,y0+1),fy=sy-y0;
    for(let x=0;x<W;x++){const sx=Math.min(w-1,Math.max(0,(x+.5)*RL.sc-.5)),x0=sx|0,x1=Math.min(w-1,x0+1),fx=sx-x0;
      const k=(fa[y0*w+x0]*(1-fx)+fa[y0*w+x1]*fx)*(1-fy)+(fa[y1*w+x0]*(1-fx)+fa[y1*w+x1]*fx)*fy;if(k===1)continue;
      const i=(y*W+x)*4;const lit=k>1?k-1:0;
      // in linearem Licht rechnen, damit es wie echtes Licht wirkt
      for(let c=0;c<3;c++){const lin=s2l[D[i+c]];const tint=c===0?1+(tr-1)*lit*4:c===2?1+(tb-1)*lit*4:1;D[i+c]=l2s8(lin*k*tint)}}}
  g.putImageData(id,0,0);return out}
LIVE_R.relight=()=>renderRelight(S.relP);LIVE_RESET.relight=()=>{S.relP.amt=0};
// Lichtrichtung aus einem Bild schätzen (helle Seite = Lichtseite), Person ausgenommen
function rlGuessFromImage(src,alpha){const m=v8Scaled(src,200),w=m.w,h=m.h;let sx=0,sy=0,sw=0;const G=v8Gray(m.px,w*h);let mean=0;for(const v of G)mean+=v;mean/=G.length;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;if(alpha){const ax=Math.min(alpha.w-1,Math.floor(x/w*alpha.w)),ay=Math.min(alpha.h-1,Math.floor(y/h*alpha.h));if(alpha.a[ay*alpha.w+ax]>.3)continue}
    const v=G[i]-mean;sx+=v*(x/w-.5);sy+=v*(y/h-.5);sw+=Math.abs(v)}
  if(!sw)return null;return Math.atan2(sy,sx)*180/Math.PI}
function buildRelight(e){const p=S.relP;
  const pad=h('div',{class:'rlpad'});const dot=h('span',{class:'rldot'});pad.append(h('span',{class:'rlp'}),dot);
  const place=()=>{const r=.38;const a=p.az*Math.PI/180,e2=1-p.el/90;dot.style.left=(50+Math.cos(a)*r*100*e2)+'%';dot.style.top=(50+Math.sin(a)*r*100*e2)+'%'};
  const setFrom=(ev)=>{const b=pad.getBoundingClientRect();const x=(ev.clientX-b.left)/b.width-.5,y=(ev.clientY-b.top)/b.height-.5;p.az=Math.atan2(y,x)*180/Math.PI;p.el=Math.max(10,Math.min(80,90*(1-Math.min(1,Math.hypot(x,y)/.38))));if(!p.amt)p.amt=.5;place();liveChanged();if(ampS)ampS.querySelector('input').value=p.amt};
  pad.onpointerdown=(ev)=>{pad.setPointerCapture(ev.pointerId);setFrom(ev)};pad.onpointermove=(ev)=>{if(ev.buttons)setFrom(ev)};place();
  const preset=(az,el)=>{p.az=az;p.el=el;if(!p.amt)p.amt=.5;place();liveChanged();refreshPanel()};
  let ampS=null;
  e.append(h('div',{class:'rlrow'},pad,h('div',{class:'rlside'},note('Tippe in den Kreis, woher das Licht kommen soll. Die Mitte ist Licht von vorne.'),
    h('div',{class:'btns'},btn('Links',()=>preset(180,30)),btn('Rechts',()=>preset(0,30)),btn('Oben',()=>preset(-90,40))))),
    ampS=slider('Stärke',p.amt,0,1,.01,v=>{p.amt=v;liveChanged()}),slider('Schatten',p.shadow,0,1,.01,v=>{p.shadow=v;liveChanged()}),slider('Weichheit',p.soft,0,1,.01,v=>{p.soft=v;liveChanged()}),
    slider('Lichtfarbe',p.warm,-1,1,.01,v=>{p.warm=v;liveChanged()},{center:true,fmt:v=>v>.05?'warm':v<-.05?'kühl':'neutral'}),
    seg('Wirkt auf',[['p','Nur Person'],['a','Ganzes Bild']],p.person?'p':'a',v=>{p.person=v==='p';liveChanged()}),
    h('div',{class:'btns'},btn('Richtung aus dem Hintergrund',async()=>{try{const m=await v8SegPerson(S.photo);const az=rlGuessFromImage(S.photo,m);if(az==null){toast('Keine klare Lichtrichtung im Hintergrund');return}p.az=az;p.el=35;if(!p.amt)p.amt=.45;place();liveChanged();toast('Licht kommt jetzt wie im Hintergrund')}catch(err){toast('Nicht möglich')}},true)),
    note('Tipp nach einem neuen Hintergrund: „Richtung aus dem Hintergrund“ und Stärke auf etwa 40 %. Die Tiefe dafür berechnet die KI auf deinem Handy.'));
}
{const _mk8=mkTools;mkTools=function(){const t=_mk8();
  const tool=liveTool('relight','Lichtrichtung','relight',['seg'],async(e,tt)=>{e.append(h('div',{class:'skel'}));try{await rlPrep()}catch(err){e.innerHTML='';e.append(note('<b>Die Tiefen-KI konnte nicht starten.</b> '+esc(err&&err.message||err)));return}if(S.tool!==tt)return;e.innerHTML='';buildRelight(e);liveChanged()});
  const i=t.light.findIndex(x=>x&&x.id==='filters');t.light.splice(i<0?1:i,0,tool);return t};TOOLS=mkTools()}
Object.assign(I18N.ro,{'Lichtrichtung':'Direcția luminii','Weichheit':'Moliciune','Lichtfarbe':'Culoarea luminii','Wirkt auf':'Se aplică la','Nur Person':'Doar persoana','Ganzes Bild':'Toată imaginea',
  'Links':'Stânga','Rechts':'Dreapta','Oben':'Sus','warm':'cald','kühl':'rece','neutral':'neutru','Richtung aus dem Hintergrund':'Direcția din fundal',
  'Tippe in den Kreis, woher das Licht kommen soll. Die Mitte ist Licht von vorne.':'Atinge în cerc de unde să vină lumina. Centrul înseamnă lumină din față.',
  'Tipp nach einem neuen Hintergrund: „Richtung aus dem Hintergrund“ und Stärke auf etwa 40 %. Die Tiefe dafür berechnet die KI auf deinem Handy.':'Sfat după un fundal nou: „Direcția din fundal” și intensitatea la circa 40 %. Adâncimea o calculează AI pe telefonul tău.',
  'Keine klare Lichtrichtung im Hintergrund':'Nicio direcție clară a luminii în fundal','Licht kommt jetzt wie im Hintergrund':'Lumina vine acum ca în fundal','Nicht möglich':'Nu este posibil',
  'Die Tiefen-KI konnte nicht starten.':'AI pentru adâncime nu a putut porni.'});
Object.assign(I18N.it,{'Lichtrichtung':'Direzione della luce','Weichheit':'Morbidezza','Lichtfarbe':'Colore della luce','Wirkt auf':'Agisce su','Nur Person':'Solo persona','Ganzes Bild':'Intera immagine',
  'Links':'Sinistra','Rechts':'Destra','Oben':'Sopra','warm':'calda','kühl':'fredda','neutral':'neutra','Richtung aus dem Hintergrund':'Direzione dallo sfondo',
  'Tippe in den Kreis, woher das Licht kommen soll. Die Mitte ist Licht von vorne.':'Tocca nel cerchio da dove deve arrivare la luce. Il centro è luce frontale.',
  'Tipp nach einem neuen Hintergrund: „Richtung aus dem Hintergrund“ und Stärke auf etwa 40 %. Die Tiefe dafür berechnet die KI auf deinem Handy.':'Consiglio dopo un nuovo sfondo: „Direzione dallo sfondo” e intensità al 40 % circa. La profondità la calcola l’IA sul tuo telefono.',
  'Keine klare Lichtrichtung im Hintergrund':'Nessuna direzione chiara della luce nello sfondo','Licht kommt jetzt wie im Hintergrund':'Ora la luce arriva come nello sfondo','Nicht möglich':'Non possibile',
  'Die Tiefen-KI konnte nicht starten.':'L’IA della profondità non è partita.'});

/* ---------- Hintergrund-Schutz, Stufe 2: Person verformen, Hintergrund unverformt lassen ----------
   Die Person wird für sich verformt und über den UNVERFORMTEN Hintergrund gelegt. Wo die Person schmaler wird,
   entsteht ein schmaler Spalt; der wird Stück für Stück mit echten Hintergrund-Stücken aus der Nähe gefüllt,
   immer zuerst dort, wo Kanten (Fugen, Rahmen) hineinlaufen, damit Linien gerade weiterlaufen. */
function v8Fill(rgb,hole,src,w,h,bx0,by0,bx1,by1){
  // Jeder Lückenpunkt schaut in 32 Richtungen, bis er echten Hintergrund trifft, und prüft, wie gleichmäßig der
  // Hintergrund in dieser Richtung weiterläuft. Die gleichmäßigste Richtung gewinnt: Läuft eine Fuge auf die Lücke zu,
  // ist das genau ihre Richtung – sie wird gerade fortgesetzt. Auf glatten Flächen ist jede Richtung gleich gut.
  let cntH=0;for(let y=by0;y<by1;y++)for(let x=bx0;x<bx1;x++)if(hole[y*w+x])cntH++;
  const ND=cntH>60000?12:cntH>25000?20:32,MAXL=Math.max(40,Math.min(160,Math.round(Math.max(bx1-bx0,by1-by0)*.5))),NS=7;
  const dx=new Float32Array(ND),dy=new Float32Array(ND);for(let k=0;k<ND;k++){dx[k]=Math.cos(k*Math.PI*2/ND);dy[k]=Math.sin(k*Math.PI*2/ND)}
  const list=[];for(let y=by0;y<by1;y++)for(let x=bx0;x<bx1;x++){const i=y*w+x;if(hole[i])list.push(i)}
  if(!list.length)return 0;const out=new Float32Array(list.length*3);
  const sr=new Float32Array(NS*3);const cand=new Float32Array(ND*5);
  // Strukturtensor der bekannten Pixel: wo läuft eine Kante/Fuge und wie deutlich?
  const n=w*h,lu=j=>.3*rgb[j*3]+.59*rgb[j*3+1]+.11*rgb[j*3+2];const okp=j=>!hole[j]&&src[j];
  let Jxx=new Float32Array(n),Jxy=new Float32Array(n),Jyy=new Float32Array(n);
  for(let y=by0+1;y<by1-1;y++)for(let x=bx0+1;x<bx1-1;x++){const j=y*w+x;if(!okp(j))continue;const xl=okp(j-1)?j-1:j,xr=okp(j+1)?j+1:j,yu=okp(j-w)?j-w:j,yd=okp(j+w)?j+w:j;
    const gx=xr!==xl?(lu(xr)-lu(xl))/(xr-xl):0,gy=yd!==yu?(lu(yd)-lu(yu))/((yd-yu)/w):0;Jxx[j]=gx*gx;Jxy[j]=gx*gy;Jyy[j]=gy*gy}
  Jxx=blur1(Jxx,w,h,2);Jxy=blur1(Jxy,w,h,2);Jyy=blur1(Jyy,w,h,2);
  const bonus=(j,ux,uy,dd)=>{const a=Jxx[j],b=Jxy[j],c=Jyy[j],tr=a+c;if(tr<4)return 0;const d=Math.sqrt((a-c)*(a-c)+4*b*b),l1=(tr+d)/2,l2=(tr-d)/2,coh=((l1-l2)/(l1+l2+1e-6))**2;
    // Gefälle-Richtung = Eigenvektor zu l1; Kantenrichtung senkrecht dazu
    let ex=b,ey=l1-a;if(Math.abs(ex)+Math.abs(ey)<1e-6){ex=1;ey=0}const el=Math.hypot(ex,ey);ex/=el;ey/=el;const perp=dd*Math.abs(ux*ex+uy*ey);
    // nur wenn der Lückenpunkt wirklich auf der Verlängerung der Linie liegt (seitlicher Abstand < ~1,5 px)
    return coh*Math.min(1,Math.sqrt(l1)/12)*Math.exp(-(perp*perp)/2.2)};
  list.forEach((i,li)=>{const x=i%w,y=(i/w)|0;let nc=0;
    for(let k=0;k<ND;k++){let t=1,hit=-1;
      for(;t<MAXL;t++){const xx=Math.round(x+dx[k]*t),yy=Math.round(y+dy[k]*t);if(xx<bx0||xx>=bx1||yy<by0||yy>=by1)break;const j=yy*w+xx;if(!hole[j]&&src[j]){hit=t;break}if(!hole[j]&&!src[j])break}
      if(hit<0)continue;
      let n=0;for(let u=0;u<NS;u++){const tt=hit+3+u*1.5;const xx=Math.round(x+dx[k]*tt),yy=Math.round(y+dy[k]*tt);if(xx<bx0||xx>=bx1||yy<by0||yy>=by1)break;const j=yy*w+xx;if(hole[j]||!src[j])break;sr[n*3]=rgb[j*3];sr[n*3+1]=rgb[j*3+1];sr[n*3+2]=rgb[j*3+2];n++}
      if(n<3)continue;let mr=0,mg=0,mb=0;for(let u=0;u<n;u++){mr+=sr[u*3];mg+=sr[u*3+1];mb+=sr[u*3+2]}mr/=n;mg/=n;mb/=n;
      let v=0;for(let u=0;u<n;u++){const a=sr[u*3]-mr,b=sr[u*3+1]-mg,c=sr[u*3+2]-mb;v+=a*a+b*b+c*c}v/=n;
      // Wert: die nächsten zwei Hintergrundpixel in dieser Richtung
      const j0=Math.round(y+dy[k]*hit)*w+Math.round(x+dx[k]*hit);
      // Wert aus etwas Abstand zur Kante nehmen (direkt an der Kante sind Pixel oft noch mit Haut/Haar vermischt)
      const r=(sr[3]+sr[6])/2,g=(sr[4]+sr[7])/2,b=(sr[5]+sr[8])/2;
      let bo=0;for(let u=0;u<3;u++){const tt=hit+u*2;const xx=Math.round(x+dx[k]*tt),yy=Math.round(y+dy[k]*tt);if(xx<bx0||xx>=bx1||yy<by0||yy>=by1)break;bo=Math.max(bo,bonus(yy*w+xx,dx[k],dy[k],tt))}
      cand[nc*5]=(v+20)*(1-.92*bo)+hit*.3;cand[nc*5+1]=r;cand[nc*5+2]=g;cand[nc*5+3]=b;cand[nc*5+4]=hit;nc++}
    if(!nc){out[li*3]=-1;return}
    let best=1e30;for(let c=0;c<nc;c++)if(cand[c*5]<best)best=cand[c*5];
    const sc=Math.max(6,best*.25);let R=0,G=0,B=0,W=0;
    for(let c=0;c<nc;c++){const wt=Math.exp(-(cand[c*5]-best)/sc);R+=cand[c*5+1]*wt;G+=cand[c*5+2]*wt;B+=cand[c*5+3]*wt;W+=wt}
    out[li*3]=R/W;out[li*3+1]=G/W;out[li*3+2]=B/W});
  list.forEach((i,li)=>{if(out[li*3]>=0){rgb[i*3]=out[li*3];rgb[i*3+1]=out[li*3+1];rgb[i*3+2]=out[li*3+2];hole[i]=0}});
  // feine Ausreißer (einzelne Strich-Pixel) mit 3×3-Median glätten; echte, breitere Fugen bleiben stehen
  {const cp=Float32Array.from(rgb);const vals=new Array(9);
   list.forEach((i,li)=>{if(out[li*3]<0)return;const x=i%w,y=(i/w)|0;if(x<bx0+1||x>=bx1-1||y<by0+1||y>=by1-1)return;let m=0;
     for(let dy=-1;dy<=1;dy++)for(let dx2=-1;dx2<=1;dx2++){const j=i+dy*w+dx2;vals[m++]=j};
     vals.sort((p,q)=>(cp[p*3]+cp[p*3+1]+cp[p*3+2])-(cp[q*3]+cp[q*3+1]+cp[q*3+2]));const md=vals[4];rgb[i*3]=cp[md*3];rgb[i*3+1]=cp[md*3+1];rgb[i*3+2]=cp[md*3+2]})}
  // Reste (nichts gefunden): Mittel der Nachbarn, von außen nach innen
  for(let pass=0;pass<40;pass++){let any=false;for(const i of list){if(!hole[i])continue;let r=0,g=0,b=0,n=0;for(const j of [i-1,i+1,i-w,i+w]){if(j>=0&&j<w*h&&!hole[j]&&(src[j]||out)){r+=rgb[j*3];g+=rgb[j*3+1];b+=rgb[j*3+2];n++}}
    if(n){rgb[i*3]=r/n;rgb[i*3+1]=g/n;rgb[i*3+2]=b/n;hole[i]=0}else any=true}if(!any)break}
  return 1}
{
warpOps=function(d,w,h,ops,R,prot){
  if(!prot||!prot.a){ // ohne Schutz: alles gemeinsam verformen (auch neue Verformungsarten)
    ops=ops.filter(op=>op&&op.r>2);if(!ops.length)return;
    let x0=w,y0=h,x1=0,y1=0;for(const op of ops){const ry=op.ry||op.r;x0=Math.min(x0,Math.floor(op.x-R.x-op.r));y0=Math.min(y0,Math.floor(op.y-R.y-ry));x1=Math.max(x1,Math.ceil(op.x-R.x+op.r));y1=Math.max(y1,Math.ceil(op.y-R.y+ry))}
    x0=Math.max(0,x0);y0=Math.max(0,y0);x1=Math.min(w,x1);y1=Math.min(h,y1);if(x1-x0<2||y1-y0<2)return;
    const src=new Uint8ClampedArray(d);const L=ops.map(op=>({...op,cx:op.x-R.x,cy:op.y-R.y,rx:op.r,ry:op.ry||op.r})).reverse();
    for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){let sx=x,sy=y,moved=false;
      for(const op of L){const dx=sx-op.cx,dy=sy-op.cy,dd=(dx*dx)/(op.rx*op.rx)+(dy*dy)/(op.ry*op.ry);if(dd>=1)continue;let fo=1-dd;fo=fo*fo*(3-2*fo);moved=true;
        if(op.t==='push'){sx-=op.dx*fo;sy-=(op.dy||0)*fo}else if(op.t==='scale'){const k=1-op.k*fo;sx=op.cx+dx*k;sy=op.cy+dy*k}else if(op.t==='scaleX'){const k=1-op.k*fo;sx=op.cx+dx*k}
        else if(op.t==='scaleD'){const pr=(dx*op.ux+dy*op.uy)*op.k*fo;sx-=pr*op.ux;sy-=pr*op.uy}}
      if(!moved)continue;const lx=clamp(sx,0,w-1.001),ly=clamp(sy,0,h-1.001),ix=lx|0,iy=ly|0,fx=lx-ix,fy=ly-iy,a0=(iy*w+ix)*4,a1=a0+4,a2=a0+w*4,a3=a2+4,i=(y*w+x)*4;
      for(let q=0;q<3;q++)d[i+q]=(src[a0+q]*(1-fx)+src[a1+q]*fx)*(1-fy)+(src[a2+q]*(1-fx)+src[a3+q]*fx)*fy}
    return}
  ops=ops.filter(op=>op&&op.r>2);if(!ops.length)return;
  let x0=w,y0=h,x1=0,y1=0;for(const op of ops){const ry=op.ry||op.r;x0=Math.min(x0,Math.floor(op.x-R.x-op.r));y0=Math.min(y0,Math.floor(op.y-R.y-ry));x1=Math.max(x1,Math.ceil(op.x-R.x+op.r));y1=Math.max(y1,Math.ceil(op.y-R.y+ry))}
  x0=Math.max(0,x0);y0=Math.max(0,y0);x1=Math.min(w,x1);y1=Math.min(h,y1);if(x1-x0<2||y1-y0<2)return;
  let disp=0;for(const op of ops){const m=op.t==='push'?Math.hypot(op.dx||0,op.dy||0):Math.abs(op.k||0)*(op.r||0)*.5;if(m>disp)disp=m}
  const Pa=prot.a,SW=S.W,SH=S.H;const A=(x,y)=>{const X=Math.min(SW-1,Math.max(0,x+R.x)),Y=Math.min(SH-1,Math.max(0,y+R.y));return Pa[Y*SW+X]};
  const src=new Uint8ClampedArray(d);const L=ops.map(op=>({...op,cx:op.x-R.x,cy:op.y-R.y,rx:op.r,ry:op.ry||op.r})).reverse();
  // Arbeitsfeld mit Rand für Quellstücke
  const mg=Math.ceil(Math.max(24,disp*2.5+12));const bx0=Math.max(0,x0-mg),by0=Math.max(0,y0-mg),bx1=Math.min(w,x1+mg),by1=Math.min(h,y1+mg);
  const n=w*h;const SX=new Float32Array(n),SY=new Float32Array(n),MV=new Uint8Array(n),AW=new Float32Array(n);
  const aAt=(x,y)=>{const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy;return (A(ix,iy)*(1-fx)+A(ix+1,iy)*fx)*(1-fy)+(A(ix,iy+1)*(1-fx)+A(ix+1,iy+1)*fx)*fy};
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){let sx=x,sy=y,moved=false;
    for(const op of L){const dx=sx-op.cx,dy=sy-op.cy,dd=(dx*dx)/(op.rx*op.rx)+(dy*dy)/(op.ry*op.ry);if(dd>=1)continue;let fo=1-dd;fo=fo*fo*(3-2*fo);moved=true;
      if(op.t==='push'){sx-=op.dx*fo;sy-=(op.dy||0)*fo}else if(op.t==='scale'){const k=1-op.k*fo;sx=op.cx+dx*k;sy=op.cy+dy*k}else if(op.t==='scaleX'){const k=1-op.k*fo;sx=op.cx+dx*k}
      else if(op.t==='scaleD'){const pr=(dx*op.ux+dy*op.uy)*op.k*fo;sx-=pr*op.ux;sy-=pr*op.uy}}
    if(!moved||(Math.abs(sx-x)<.02&&Math.abs(sy-y)<.02))continue;const i=y*w+x;MV[i]=1;SX[i]=clamp(sx,0,w-1.001);SY[i]=clamp(sy,0,h-1.001);AW[i]=aAt(SX[i],SY[i])}
  // Abstand zum freien Hintergrund (nur im Arbeitsfeld)
  const bw=bx1-bx0,bh=by1-by0,D=new Float32Array(bw*bh);
  for(let y=0;y<bh;y++)for(let x=0;x<bw;x++)D[y*bw+x]=A(x+bx0,y+by0)<.03?0:1e6;
  for(let y=0;y<bh;y++)for(let x=0;x<bw;x++){const i=y*bw+x;let v=D[i];if(!v)continue;if(x>0)v=Math.min(v,D[i-1]+1);if(y>0){v=Math.min(v,D[i-bw]+1);if(x>0)v=Math.min(v,D[i-bw-1]+1.414);if(x<bw-1)v=Math.min(v,D[i-bw+1]+1.414)}D[i]=v}
  for(let y=bh-1;y>=0;y--)for(let x=bw-1;x>=0;x--){const i=y*bw+x;let v=D[i];if(!v)continue;if(x<bw-1)v=Math.min(v,D[i+1]+1);if(y<bh-1){v=Math.min(v,D[i+bw]+1);if(x<bw-1)v=Math.min(v,D[i+bw+1]+1.414);if(x>0)v=Math.min(v,D[i+bw-1]+1.414)}D[i]=v}
  // Loch: Personen-Saum (bis Verschiebung+Rand tief), dort wo hinter der Person Hintergrund gebraucht wird
  let dAct=0;for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const i=y*w+x;if(MV[i]){const m=Math.hypot(SX[i]-x,SY[i]-y);if(m>dAct)dAct=m}}
  const band=Math.max(disp,dAct)+5;const hole=new Uint8Array(n),srcOK=new Uint8Array(n);let need=false;
  for(let y=by0;y<by1;y++)for(let x=bx0;x<bx1;x++){const i=y*w+x,dd=D[(y-by0)*bw+x-bx0];
    if(dd===0){srcOK[i]=1;continue}
    if(dd<=band+2)hole[i]=1}
  // Hintergrund direkt an der Kante ist oft noch mit Haut/Stoff vermischt: die ersten 3 Pixel nicht als Quelle nehmen, sondern mitfüllen
  {const e=new Uint8Array(n);for(let y=by0;y<by1;y++)for(let x=bx0;x<bx1;x++){const i=y*w+x;if(!srcOK[i])continue;let near=false;
     if(A(x,y)>.03)near=true;
     for(let dy=-1;dy<=1&&!near;dy++){const yy=y+dy;if(yy<by0||yy>=by1)continue;for(let dx=-1;dx<=1;dx++){const xx=x+dx;if(xx<bx0||xx>=bx1)continue;if(!srcOK[yy*w+xx]){near=true;break}}}
     if(near)e[i]=1}
   for(let i=0;i<n;i++)if(e[i]){srcOK[i]=0;hole[i]=1;}}
  for(let i=0;i<n;i++)if(MV[i]&&AW[i]<.985&&hole[i]){need=true;break}
  // Hintergrund-Ebene (RGB float). Mit haargenauer Freistellung wird der Hintergrund in halb durchsichtigen
  // Kantenpixeln zurückgerechnet (Bild = a·Person + (1−a)·Hintergrund), so bleiben Fugen dicht an der Kante erhalten.
  const bg=new Float32Array(n*3);for(let y=by0;y<by1;y++)for(let x=bx0;x<bx1;x++){const i=y*w+x;bg[i*3]=src[i*4];bg[i*3+1]=src[i*4+1];bg[i*3+2]=src[i*4+2]}
  const VAL=new Uint8Array(n);for(let i=0;i<n;i++)if(srcOK[i])VAL[i]=1;
  if(need){// nur Loch-Teile füllen, die zusammenhängend mit gebrauchten Stellen sind: Loch auf Umgebung der bewegten Stellen begrenzen
    const useful=new Uint8Array(n);const rr=Math.ceil(band+4);
    for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const i=y*w+x;if(MV[i]&&(AW[i]<.985||A(x,y)<.985))useful[i]=1}
    // dilatieren (Kasten) um rr
    const u2=new Uint8Array(n);for(let y=by0;y<by1;y++){let last=-1e9;for(let x=bx0;x<bx1;x++){if(useful[y*w+x])last=x;if(x-last<=rr)u2[y*w+x]=1}last=1e9;for(let x=bx1-1;x>=bx0;x--){if(useful[y*w+x])last=x;if(last-x<=rr)u2[y*w+x]=1}}
    const u3=new Uint8Array(n);for(let x=bx0;x<bx1;x++){let last=-1e9;for(let y=by0;y<by1;y++){if(u2[y*w+x])last=y;if(y-last<=rr)u3[y*w+x]=1}last=1e9;for(let y=by1-1;y>=by0;y--){if(u2[y*w+x])last=y;if(last-y<=rr)u3[y*w+x]=1}}
    let cnt=0;for(let i=0;i<n;i++){if(hole[i]&&!u3[i])hole[i]=0;if(hole[i])cnt++}
    const holeCopy=Uint8Array.from(hole);for(let i=0;i<n;i++)if(hole[i])VAL[i]=1;
    if(cnt)v8Fill(bg,hole,srcOK,w,h,bx0,by0,bx1,by1);
    prot._filled=holeCopy}
  const bgAt=(x,y,c)=>{const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy,i0=(iy*w+ix)*3,i1=i0+3,i2=i0+w*3,i3=i2+3;return (bg[i0+c]*(1-fx)+bg[i1+c]*fx)*(1-fy)+(bg[i2+c]*(1-fx)+bg[i3+c]*fx)*fy};
  for(let y=by0;y<by1;y++)for(let x=bx0;x<bx1;x++){const i=y*w+x,j=i*4;
    if(!MV[i]){ // unbewegt: Saum-Pixel, deren Hintergrund ersetzt wurde, bleiben wie im Original
      continue}
    const sx=SX[i],sy=SY[i],ix=sx|0,iy=sy|0,fx=sx-ix,fy=sy-iy,a0=(iy*w+ix)*4,a1=a0+4,a2=a0+w*4,a3=a2+4;const aw=AW[i];
    const vs=VAL[a0>>2]&VAL[(a1>>2)]&VAL[a2>>2]&VAL[a3>>2]&VAL[i];
    for(let q=0;q<3;q++){const Wv=(src[a0+q]*(1-fx)+src[a1+q]*fx)*(1-fy)+(src[a2+q]*(1-fx)+src[a3+q]*fx)*fy;
      // Matting: I = a·F + (1−a)·B  →  Hintergrund an der Quelle gegen Hintergrund am Ziel tauschen
      const bs=bgAt(sx,sy,q),bd=bg[i*3+q];d[j+q]=Wv+(1-aw)*(bd-bs)*vs}}
};}

/* =========================================================
   Paket B: neue Regler für Gesicht und Körper, mehrere Personen, schräger Kopf
   ========================================================= */
const v8rot=(p,c,a)=>{const co=Math.cos(a),si=Math.sin(a),dx=p.x-c.x,dy=p.y-c.y;return {x:c.x+dx*co-dy*si,y:c.y+dx*si+dy*co}};
const v8rv=(x,y,a)=>{const co=Math.cos(a),si=Math.sin(a);return {x:x*co-y*si,y:x*si+y*co}};
// zusätzliche Gesichts-Verformungen (im aufrechten Gesichtsrahmen)
function v8FaceExtra(M,sh){
  const f=M.f,P=i=>f[i],ops=[],E=M.eyeW,fw=M.fw,mw=M.mouthW;
  if(sh.lipFull){const c=lp(P(13),P(14),.5);ops.push({t:'scaleD',x:c.x,y:c.y,r:mw*.62,ry:mw*.42,ux:0,uy:1,k:.22*sh.lipFull})}
  if(sh.lipUpper){const p=P(0);ops.push({t:'push',x:p.x,y:p.y,r:mw*.42,ry:mw*.22,dx:0,dy:-mw*.05*sh.lipUpper})}
  if(sh.brow){for(const idx of [FM.browR,FM.browL]){const c=centroid(f,idx);ops.push({t:'push',x:c.x,y:c.y-E*.1,r:E*1.05,ry:E*.5,dx:0,dy:-E*.09*sh.brow})}}
  if(sh.dchin){const p=P(152),fh=M.fh;ops.push({t:'push',x:p.x,y:p.y+fh*.14,r:fw*.16,ry:fh*.085,dx:0,dy:-fh*.03*sh.dchin})}
  if(sh.sym){const m=(P(10).x+P(152).x+P(1).x+P(168).x)/4;
    const pairs=[[centroid(f,FM.eyeR),centroid(f,FM.eyeL),E*.9],[centroid(f,FM.browR),centroid(f,FM.browL),E*1],[P(61),P(291),mw*.35],[P(172),P(397),fw*.26],[P(234),P(454),fw*.26]];
    for(const [a,b,r] of pairs){const tx=(a.x+(2*m-b.x))/2,ty=(a.y+b.y)/2;let dx=(tx-a.x)*sh.sym*.8,dy=(ty-a.y)*sh.sym*.8;const lim=r*.12,l=Math.hypot(dx,dy);if(l>lim){dx*=lim/l;dy*=lim/l}
      if(l<.3)continue;ops.push({t:'push',x:a.x,y:a.y,r,dx,dy},{t:'push',x:b.x,y:b.y,r,dx:-dx,dy})}}
  return ops}
{const _fo=faceOps;
faceOps=function(M,sh){
  const f=M.f,top=f[10],bot=f[152];const th=Math.atan2(bot.x-top.x,bot.y-top.y);
  if(Math.abs(th)<.08)return _fo(M,sh).concat(v8FaceExtra(M,sh));
  // schräger Kopf: im aufrechten Rahmen rechnen und zurückdrehen, damit "schmaler" quer zum Gesicht wirkt
  const c={x:(top.x+bot.x)/2,y:(top.y+bot.y)/2};const M2=Object.assign({},M,{f:f.map(p=>p?v8rot(p,c,th):p)});
  const ops=_fo(M2,sh).concat(v8FaceExtra(M2,sh));
  return ops.map(op=>{const p=v8rot(op,c,-th);const o={...op,x:p.x,y:p.y};
    if(op.t==='push'){const v=v8rv(op.dx||0,op.dy||0,-th);o.dx=v.x;o.dy=v.y}
    if(op.t==='scaleX'){const u=v8rv(1,0,-th);o.t='scaleD';o.ux=u.x;o.uy=u.y}
    if(op.t==='scaleD'){const u=v8rv(op.ux,op.uy,-th);o.ux=u.x;o.uy=u.y}
    if(op.ry&&op.ry!==op.r){const m=Math.max(op.r,op.ry);o.r=m;o.ry=m}// schräg: Ellipse als Kreis
    return o})};}
// zusätzliche Körper-Verformungen
{const _bo=bodyOps;
bodyOps=function(b){const ops=_bo(b);const po=AI.res.pose;if(!po)return ops;const P=i=>po.pts[i];
  const sh=lp(P(11),P(12),.5),hp=lp(P(23),P(24),.5),sw=dist(P(11),P(12)),hw=dist(P(23),P(24)),tl=dist(sh,hp);
  if(b.belly){const c=lp(sh,hp,.78);ops.push({t:'scaleD',x:c.x,y:c.y,r:Math.max(sw*.5,hw*.7),ry:tl*.32,ux:1,uy:0,k:-.08*b.belly})}
  if(b.butt){for(const i of [23,24]){const p=P(i);if(p.v<.3)continue;ops.push({t:'scale',x:p.x+(i===23?1:-1)*(P(23).x>P(24).x?1:-1)*hw*.12,y:p.y+hw*.35,r:hw*.5,k:.06*b.butt})}}
  if(b.level){const avg=(P(11).y+P(12).y)/2;for(const i of [11,12]){const p=P(i);const dy=(avg-p.y)*b.level;if(Math.abs(dy)<.5)continue;ops.push({t:'push',x:p.x,y:p.y,r:sw*.38,ry:sw*.45,dx:0,dy})}}
  if(b.neck){const fr=AI.res.face;let c,fh;if(fr){c=centroid(fr.pts,FM.oval);let y0=1e9,y1=-1e9;for(const i of FM.oval){y0=Math.min(y0,fr.pts[i].y);y1=Math.max(y1,fr.pts[i].y)}fh=y1-y0}else{c=lp(P(7),P(8),.5);fh=dist(P(7),P(8))*1.3}
    const room=Math.max(fh*.6,sh.y-c.y);ops.push({t:'push',x:c.x,y:c.y,r:fh*1.05,ry:Math.min(fh*1.25,room*1.05),dx:0,dy:-fh*.09*b.neck})}
  if(b.tall){let yT=1e9,yF=-1e9,x0=1e9,x1=-1e9;for(const p of po.pts){if(p.v<.3)continue;yT=Math.min(yT,p.y);yF=Math.max(yF,p.y);x0=Math.min(x0,p.x);x1=Math.max(x1,p.x)}
    const fr=AI.res.face;if(fr)for(const p of fr.pts){yT=Math.min(yT,p.y)}const H=yF-yT;if(H>20){yF=Math.min(S.H-1,yF+H*.02);const top=Math.max(0,yT-H*.25);
      ops.push({t:'vstretch',x:(x0+x1)/2,y:yF,r:Math.max(sw*1.6,(x1-x0)*.75),ry:yF-top,k:.06*b.tall})}}
  return ops};}
// "vstretch": Person von den Füßen aus nach oben strecken (oben weich auslaufend)
function v8VStretch(op,x,y){const dx=x-op.cx;if(Math.abs(dx)>=op.rx||y>op.cy||y<op.cy-op.ry)return null;let fx=1-(dx/op.rx)**2;fx=fx*fx*(3-2*fx);
  const top=op.cy-op.ry,t=(y-top)/op.ry;let fy=t<.25?t/.25:1;fy=fy*fy*(3-2*fy);const k=op.k*fx*fy;return op.cy-(op.cy-y)/(1+k)}
{const _w=warpOps;
warpOps=function(d,w,h,ops,R,prot){
  if(!ops||!ops.some(op=>op&&op.t==='vstretch'))return _w(d,w,h,ops,R,prot);
  // vstretch als eigene Stufe: erst die übrigen Verformungen, dann Strecken (beide mit Hintergrund-Schutz)
  const rest=ops.filter(op=>op&&op.t!=='vstretch');if(rest.length)_w(d,w,h,rest,R,prot);
  for(const op of ops.filter(op=>op&&op.t==='vstretch')){
    const H=op.ry;
    // gleichmäßiger: eine einzige große Verschiebung von Kopf und Rumpf, Beine strecken sich
    _w(d,w,h,[{t:'push',x:op.x,y:op.y-H*.62,r:op.r,ry:H*.62,dx:0,dy:-H*op.k*.6}],R,prot)}
};}
// ---------- mehrere Personen: wählen, wen die Automatik bearbeitet ----------
function v8Persons(){const fr=AI.res&&AI.res.face;if(!fr||!fr.all||fr.all.length<2)return null;
  const L=fr.all.map((f,i)=>({i,f,c:centroid(f,FM.oval),s:faceSize(f)})).sort((a,b)=>a.c.x-b.c.x);return L}
function v8PersonPick(el){const L=v8Persons();if(!L)return;const cur=AI.res.face.pts;
  const names=L.length===2?['links','rechts']:L.length===3?['links','Mitte','rechts']:L.map((_,k)=>String(k+1));
  const items=L.map((p,k)=>[String(p.i),T('Person')+' '+T(names[k])]);const curI=String(L.find(p=>p.f===cur)?.i??0);
  el.append(seg(T('Wen bearbeiten?'),items,curI,v=>{v8SelectPerson(+v)}),note(T('Mehrere Gesichter erkannt. Die gewählte Person blinkt kurz auf.')))}
async function v8SelectPerson(i){let fr=AI.res.face;if(!fr||!fr.all[i])return;
  const c0=centroid(fr.all[i],FM.oval);S.personPick={x:c0.x,y:c0.y,src:S.orig};
  // Änderungen an der bisherigen Person erst übernehmen, damit nichts verloren geht
  if(S.live&&S.live.changed){liveCommit();await aiEnsure('face');await aiEnsure('pose').catch(()=>{});v8ApplyPick();refreshPanel();return}
  v8ApplyPick();liveChanged();refreshPanel()}
function v8ApplyPick(){const fr=AI.res.face;if(!S.personPick||S.personPick.src!==S.orig||!fr||!fr.all||fr.all.length<2)return;
  let bi=0,bd=1e18;fr.all.forEach((f,k)=>{const c=centroid(f,FM.oval);const d=(c.x-S.personPick.x)**2+(c.y-S.personPick.y)**2;if(d<bd){bd=d;bi=k}});
  if(fr.pts===fr.all[bi])return v8PickPose();fr.pts=fr.all[bi];AI.fm=null;AI.fmKey=null;v8PickPose();flashDetection('face',fr)}
function v8PickPose(){const fr=AI.res.face;if(!fr)return;
  // passende Körperhaltung zur gewählten Person suchen
  if(AI.res.poseAll&&AI.res.poseAll.length>1){const c=centroid(fr.pts,FM.oval);let best=null,bd=1e18;for(const p of AI.res.poseAll){const n=p.pts[0];const d=(n.x-c.x)**2+(n.y-c.y)**2;if(d<bd){bd=d;best=p}}if(best)AI.res.pose=best}
}
// ---------- schräger Kopf: Gesicht auch bei starker Neigung finden ----------
function v8FaceRotated(task,src){const w=src.width,h=src.height;
  for(const deg of [30,-30,55,-55,90,-90,180,125,-125]){const a=deg*Math.PI/180;const co=Math.abs(Math.cos(a)),si=Math.abs(Math.sin(a));const cw=Math.ceil(w*co+h*si),ch=Math.ceil(w*si+h*co);
    const c=mk(cw,ch),g=cx(c);g.fillStyle='#808080';g.fillRect(0,0,cw,ch);g.translate(cw/2,ch/2);g.rotate(a);g.drawImage(src,-w/2,-h/2);
    let r;try{r=task.detect(c)}catch(e){continue}const F=r.faceLandmarks||[];if(!F.length)continue;
    const back=p=>{const X=p.x*cw-cw/2,Y=p.y*ch-ch/2;const b=-a;const ox=X*Math.cos(b)-Y*Math.sin(b),oy=X*Math.sin(b)+Y*Math.cos(b);return {x:(ox+w/2)/w*S.W,y:(oy+h/2)/h*S.H,z:(p.z||0)*S.W}};
    const faces=F.map(l=>l.map(back));faces.sort((p,q)=>faceSize(q)-faceSize(p));return {all:faces,pts:faces[0],rot:deg}}
  return null}
// Kleines Gesicht (Ganzkörperfoto, kleines Bild): Kopf über die Körper-KI finden, vergrößern und dort suchen
async function v8FaceZoom(task){let P=null;try{P=await aiEnsure('pose')}catch(e){}if(!P||!P.pts)return null;const q=P.pts;const ok=i=>q[i]&&(q[i].v==null||q[i].v>.4);
  if(!ok(0))return null;const nose=q[0];let sz=0;if(ok(11)&&ok(12))sz=Math.max(sz,v8d(q[11],q[12])*1.25);if(ok(7)&&ok(8))sz=Math.max(sz,v8d(q[7],q[8])*2.6);if(ok(2)&&ok(5))sz=Math.max(sz,v8d(q[2],q[5])*5);
  if(!sz)sz=Math.min(S.W,S.H)*.25;sz=Math.max(48,Math.min(Math.max(S.W,S.H),sz));
  const N=512;for(const k of [1,1.5,.75])for(const deg of [0,20,-20]){const side=sz*k,x0=nose.x-side/2,y0=nose.y-side*.55;const c=mk(N,N),g=cx(c);g.fillStyle='#808080';g.fillRect(0,0,N,N);g.imageSmoothingQuality='high';
    const a=deg*Math.PI/180;g.translate(N/2,N/2);g.rotate(a);g.translate(-N/2,-N/2);g.drawImage(S.photo,x0,y0,side,side,0,0,N,N);
    let res;try{res=task.detect(c)}catch(e){continue}const F=res.faceLandmarks||[];if(!F.length)continue;
    const back=p=>{let X=p.x*N-N/2,Y=p.y*N-N/2;const b=-a;const ox=X*Math.cos(b)-Y*Math.sin(b)+N/2,oy=X*Math.sin(b)+Y*Math.cos(b)+N/2;return {x:x0+ox/N*side,y:y0+oy/N*side,z:(p.z||0)*side}};
    const faces=F.map(l=>l.map(back));faces.sort((p2,q2)=>faceSize(q2)-faceSize(p2));return {all:faces,pts:faces[0],zoom:k}}
  return null}
{const _ae=aiEnsure;
aiEnsure=async function(kind){let r=await _ae(kind);
  if(kind==='face'&&!r&&AI.tasks.face&&!AI.res._faceRotTried){AI.res._faceRotTried=true;try{const out=v8FaceRotated(AI.tasks.face,detectSource());if(out){AI.res.face=out;AI.fm=null;flashDetection("face",out);r=out}}catch(e){console.warn("rotdetect",e)}}
  if(kind==='face'&&!r&&AI.tasks.face&&!AI.res._faceZoomTried){AI.res._faceZoomTried=true;try{const out=await v8FaceZoom(AI.tasks.face);if(out){AI.res.face=out;AI.fm=null;flashDetection("face",out);r=out}}catch(e){console.warn("zoomdetect",e)}}
  if(kind==='pose'&&r&&!AI.res.poseAll&&AI.tasks.pose){try{const res=AI.tasks.pose.detect(detectSource());AI.res.poseAll=(res.landmarks||[]).map(l=>({pts:l.map(p=>({x:p.x*S.W,y:p.y*S.H,v:p.visibility==null?1:p.visibility}))}))}catch(e){AI.res.poseAll=[]}}
  if(S.personPick&&(kind==='face'||kind==='pose')){v8ApplyPick();r=AI.res[kind]}
  return r};}
// ---------- Bedienfelder mit den neuen Reglern ----------
{const _mkB=mkTools;mkTools=function(){const t=_mkB();
  const o={center:true,fmt:v=>(v>0?'+':'')+pct(v)};
  const shape=liveTool('shapeA','Gesicht formen','face',['face','seg'],(e)=>{if(!faceGuard(e))return;const s=lk().shape;v8PersonPick(e);
    const sl=(lab,k)=>slider(lab,s[k]||0,-1,1,.01,v=>{s[k]=v;ch()},o);
    e.append(sl('Schmaler','slim'),sl('Kieferlinie','jaw'),sl('Kinn','chin'),sl('Doppelkinn weg','dchin'),sl('Stirn','forehead'),
      sl('Augen','eyes'),sl('Brauen heben','brow'),sl('Nase','nose'),sl('Lippen','lips'),sl('Lippenvolumen','lipFull'),sl('Oberlippe','lipUpper'),sl('Lächeln','smile'),sl('Symmetrie','sym'),
      note('Symmetrie gleicht linke und rechte Gesichtshälfte etwas an. Bei schräg gehaltenem Kopf wirken alle Regler entlang des Gesichts.'),protToggle());protPrefetch()});
  const i=t.face.findIndex(x=>x&&x.id==='shapeA');if(i>=0)t.face[i]=shape;
  const body=liveTool('bodyA','Körper formen','body',['pose','seg'],(e)=>{if(!AI.res.pose){e.append(note('<b>Kein Körper erkannt.</b> Für die Automatik sollten Schultern und Hüfte zu sehen sein. Die Pinsel-Werkzeuge funktionieren immer.'));return}
    v8PersonPick(e);const b=S.body;const sl=(lab,k)=>slider(lab,b[k]||0,-1,1,.01,v=>{b[k]=v;liveChanged()},o);
    e.append(sl('Taille','waist'),sl('Bauch flacher','belly'),sl('Hüfte','hips'),sl('Po','butt'),sl('Schultern','shoulders'),sl('Schultern gerade','level'),
      sl('Arme','arms'),sl('Brust','bust'),sl('Kopf','head'),sl('Hals länger','neck'),sl('Größer','tall'),
      note('Plus heißt bei Taille, Bauch, Armen und Schultern schlanker, bei Hüfte, Po, Brust und Kopf größer. „Größer“ streckt die Person von den Füßen aus.'),protToggle());protPrefetch()},{need:['pose','seg']});
  const j=t.body.findIndex(x=>x&&x.id==='bodyA');if(j>=0)t.body[j]=body;
  return t};TOOLS=mkTools()}
Object.assign(I18N.ro||{},{'Doppelkinn weg':'Fără gușă','Brauen heben':'Ridică sprâncenele','Lippenvolumen':'Volum buze','Oberlippe':'Buza de sus','Symmetrie':'Simetrie',
  'Bauch flacher':'Burtă mai plată','Po':'Fese','Schultern gerade':'Umeri drepți','Hals länger':'Gât mai lung','Größer':'Mai înalt','Wen bearbeiten?':'Pe cine editezi?','Person':'Persoana','links':'stânga','rechts':'dreapta','Mitte':'mijloc',
  'Mehrere Gesichter erkannt. Die gewählte Person blinkt kurz auf.':'Mai multe fețe recunoscute. Persoana aleasă clipește scurt.',
  'Symmetrie gleicht linke und rechte Gesichtshälfte etwas an. Bei schräg gehaltenem Kopf wirken alle Regler entlang des Gesichts.':'Simetria apropie puțin cele două jumătăți ale feței. La capul înclinat, toate glisoarele lucrează de-a lungul feței.',
  'Plus heißt bei Taille, Bauch, Armen und Schultern schlanker, bei Hüfte, Po, Brust und Kopf größer. „Größer“ streckt die Person von den Füßen aus.':'Plus înseamnă mai subțire la talie, burtă, brațe și umeri, mai mare la șolduri, fese, bust și cap. „Mai înalt” întinde persoana de la picioare.'});
Object.assign(I18N.it||{},{'Doppelkinn weg':'Via il doppio mento','Brauen heben':'Alza sopracciglia','Lippenvolumen':'Volume labbra','Oberlippe':'Labbro superiore','Symmetrie':'Simmetria',
  'Bauch flacher':'Pancia più piatta','Po':'Glutei','Schultern gerade':'Spalle dritte','Hals länger':'Collo più lungo','Größer':'Più alto','Wen bearbeiten?':'Chi modificare?','Person':'Persona','links':'sinistra','rechts':'destra','Mitte':'centro',
  'Mehrere Gesichter erkannt. Die gewählte Person blinkt kurz auf.':'Più volti riconosciuti. La persona scelta lampeggia brevemente.',
  'Symmetrie gleicht linke und rechte Gesichtshälfte etwas an. Bei schräg gehaltenem Kopf wirken alle Regler entlang des Gesichts.':'La simmetria avvicina un po’ le due metà del viso. Con la testa inclinata tutti i cursori agiscono lungo il viso.',
  'Plus heißt bei Taille, Bauch, Armen und Schultern schlanker, bei Hüfte, Po, Brust und Kopf größer. „Größer“ streckt die Person von den Füßen aus.':'Più significa più snello per vita, pancia, braccia e spalle, più grande per fianchi, glutei, seno e testa. „Più alto” allunga la persona dai piedi.'});

/* =========================================================
   Paket C: eigene Looks, Projekt weiterbearbeiten, Farbberatung, Vorher-Nachher-Video, große Fotos
   ========================================================= */
// ---------- C1 eigene Looks ----------
const MYL_KEY='lumea-mylooks';
function myLooks(){try{return JSON.parse(localStorage.getItem(MYL_KEY)||'[]')}catch(e){return []}}
function myLooksSet(a){try{localStorage.setItem(MYL_KEY,JSON.stringify(a.slice(0,24)));return true}catch(e){toast(T('Speicher voll – bitte einen Look löschen.'));return false}}
function v8LookMerge(src){const L=LOOK0();for(const k in src){if(src[k]&&typeof src[k]==='object'&&!Array.isArray(src[k]))L[k]={...L[k],...src[k]};else L[k]=src[k]}return L}
function v8FaceCrop(M){const f=M.f,R=M.R;let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const i of FM.oval){x0=Math.min(x0,f[i].x);x1=Math.max(x1,f[i].x);y0=Math.min(y0,f[i].y);y1=Math.max(y1,f[i].y)}
  const cw=(x1-x0)*1.25,chh=cw*208/172,cxp=(x0+x1)/2,cyp=(y0+y1)/2;return {x:cxp-cw/2-R.x,y:cyp-chh/2-R.y,w:cw,h:chh}}
function myLooksBox(){const box=h('div',{class:'mylooks'});const M=faceModel();
  const draw=()=>{box.innerHTML='';const list=myLooks();box.append(h('div',{class:'ttl'},T('Meine Looks')));
    if(list.length){const row=h('div',{class:'hs'});const C=M?v8FaceCrop(M):null;const tmp=M?mk(M.R.w,M.R.h):null;
      list.forEach((it,i)=>{const cv=h('canvas',{width:120,height:145});
        const b=h('button',{class:'card',onclick:()=>{S.look=v8LookMerge(JSON.parse(JSON.stringify(it.look)));S.lookSel=null;if(S.live)S.live.changed=true;liveChanged();toast(T('Look angewendet: ')+it.name)}},h('div',{class:'th'},cv),it.name);
        const del=h('button',{class:'mldel',title:T('Löschen'),onclick:(ev)=>{ev.stopPropagation();const a=myLooks();a.splice(i,1);myLooksSet(a);draw()}},'×');b.append(del);row.append(b);
        if(M)setTimeout(()=>{try{const id=renderFace(v8LookMerge(it.look),S.photo,true);tmp.getContext('2d').putImageData(id,0,0);cx(cv).drawImage(tmp,C.x,C.y,C.w,C.h,0,0,120,145)}catch(e){}},30+i*20)});
      box.append(row)}
    else box.append(note(T('Noch keine eigenen Looks. Stell einen Look ein (auch mit Make-up, Haut und Gesicht) und speichere ihn hier.')));
    const inp=h('input',{type:'text',class:'mlname',placeholder:T('Name, z. B. Hochzeit'),maxlength:24});
    box.append(h('div',{class:'mlsave'},inp,btn(T('Aktuellen Look speichern'),()=>{const any=JSON.stringify(S.look)!==JSON.stringify(LOOK0());if(!any){toast(T('Erst einen Look einstellen.'));return}
      const name=(inp.value||'').trim()||(T('Mein Look')+' '+(myLooks().length+1));const a=myLooks();a.unshift({name,look:JSON.parse(JSON.stringify(S.look)),t:Date.now()});if(myLooksSet(a)){toast(T('Gespeichert: ')+name);draw()}},true)))};
  draw();return box}
{const _bl=buildLooks;buildLooks=function(e){_bl(e);const row=e.querySelector('.hs');const box=myLooksBox();if(row)row.after(box);else e.append(box)}}

// ---------- C2 Projekt weiterbearbeiten ----------
const PJ={db:null,lastVer:-1,saving:false,max:3};
function pjDB(){if(PJ.db)return PJ.db;PJ.db=new Promise((res,rej)=>{const r=indexedDB.open('lumea-projekte',1);r.onupgradeneeded=()=>r.result.createObjectStore('p',{keyPath:'id'});r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});return PJ.db}
async function pjTx(mode,fn){const db=await pjDB();return new Promise((res,rej)=>{const tx=db.transaction('p',mode);const st=tx.objectStore('p');let out;try{out=fn(st)}catch(e){rej(e)}tx.oncomplete=()=>res(out&&out.result!==undefined?out.result:out);tx.onerror=()=>rej(tx.error)})}
const toBlob=(c,type,q)=>new Promise(r=>c.toBlob(r,type,q));
async function pjSave(){if(!S.photo||PJ.saving||S.live||!S.projId)return;if(PJ.lastVer===S.ver+':'+S.maskVer)return;PJ.saving=true;const ver=S.ver+':'+S.maskVer;
  try{const th=mk(180,Math.round(180*S.H/S.W));th.getContext('2d').drawImage(exportCanvas(),0,0,th.width,th.height);
    const rec={id:S.projId,t:Date.now(),w:S.W,h:S.H,photo:await toBlob(S.photo,'image/png'),orig:S.orig?await toBlob(S.orig,'image/jpeg',.95):null,mask:S.mask?await toBlob(S.mask,'image/png'):null,
      bg:JSON.parse(JSON.stringify(S.bg||{type:'none'})),bgImg:S.bgImg&&S.bgImg.width?await toBlob(S.bgImg.getContext?S.bgImg:(()=>{const c=mk(S.bgImg.width,S.bgImg.height);cx(c).drawImage(S.bgImg,0,0);return c})(),'image/jpeg',.92):null,shadow:S.shadow||0,thumb:await toBlob(th,'image/jpeg',.8)};
    await pjTx('readwrite',st=>st.put(rec));PJ.lastVer=ver;
    const all=await pjList();for(const p of all.slice(PJ.max))await pjTx('readwrite',st=>st.delete(p.id))}
  catch(e){console.warn('Projekt sichern',e)}finally{PJ.saving=false}}
async function pjList(){try{const a=await pjTx('readonly',st=>st.getAll());return (a||[]).sort((x,y)=>y.t-x.t)}catch(e){return []}}
const blobImg=b=>new Promise((res,rej)=>{const u=URL.createObjectURL(b),im=new Image();im.onload=()=>{res(im);setTimeout(()=>URL.revokeObjectURL(u),1000)};im.onerror=rej;im.src=u});
const imgCanvas=im=>{const c=mk(im.naturalWidth||im.width,im.naturalHeight||im.height);cx(c).drawImage(im,0,0);return c};
async function pjOpen(p){busy(true,T('Projekt wird geöffnet…'));try{const ph=await blobImg(p.photo);const keepRes=SET.res;SET.res=Math.max(SET.res,ph.naturalWidth,ph.naturalHeight);setImage(ph);SET.res=keepRes;
    if(p.orig){const o=imgCanvas(await blobImg(p.orig));S.orig=o}if(p.mask){S.mask=imgCanvas(await blobImg(p.mask))}S.bg=p.bg||{type:'none'};if(p.bgImg)S.bgImg=imgCanvas(await blobImg(p.bgImg));S.shadow=p.shadow||0;
    S.projId=p.id;PJ.lastVer=S.ver+':'+S.maskVer;touch();touchMask();bgDirty();toast(T('Weiter geht’s – dein Projekt ist geöffnet.'))}
  catch(e){console.error(e);toast(T('Projekt konnte nicht geöffnet werden.'))}busy(false)}
async function pjWelcome(){const wi=document.querySelector('#welcome .wi');if(!wi)return;let box=$('#pjBox');const list=await pjList();
  if(!list.length){if(box)box.remove();return}
  if(!box){box=h('div',{id:'pjBox',class:'pjbox'});const g=$('#wGrid');if(g)g.before(box);else wi.append(box)}
  box.innerHTML='';box.append(h('div',{class:'pjt'},T('Weiterbearbeiten')));const row=h('div',{class:'pjrow'});
  for(const p of list){const im=h('img',{alt:''});im.src=URL.createObjectURL(p.thumb);const d=new Date(p.t);
    const b=h('button',{class:'pjc',onclick:()=>pjOpen(p)},im,h('span',{},d.toLocaleDateString()+' '+d.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})));
    const x=h('button',{class:'pjx',title:T('Entfernen'),onclick:async(ev)=>{ev.stopPropagation();await pjTx('readwrite',st=>st.delete(p.id));pjWelcome()}},'×');b.append(x);row.append(b)}
  box.append(row,h('p',{class:'pjn'},T('Lumea merkt sich deine letzten 3 Fotos mit allen Änderungen – nur auf diesem Gerät.')))}
{const _si=setImage;setImage=function(src){_si(src);S.projId='p'+Date.now();PJ.lastVer=-1}}
setInterval(()=>{if(S.photo&&!S.live&&document.visibilityState==='visible')pjSave()},5000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')pjSave()});
{const w=$('#welcome');if(w){new MutationObserver(()=>{if(!w.hidden)pjWelcome()}).observe(w,{attributes:true,attributeFilter:['hidden']});setTimeout(pjWelcome,300)}}

// ---------- C3 Farbberatung ----------
function v8Lab(r,g,b){const f=v=>{v/=255;return v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4)};const R=f(r),G=f(g),B=f(b);
  let X=(R*.4124+G*.3576+B*.1805)/.95047,Y=R*.2126+G*.7152+B*.0722,Z=(R*.0193+G*.1192+B*.9505)/1.08883;const k=t=>t>.008856?Math.cbrt(t):7.787*t+16/116;
  const fx=k(X),fy=k(Y),fz=k(Z);return [116*fy-16,500*(fx-fy),200*(fy-fz)]}
function v8MaskMean(maskCv,filter){const W=S.W,H=S.H;const m=maskCv.getContext('2d',{willReadFrequently:true}).getImageData(0,0,W,H).data,p=S.photo.getContext('2d',{willReadFrequently:true}).getImageData(0,0,W,H).data;
  const px=[];const st=Math.max(1,Math.round(Math.sqrt(W*H/60000)));for(let y=0;y<H;y+=st)for(let x=0;x<W;x+=st){const i=(y*W+x)*4;if(m[i+3]<200)continue;if(filter&&!filter(x,y))continue;px.push([p[i],p[i+1],p[i+2]])}
  if(px.length<30)return null;px.sort((a,b)=>lumOf(...a)-lumOf(...b));const lo=Math.floor(px.length*.2),hi=Math.floor(px.length*.8);let r=0,g=0,b=0;for(let i=lo;i<hi;i++){r+=px[i][0];g+=px[i][1];b+=px[i][2]}const n=hi-lo;return [r/n,g/n,b/n]}
const hex=c=>'#'+c.map(v=>Math.round(clamp(v,0,255)).toString(16).padStart(2,'0')).join('');
const SEASONS={
  'Frühling':{d:'warm, hell und klar',pal:['#ff8c69','#ffb347','#f4d35e','#9bc53d','#3fb8af','#5dade2','#f7cac9','#e2725b','#c19a6b','#fffdd0','#ff6f61','#2e8b57'],lips:['#ff7f6a','#e8735a','#ff8a8a','#d2691e'],hair:['#c8834a','#e0b062','#a0522d','#f0c27b'],metal:'Gold, Roségold',avoid:'Schwarz, kaltes Grau, sehr dunkle Kühltöne'},
  'Sommer':{d:'kühl, hell und sanft',pal:['#b0c4de','#87a8d0','#9fb8ad','#c3b1e1','#e6a8d7','#d8a7b1','#f4c2c2','#778899','#4682b4','#bc8f8f','#e0e0f0','#5f9ea0'],lips:['#d58a94','#c76b8a','#b5838d','#e8a0b0'],hair:['#8b7d6b','#a39081','#c2b280','#6e5a4a'],metal:'Silber, Weißgold',avoid:'Orange, Senfgelb, sehr knallige Farben'},
  'Herbst':{d:'warm, tief und gedeckt',pal:['#8b4513','#cd853f','#d2691e','#b8860b','#808000','#556b2f','#a0522d','#e2725b','#c19a6b','#800000','#2f4f4f','#daa520'],lips:['#a0522d','#b5543c','#8b3a3a','#c06040'],hair:['#6b3e26','#8b4513','#a0522d','#4a2c1d'],metal:'Gold, Bronze, Kupfer',avoid:'Pastell-Rosa, kaltes Blau, reines Weiß'},
  'Winter':{d:'kühl, tief und klar',pal:['#000000','#ffffff','#1e3a8a','#4b0082','#c8102e','#e30b5c','#008080','#2e8b57','#36454f','#c0c0c0','#8b008b','#00bfff'],lips:['#c8102e','#8b1a4a','#a0153e','#e30b5c'],hair:['#1a1110','#2b1d1a','#3b2f2f','#4a0e0e'],metal:'Silber, Platin',avoid:'Beige, Camel, Orange-Töne'}};
function v8ColorAnalysis(){const sg=AI.res.seg,fr=AI.res.face;if(!sg||!fr)return null;const M=faceModel();const R=M.R;
  const inFace=(x,y)=>x>=R.x&&x<R.x+R.w&&y>=R.y&&y<R.y+R.h;const skin=v8MaskMean(sg.faceSkin,inFace)||v8MaskMean(sg.skin,inFace);if(!skin)return null;
  const hair=v8MaskMean(sg.hair);let eye=null;try{const im=getMask(M,'iris');if(im&&im.bb){const d=S.photo.getContext('2d',{willReadFrequently:true}).getImageData(R.x,R.y,R.w,R.h).data;let r=0,g=0,b=0,n=0;for(let i=0;i<im.a.length;i++)if(im.a[i]>.5){r+=d[i*4];g+=d[i*4+1];b+=d[i*4+2];n++}if(n>8)eye=[r/n,g/n,b/n]}}catch(e){}
  const [L,a,b]=v8Lab(...skin);const hue=Math.atan2(b,a)*180/Math.PI;const chroma=Math.hypot(a,b);
  const tone=hue>=56?'warm':hue<=47?'kühl':'neutral';const Lh=hair?v8Lab(...hair)[0]:L;const contrast=Math.abs(L-Lh);
  let season;if(tone==='warm')season=(L>62&&contrast<38)?'Frühling':'Herbst';else if(tone==='kühl')season=(contrast>40||L<50)?'Winter':'Sommer';
  else season=contrast>45?(hue<51?'Winter':'Herbst'):(L>62?(hue<51?'Sommer':'Frühling'):(hue<51?'Sommer':'Herbst'));
  return {skin,hair,eye,L,a,b,hue,chroma,tone,contrast,season}}
function buildColors(e){const A=v8ColorAnalysis();if(!A){e.append(note(T('Für die Farbberatung braucht die App ein gut sichtbares Gesicht bei möglichst neutralem Licht.')));return}
  const S2=SEASONS[A.season];const sw=(c,t)=>h('span',{class:'csw',style:`background:${c}`,title:t||c});
  const toneTxt={warm:T('warm (gelblich-golden)'),'kühl':T('kühl (rosig-bläulich)'),neutral:T('neutral (dazwischen)')}[A.tone];
  e.append(h('div',{class:'cres'},h('div',{class:'crow'},sw(hex(A.skin),T('Haut')),A.hair?sw(hex(A.hair),T('Haare')):'',A.eye?sw(hex(A.eye),T('Augen')):'',
      h('div',{},h('b',{},T('Unterton: ')+toneTxt),h('span',{},T('Farbtyp: ')+T(A.season)+' – '+T(S2.d)))),
    note(T('Gemessen an deiner Wangenhaut, den Haaren und den Augen in diesem Foto. Licht und Filter verfälschen das Ergebnis – am besten ein Foto bei Tageslicht ohne Filter nehmen.'))));
  e.append(h('div',{class:'ttl'},T('Diese Farben stehen dir (Kleidung)')),h('div',{class:'cpal'},...S2.pal.map(c=>h('button',{class:'csw big',style:`background:${c}`,onclick:()=>v8TryCloth(c)}))));
  e.append(h('div',{class:'ttl'},T('Lippenstift')),h('div',{class:'cpal'},...S2.lips.map(c=>h('button',{class:'csw big',style:`background:${c}`,onclick:()=>v8TryLips(c)}))));
  e.append(h('div',{class:'ttl'},T('Haarfarbe')),h('div',{class:'cpal'},...S2.hair.map(c=>h('button',{class:'csw big',style:`background:${c}`,onclick:()=>v8TryHair(c)}))));
  e.append(note('<b>'+T('Schmuck: ')+'</b>'+T(S2.metal)+'. <b>'+T('Eher meiden: ')+'</b>'+T(S2.avoid)+'.'),note(T('Tippe eine Farbe an, um sie gleich an dir auszuprobieren. „Übernehmen“ behält sie, „Verwerfen“ nimmt sie zurück.')),
    h('div',{class:'btns'},btn(T('Übernehmen'),()=>{if(S.live){liveCommit();toast(T('Übernommen'))}},true),btn(T('Verwerfen'),()=>{if(S.live)liveDiscard()})))}
function v8TryLips(c){liveSet('face');S.look.lips={...S.look.lips,c,a:Math.max(.6,S.look.lips.a||0),fin:S.look.lips.fin||'satin'};S.live.changed=true;liveChanged()}
function v8TryHair(c){if(!AI.res.seg||!AI.res.seg.hair)return;liveSet('hair');Object.assign(S.hairP,{mode:'color',c1:c,amt:.7});S.live.changed=true;liveChanged()}
function v8TryCloth(c){if(!AI.res.seg||!AI.res.seg.clothes)return;liveSet('clothes');Object.assign(S.clothP,{mode:'color',c1:c,amt:.85});S.live.changed=true;liveChanged()}
{const _mkC=mkTools;mkTools=function(){const t=_mkC();const tool={id:'colors',name:'Farbberatung',ai:true,panel:(el,tt)=>needAI(el,['face','seg'],tt,(e)=>buildColors(e))};
  const i=t.ki.findIndex(x=>x&&x.id==='quick');t.ki.splice(i<0?t.ki.length:i+1,0,tool);return t};TOOLS=mkTools()}
{const _bq=buildQuick;buildQuick=function(el){_bq(el);const q=el.querySelector('.quick');if(q)q.append(h('button',{class:'qa',onclick:()=>{selectTab('ki');selectTool(TOOLS.ki.find(x=>x.id==='colors'))},html:IC(ICONS.ki)+`<b>${T('Farbberatung')}</b>`}))}}
{const _ar=asRun;asRun=async function(text){const t=' '+asNorm(text)+' ';
  if(/farbberat|farbtyp|unterton|welche farben|was steht mir|culori|subton|colori|sottotono|armocromia/.test(t)&&S.photo){selectTab('ki');selectTool(TOOLS.ki.find(x=>x.id==='colors'));return [T('Farbberatung geöffnet – unten siehst du deinen Unterton und passende Farben.')]}
  return _ar(text)}}

// ---------- C4 Vorher-Nachher-Video ----------
async function v8BeforeAfterVideo(){
  if(!window.MediaRecorder){toast(T('Video-Aufnahme wird von diesem Browser nicht unterstützt.'));return}
  if(S.live)liveCommit();const after=exportCanvas();const before=S.orig||S.photo;
  const W=1080,H=1920,c=mk(W,H),g=cx(c);
  const fit=(im)=>{const s=Math.min(W*.92/im.width,H*.78/im.height);const w=im.width*s,hh=im.height*s;return {x:(W-w)/2,y:(H-hh)/2-20,w,h:hh}};
  const fa=fit(after),fb=fit(before);const bgc=mk(W,H);{const bg=cx(bgc);bg.filter='blur(40px) brightness(.55)';bg.drawImage(after,-60,-60,W+120,H+120);bg.filter='none'}
  const types=['video/mp4;codecs=avc1','video/mp4','video/webm;codecs=vp9','video/webm'];const mime=types.find(t=>MediaRecorder.isTypeSupported&&MediaRecorder.isTypeSupported(t))||'';
  const stream=c.captureStream(30);let rec;try{rec=new MediaRecorder(stream,mime?{mimeType:mime,videoBitsPerSecond:10e6}:{videoBitsPerSecond:10e6})}catch(e){toast(T('Aufnahme konnte nicht starten.'));return}
  const chunks=[];rec.ondataavailable=e=>{if(e.data&&e.data.size)chunks.push(e.data)};
  const done=new Promise(r=>rec.onstop=r);const DUR=6.5;busy(true,T('Vorher-Nachher-Video wird erstellt…'));
  const label=(t,x,y,al)=>{g.save();g.globalAlpha=al;g.font='600 54px system-ui,-apple-system,sans-serif';const w=g.measureText(t).width+56;g.fillStyle='rgba(0,0,0,.45)';g.beginPath();g.roundRect(x-w/2,y-46,w,80,40);g.fill();g.fillStyle='#fff';g.textAlign='center';g.fillText(t,x,y+12);g.restore()};
  const frame=(tt)=>{g.drawImage(bgc,0,0);
    // 0–1.2 s vorher, 1.2–3.4 s Wischen, 3.4–5 s nachher, 5–6.5 s halb/halb
    let p;if(tt<1.2)p=0;else if(tt<3.4){const u=(tt-1.2)/2.2;p=u*u*(3-2*u)}else if(tt<5)p=1;else{const u=Math.min(1,(tt-5)/.8);p=1-.5*(u*u*(3-2*u))}
    g.drawImage(before,fb.x,fb.y,fb.w,fb.h);
    if(p>0){const xw=fa.x+fa.w*(1-p);g.save();g.beginPath();g.rect(xw,fa.y-2,fa.x+fa.w-xw,fa.h+4);g.clip();g.drawImage(after,fa.x,fa.y,fa.w,fa.h);g.restore();
      if(p<1){g.fillStyle='#fff';g.fillRect(xw-3,fa.y,6,fa.h);g.beginPath();g.arc(xw,fa.y+fa.h/2,34,0,7);g.fill();g.fillStyle='#333';g.font='700 34px system-ui';g.textAlign='center';g.fillText('⇆',xw,fa.y+fa.h/2+12)}}
    const ly=fa.y+fa.h+90;label(T('Vorher'),W*.27,ly,p<.98?1:.35);label(T('Nachher'),W*.73,ly,p>.02?1:.35);
    g.save();g.globalAlpha=.7;g.fillStyle='#fff';g.font='500 34px system-ui';g.textAlign='center';g.fillText('Lumea',W/2,H-70);g.restore()};
  frame(0);rec.start(250);const t0=performance.now();
  await new Promise(res=>{const loop=()=>{const tt=(performance.now()-t0)/1000;frame(Math.min(tt,DUR));if(tt>=DUR){res();return}requestAnimationFrame(loop)};requestAnimationFrame(loop)});
  rec.stop();await done;busy(false);const blob=new Blob(chunks,{type:(mime||'video/webm').split(';')[0]});
  const ext=blob.type.includes('mp4')?'mp4':'webm';await saveBlob(blob,'lumea-vorher-nachher.'+ext);return blob}
(function(){const btnE=$('#bExport');if(!btnE)return;const orig=btnE.onclick;
  btnE.onclick=(e)=>{const before=new Set(document.querySelectorAll('.modal'));orig(e);
    const s=[...document.querySelectorAll('.modal')].find(m=>!before.has(m));if(!s)return;const h2=s.querySelector('h2');if(!h2||h2.textContent.trim()!==T('Sichern'))return;
    const last=s.querySelector('[data-close]');const b=h('button',{class:'btn',onclick:()=>{s.remove();v8BeforeAfterVideo()}},T('Vorher-Nachher-Video (Reel, 9:16)'));if(last)last.before(b);else s.append(b)}})();

// ---------- C5 große Fotos auf schwachen Handys ----------
function v8SafeRes(){const mem=navigator.deviceMemory||0;const cores=navigator.hardwareConcurrency||4;
  if(mem&&mem<=2)return 1600;if(mem&&mem<=4)return 2400;if(IS_IOS&&!mem&&Math.min(screen.width,screen.height)<=375)return 2400;if(cores<=2)return 1600;return 99999}
{const _si2=setImage;setImage=function(src){const w=src.naturalWidth||src.width,hh=src.naturalHeight||src.height;const want=SET.res,safe=v8SafeRes();
  let use=Math.min(want,safe);const keep=SET.res;SET.res=use;
  try{_si2(src);if(!S.photo||!S.photo.getContext('2d'))throw new Error('canvas')}
  catch(err){console.warn('Bild zu groß, verkleinere',err);let ok=false;for(const r of [2400,1600,1200]){if(r>=use)continue;SET.res=r;try{_si2(src);ok=true;use=r;break}catch(e2){}}
    if(!ok){SET.res=keep;toast(T('Dieses Foto ist zu groß für dieses Gerät.'));return}}
  SET.res=keep;if(use<want&&Math.max(w,hh)>use)toast(T('Großes Foto: zum flüssigen Arbeiten auf ')+use+T(' px gebracht. Die volle Größe schafft dieses Handy nicht sicher.'))}}
// Stile für Paket C
(function(){const st=document.createElement('style');st.textContent=`
.mylooks{margin:4px 0 10px}.mylooks .card{position:relative}.mldel{position:absolute;top:-4px;right:-4px;width:24px;height:24px;border-radius:12px;background:#2a2430;color:#fff;font-size:15px;line-height:22px;box-shadow:0 0 0 1px var(--stroke)}
.mlsave{display:flex;gap:8px;align-items:center;margin-top:6px}.mlname{flex:1;min-width:0;height:38px;border-radius:12px;border:1px solid var(--stroke);background:var(--glass2);color:var(--text);padding:0 12px;font-size:14px}
.pjbox{margin:14px 0 6px;width:100%}.pjt{font-weight:700;font-size:15px;margin-bottom:8px;text-align:left}.pjrow{display:flex;gap:10px;overflow-x:auto}
.pjc{position:relative;flex:none;width:104px;display:flex;flex-direction:column;gap:4px;align-items:center;font-size:11px;color:var(--mute)}.pjc img{width:104px;height:130px;object-fit:cover;border-radius:14px;box-shadow:inset 0 0 0 1px var(--stroke)}
.pjx{position:absolute;top:-4px;right:-4px;width:24px;height:24px;border-radius:12px;background:#2a2430;color:#fff;font-size:15px;line-height:22px}.pjn{font-size:11.5px;color:var(--faint);margin:6px 0 0;text-align:left}
.cres{padding:10px 12px;border-radius:14px;background:var(--glass2);margin:4px 0 8px}.crow{display:flex;gap:10px;align-items:center}.crow div{display:flex;flex-direction:column;gap:2px;font-size:13px}.crow span.csw{flex:none}
.csw{display:inline-block;width:28px;height:28px;border-radius:14px;box-shadow:inset 0 0 0 1px rgba(255,255,255,.25)}.csw.big{width:38px;height:38px;border-radius:19px}.cpal{display:flex;flex-wrap:wrap;gap:8px;margin:4px 0 10px}
`;document.head.append(st)})();
Object.assign(I18N.ro||{},{'Meine Looks':'Look-urile mele','Aktuellen Look speichern':'Salvează look-ul actual','Name, z. B. Hochzeit':'Nume, ex. Nuntă','Mein Look':'Look-ul meu','Weiterbearbeiten':'Continuă editarea','Farbberatung':'Consultanță culori','Übernehmen':'Aplică','Verwerfen':'Renunță','Vorher':'Înainte','Nachher':'După','Vorher-Nachher-Video (Reel, 9:16)':'Video înainte-după (Reel, 9:16)','Lippenstift':'Ruj','Haarfarbe':'Culoare păr','Diese Farben stehen dir (Kleidung)':'Aceste culori ți se potrivesc (haine)','Frühling':'Primăvară','Sommer':'Vară','Herbst':'Toamnă','Winter':'Iarnă'});
Object.assign(I18N.it||{},{'Meine Looks':'I miei look','Aktuellen Look speichern':'Salva il look attuale','Name, z. B. Hochzeit':'Nome, es. Matrimonio','Mein Look':'Il mio look','Weiterbearbeiten':'Continua a modificare','Farbberatung':'Consulenza colori','Übernehmen':'Applica','Verwerfen':'Annulla','Vorher':'Prima','Nachher':'Dopo','Vorher-Nachher-Video (Reel, 9:16)':'Video prima-dopo (Reel, 9:16)','Lippenstift':'Rossetto','Haarfarbe':'Colore capelli','Diese Farben stehen dir (Kleidung)':'Questi colori ti donano (vestiti)','Frühling':'Primavera','Sommer':'Estate','Herbst':'Autunno','Winter':'Inverno'});

/* =========================================================
   Paket D: Gemini-Vorlagen und lokale Extras
   ========================================================= */
// ---------- D1–D3 Gemini-Vorlagen ----------
PV_TPL.push(
 ['frisur','Frisur ändern','Ändere an diesem Foto nur die Frisur: {wunsch}. Die neuen Haare sollen völlig echt aussehen: einzelne Strähnen, natürlicher Glanz passend zum Licht im Foto, weiche, saubere Übergänge zu Stirn, Ohren, Hals und Hintergrund, keine Perücken-Kante. Gesicht, Gesichtsform, Haut, Augen, Make-up, Kleidung, Pose und Hintergrund bleiben genau gleich.'],
 ['schaerfe','Unscharfes Foto retten','Dieses Foto ist unscharf oder verwackelt. Mach es scharf, als wäre es mit ruhiger Hand und richtigem Fokus aufgenommen: klare Augen, Wimpern, Haare und Kanten, natürliche Hautstruktur ohne Plastik-Look, kein Rauschen und keine hellen Ränder vom Nachschärfen. Erfinde keine neuen Details: Gesichtszüge, Mimik, Farben und Proportionen bleiben exakt gleich.'],
 ['erweitern','Bild erweitern','Erweitere dieses Foto über seine Ränder hinaus, {wunsch}. Das bestehende Bild bleibt unverändert in der Mitte. Ergänze die Umgebung glaubwürdig mit derselben Perspektive, demselben Licht, derselben Schärfe und Körnung, sodass keine Übergangskante zu sehen ist. Füge keine zusätzlichen Personen hinzu.']);
{const _pp8=pvPrompt;pvPrompt=function(){if(!['frisur','schaerfe','erweitern'].includes(PV.tpl))return _pp8();
  const t=PV_TPL.find(x=>x[0]===PV.tpl);const w=PV.wish.trim();
  const def={frisur:'ein moderner, gepflegter Schnitt, der zur Gesichtsform passt',erweitern:'gleichmäßig an allen Seiten um etwa ein Viertel, sodass mehr von der Umgebung zu sehen ist'}[PV.tpl]||'';
  let p=t[2].replace('{wunsch}',w||def);
  if(PV.tpl!=='erweitern')p+=' Behalte exakt denselben Bildausschnitt, dasselbe Seitenverhältnis, die Pose, das Gesicht, die Körperform und die Position aller Personen bei.';
  if(PV.mode==='filter'&&PV.regions.some(r=>r.on))p+=' Die verpixelten Bereiche (Gesichter bzw. Kennzeichen) sind absichtlich unkenntlich gemacht: bitte genau so verpixelt lassen und nicht durch erfundene Gesichter oder Kennzeichen ersetzen.';
  if(PV.tpl==='schaerfe'&&w)p+=' Außerdem: '+w;
  return p}}
// Beim Zurückholen eines erweiterten Bildes ist das Original im Gemini-Bild kleiner: größeren Suchbereich nehmen
{const _pa8=pvAlign;pvAlign=function(O,R,regions){if(!PV._wide)return _pa8(O,R,regions);
  const levels=[56,140,360];let best=null;const ar=R.width/O.width;
  for(let li=0;li<levels.length;li++){const Lw=levels[li];const ko=Lw/O.width;const GO=pvGray(O,Lw,Math.round(O.height*ko));const kr=Lw/R.width;
    const GR=pvGray(R,Math.max(4,Math.round(R.width*kr)),Math.max(4,Math.round(R.height*kr)));
    const excl=(x,y)=>regions.some(r=>{const b=pvBox(r);const X=x/ko,Y=y/ko;return X>b.x-b.w*.1&&X<b.x+b.w*1.1&&Y>b.y-b.h*.1&&Y<b.y+b.h*1.1});
    const pts=pvPts(GO,excl,li===2?2:(li===0?2:1));
    let cand;if(!best){cand=[];for(let s=.42;s<=1.08;s*=1.03)for(let ty=-Lw*.45;ty<=Lw*.45;ty+=1)for(let tx=-Lw*.45;tx<=Lw*.45;tx+=1)cand.push([s,tx+(1-s)*GO.w/2,ty+(1-s)*GO.h/2])}
    else{const f=Lw/levels[li-1];cand=[];const ds=li===1?.012:.004;for(let s=best[0]-ds*3;s<=best[0]+ds*3+1e-9;s+=ds)for(let dy=-3;dy<=3;dy++)for(let dx=-3;dx<=3;dx++)cand.push([s,best[1]*f+dx,best[2]*f+dy])}
    let bs=-2,bc=null;for(const c of cand){const v=pvNCC(GO,GR,pts,c[0],c[1],c[2]);if(v>bs){bs=v;bc=c}}best=bc;best.score=bs;best.L=Lw}
  const k=R.width/best.L;return {s:best[0]*ar,tx:best[1]*k,ty:best[2]*k,score:best.score}}}
{const _pr8=pvReinsert;pvReinsert=async function(R,rec){PV._wide=rec&&rec.tpl==='erweitern';try{return await _pr8(R,rec)}finally{PV._wide=false}}}
function v8GemBtn(tpl,label){return btn(label,()=>{if(S.live)liveCommit();PV.tpl=tpl;PV.wish='';pvOpenShare()},false,ICONS.ki)}

// ---------- D2 Unscharfe Fotos retten (lokal) ----------
S.dbP={amt:.75,sig:0,auto:0};const DB8={key:'',Y:null,det:null,sig:0};
function v8Gk(s){const r=Math.max(1,Math.ceil(s*3));const k=new Float32Array(2*r+1);let t=0;for(let i=-r;i<=r;i++){k[i+r]=Math.exp(-i*i/(2*s*s));t+=k[i+r]}for(let i=0;i<k.length;i++)k[i]/=t;return k}
function v8Conv(src,W,H,k,tmp,dst){const r=(k.length-1)>>1;
  for(let y=0;y<H;y++){const o=y*W;for(let x=0;x<W;x++){let s=0;if(x>=r&&x<W-r){for(let j=-r;j<=r;j++)s+=src[o+x+j]*k[j+r]}else{for(let j=-r;j<=r;j++){let xx=x+j;xx=xx<0?0:xx>=W?W-1:xx;s+=src[o+xx]*k[j+r]}}tmp[o+x]=s}}
  for(let y=0;y<H;y++){const o=y*W;if(y>=r&&y<H-r){for(let x=0;x<W;x++){let s=0;for(let j=-r;j<=r;j++)s+=tmp[o+j*W+x]*k[j+r];dst[o+x]=s}}
    else for(let x=0;x<W;x++){let s=0;for(let j=-r;j<=r;j++){let yy=y+j;yy=yy<0?0:yy>=H?H-1:yy;s+=tmp[yy*W+x]*k[j+r]}dst[o+x]=s}}
  return dst}
function v8MinMax(a,W,H,r,isMax){const t=new Float32Array(W*H),o=new Float32Array(W*H);const f=isMax?Math.max:Math.min;
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){let v=a[y*W+x];for(let j=1;j<=r;j++){if(x-j>=0)v=f(v,a[y*W+x-j]);if(x+j<W)v=f(v,a[y*W+x+j])}t[y*W+x]=v}
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){let v=t[y*W+x];for(let j=1;j<=r;j++){if(y-j>=0)v=f(v,t[(y-j)*W+x]);if(y+j<H)v=f(v,t[(y+j)*W+x])}o[y*W+x]=v}return o}

// ---- FFT (radix 2) und Wiener-Entfaltung mit Gauß-Unschärfe ----
function v8FFT1(re,im,n,inv){for(let i=1,j=0;i<n;i++){let bit=n>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;if(i<j){let t=re[i];re[i]=re[j];re[j]=t;t=im[i];im[i]=im[j];im[j]=t}}
  for(let len=2;len<=n;len<<=1){const ang=(inv?2:-2)*Math.PI/len,wr=Math.cos(ang),wi=Math.sin(ang);for(let i=0;i<n;i+=len){let cr=1,ci=0;const h2=len>>1;for(let k=0;k<h2;k++){const a=i+k,b=a+h2;const xr=re[b]*cr-im[b]*ci,xi=re[b]*ci+im[b]*cr;re[b]=re[a]-xr;im[b]=im[a]-xi;re[a]+=xr;im[a]+=xi;const t=cr*wr-ci*wi;ci=cr*wi+ci*wr;cr=t}}}}
function v8FFT2(re,im,N,M,inv){const r=new Float64Array(Math.max(N,M)),i2=new Float64Array(Math.max(N,M));
  for(let y=0;y<M;y++){const o=y*N;for(let x=0;x<N;x++){r[x]=re[o+x];i2[x]=im[o+x]}v8FFT1(r,i2,N,inv);for(let x=0;x<N;x++){re[o+x]=r[x];im[o+x]=i2[x]}}
  for(let x=0;x<N;x++){for(let y=0;y<M;y++){r[y]=re[y*N+x];i2[y]=im[y*N+x]}v8FFT1(r,i2,M,inv);for(let y=0;y<M;y++){re[y*N+x]=r[y];im[y*N+x]=i2[y]}}}
function v8Wiener(Y,W,H,sig,K){const pad=Math.ceil(sig*6)+8;let N=1,M=1;while(N<W+2*pad)N<<=1;while(M<H+2*pad)M<<=1;
  const re=new Float32Array(N*M),im=new Float32Array(N*M);
  // gespiegelt auffüllen (keine harten Ränder, sonst Ringe)
  const mir=(v,L)=>{for(let k=0;k<4;k++){if(v<0)v=-v-1;else if(v>=L)v=2*L-v-1;else break}return Math.max(0,Math.min(L-1,v))};
  for(let y=0;y<M;y++){const sy=mir(y-pad,H)*W;let yy=y-pad;for(let x=0;x<N;x++){re[y*N+x]=Y[sy+mir(x-pad,W)]}}
  v8FFT2(re,im,N,M,false);const c=2*Math.PI*Math.PI*sig*sig;
  for(let v=0;v<M;v++){const fy=(v<=M/2?v:v-M)/M;for(let u=0;u<N;u++){const fx=(u<=N/2?u:u-N)/N;const Hf=Math.exp(-c*(fx*fx+fy*fy));const g=Hf/(Hf*Hf+K);const i=v*N+u;re[i]*=g;im[i]*=g}}
  v8FFT2(re,im,N,M,true);const o=new Float32Array(W*H),s=1/(N*M);for(let y=0;y<H;y++)for(let x=0;x<W;x++)o[y*W+x]=re[(y+pad)*N+x+pad]*s;return o}
// Unschärfe messen: Breite starker Kanten (10–90 %), Sigma ≈ Breite / 2,56
function v8EstBlur(Y,W,H){const sm=v8Conv(Y,W,H,v8Gk(.7),new Float32Array(W*H),new Float32Array(W*H));const mags=[];const st=Math.max(1,Math.round(Math.sqrt(W*H/250000)));
  for(let y=12;y<H-12;y+=st)for(let x=12;x<W-12;x+=st){const i=y*W+x;const gx=sm[i+1]-sm[i-1],gy=sm[i+W]-sm[i-W];mags.push(Math.hypot(gx,gy))}
  mags.sort((a,b)=>b-a);const thr=Math.max(.04,mags[Math.floor(mags.length*.006)]||.1);
  const samp=(x,y)=>{const x0=x|0,y0=y|0,fx=x-x0,fy=y-y0,i=y0*W+x0;return (Y[i]*(1-fx)+Y[i+1]*fx)*(1-fy)+(Y[i+W]*(1-fx)+Y[i+W+1]*fx)*fy};
  const ws=[];const R=10;
  for(let y=R+2;y<H-R-2&&ws.length<3000;y+=st)for(let x=R+2;x<W-R-2;x+=st){const i=y*W+x;const gx=sm[i+1]-sm[i-1],gy=sm[i+W]-sm[i-W];const m=Math.hypot(gx,gy);if(m<thr)continue;
    const ux=gx/m,uy=gy/m;const m1=Math.hypot(sm[i+Math.round(ux)+Math.round(uy)*W+1]-sm[i+Math.round(ux)+Math.round(uy)*W-1],sm[i+Math.round(ux)+Math.round(uy)*W+W]-sm[i+Math.round(ux)+Math.round(uy)*W-W]);if(m1>m)continue;
    const pr=[];for(let t=-R;t<=R;t+=.5)pr.push(samp(x+ux*t,y+uy*t));let lo=Infinity,hi=-Infinity;for(const v of pr){if(v<lo)lo=v;if(v>hi)hi=v}if(hi-lo<.12)continue;
    // monotone Kante? (keine zweite Kante im Profil)
    let rev=0;for(let k=1;k<pr.length;k++)if(pr[k]<pr[k-1]-.02)rev++;if(rev>1)continue;
    let a=-1,b=-1;for(let k=0;k<pr.length;k++){const v=(pr[k]-lo)/(hi-lo);if(a<0&&v>=.1)a=k;if(b<0&&v>=.9)b=k}if(a<0||b<0)continue;ws.push((b-a)*.5)}
  if(ws.length<20)return {sig:1,n:ws.length};ws.sort((a,b)=>a-b);const med=ws[Math.floor(ws.length*.35)];return {sig:Math.max(.5,Math.min(4,med/2.56)),n:ws.length}}
async function v8SharpPrep(force){const W=S.W,H=S.H,n=W*H;const key=S.ver+':'+W+'x'+H+':'+S.dbP.sig.toFixed(2);if(!force&&DB8.key===key&&DB8.det)return;
  const px=pxOf(S.photo);const Y=new Float32Array(n);for(let i=0;i<n;i++)Y[i]=(px[i*4]*.299+px[i*4+1]*.587+px[i*4+2]*.114)/255;
  if(!S.dbP.sig){const e=v8EstBlur(Y,W,H);S.dbP.auto=e.sig;S.dbP.sig=Math.max(.6,+e.sig.toFixed(2))}
  const sig=S.dbP.sig,tmp=new Float32Array(n);aiStatus(T('Schärfe wird berechnet…'));await nextFrame();
  const ns0=noiseSigma(px,W,H);const E=v8Wiener(Y,W,H,sig,.0025+300*ns0*ns0);
  aiStatus('');
  // gegen Ringe: nicht über lokales Minimum/Maximum hinaus
  const r=Math.max(1,Math.round(sig));const lo=v8MinMax(Y,W,H,r,false),hi=v8MinMax(Y,W,H,r,true);
  // Rauschen in ruhigen Flächen nicht verstärken
  const ns=noiseSigma(px,W,H);const mu=v8Conv(Y,W,H,v8Gk(2),tmp,new Float32Array(n));const sq=new Float32Array(n);for(let i=0;i<n;i++)sq[i]=Y[i]*Y[i];const mu2=v8Conv(sq,W,H,v8Gk(2),tmp,new Float32Array(n));
  const det=new Float32Array(n);for(let i=0;i<n;i++){let e=E[i];const m=.05;if(e<lo[i]-m)e=lo[i]-m;if(e>hi[i]+m)e=hi[i]+m;const sd=Math.sqrt(Math.max(0,mu2[i]-mu[i]*mu[i]));let w=sd/(ns*3+.002);w=w>1?1:w;det[i]=(e-Y[i])*w}
  DB8.key=key;DB8.det=det;DB8.sig=sig}
function v8RenderSharp(){const out=livePreviewCanvas(S.photo);const p=S.dbP;if(!DB8.det||DB8.det.length!==S.W*S.H||!(p.amt>0))return out;
  const g=out.getContext('2d',{willReadFrequently:true});const id=g.getImageData(0,0,S.W,S.H),D=id.data,det=DB8.det,a=p.amt*255*1.25;
  for(let i=0,j=0;i<det.length;i++,j+=4){const d=det[i]*a;if(d===0)continue;D[j]+=d;D[j+1]+=d;D[j+2]+=d}g.putImageData(id,0,0);return out}
LIVE_R.sharp8=()=>v8RenderSharp();LIVE_RESET.sharp8=()=>{S.dbP.amt=0};
function buildSharp8(e,t){const p=S.dbP;let tmr=0;
  const run=async(force)=>{busy(true,T('Schärfe wird berechnet…'));await nextFrame();try{await v8SharpPrep(force)}catch(er){console.error(er);toast(T('Nicht möglich'))}busy(false);if(S.tool===t){liveChanged();refreshPanel()}};
  if(!DB8.det||DB8.key!==S.ver+':'+S.W+'x'+S.H+':'+p.sig.toFixed(2)){e.append(h('div',{class:'skel'}),note('Lumea misst, wie unscharf das Foto ist …'));setTimeout(()=>run(false),30);return}
  const blurTxt=p.auto?(p.auto<.9?T('Das Foto ist fast scharf. Viel lässt sich hier nicht gewinnen.'):p.auto<2.2?T('Leichte Unschärfe erkannt. Das lässt sich gut verbessern.'):T('Starke Unschärfe erkannt. Lokal wird es nur etwas besser; stark unscharfe Fotos rettet eher Gemini.')):'';
  e.append(blurTxt?note('<b>'+esc(blurTxt)+'</b>'):'',
    slider('Stärke',p.amt,0,1,.01,v=>{p.amt=v;liveChanged()}),
    slider('Unschärfe',p.sig,.5,4,.05,v=>{p.sig=v;clearTimeout(tmr);tmr=setTimeout(()=>run(false),450)},{fmt:v=>v.toFixed(1)+' px'}),
    h('div',{class:'btns'},btn('Automatisch messen',()=>{p.sig=0;run(true)}),v8GemBtn('schaerfe','Stark unscharf? Mit Gemini retten')),
    note('Hilft bei leichter Unschärfe, weichem Fokus und leichtem Verwackeln. Was im Foto gar nicht drauf ist, kann Lumea nicht erfinden. Dafür ist Gemini da. Wichtig: dafür „Ungefiltert“ teilen, sonst setzt Lumea danach das alte, unscharfe Gesicht wieder ein.'));
  liveChanged()}

// ---------- MI-GAN auf frei gewähltem Ausschnitt ----------
async function v8MiganCrop(img,hole,sx,sy,side,write){const W=img.width,H=img.height;
  const s=await ortSession('fill',['mp/fill.m.wasm'],'Auffüll-KI (27 MB, nur beim ersten Mal)');const ort=L6.ort;
  const sw=Math.min(side,W),sh=Math.min(side,H);sx=Math.max(0,Math.min(W-sw,Math.round(sx)));sy=Math.max(0,Math.min(H-sh,Math.round(sy)));
  const N=512,c=mk(N,N),g=c.getContext('2d',{willReadFrequently:true});g.imageSmoothingQuality='high';g.drawImage(img,sx,sy,sw,sh,0,0,N,N);const px=g.getImageData(0,0,N,N).data;
  const hm=new Float32Array(N*N);for(let y=0;y<N;y++){const Y0=sy+Math.floor(y*sh/N),Y1=Math.min(H-1,sy+Math.ceil((y+1)*sh/N));for(let x=0;x<N;x++){const X0=sx+Math.floor(x*sw/N),X1=Math.min(W-1,sx+Math.ceil((x+1)*sw/N));let v=0;
    for(let yy=Y0;yy<=Y1&&!v;yy++)for(let xx=X0;xx<=X1;xx++)if(hole[yy*W+xx]>.5){v=1;break}hm[y*N+x]=v}}
  {const hd=boxF(hm,N,N,2);for(let i=0;i<N*N;i++)hm[i]=hd[i]>.01?1:0}// Loch etwas größer: Randpixel sind beim Verkleinern mit dem Loch vermischt
  const n=N*N,x=new Float32Array(4*n);for(let i=0;i<n;i++){const m=hm[i];x[i]=.5-m;for(let k=0;k<3;k++)x[(k+1)*n+i]=m?0:px[i*4+k]/127.5-1}
  const o=await s.run({x:new ort.Tensor('float32',x,[1,4,N,N])});const y=o[s.outputNames[0]].data;
  const id=g.createImageData(N,N);for(let i=0;i<n;i++){for(let k=0;k<3;k++)id.data[i*4+k]=y[k*n+i]*127.5+127.5;id.data[i*4+3]=255}g.putImageData(id,0,0);
  const big=mk(sw,sh),bg=big.getContext('2d',{willReadFrequently:true});bg.imageSmoothingQuality='high';bg.drawImage(c,0,0,sw,sh);const fd=bg.getImageData(0,0,sw,sh).data;
  const ig=img.getContext('2d',{willReadFrequently:true});const od=ig.getImageData(sx,sy,sw,sh),O=od.data;
  for(let yy=0;yy<sh;yy++)for(let xx=0;xx<sw;xx++){const gi=(sy+yy)*W+sx+xx;if(!(hole[gi]>.5)||!write(sx+xx,sy+yy))continue;const i=(yy*sw+xx)*4;O[i]=fd[i];O[i+1]=fd[i+1];O[i+2]=fd[i+2];O[i+3]=255;hole[gi]=0}
  ig.putImageData(od,sx,sy)}
// passende Körnung in aufgefüllte Stellen
function v8Grain(c,mask,sig){if(!(sig>.002))return;const g=c.getContext('2d',{willReadFrequently:true});const id=g.getImageData(0,0,c.width,c.height),D=id.data;const R=seeded(11);const a=sig*255;
  for(let i=0;i<mask.length;i++){if(!mask[i])continue;const v=gauss(R)*a*mask[i];D[i*4]+=v;D[i*4+1]+=v;D[i*4+2]+=v}g.putImageData(id,0,0)}

// ---------- D3 Bild erweitern (lokal, schmal) ----------
S.exP={fmt:'0.8',pos:'c'};
function v8ExtendSize(fmt,pos){const W=S.W,H=S.H;let nw=W,nh=H;
  if(fmt==='all'){nw=Math.round(W*1.16);nh=Math.round(H*1.16)}else{const r=+fmt;if(W/H<r)nw=Math.round(H*r);else nh=Math.round(W/r)}
  const ex=nw-W,ey=nh-H;const f=pos==='a'?1:pos==='b'?0:.5;return {nw,nh,dx:Math.round(ex*f),dy:Math.round(ey*f),ex,ey}}
async function v8Extend(fmt,pos){if(S.live)liveCommit();if(S.obj&&typeof bakeObject==='function')bakeObject();
  const z=v8ExtendSize(fmt,pos);const {nw,nh,dx,dy}=z;if(z.ex<4&&z.ey<4){toast(T('Das Foto hat schon dieses Format. Wähle „Rundum“.'));return}if(Math.max(z.ex/S.W,z.ey/S.H)>.45){toast(T('Zu viel für lokal. Bitte Gemini nehmen.'));return}
  busy(true,T('Rand wird aufgefüllt…'));await nextFrame();
  try{const L=dx,R=nw-dx-S.W,T2=dy,B=nh-dy-S.H;const px=Math.max(L,R),py=Math.max(T2,B);const WW=nw+2*px,HH=nh+2*py;
    // Arbeitsfläche: Original in der Mitte, neuer Rand = Loch, dahinter das Original gespiegelt.
    // So füllt die KI eine Lücke zwischen zwei bekannten Seiten (das kann sie gut) statt ins Leere zu malen.
    const src=pxOf(S.photo),Wo=S.W,Ho=S.H;const work=mk(WW,HH),wg=work.getContext('2d',{willReadFrequently:true});const wd=wg.createImageData(WW,HH),D=wd.data;
    const hole=new Float32Array(WW*HH),orig=new Float32Array(nw*nh);
    const map=(o,ext,len)=>{if(o>=0&&o<len)return [o,0];if(o<0){if(o>=-ext)return [-1,1];let d=-o-1-ext;d=Math.min(len-1,d);return [d,2]}if(o<len+ext)return [-1,1];let d=o-len-ext;d=Math.min(len-1,d);return [len-1-d,2]};
    for(let Y=0;Y<HH;Y++){const oy=Y-py-dy;const my=map(oy,oy<0?T2:B,Ho);for(let X=0;X<WW;X++){const ox=X-px-dx;const mx=map(ox,ox<0?L:R,Wo);const j=(Y*WW+X)*4;
      const cxo=mx[1]===1?(ox<0?0:Wo-1):mx[0],cyo=my[1]===1?(oy<0?0:Ho-1):my[0];if(mx[1]===1||my[1]===1)hole[Y*WW+X]=1;
      const si=(cyo*Wo+cxo)*4;D[j]=src[si];D[j+1]=src[si+1];D[j+2]=src[si+2];D[j+3]=255}}
    wg.putImageData(wd,0,0);
    // gespiegelten Bereich stark weichzeichnen: er soll nur Farbe und Licht vorgeben, keine Formen (sonst erfindet die KI Klumpen)
    if(px||py){const f=3,sm=mk(Math.max(2,Math.round(WW/f)),Math.max(2,Math.round(HH/f))),sg=cx(sm);sg.imageSmoothingQuality='high';sg.drawImage(work,0,0,sm.width,sm.height);
            wg.save();wg.beginPath();wg.rect(0,0,WW,HH);wg.rect(px,py,nw,nh);wg.clip('evenodd');wg.imageSmoothingQuality='high';wg.drawImage(sm,0,0,WW,HH);wg.restore()}
    for(let y=0;y<nh;y++)for(let x=0;x<nw;x++)if(hole[(y+py)*WW+x+px])orig[y*nw+x]=1;
    const sides=[];if(L>0)sides.push({e:L,ax:'y',c:px+L/2});if(R>0)sides.push({e:R,ax:'y',c:px+nw-R/2});if(T2>0)sides.push({e:T2,ax:'x',c:py+T2/2});if(B>0)sides.push({e:B,ax:'x',c:py+nh-B/2});
    const jobs=[];for(const sd of sides){const side=Math.round(Math.min(Math.max(sd.e*3.4,512),Math.min(WW,HH)));const a0=sd.ax==='y'?py:px,len=sd.ax==='y'?nh:nw;const step=Math.round(side*.62);
      let prev=a0;for(let t=a0-Math.round(side*.2);;t+=step){const last=t+side>=a0+len+Math.round(side*.2);const tt=last?a0+len+Math.round(side*.2)-side:t;const end=last?a0+len:tt+Math.round(side*.78);jobs.push({sd,side,t:tt,from:prev,to:end});prev=end;if(last)break}}
    let k=0;for(const j of jobs){k++;aiStatus(T('Rand wird aufgefüllt… ')+k+' / '+jobs.length);await nextFrame();const {sd,side}=j;
      const sx=sd.ax==='y'?sd.c-side/2:j.t,sy=sd.ax==='y'?j.t:sd.c-side/2;
      await v8MiganCrop(work,hole,sx,sy,side,(x,y)=>{const a=sd.ax==='y'?y:x;return a>=j.from&&a<j.to})}
    const big=mk(nw,nh);cx(big).drawImage(work,px,py,nw,nh,0,0,nw,nh);const n=nw*nh;
    aiStatus('');
    // weicher Übergang an der Originalkante (2 px) und passende Körnung
    v8Grain(big,orig,noiseSigma(pxOf(S.photo),S.W,S.H)*.9);
    const fo=S.orig;geom(nw,nh,(gg,c)=>{if(c===S.photo){gg.drawImage(big,0,0);return}if(c===fo){gg.drawImage(big,0,0);gg.drawImage(c,dx,dy);return}gg.drawImage(c,dx,dy)});
    refreshPanel();toast(T('Bild erweitert. Rückgängig geht jederzeit.'))}
  catch(er){console.error(er);aiStatus('');toast(T('Erweitern fehlgeschlagen'))}busy(false)}
function buildExtend8(el){const p=S.exP;const info=h('p',{class:'note'});
  const upd=()=>{const z=v8ExtendSize(p.fmt,p.pos);const pct=Math.round(Math.max(z.ex/S.W,z.ey/S.H)*100);
    info.innerHTML=z.ex<4&&z.ey<4?T('Das Foto hat schon dieses Format. Wähle „Rundum“.'):`${S.W} × ${S.H} → <b>${z.nw} × ${z.nh}</b> (${pct} % ${T('mehr')}). `+(pct>45?'<b>'+T('Das ist zu viel für die Auffüll-KI auf dem Handy: sie würde Dinge erfinden, die nicht passen. Nimm dafür Gemini oder ein Format näher am Foto.')+'</b>':T('Schmale Ränder füllt die Auffüll-KI auf deinem Handy glaubwürdig auf.'));if(go){go.disabled=pct>45||(z.ex<4&&z.ey<4);go.style.opacity=go.disabled?.45:1}};let go=null;
  el.append(seg('Format',[['0.8','4:5'],['0.5625','9:16'],['1','1:1'],['1.7778','16:9'],['all','Rundum']],p.fmt,v=>{p.fmt=v;upd()}),
    seg('Platz dazu',[['c','Gleichmäßig'],['a','Oben / links'],['b','Unten / rechts']],p.pos,v=>{p.pos=v;upd()}),info,
    h('div',{class:'btns'},go=btn('Erweitern',()=>v8Extend(p.fmt,p.pos),true),v8GemBtn('erweitern','Viel mehr Umgebung mit Gemini')),
    note('Lumea füllt den neuen Rand mit der Auffüll-KI auf deinem Handy (27 MB, nur beim ersten Mal). Rückgängig geht jederzeit.'));upd()}

// ---------- D4 Personen im Hintergrund mit einem Tipp entfernen ----------
function v8PersonComps(){const pm=AI.res.seg&&AI.res.seg.person;if(!pm)return null;const W=S.W,H=S.H;const sc=Math.min(1,480/Math.max(W,H)),w=Math.max(8,Math.round(W*sc)),hh=Math.max(8,Math.round(H*sc));
  const c=mk(w,hh),g=c.getContext('2d',{willReadFrequently:true});g.drawImage(pm,0,0,w,hh);const d=g.getImageData(0,0,w,hh).data;const n=w*hh,on=new Uint8Array(n);for(let i=0;i<n;i++)on[i]=d[i*4+3]>100?1:0;
  const lab=new Int32Array(n).fill(-1),comps=[];const st=new Int32Array(n);
  for(let i=0;i<n;i++){if(!on[i]||lab[i]>=0)continue;const id=comps.length;let sp=0,cnt=0,x0=w,y0=hh,x1=0,y1=0;st[sp++]=i;lab[i]=id;
    while(sp){const j=st[--sp];cnt++;const x=j%w,y=(j/w)|0;if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;
      for(const q of [x>0?j-1:-1,x<w-1?j+1:-1,y>0?j-w:-1,y<hh-1?j+w:-1])if(q>=0&&on[q]&&lab[q]<0){lab[q]=id;st[sp++]=q}}
    comps.push({id,cnt,x0,y0,x1,y1})}
  return {w,h:hh,sc,lab,comps,alpha:d}}
function v8MainComp(C){// Hauptperson: Komponente unter dem gewählten Gesicht, sonst die größte
  const fr=AI.res.face&&AI.res.face.pts;let id=-1;
  if(fr&&fr.length){let sx=0,sy=0;for(const p of fr){sx+=p.x;sy+=p.y}const x=Math.round(sx/fr.length*C.sc),y=Math.round(sy/fr.length*C.sc);
    for(let r=0;r<12&&id<0;r++)for(let dy=-r;dy<=r&&id<0;dy++)for(let dx=-r;dx<=r;dx++){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=C.w||Y>=C.h)continue;const l=C.lab[Y*C.w+X];if(l>=0){id=l;break}}}
  if(id<0){let best=0;for(const c of C.comps)if(c.cnt>best){best=c.cnt;id=c.id}}return id}
async function v8RemovePersonAt(p){if(S._rmBusy)return;S._rmBusy=true;
  try{if(AI.res.geo!==S.geoVer||!AI.res.seg){busy(true,T('Personen werden gesucht…'));await nextFrame();await aiEnsure('seg')}
    const C=v8PersonComps();if(!C){busy(false);toast(T('Keine Person erkannt'));return}
    const x=Math.round(p.x*C.sc),y=Math.round(p.y*C.sc);let id=-1;const rr=Math.round(C.w*.02)+2;
    for(let r=0;r<=rr&&id<0;r++)for(let dy=-r;dy<=r&&id<0;dy++)for(let dx=-r;dx<=r;dx++){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=C.w||Y>=C.h)continue;const l=C.lab[Y*C.w+X];if(l>=0){id=l;break}}
    if(id<0){busy(false);toast(T('Hier wurde keine Person erkannt. Sehr kleine Personen bitte mit „Heilen“ übermalen.'));return}
    const main=v8MainComp(C);if(id===main&&C.comps.length>1||id===main&&C.comps.length===1){busy(false);toast(T('Das ist die Hauptperson oder jemand, der sie berührt. Solche Stellen bitte mit „Heilen“ übermalen.'));return}
    const W=S.W,H=S.H,n=W*H;const cc=C.comps[id];
    // Maske in voller Größe, großzügig erweitert (Haarkanten, Bewegungsunschärfe)
    const sm=mk(C.w,C.h),sg=sm.getContext('2d');const id2=sg.createImageData(C.w,C.h);for(let i=0;i<C.w*C.h;i++)if(C.lab[i]===id){id2.data[i*4+3]=255}sg.putImageData(id2,0,0);
    const big=mk(W,H),bgc=big.getContext('2d',{willReadFrequently:true});bgc.imageSmoothingEnabled=true;bgc.drawImage(sm,0,0,W,H);const bd=bgc.getImageData(0,0,W,H).data;
    const hgt=(cc.y1-cc.y0+1)/C.sc;const grow=Math.max(5,Math.round(hgt*.06));
    let hole=new Float32Array(n);for(let i=0;i<n;i++)hole[i]=bd[i*4+3]>20?1:0;hole=v8MinMax(hole,W,H,grow,true);
    // Hauptperson nie anfassen
    const pm=AI.res.seg.person.getContext('2d',{willReadFrequently:true}).getImageData(0,0,W,H).data;const mainMask=new Uint8Array(n);
    {const ms=mk(C.w,C.h),mg=ms.getContext('2d');const d3=mg.createImageData(C.w,C.h);for(let i=0;i<C.w*C.h;i++)if(C.lab[i]===main)d3.data[i*4+3]=255;mg.putImageData(d3,0,0);const mb=mk(W,H),mbg=mb.getContext('2d',{willReadFrequently:true});mbg.drawImage(ms,0,0,W,H);const md=mbg.getImageData(0,0,W,H).data;
      if(main>=0&&main!==id)for(let i=0;i<n;i++)if(md[i*4+3]>60&&pm[i*4+3]>60){mainMask[i]=1;hole[i]=0}}
    busy(true,T('Person wird entfernt…'));await nextFrame();
    const before=copyCanvas(S.photo);const res=await fillHoles(before,hole);
    const sig=noiseSigma(pxOf(before),W,H);const gm=new Float32Array(n);for(let i=0;i<n;i++)gm[i]=hole[i];v8Grain(res,gm,sig*.9);
    if(S.live)liveCommit();snapshot();cx(S.photo).drawImage(res,0,0);S.geoVer=(S.geoVer||0)+1;touch();busy(false);
    toast(T('Person entfernt. Reste mit „Heilen“ wegtupfen, rückgängig geht jederzeit.'))}
  catch(er){console.error(er);busy(false);toast(T('Entfernen fehlgeschlagen'))}finally{S._rmBusy=false}}
function buildRmPerson(e){e.append(note('<b>Tippe auf die Person, die weg soll.</b> Lumea erkennt sie, nimmt sie heraus und füllt den Hintergrund mit der Auffüll-KI auf deinem Handy auf. Die Hauptperson bleibt unangetastet.'),
  note('Grenzen: Wer die Hauptperson berührt oder sehr klein im Bild ist, wird nicht sauber erkannt. Schatten der Person bleiben stehen. Beides mit „Heilen“ nacharbeiten.'))}

// ---------- Einbindung ----------
{const _mkD=mkTools;mkTools=function(){const t=_mkD();
  const sharp={id:'sharp8',name:'Unscharf retten',ai:true,live:'sharp8',panel:(el,tt)=>{liveSet('sharp8');buildSharp8(el,tt)}};
  let i=t.light.findIndex(x=>x&&x.id==='autoL');t.light.splice(i<0?0:i+1,0,sharp);
  const ext={id:'extend8',name:'Bild erweitern',ai:true,panel:(el)=>buildExtend8(el)};
  i=t.light.findIndex(x=>x&&x.id==='crop');t.light.splice(i<0?t.light.length:i+1,0,ext);
  const rm={id:'rmPerson',name:'Personen entfernen',ai:true,noCursor:true,hint:'Tippe auf die Person, die weg soll.',panel:(el,tt)=>needAI(el,['seg'],tt,(e)=>buildRmPerson(e)),down:(p)=>v8RemovePersonAt(p),move:()=>{},up:()=>{}};
  i=t.retouch.findIndex(x=>x&&x.id==='heal');t.retouch.splice(i<0?t.retouch.length:i+1,0,rm);
  const hg={id:'hairGem',name:'Neue Frisur (Gemini)',ai:true,panel:(el)=>{el.append(note('Einen <b>ganz neuen Haarschnitt</b> (kurz statt lang, Pony, Locken) kann nur eine generative KI malen. Lumea bereitet alles vor: Gesichter werden auf Wunsch verpixelt und danach wieder eingesetzt, der Text für Gemini ist fertig.'),
    h('div',{class:'btns'},btn('Mit Gemini ausprobieren',()=>{if(S.live)liveCommit();PV.tpl='frisur';PV.wish='';pvOpenShare()},true,ICONS.ki)),
    note('Tipp: Schreib im nächsten Fenster deinen Wunsch dazu, z. B. „schulterlanger Bob mit Pony, dunkelbraun“. Bei Pony oder Haaren im Gesicht besser „Ungefiltert“ teilen, sonst setzt Lumea die alte Stirn wieder ein.'))}};
  i=t.hair.findIndex(x=>x&&x.id==='hairA');t.hair.splice(i<0?t.hair.length:i+1,0,hg);return t};TOOLS=mkTools()}
{const _asD=asRun;asRun=async function(txt){const t=' '+asNorm(txt||'')+' ';
  if(S.photo){
    if(/unscharf|verwackelt|verschwommen|nicht scharf|neclar|miscat|mosso|sfocat/.test(t)){selectTab('light');selectTool(TOOLS.light.find(x=>x.id==='sharp8'));return [T('„Unscharf retten“ geöffnet. Lumea misst die Unschärfe und schärft sanft nach.')]}
    if(/bild erweitern|erweitern|mehr hintergrund|mehr rand|extinde|estendi|allarga/.test(t)){selectTab('light');selectTool(TOOLS.light.find(x=>x.id==='extend8'));return [T('„Bild erweitern“ geöffnet. Wähle ein Format und tippe auf Erweitern.')]}
    if(/person(en)? (entfernen|weg)|leute weg|fremde weg|elimina persoan|rimuovi person/.test(t)){selectTab('retouch');selectTool(TOOLS.retouch.find(x=>x.id==='rmPerson'));return [T('Tippe jetzt auf die Person, die weg soll.')]}
    if(/frisur|haarschnitt|coafur|tunsoare|taglio di capelli|acconciatura/.test(t)){selectTab('hair');selectTool(TOOLS.hair.find(x=>x.id==='hairGem'));return [T('Für eine neue Frisur nutzt Lumea Gemini. Tippe auf „Mit Gemini ausprobieren“.')]}}
  return _asD(txt)}}
Object.assign(I18N.ro||{},{'Schärfe wird berechnet…':'Se calculează claritatea…','Das Foto ist fast scharf. Viel lässt sich hier nicht gewinnen.':'Fotografia este aproape clară. Nu se mai poate câștiga mult.','Leichte Unschärfe erkannt. Das lässt sich gut verbessern.':'Neclaritate ușoară detectată. Se poate îmbunătăți bine.','Starke Unschärfe erkannt. Lokal wird es nur etwas besser; stark unscharfe Fotos rettet eher Gemini.':'Neclaritate puternică detectată. Local se îmbunătățește doar puțin; fotografiile foarte neclare le salvează mai bine Gemini.',
  'Das Foto hat schon dieses Format. Wähle „Rundum“.':'Fotografia are deja acest format. Alege „Jur împrejur”.','Zu viel für lokal. Bitte Gemini nehmen.':'Prea mult pentru local. Folosește Gemini.','Rand wird aufgefüllt…':'Marginea se completează…','Rand wird aufgefüllt… ':'Marginea se completează… ','Bild erweitert. Rückgängig geht jederzeit.':'Imagine extinsă. Poți anula oricând.','Erweitern fehlgeschlagen':'Extinderea a eșuat','mehr':'mai mult',
  'Das ist zu viel für die Auffüll-KI auf dem Handy: sie würde Dinge erfinden, die nicht passen. Nimm dafür Gemini oder ein Format näher am Foto.':'Este prea mult pentru AI-ul de completare de pe telefon: ar inventa lucruri care nu se potrivesc. Folosește Gemini sau un format mai apropiat de fotografie.','Schmale Ränder füllt die Auffüll-KI auf deinem Handy glaubwürdig auf.':'Marginile înguste le completează credibil AI-ul de pe telefonul tău.',
  'Personen werden gesucht…':'Se caută persoane…','Keine Person erkannt':'Nicio persoană detectată','Hier wurde keine Person erkannt. Sehr kleine Personen bitte mit „Heilen“ übermalen.':'Aici nu a fost detectată nicio persoană. Persoanele foarte mici acoperă-le cu „Vindecă”.','Das ist die Hauptperson oder jemand, der sie berührt. Solche Stellen bitte mit „Heilen“ übermalen.':'Aceasta este persoana principală sau cineva care o atinge. Astfel de zone acoperă-le cu „Vindecă”.',
  'Person wird entfernt…':'Persoana este eliminată…','Person entfernt. Reste mit „Heilen“ wegtupfen, rückgängig geht jederzeit.':'Persoană eliminată. Resturile le poți șterge cu „Vindecă”, poți anula oricând.','Entfernen fehlgeschlagen':'Eliminarea a eșuat',
  '„Unscharf retten“ geöffnet. Lumea misst die Unschärfe und schärft sanft nach.':'„Salvează neclaritatea” deschis. Lumea măsoară neclaritatea și clarifică delicat.','„Bild erweitern“ geöffnet. Wähle ein Format und tippe auf Erweitern.':'„Extinde imaginea” deschis. Alege un format și atinge Extinde.','Tippe jetzt auf die Person, die weg soll.':'Atinge acum persoana care trebuie să dispară.','Für eine neue Frisur nutzt Lumea Gemini. Tippe auf „Mit Gemini ausprobieren“.':'Pentru o coafură nouă Lumea folosește Gemini. Atinge „Încearcă cu Gemini”.',
  'Automatisch messen':'Măsoară automat','Erweitern':'Extinde','Mit Gemini ausprobieren':'Încearcă cu Gemini','Unschärfe':'Neclaritate','Platz dazu':'Spațiu adăugat','Lumea misst, wie unscharf das Foto ist …':'Lumea măsoară cât de neclară este fotografia …',
  'Unscharf retten':'Salvează neclaritatea','Bild erweitern':'Extinde imaginea','Personen entfernen':'Elimină persoane','Neue Frisur (Gemini)':'Coafură nouă (Gemini)','Tippe auf die Person, die weg soll.':'Atinge persoana care trebuie să dispară.','Rundum':'Jur împrejur','Gleichmäßig':'Uniform','Oben / links':'Sus / stânga','Unten / rechts':'Jos / dreapta','Stark unscharf? Mit Gemini retten':'Foarte neclară? Salvează cu Gemini','Viel mehr Umgebung mit Gemini':'Mult mai mult decor cu Gemini'});
Object.assign(I18N.it||{},{'Schärfe wird berechnet…':'Calcolo della nitidezza…','Das Foto ist fast scharf. Viel lässt sich hier nicht gewinnen.':'La foto è quasi nitida. Non si può guadagnare molto.','Leichte Unschärfe erkannt. Das lässt sich gut verbessern.':'Leggera sfocatura rilevata. Si può migliorare bene.','Starke Unschärfe erkannt. Lokal wird es nur etwas besser; stark unscharfe Fotos rettet eher Gemini.':'Forte sfocatura rilevata. In locale migliora solo un po’; le foto molto sfocate le salva meglio Gemini.',
  'Das Foto hat schon dieses Format. Wähle „Rundum“.':'La foto ha già questo formato. Scegli „Tutto intorno”.','Zu viel für lokal. Bitte Gemini nehmen.':'Troppo per il locale. Usa Gemini.','Rand wird aufgefüllt…':'Riempimento del bordo…','Rand wird aufgefüllt… ':'Riempimento del bordo… ','Bild erweitert. Rückgängig geht jederzeit.':'Immagine estesa. Puoi annullare in qualsiasi momento.','Erweitern fehlgeschlagen':'Estensione non riuscita','mehr':'in più',
  'Das ist zu viel für die Auffüll-KI auf dem Handy: sie würde Dinge erfinden, die nicht passen. Nimm dafür Gemini oder ein Format näher am Foto.':'È troppo per l’IA di riempimento sul telefono: inventerebbe cose che non tornano. Usa Gemini o un formato più vicino alla foto.','Schmale Ränder füllt die Auffüll-KI auf deinem Handy glaubwürdig auf.':'I bordi sottili li riempie in modo credibile l’IA sul tuo telefono.',
  'Personen werden gesucht…':'Ricerca persone…','Keine Person erkannt':'Nessuna persona rilevata','Hier wurde keine Person erkannt. Sehr kleine Personen bitte mit „Heilen“ übermalen.':'Qui non è stata rilevata nessuna persona. Le persone molto piccole coprile con „Correggi”.','Das ist die Hauptperson oder jemand, der sie berührt. Solche Stellen bitte mit „Heilen“ übermalen.':'Questa è la persona principale o qualcuno che la tocca. Queste zone coprile con „Correggi”.',
  'Person wird entfernt…':'Rimozione della persona…','Person entfernt. Reste mit „Heilen“ wegtupfen, rückgängig geht jederzeit.':'Persona rimossa. I resti eliminali con „Correggi”, puoi annullare in qualsiasi momento.','Entfernen fehlgeschlagen':'Rimozione non riuscita',
  '„Unscharf retten“ geöffnet. Lumea misst die Unschärfe und schärft sanft nach.':'„Salva foto sfocata” aperto. Lumea misura la sfocatura e rende nitido con delicatezza.','„Bild erweitern“ geöffnet. Wähle ein Format und tippe auf Erweitern.':'„Estendi immagine” aperto. Scegli un formato e tocca Estendi.','Tippe jetzt auf die Person, die weg soll.':'Ora tocca la persona da togliere.','Für eine neue Frisur nutzt Lumea Gemini. Tippe auf „Mit Gemini ausprobieren“.':'Per una nuova acconciatura Lumea usa Gemini. Tocca „Prova con Gemini”.',
  'Automatisch messen':'Misura automaticamente','Erweitern':'Estendi','Mit Gemini ausprobieren':'Prova con Gemini','Unschärfe':'Sfocatura','Platz dazu':'Spazio aggiunto','Lumea misst, wie unscharf das Foto ist …':'Lumea misura quanto è sfocata la foto …',
  'Unscharf retten':'Salva foto sfocata','Bild erweitern':'Estendi immagine','Personen entfernen':'Rimuovi persone','Neue Frisur (Gemini)':'Nuova acconciatura (Gemini)','Tippe auf die Person, die weg soll.':'Tocca la persona da togliere.','Rundum':'Tutto intorno','Gleichmäßig':'Uniforme','Oben / links':'Sopra / sinistra','Unten / rechts':'Sotto / destra','Stark unscharf? Mit Gemini retten':'Molto sfocata? Salva con Gemini','Viel mehr Umgebung mit Gemini':'Molto più ambiente con Gemini'});
// Gemini-Rückweg gut sichtbar: Knopf direkt unter „Foto wählen“ (vorher ganz unten auf der Startseite)
function v8GemReturnBtn(){const wo=$('#wOpen');if(!wo)return;let b=$('#wGemBack');
  if(!b){document.querySelectorAll('#welcome .wi > button.btn').forEach(x=>{if(/Gemini/.test(x.textContent)&&x.id!=='wGemBack')x.remove()});
    b=h('button',{class:'btn',id:'wGemBack',style:'margin:12px auto 0;display:flex;gap:8px;align-items:center',html:IC(ICONS.ki)+esc(T('Gemini-Bild zurückholen (Gesicht wieder einsetzen)'))});b.onclick=()=>pvOpenReturn()}
  if(b.previousElementSibling!==wo)wo.after(b)}
v8GemReturnBtn();setTimeout(v8GemReturnBtn,400);
{const w=$('#welcome');if(w)new MutationObserver(()=>{if(!w.hidden)setTimeout(v8GemReturnBtn,50)}).observe(w,{attributes:true,attributeFilter:['hidden']})}
Object.assign(I18N.ro||{},{'Gemini-Bild zurückholen (Gesicht wieder einsetzen)':'Adu înapoi imaginea Gemini (reintrodu fața)'});
Object.assign(I18N.it||{},{'Gemini-Bild zurückholen (Gesicht wieder einsetzen)':'Recupera immagine Gemini (rimetti il viso)'});
// ---------- Gemini-Teilen: Kennzeichen-Finder strenger, Zurückholen nur Kopf ----------
// Ein Kennzeichen ist breiter als hoch, nicht riesig und hat Schrift (viele senkrechte Kanten in einer Zeile).
function v8PlateLike(src,b){const ar=b.w/Math.max(1,b.h);if(ar<1.6||ar>7)return false;if(b.w*b.h>src.width*src.height*.04)return false;if(b.w<12||b.h<5)return false;
  const w=Math.max(8,Math.round(Math.min(160,b.w))),hh=Math.max(4,Math.round(w/ar));const c=mk(w,hh),g=c.getContext('2d',{willReadFrequently:true});g.drawImage(src,b.x,b.y,b.w,b.h,0,0,w,hh);const d=g.getImageData(0,0,w,hh).data;
  const L=i=>d[i*4]*.3+d[i*4+1]*.59+d[i*4+2]*.11;let best=0,lo=255,hi=0;
  for(const fy of [.4,.5,.6]){const y=Math.round(hh*fy);let n=0,last=0;for(let x=1;x<w;x++){const v=L(y*w+x),dv=v-L(y*w+x-1);if(v<lo)lo=v;if(v>hi)hi=v;if(Math.abs(dv)>18){const s=Math.sign(dv);if(s!==last){n++;last=s}}}best=Math.max(best,n)}
  return best>=8&&hi-lo>70}
{const _dp=pvDetectPlates;pvDetectPlates=async function(src){const L=await _dp(src);return L.filter(r=>{const core={x:r.x+r.w*.12/1.24,y:r.y+r.h*.3/1.6,w:r.w/1.24,h:r.h/1.6};return (r.score||0)>=.5&&v8PlateLike(src,core)})}}
// Zurückholen: standardmäßig nur Gesichter einsetzen, alles andere bleibt wie von Gemini
{const _pr9=pvReinsert;pvReinsert=async function(R,rec){if(!rec||PV._allRegs)return _pr9(R,rec);const faces=rec.regions.filter(r=>r.type==='face');
  if(!faces.length||faces.length===rec.regions.length)return _pr9(R,rec);const res=await _pr9(R,{...rec,regions:faces});res._rec={...rec,regions:faces};res._others=rec.regions.length-faces.length;res._full=rec;return res}}
{const _pres=pvResult;pvResult=function(R,res,rec){_pres(R,res,res._rec||rec);if(!res._others)return;const s=[...document.querySelectorAll('.modal')].pop();if(!s)return;
  const n=s.querySelector('.note');if(n)n.insertAdjacentHTML('beforeend',' '+esc(T('Nur der Kopf wurde zurückgesetzt. Andere verpixelte Stellen bleiben so, wie Gemini sie geliefert hat.')));
  const row=s.querySelector('.btns');if(row)row.append(btn(T('Auch die anderen Stellen zurücksetzen')+' ('+res._others+')',async()=>{s.remove();busy(true,'Originale werden eingesetzt …');await nextFrame();PV._allRegs=true;let r2;try{r2=await pvReinsert(R,res._full)}catch(e){busy(false);toast('Einsetzen fehlgeschlagen');return}finally{PV._allRegs=false}busy(false);_pres(R,r2,res._full)}))}}
Object.assign(I18N.ro||{},{'Nur der Kopf wurde zurückgesetzt. Andere verpixelte Stellen bleiben so, wie Gemini sie geliefert hat.':'A fost readus doar capul. Celelalte zone pixelate rămân cum le-a livrat Gemini.','Auch die anderen Stellen zurücksetzen':'Readu și celelalte zone'});
Object.assign(I18N.it||{},{'Nur der Kopf wurde zurückgesetzt. Andere verpixelte Stellen bleiben so, wie Gemini sie geliefert hat.':'È stata ripristinata solo la testa. Le altre zone pixelate restano come le ha consegnate Gemini.','Auch die anderen Stellen zurücksetzen':'Ripristina anche le altre zone'});
