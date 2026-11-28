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
