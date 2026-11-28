/* Lumea v6 – Datenschutz-Filter und Teilen an Gemini (ohne API-Schlüssel, ohne automatische Verbindung)
   Gesichter und Kennzeichen werden lokal erkannt und verpixelt. Die Originale bleiben auf dem Gerät
   (IndexedDB) und werden nach der Rückkehr aus Gemini wieder eingesetzt. */
'use strict';
const PV={fd:null,regions:[],style:'pixel',mode:'filter',tpl:'licht',wish:'',src:null,add:false};

/* ---------- Erkennung ---------- */
async function pvFaceTask(){
  if(PV.fd)return PV.fd;const V=await loadVision();const M=V.mod;
  for(const f of ['mp/fdet0.m.wasm']){
    try{const buf=await fetchBytes([f],'Gesichtsfinder');
      for(const del of ['GPU','CPU']){try{PV.fd=await M.FaceDetector.createFromOptions(V.fileset,{baseOptions:{modelAssetBuffer:buf,delegate:del},runningMode:'IMAGE',minDetectionConfidence:.45,minSuppressionThreshold:.3});PV.fdName=f;return PV.fd}catch(e){}}}catch(e){}}
  return null}
// Prüfung jedes Fundes mit dem Gesichtsnetz auf einem vergrößerten Ausschnitt (filtert Räder, Lampen, Muster)
async function pvVerifier(){if(PV.ver)return PV.ver;const V=await loadVision();const buf=await fetchBytes(MODEL_FILES.face,'Gesichts-KI');
  for(const del of ['GPU','CPU']){try{PV.ver=await V.mod.FaceLandmarker.createFromOptions(V.fileset,{baseOptions:{modelAssetBuffer:buf,delegate:del},runningMode:'IMAGE',numFaces:1,minFaceDetectionConfidence:.5,minFacePresenceConfidence:.5});return PV.ver}catch(e){}}return null}
async function pvVerify(src,b){const v=await pvVerifier();if(!v)return b.score>.7;
  for(const k of [2.2,3.2]){const sz=Math.max(b.w,b.h)*k;const c=mk(256,256),g=cx(c);g.fillStyle='#808080';g.fillRect(0,0,256,256);g.imageSmoothingQuality='high';g.drawImage(src,b.x+b.w/2-sz/2,b.y+b.h/2-sz/2,sz,sz,0,0,256,256);
    let r;try{r=v.detect(c)}catch(e){return b.score>.7}const L=r.faceLandmarks&&r.faceLandmarks[0];if(!L)continue;
    // Netz muss ungefähr an der Stelle des Fundes liegen
    let x0=1,y0=1,x1=0,y1=0;for(const p of L){x0=Math.min(x0,p.x);y0=Math.min(y0,p.y);x1=Math.max(x1,p.x);y1=Math.max(y1,p.y)}const cxn=(x0+x1)/2,cyn=(y0+y1)/2,wn=x1-x0;
    if(Math.abs(cxn-.5)<.22&&Math.abs(cyn-.5)<.25&&wn>.12/k*2&&wn<1.9/k*1.2)return true}
  return false}
function pvIoU(a,b){const x0=Math.max(a.x,b.x),y0=Math.max(a.y,b.y),x1=Math.min(a.x+a.w,b.x+b.w),y1=Math.min(a.y+a.h,b.y+b.h);const i=Math.max(0,x1-x0)*Math.max(0,y1-y0);return i/Math.min(a.w*a.h,b.w*b.h)}
function pvTiles(W,H,max){
  // Ganzes Bild + überlappende Kacheln, damit auch kleine Gesichter/Kennzeichen gefunden werden
  const t=[{x:0,y:0,w:W,h:H}];const L=Math.max(W,H);if(L<=max*1.15)return t;
  const n=L>max*2.6?3:2;const tw=W/n*1.35,th=H/n*1.35;
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){const x=Math.min(W-tw,Math.max(0,(i+.5)*W/n-tw/2)),y=Math.min(H-th,Math.max(0,(j+.5)*H/n-th/2));t.push({x,y,w:tw,h:th})}
  return t}
async function pvDetectFaces(src){
  const W=src.width,H=src.height,out=[];const fd=await pvFaceTask();
  if(fd){const ms=Math.min(W,H),tiles=[];
    // Pyramide: der Kurzstrecken-Finder sieht Gesichter ab ca. 1/8 der Kachel, darum kleiner werdende Kacheln
    for(const f of [1,.5,.25,.125]){const t=Math.round(ms*f);if(t<80&&f<1)break;const st=t*.7;const nx=Math.max(1,Math.ceil((W-t)/st)+1),ny=Math.max(1,Math.ceil((H-t)/st)+1);
      for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const x=Math.min(W-t,i*st),y=Math.min(H-t,j*st);tiles.push({x:Math.max(0,x),y:Math.max(0,y),w:Math.min(t,W),h:Math.min(t,H),f})}}
    if(Math.max(W,H)>ms*1.2)tiles.unshift({x:0,y:0,w:W,h:H,f:1});
    for(const T of tiles){const sc=Math.min(1,256/Math.max(T.w,T.h));const c=mk(Math.max(1,T.w*sc),Math.max(1,T.h*sc));const g=cx(c);g.imageSmoothingQuality='high';g.drawImage(src,T.x,T.y,T.w,T.h,0,0,c.width,c.height);
    let r;try{r=fd.detect(c)}catch(e){continue}
    for(const d of (r.detections||[])){const b=d.boundingBox;const s=(d.categories&&d.categories[0]&&d.categories[0].score)||.5;if(!b)continue;if(s<(T.f<.3?.6:.5))continue;
      // Gesichter am Kachelrand nur aus größeren Kacheln übernehmen
      const bx=b.originX/sc,by=b.originY/sc,bw=b.width/sc,bh=b.height/sc;if(T.f<1&&(bx<2||by<2||bx+bw>T.w-2||by+bh>T.h-2))continue;
      out.push({x:T.x+bx,y:T.y+by,w:bw,h:bh,score:s,src:'det',f:T.f})}}}
  // Gesichtsnetz (bis zu 4 Gesichter) ergänzt Profile
  try{const f=await aiEnsure('face');if(f&&f.all)for(const l of f.all){let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;for(const p of l){x0=Math.min(x0,p.x);y0=Math.min(y0,p.y);x1=Math.max(x1,p.x);y1=Math.max(y1,p.y)}
    const k=W/S.W;out.push({x:x0*k,y:y0*k,w:(x1-x0)*k,h:(y1-y0)*k,score:.9,src:'mesh'})}}catch(e){}
  // zusammenfassen
  out.sort((a,b)=>b.score-a.score);const keep=[];
  for(const b of out){if(b.w<6||b.h<6)continue;const m=keep.find(k=>pvIoU(k,b)>.35);if(m){if(b.src==='mesh'&&m.src!=='mesh'){const x0=Math.min(m.x,b.x),y0=Math.min(m.y,b.y),x1=Math.max(m.x+m.w,b.x+b.w),y1=Math.max(m.y+m.h,b.y+b.h);Object.assign(m,{x:x0,y:y0,w:x1-x0,h:y1-y0,src:'mesh'})}continue}keep.push({...b})}
  const ver=[];for(const b of keep){if(b.src==='mesh'||await pvVerify(src,b))ver.push(b)}
  return ver.map(b=>{const isMesh=b.src==='mesh';const cxx=b.x+b.w/2,cyy=b.y+b.h*(isMesh?.5:.42);const rx=b.w*(isMesh?.62:.72),ry=b.h*(isMesh?.64:.92);
    return {type:'face',shape:'ell',cx:cxx,cy:cyy,rx,ry:Math.max(ry,rx*1.1),on:true,score:b.score}})}
async function pvDetectPlates(src){
  const s=await ortSession('plate',['mp/plate.m.wasm'],'Kennzeichen-Finder (8 MB, nur beim ersten Mal)');const ort=L6.ort;const W=src.width,H=src.height,out=[];const N=384;
  for(const T of pvTiles(W,H,700)){const k=N/Math.max(T.w,T.h);const nw=Math.round(T.w*k),nh=Math.round(T.h*k),ox=(N-nw)>>1,oy=(N-nh)>>1;
    const c=mk(N,N),g=cx(c);g.fillStyle='rgb(114,114,114)';g.fillRect(0,0,N,N);g.imageSmoothingQuality='high';g.drawImage(src,T.x,T.y,T.w,T.h,ox,oy,nw,nh);
    const d=g.getImageData(0,0,N,N).data;const x=new Float32Array(3*N*N);for(let i=0;i<N*N;i++){x[i]=d[i*4]/255;x[N*N+i]=d[i*4+1]/255;x[2*N*N+i]=d[i*4+2]/255}
    let r;try{r=await s.run({images:new ort.Tensor('float32',x,[1,3,N,N])})}catch(e){console.warn(e);continue}
    const o=r[Object.keys(r)[0]];const a=o.data,n=o.dims[0];
    for(let i=0;i<n;i++){const sc=a[i*7+6];if(sc<.3)continue;const x0=(a[i*7+1]-ox)/k+T.x,y0=(a[i*7+2]-oy)/k+T.y,x1=(a[i*7+3]-ox)/k+T.x,y1=(a[i*7+4]-oy)/k+T.y;out.push({x:x0,y:y0,w:x1-x0,h:y1-y0,score:sc})}}
  out.sort((a,b)=>b.score-a.score);const keep=[];for(const b of out){if(keep.some(k=>pvIoU(k,b)>.3))continue;keep.push(b)}
  return keep.map(b=>{const px=b.w*.12,py=b.h*.3;return {type:'plate',shape:'rect',x:b.x-px,y:b.y-py,w:b.w+2*px,h:b.h+2*py,on:true,score:b.score}})}
function pvBox(r){return r.shape==='ell'?{x:r.cx-r.rx,y:r.cy-r.ry,w:2*r.rx,h:2*r.ry}:{x:r.x,y:r.y,w:r.w,h:r.h}}

/* ---------- Filter ---------- */
function pvPath(g,r,grow){grow=grow||1;g.beginPath();if(r.shape==='ell')g.ellipse(r.cx,r.cy,r.rx*grow,r.ry*grow,0,0,7);else{const b=pvBox(r);const ex=b.w*(grow-1)/2,ey=b.h*(grow-1)/2;const x=b.x-ex,y=b.y-ey,w=b.w+2*ex,hh=b.h+2*ey,rr=Math.min(w,hh)*.18;g.roundRect?g.roundRect(x,y,w,hh,rr):g.rect(x,y,w,hh)}}
function pvApply(src,regions,style){
  const c=copyCanvas(src),g=cx(c);
  for(const r of regions){if(!r.on)continue;const b=pvBox(r);const pad=Math.max(b.w,b.h)*.08;const x0=Math.max(0,Math.floor(b.x-pad)),y0=Math.max(0,Math.floor(b.y-pad)),x1=Math.min(c.width,Math.ceil(b.x+b.w+pad)),y1=Math.min(c.height,Math.ceil(b.y+b.h+pad));const w=x1-x0,hh=y1-y0;if(w<2||hh<2)continue;
    const crop=mk(w,hh);cx(crop).drawImage(src,x0,y0,w,hh,0,0,w,hh);let fx;
    if(style==='blur'){const sm=mk(Math.max(2,w/10),Math.max(2,hh/10));const sg=cx(sm);sg.imageSmoothingQuality='high';sg.drawImage(crop,0,0,sm.width,sm.height);fx=mk(w,hh);const fg=cx(fx);fg.imageSmoothingQuality='high';fg.drawImage(blurCanvas(sm,1.5),0,0,w,hh)}
    else{const n=r.type==='plate'?Math.max(5,Math.round(b.w/Math.max(6,b.h*.45))):7;const bs=Math.max(5,Math.min(b.w,b.h*(r.type==='plate'?3:1))/n);
      const sm=mk(Math.max(1,Math.round(w/bs)),Math.max(1,Math.round(hh/bs)));const sg=cx(sm);sg.imageSmoothingQuality='high';
      // in Stufen verkleinern = echter Mittelwert pro Block
      let cur=crop;while(cur.width/2>sm.width){const t=mk(cur.width/2,cur.height/2);const tg=cx(t);tg.imageSmoothingQuality='high';tg.drawImage(cur,0,0,t.width,t.height);cur=t}
      sg.drawImage(cur,0,0,sm.width,sm.height);fx=mk(w,hh);const fg=cx(fx);fg.imageSmoothingEnabled=false;fg.drawImage(sm,0,0,w,hh)}
    // Form-Maske mit weicher Kante
    const m=mk(w,hh),mg=cx(m);mg.translate(-x0,-y0);mg.filter='blur('+Math.max(1,Math.min(b.w,b.h)*.03).toFixed(1)+'px)';pvPath(mg,r,1);mg.fillStyle='#fff';mg.fill();
    const fg=cx(fx);fg.globalCompositeOperation='destination-in';fg.drawImage(m,0,0);g.drawImage(fx,x0,y0)}
  return c}

/* ---------- Ablage der Originale (nur lokal) ---------- */
function pvDB(){return new Promise((res,rej)=>{const q=indexedDB.open('lumea-share',1);q.onupgradeneeded=()=>q.result.createObjectStore('s',{keyPath:'id'});q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error)})}
async function pvSave(rec){const db=await pvDB();await new Promise((res,rej)=>{const t=db.transaction('s','readwrite');t.objectStore('s').put(rec);t.oncomplete=res;t.onerror=()=>rej(t.error)});
  const all=await pvList();for(const r of all.slice(6))await pvDel(r.id)}
async function pvList(){const db=await pvDB();return new Promise((res,rej)=>{const t=db.transaction('s');const q=t.objectStore('s').getAll();q.onsuccess=()=>res((q.result||[]).sort((a,b)=>b.id-a.id));q.onerror=()=>rej(q.error)})}
async function pvDel(id){const db=await pvDB();return new Promise(res=>{const t=db.transaction('s','readwrite');t.objectStore('s').delete(id);t.oncomplete=res;t.onerror=res})}
const pvBlob=(c,t,q)=>new Promise(r=>c.toBlob(r,t||'image/png',q));
async function pvImg(blob){const u=URL.createObjectURL(blob);const im=new Image();im.src=u;await im.decode();const c=mk(im.naturalWidth,im.naturalHeight);cx(c).drawImage(im,0,0);URL.revokeObjectURL(u);return c}

/* ---------- Prompt-Vorlagen ---------- */
const PV_TPL=[
 ['licht','Licht & Schärfe','Verbessere dieses Foto wie ein professioneller Bildbearbeiter: natürlicheres, schmeichelndes Licht, saubere Farben, mehr Detailschärfe, kein Rauschen. Wirken soll es wie ein echtes Foto aus einer guten Kamera, nicht wie ein Filter.'],
 ['szene','Hintergrund / Szene','Gestalte den Hintergrund bzw. die Szene neu, passend und glaubwürdig (Vorschlag: {wunsch}). Übertrage Licht, Farbe und Schatten der neuen Umgebung realistisch auf die Person, mit passendem Bodenschatten und sauberen Haarkanten.'],
 ['reel','Animieren / Reel','Mach aus diesem Foto ein kurzes, natürliches Video im Hochformat 9:16 (5–8 Sekunden) für ein Instagram-Reel: sanfte Kamerafahrt, leichte natürliche Bewegung von Haaren, Kleidung und Umgebung, ruhiger Rhythmus, keine Verzerrungen.'],
 ['ideen','Outfit- & Nagel-Ideen','Schau dir Farben, Stil und Anlass dieses Fotos an und schlage mir 5 Outfit-Ideen und 5 Nageldesign-Ideen vor, die dazu passen (mit Farbtönen, Materialien und kurzer Begründung). Zeig mir die beste Outfit-Idee zusätzlich als Bild.'],
 ['insta','Instagram-Text','Schreibe 3 Vorschläge für einen Instagram-Text zu diesem Foto auf Deutsch (locker, persönlich, sparsam mit Emojis) und je 15 passende Hashtags, gemischt aus großen und kleinen Nischen-Hashtags.']];
function pvPrompt(){const t=PV_TPL.find(x=>x[0]===PV.tpl)||PV_TPL[0];let p=t[2].replace('{wunsch}',PV.wish.trim()?PV.wish.trim():'etwas Stimmungsvolles, das zum Outfit passt');
  const edit=PV.tpl==='licht'||PV.tpl==='szene';
  if(edit)p+=' Behalte exakt denselben Bildausschnitt, dasselbe Seitenverhältnis, die Pose, das Gesicht, die Körperform und die Position aller Personen bei.';
  if(PV.mode==='filter'&&PV.regions.some(r=>r.on))p+=' Die verpixelten Bereiche (Gesichter bzw. Kennzeichen) sind absichtlich unkenntlich gemacht: bitte genau so verpixelt lassen und nicht durch erfundene Gesichter oder Kennzeichen ersetzen.';
  if(PV.wish.trim()&&PV.tpl!=='szene')p+=' Was mir am Foto nicht gefällt und was du bitte genau so verbessern sollst: '+PV.wish.trim();
  return p}

/* ---------- Teilen-Dialog ---------- */
async function pvOpenShare(){
  if(!S.photo){toast('Erst ein Foto öffnen');return}
  if(S.live)liveCommit();if(S.obj)bakeObject();
  const full=exportCanvas();const L=2048,k=Math.min(1,L/Math.max(full.width,full.height));const src=mk(Math.round(full.width*k),Math.round(full.height*k));const sg=cx(src);sg.imageSmoothingQuality='high';sg.drawImage(full,0,0,src.width,src.height);
  PV.src=src;PV.regions=[];PV.add=false;PV.mode='filter';
  const s=sheet(`<h2>An Gemini teilen</h2>
    <p class="note">Lumea verbindet sich nicht selbst mit dem Internet. Du siehst das Bild hier zuerst, und erst wenn du auf <b>Freigeben</b> tippst, übergibt dein Handy es an die Gemini-App.</p>
    <p class="note"><b>Wann lohnt sich Gemini?</b> Umfärben, Muster, Nägel antippen und Hintergrund tauschen macht Lumea selbst auf dem Handy. Einen <b>neuen Schnitt</b> (z. B. Kleid statt Jeans und Shirt) oder sehr helle Naturnägel schafft nur eine generative KI wie Gemini. Gesichter bleiben dabei auf Wunsch verpixelt und werden beim Zurückholen wieder eingesetzt.</p>
    <div class="pvmode"></div>
    <div class="pvwarn"></div>
    <div class="pvwrap" style="flex:none;display:flex;justify-content:center;border-radius:16px;overflow:hidden;background:#000;touch-action:none"><canvas class="pvc" style="display:block;max-width:100%;max-height:48vh;width:auto;height:auto"></canvas></div>
    <div class="pvinfo note">Gesichter und Kennzeichen werden gesucht …</div>
    <div class="pvtools btns"></div>
    <h3 style="margin:6px 0 0;font-size:15px">Was soll Gemini machen?</h3>
    <div class="pvtpl" style="display:flex;flex-wrap:wrap;gap:6px"></div>
    <textarea class="pvwish" placeholder="Was gefällt dir nicht? Was wünschst du dir? (optional)" style="height:64px;flex:none"></textarea>
    <details class="pvdet"><summary class="note" style="cursor:pointer">Text für Gemini ansehen</summary><p class="note pvtxt" style="white-space:pre-wrap"></p></details>
    <div class="btns"><button class="btn pri pvgo">Freigeben</button><button class="btn" data-close>Abbrechen</button></div>
    <p class="note">Danach: in Gemini das Bild ansehen und den kopierten Text einfügen (lange tippen → Einfügen). Das bearbeitete Bild in Gemini speichern und hier über <b>Gemini-Bild zurückholen</b> öffnen: Lumea setzt dann deine Original-Gesichter und -Kennzeichen wieder ein.</p>`);
  const card=s.querySelector('.card2');card.classList.add('wide');
  const cv=s.querySelector('.pvc');cv.width=src.width;cv.height=src.height;
  const info=s.querySelector('.pvinfo'),tools=s.querySelector('.pvtools'),warn=s.querySelector('.pvwarn'),txt=s.querySelector('.pvtxt'),go=s.querySelector('.pvgo');
  let consent=false;
  const draw=()=>{const g=cx(cv);const img=PV.mode==='filter'?pvApply(src,PV.regions,PV.style):src;g.drawImage(img,0,0);
    if(PV.mode==='filter'){const lw=Math.max(2,src.width/360);g.lineWidth=lw;for(const r of PV.regions){g.setLineDash(r.on?[]:[lw*3,lw*3]);g.strokeStyle=r.on?'rgba(255,255,255,.9)':'rgba(255,200,80,.95)';pvPath(g,r,1.04);g.stroke()}g.setLineDash([])}
    txt.textContent=pvPrompt();
    const nOn=PV.regions.filter(r=>r.on).length,nOff=PV.regions.length-nOn;
    go.textContent=PV.mode==='filter'?'Freigeben':'Ungefiltert freigeben';go.disabled=PV.mode==='raw'&&!consent;go.style.opacity=go.disabled?.45:1;
    if(PV.mode==='filter')info.innerHTML=PV.regions.length||PV.done?`<b>${nOn} Bereich${nOn===1?'':'e'} verpixelt</b>${nOff?`, ${nOff} ausgenommen (gestrichelt)`:''}. Tippe auf einen Bereich, um ihn aus- oder wieder einzuschalten.${PV.add?' <b>Ziehe jetzt ein Rechteck</b> über die Stelle, die zusätzlich verpixelt werden soll.':''}`:'Gesichter und Kennzeichen werden gesucht …';
    else info.innerHTML='Das Bild geht so, wie es oben zu sehen ist, an Gemini.'};
  // Modus
  s.querySelector('.pvmode').appendChild(seg('',[['filter','Gefiltert (empfohlen)'],['raw','Ungefiltert']],PV.mode,v=>{PV.mode=v;consent=false;renderWarn();tools.style.display=v!=='filter'?'none':'';const ar=s.querySelector('.pvart');if(ar)ar.style.display=v!=='filter'?'none':'';draw()}));
  const renderWarn=()=>{warn.innerHTML='';if(PV.mode!=='raw')return;
    const box=h('div',{class:'priv',style:'border:1px solid rgba(255,190,90,.6)'});box.innerHTML='<div><b>Achtung: Gesichter und Kennzeichen sind erkennbar</b> und gehen so an Google. Wähle das nur, wenn alle erkennbaren Personen einverstanden sind. Zurückholen und Einsetzen der Originale ist dann nicht nötig.</div>';
    const lab=h('label',{style:'display:flex;gap:10px;align-items:center;font-size:13.5px;margin-top:6px'});const cb=h('input',{type:'checkbox',style:'width:20px;height:20px'});cb.onchange=()=>{consent=cb.checked;draw()};lab.append(cb,document.createTextNode('Ja, ich will das Bild bewusst ungefiltert teilen.'));
    warn.append(box,lab)};
  // Werkzeuge
  tools.append(btn('Bereich zusätzlich verpixeln',()=>{PV.add=!PV.add;draw()}));const artRow=seg('Art',[['pixel','Verpixeln'],['blur','Weichzeichnen']],PV.style,v=>{PV.style=v;draw()});artRow.classList.add('pvart');tools.after(artRow);
  // Vorlagen
  const tp=s.querySelector('.pvtpl');PV_TPL.forEach(([id,name])=>{const b=h('button',{class:'chip'+(PV.tpl===id?' on':'')},name);b.onclick=()=>{PV.tpl=id;tp.querySelectorAll('.chip').forEach(x=>x.classList.toggle('on',x===b));draw()};tp.appendChild(b)});
  const wi=s.querySelector('.pvwish');wi.value=PV.wish;wi.oninput=()=>{PV.wish=wi.value;txt.textContent=pvPrompt()};
  // Tippen / Ziehen auf der Vorschau
  let drag=null;const pt=e=>{const r=cv.getBoundingClientRect();return {x:(e.clientX-r.left)/r.width*cv.width,y:(e.clientY-r.top)/r.height*cv.height}};
  cv.addEventListener('pointerdown',e=>{if(PV.mode!=='filter')return;cv.setPointerCapture(e.pointerId);drag={a:pt(e),b:pt(e)}});
  cv.addEventListener('pointermove',e=>{if(!drag)return;drag.b=pt(e);if(PV.add){draw();const g=cx(cv);g.strokeStyle='#ffd36b';g.lineWidth=Math.max(2,cv.width/300);g.strokeRect(Math.min(drag.a.x,drag.b.x),Math.min(drag.a.y,drag.b.y),Math.abs(drag.b.x-drag.a.x),Math.abs(drag.b.y-drag.a.y))}});
  cv.addEventListener('pointerup',e=>{if(!drag)return;const a=drag.a,b=pt(e);drag=null;const moved=Math.hypot(b.x-a.x,b.y-a.y)>cv.width*.02;
    if(PV.add&&moved){PV.regions.push({type:'manual',shape:'rect',x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:Math.abs(b.x-a.x),h:Math.abs(b.y-a.y),on:true});PV.add=false;draw();return}
    const hit=PV.regions.slice().reverse().find(r=>{const q=pvBox(r);return b.x>=q.x&&b.x<=q.x+q.w&&b.y>=q.y&&b.y<=q.y+q.h});if(hit){if(hit.type==='manual'&&hit.on===false)PV.regions.splice(PV.regions.indexOf(hit),1);else hit.on=!hit.on;draw()}});
  renderWarn();PV.done=false;draw();
  // Erkennung
  try{const [f,p]=await Promise.all([pvDetectFaces(src),pvDetectPlates(src).catch(e=>{console.warn(e);return []})]);PV.regions=[...f,...p,...PV.regions.filter(r=>r.type==='manual')];}catch(e){console.warn(e);toast('Erkennung fehlgeschlagen – bitte Bereiche von Hand markieren')}
  PV.done=true;if(!document.body.contains(s))return;draw();
  go.onclick=()=>pvShare(s);
  return s}
async function pvShare(s){
  const src=PV.src;const filtered=PV.mode==='filter';const out=filtered?pvApply(src,PV.regions,PV.style):src;const prompt=pvPrompt();
  try{await navigator.clipboard.writeText(prompt)}catch(e){}
  const blob=await pvBlob(out,'image/jpeg',.92);const name='lumea-gemini-'+Date.now()+'.jpg';
  if(filtered&&PV.regions.some(r=>r.on)){try{const ob=await pvBlob(src,'image/png');await pvSave({id:Date.now(),orig:ob,w:src.width,h:src.height,regions:PV.regions.filter(r=>r.on),style:PV.style,tpl:PV.tpl})}catch(e){console.warn(e);toast('Original konnte nicht lokal gemerkt werden')}}
  if(canShareFile(blob,name)){try{await navigator.share({files:[new File([blob],name,{type:'image/jpeg'})],text:prompt});s.remove();toast('Text ist kopiert – in Gemini einfügen');return}catch(e){if(e&&e.name==='AbortError')return}}
  // Ohne Teilen-Menü (z. B. Laptop): Bild sichern, Text kopieren, Gemini selbst öffnen
  s.remove();await saveBlob(blob,name);
  const t=sheet(`<h2>Bild ist gesichert</h2><p class="note">Dieses Gerät hat kein Teilen-Menü für Bilder. Öffne Gemini selbst, lade das gesicherte Bild hoch und füge den kopierten Text ein.</p><p class="note" style="white-space:pre-wrap;user-select:text;-webkit-user-select:text">${esc(prompt)}</p><div class="btns"><a class="btn pri" href="https://gemini.google.com/app" target="_blank" rel="noopener noreferrer">Gemini öffnen</a><button class="btn" data-close>Fertig</button></div>`)}

/* ---------- Rückweg: Gemini-Bild holen und Originale einsetzen ---------- */
function pvGray(c,w,h){const t=mk(w,h),g=cx(t);g.imageSmoothingQuality='high';g.drawImage(c,0,0,w,h);const d=g.getImageData(0,0,w,h).data;const y=new Float32Array(w*h);for(let i=0;i<w*h;i++)y[i]=(.299*d[i*4]+.587*d[i*4+1]+.114*d[i*4+2])/255;
  // Gradientenbetrag: robust gegen geänderte Farben/Helligkeit
  const gm=new Float32Array(w*h);for(let j=1;j<h-1;j++)for(let i=1;i<w-1;i++){const k=j*w+i;const gx=y[k+1]-y[k-1],gy=y[k+w]-y[k-w];gm[k]=Math.sqrt(gx*gx+gy*gy)}return {a:gm,w,h}}
function pvSample(G,x,y){if(x<0||y<0||x>G.w-1.001||y>G.h-1.001)return NaN;const x0=x|0,y0=y|0,fx=x-x0,fy=y-y0,k=y0*G.w+x0,a=G.a;return (a[k]*(1-fx)+a[k+1]*fx)*(1-fy)+(a[k+G.w]*(1-fx)+a[k+G.w+1]*fx)*fy}
// NCC zwischen Original (Punkte pts) und Ergebnis unter Abbildung R = s*O + t
function pvNCC(GO,GR,pts,s,tx,ty){let n=0,sa=0,sb=0,saa=0,sbb=0,sab=0;for(let i=0;i<pts.length;i+=2){const x=pts[i],y=pts[i+1];const b=pvSample(GR,x*s+tx,y*s+ty);if(b!==b)continue;const a=GO.a[y*GO.w+x];n++;sa+=a;sb+=b;saa+=a*a;sbb+=b*b;sab+=a*b}
  if(n<pts.length/2*.4)return -1;const ca=saa-sa*sa/n,cb=sbb-sb*sb/n;return (sab-sa*sb/n)/Math.sqrt(Math.max(1e-9,ca*cb))}
function pvPts(GO,excl,step){const p=[];for(let y=1;y<GO.h-1;y+=step)for(let x=1;x<GO.w-1;x+=step){if(excl&&excl(x,y))continue;p.push(x,y)}return p}
// globale Ausrichtung (Ähnlichkeitstransformation) grob → fein
function pvAlign(O,R,regions){
  const levels=[56,140,360];let best=null;const ar=R.width/O.width;
  for(let li=0;li<levels.length;li++){const Lw=levels[li];const ko=Lw/O.width;const GO=pvGray(O,Lw,Math.round(O.height*ko));const kr=Lw/R.width;// R auf dieselbe Breite wie O
    const GR=pvGray(R,Math.max(4,Math.round(R.width*kr)),Math.max(4,Math.round(R.height*kr)));
    const excl=(x,y)=>regions.some(r=>{const b=pvBox(r);const X=x/ko,Y=y/ko;return X>b.x-b.w*.1&&X<b.x+b.w*1.1&&Y>b.y-b.h*.1&&Y<b.y+b.h*1.1});
    const pts=pvPts(GO,excl,li===2?2:1);
    let cand;if(!best){cand=[];for(let s=.8;s<=1.25;s*=1.025)for(let ty=-Lw*.2;ty<=Lw*.2;ty+=1)for(let tx=-Lw*.2;tx<=Lw*.2;tx+=1)cand.push([s,tx+(1-s)*GO.w/2,ty+(1-s)*GO.h/2])}
    else{const f=Lw/levels[li-1];cand=[];const ds=li===1?.012:.004;for(let s=best[0]-ds*3;s<=best[0]+ds*3+1e-9;s+=ds)for(let dy=-3;dy<=3;dy++)for(let dx=-3;dx<=3;dx++)cand.push([s,best[1]*f+dx,best[2]*f+dy])}
    let bs=-2,bc=null;for(const c of cand){const v=pvNCC(GO,GR,pts,c[0],c[1],c[2]);if(v>bs){bs=v;bc=c}}best=bc;best.score=bs;best.L=Lw}
  // in Pixel umrechnen: R_px = s*O_px*ar + t/L*O.width*ar
  const k=R.width/best.L;return {s:best[0]*ar,tx:best[1]*k,ty:best[2]*k,score:best.score}}
function pvLocal(O,R,r,T){
  // Feinausrichtung um einen Bereich: Ring um das Gesicht/Kennzeichen vergleichen
  const b=pvBox(r);const cxo=b.x+b.w/2,cyo=b.y+b.h/2;const half=Math.max(b.w,b.h)*1.25;const S0=96/(2*half);
  const wo=mk(96,96);const go=cx(wo);go.imageSmoothingQuality='high';go.drawImage(O,cxo-half,cyo-half,2*half,2*half,0,0,96,96);
  const cxr=cxo*T.s+T.tx,cyr=cyo*T.s+T.ty,hr=half*T.s;const wr=mk(128,128);const gr=cx(wr);gr.imageSmoothingQuality='high';gr.drawImage(R,cxr-hr*128/96,cyr-hr*128/96,2*hr*128/96,2*hr*128/96,0,0,128,128);
  const GO=pvGray(wo,96,96),GR=pvGray(wr,128,128);
  const inner=(x,y)=>{const X=(x/96)*2*half+cxo-half,Y=(y/96)*2*half+cyo-half;const q=pvBox(r);const ex=q.w*.12,ey=q.h*.12;if(X<3||Y<3||X>O.width-4||Y>O.height-4)return true;const XR=X*T.s+T.tx,YR=Y*T.s+T.ty,m=6+2*half*.1;if(XR<m||YR<m||XR>R.width-m||YR>R.height-m)return true;return X>q.x-ex&&X<q.x+q.w+ex&&Y>q.y-ey&&Y<q.y+q.h+ey};
  const pts=pvPts(GO,inner,1);let bs=-2,bc=[1,16,16];
  for(let s=.92;s<=1.081;s+=.02)for(let dy=-10;dy<=10;dy++)for(let dx=-10;dx<=10;dx++){const tx=16+dx+(1-s)*48,ty=16+dy+(1-s)*48;const v=pvNCC(GO,GR,pts,s,tx,ty);if(v>bs){bs=v;bc=[s,tx,ty]}}
  // nur von der globalen Ausrichtung abweichen, wenn es örtlich klar besser passt (sonst Doppelkanten an Haaren)
  const v0=pvNCC(GO,GR,pts,1,16,16);if(bs<v0+.04)return {s:T.s,tx:T.tx,ty:T.ty,score:v0};
  // zurück in Bildkoordinaten: O-Fenster (96) → R-Fenster (128) mit Pixelgröße hr/96
  const kO=2*half/96,kR=2*hr/96;const s=bc[0]*kR/kO;const ox=cxo-half,oy=cyo-half,rx=cxr-hr*128/96,ry=cyr-hr*128/96;
  return {s,tx:rx+bc[1]*kR-ox*s,ty:ry+bc[2]*kR-oy*s,score:bs}}
function pvStats(c,mask){const d=cx(c).getImageData(0,0,c.width,c.height).data,m=cx(mask).getImageData(0,0,c.width,c.height).data;const S1=[0,0,0],S2=[0,0,0];let n=0,lap=0,ln=0;const W=c.width;
  for(let i=0;i<W*c.height;i++){if(m[i*4+3]<128)continue;n++;for(let k=0;k<3;k++){const v=d[i*4+k];S1[k]+=v;S2[k]+=v*v}
    const x=i%W;if(x>0&&x<W-1&&i>W&&i<W*(c.height-1)){const L=4*d[i*4+1]-d[i*4-3]-d[i*4+5]-d[(i-W)*4+1]-d[(i+W)*4+1];lap+=L*L;ln++}}
  if(n<20)return null;const m1=S1.map(v=>v/n),sd=S2.map((v,k)=>Math.sqrt(Math.max(1,v/n-m1[k]*m1[k])));return {m:m1,sd,lap:lap/Math.max(1,ln)}}
async function pvReinsert(R,rec){
  const O=await pvImg(rec.orig);const regs=rec.regions;
  const T=pvAlign(O,R,regs);const res={T,ok:[],bad:[],img:null};
  const out=copyCanvas(R),og=cx(out);
  for(const r of regs){let L=pvLocal(O,R,r,T);
    const b=pvBox(r);const ctr={x:b.x+b.w/2,y:b.y+b.h/2};const pr={x:ctr.x*L.s+L.tx,y:ctr.y*L.s+L.ty},pg={x:ctr.x*T.s+T.tx,y:ctr.y*T.s+T.ty};
    const drift=Math.hypot(pr.x-pg.x,pr.y-pg.y)/(Math.max(b.w,b.h)*T.s);let good=L.score>.42&&drift<.35&&Math.abs(L.s/T.s-1)<.12;
    if(!good){res.bad.push(r);if(T.score>.45&&L.score<.42)L=T;else continue}
    // Original-Bereich in R-Koordinaten zeichnen
    const pad=Math.max(b.w,b.h)*.45;const x0=b.x-pad,y0=b.y-pad,w=b.w+2*pad,hh=b.h+2*pad;
    const W2=Math.max(4,Math.round(w*L.s)),H2=Math.max(4,Math.round(hh*L.s));const X2=x0*L.s+L.tx,Y2=y0*L.s+L.ty;
    const patch=mk(W2,H2),pg2=cx(patch);pg2.imageSmoothingQuality='high';pg2.drawImage(O,x0,y0,w,hh,0,0,W2,H2);
    const tgt=mk(W2,H2);cx(tgt).drawImage(R,X2,Y2,W2,H2,0,0,W2,H2);
    // Ring (außerhalb des verpixelten Bereichs) für Farb-, Schärfe- und Kornangleich
    const ring=mk(W2,H2),rg=cx(ring);rg.setTransform(L.s,0,0,L.s,-x0*L.s,-y0*L.s);rg.fillStyle='#fff';pvPath(rg,r,1.7);rg.fill();rg.globalCompositeOperation='destination-out';pvPath(rg,r,1.15);rg.fill();
    const so=pvStats(patch,ring),st=pvStats(tgt,ring);
    if(so&&st){// Schärfe: weicher zeichnen, wenn Gemini weicher ist
      if(st.lap<so.lap*.7){const rad=Math.min(4,Math.sqrt(so.lap/Math.max(1,st.lap))-1)*.9;if(rad>.3){const bl=blurCanvas(patch,rad);pg2.clearRect(0,0,W2,H2);pg2.drawImage(bl,0,0)}}
      const so2=pvStats(patch,ring)||so;
      // weiches Verstärkungsfeld: Verhältnis Gemini/Original im Ring, nach innen ausgeglichen (wie ein Poisson-Angleich)
      const gw=20,gh=Math.max(6,Math.round(20*H2/W2));const sP=mk(gw,gh),sT=mk(gw,gh),sR=mk(gw,gh);[[sP,patch],[sT,tgt],[sR,ring]].forEach(([c,s0])=>{const q=cx(c);q.imageSmoothingQuality='high';q.drawImage(s0,0,0,gw,gh)});
      const dP=cx(sP).getImageData(0,0,gw,gh).data,dT=cx(sT).getImageData(0,0,gw,gh).data,dR=cx(sR).getImageData(0,0,gw,gh).data;
      const G=[0,1,2].map(()=>new Float32Array(gw*gh)),fix=new Uint8Array(gw*gh);
      // Kanten (Haar vor Himmel usw.) sind bei kleinsten Verschiebungen unzuverlässig: nur ruhige Zellen nehmen
      const lum=i=>dP[i*4]*.3+dP[i*4+1]*.59+dP[i*4+2]*.11;
      for(let y=0;y<gh;y++)for(let x=0;x<gw;x++){const i=y*gw+x;if(!(dR[i*4+3]>200&&dT[i*4+3]>200&&dP[i*4+3]>200))continue;let c2=0;for(const j of [x>0?i-1:i,x<gw-1?i+1:i,y>0?i-gw:i,y<gh-1?i+gw:i])c2=Math.max(c2,Math.abs(lum(j)-lum(i)));if(c2>22)continue;
        fix[i]=1;for(let k=0;k<3;k++)G[k][i]=(dT[i*4+k]+10)/(dP[i*4+k]+10)}
      const mean=[0,1,2].map(k=>{const v=[];for(let i=0;i<gw*gh;i++)if(fix[i])v.push(G[k][i]);v.sort((a,b)=>a-b);return v.length?Math.max(.6,Math.min(1.6,v[v.length>>1])):1});
      for(let k=0;k<3;k++)for(let i=0;i<gw*gh;i++)if(fix[i])G[k][i]=Math.max(mean[k]*.85,Math.min(mean[k]*1.15,G[k][i]));
      for(let k=0;k<3;k++){const g=G[k];for(let i=0;i<gw*gh;i++)if(!fix[i])g[i]=mean[k];
        for(let it=0;it<260;it++)for(let y=0;y<gh;y++)for(let x=0;x<gw;x++){const i=y*gw+x;if(fix[i])continue;let s1=0,n=0;if(x>0){s1+=g[i-1];n++}if(x<gw-1){s1+=g[i+1];n++}if(y>0){s1+=g[i-gw];n++}if(y<gh-1){s1+=g[i+gw];n++}g[i]=s1/n}
        // leicht glätten, damit Rauschen im Ring nicht durchschlägt
        for(let pass=0;pass<2;pass++){const t=g.slice();for(let y=0;y<gh;y++)for(let x=0;x<gw;x++){let s1=0,n=0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=gw||Y>=gh)continue;s1+=t[Y*gw+X];n++}g[y*gw+x]=s1/n}}}
      const d=pg2.getImageData(0,0,W2,H2);const a=d.data;
      for(let y=0;y<H2;y++){const gy=Math.min(gh-1.001,Math.max(0,(y+.5)/H2*gh-.5)),y0=gy|0,fy=gy-y0;for(let x=0;x<W2;x++){const gx=Math.min(gw-1.001,Math.max(0,(x+.5)/W2*gw-.5)),x0=gx|0,fx=gx-x0,j=y0*gw+x0,i=(y*W2+x)*4;
        for(let k=0;k<3;k++){const g=G[k];const v=(g[j]*(1-fx)+g[j+1]*fx)*(1-fy)+(g[j+gw]*(1-fx)+g[j+gw+1]*fx)*fy;a[i+k]=(a[i+k]+10)*v-10}}}
      const nz=Math.sqrt(Math.max(0,st.lap-pvStats((()=>{const t=mk(W2,H2);cx(t).putImageData(d,0,0);return t})(),ring).lap))/18;if(nz>.6){const rnd=seeded(7);for(let i=0;i<a.length;i+=4){const v=(rnd()+rnd()+rnd()-1.5)*Math.min(nz,6);a[i]+=v;a[i+1]+=v;a[i+2]+=v}}
      pg2.putImageData(d,0,0)}
    // weiche Maske: deckt den verpixelten Bereich sicher ab und läuft außen aus
    const m=mk(W2,H2),mg=cx(m);mg.setTransform(L.s,0,0,L.s,-x0*L.s,-y0*L.s);mg.filter='blur('+(Math.max(b.w,b.h)*L.s*.045).toFixed(1)+'px)';mg.fillStyle='#fff';pvPath(mg,r,1.26);mg.fill();
    pg2.globalCompositeOperation='destination-in';pg2.drawImage(m,0,0);og.drawImage(patch,X2,Y2);if(good)res.ok.push(r)}
  res.img=out;return res}
async function pvOpenReturn(){
  let list=[];try{list=await pvList()}catch(e){}
  const s=sheet(`<h2>Gemini-Bild zurückholen</h2>
    <p class="note">Wähle das Bild, das du aus Gemini gespeichert hast. Lumea sucht die Stellen, die vor dem Teilen verpixelt wurden, und setzt dort deine Originale wieder ein, passend zu Licht, Farbe und Schärfe des neuen Bildes. Die Originale waren die ganze Zeit nur auf diesem Gerät.</p>
    <div class="pvlist" style="display:flex;gap:8px;overflow-x:auto"></div>
    <div class="btns"><button class="btn pri pvpick">Gemini-Bild wählen</button><button class="btn" data-close>Abbrechen</button></div>
    <p class="note">Videos (Reels) kann Lumea nicht nachträglich entpixeln. Für ein Reel mit erkennbarem Gesicht beim Teilen „Ungefiltert“ wählen.</p>`);
  const box=s.querySelector('.pvlist');let sel=list[0]||null;
  if(!list.length)box.replaceWith(note('Es ist kein gefiltertes Original gespeichert. Ein Bild ohne verpixelte Bereiche kannst du einfach als neues Foto öffnen.'));
  for(const r of list){const u=URL.createObjectURL(r.orig);const im=h('img',{src:u,style:'height:84px;border-radius:12px;border:3px solid '+(r===sel?'#efc9d8':'transparent')});im.onclick=()=>{sel=r;box.querySelectorAll('img').forEach(x=>x.style.borderColor=x===im?'#efc9d8':'transparent')};box.appendChild(im)}
  const inp=h('input',{type:'file',accept:'image/*',hidden:true});s.appendChild(inp);
  s.querySelector('.pvpick').onclick=()=>inp.click();
  inp.onchange=async()=>{const f=inp.files[0];if(!f)return;const R=await pvImg(f).catch(()=>null);if(!R){toast('Bild lässt sich nicht öffnen');return}
    if(!sel){s.remove();setImage(R);return}
    busy(true,'Originale werden eingesetzt …');await nextFrame();let res;try{res=await pvReinsert(R,sel)}catch(e){console.warn(e);busy(false);toast('Einsetzen fehlgeschlagen');return}busy(false);
    s.remove();pvResult(R,res,sel)}}
function pvResult(R,res,rec){
  const n=rec.regions.length,ok=res.ok.length,bad=res.bad.length;
  const msg=res.T.score<.3?'<b>Gemini hat das Bild zu stark verändert</b> (Ausschnitt, Pose oder Szene sind anders). Die Originale lassen sich nicht sauber einsetzen. Für so große Änderungen beim nächsten Mal „Ungefiltert“ teilen oder Gemini bitten, Ausschnitt und Pose beizubehalten.'
    :bad?`<b>${ok} von ${n} Bereichen sauber eingesetzt.</b> Bei ${bad} Bereich${bad===1?'':'en'} hat Gemini Pose oder Ausschnitt verändert; dort ist das Einsetzen unsicher. Prüfe das Ergebnis im Vergleich.`
    :n===1?'<b>Der verpixelte Bereich wurde wieder eingesetzt</b> und an Licht, Farbe und Schärfe des Gemini-Bildes angepasst.':`<b>Alle ${n} Bereiche wurden wieder eingesetzt</b> und an Licht, Farbe und Schärfe des Gemini-Bildes angepasst.`;
  const s=sheet(`<h2>Ergebnis</h2><p class="note">${msg}</p><div style="flex:none;display:flex;justify-content:center;border-radius:16px;overflow:hidden;background:#000"><canvas class="pvr" style="display:block;max-width:100%;max-height:52vh;width:auto;height:auto"></canvas></div>
    <div class="btns"><button class="btn pri" data-k="use">Übernehmen</button><button class="btn" data-k="raw">Gemini-Bild ohne Einsetzen</button><button class="btn" data-close>Abbrechen</button></div>`);
  const cv=s.querySelector('.pvr');cv.width=res.img.width;cv.height=res.img.height;cx(cv).drawImage(res.T.score<.3?R:res.img,0,0);
  s.querySelectorAll('[data-k]').forEach(b=>b.onclick=()=>{s.remove();setImage(b.dataset.k==='use'&&res.T.score>=.3?res.img:R);toast(b.dataset.k==='use'?'Übernommen – jetzt sichern oder weiter bearbeiten':'Gemini-Bild geöffnet')})}

/* ---------- Einbindung: Sichern-Dialog, Startseite ---------- */
(function(){
  const ex=$('#bExport');const old=ex.onclick;
  ex.onclick=(e)=>{old&&old.call(ex,e);const ms=document.querySelectorAll('.modal');const m=ms[ms.length-1];if(!m||m.dataset.pv)return;const card=m.querySelector('.card2');if(!card||!/Sichern/.test(card.querySelector('h2')?.textContent||''))return;m.dataset.pv=1;
    const box=h('div',{class:'btns'});box.append(btn('An Gemini teilen …',()=>{m.remove();pvOpenShare()},false),btn('Gemini-Bild zurückholen',()=>{m.remove();pvOpenReturn()},false),btn('Nur gefiltert sichern',()=>{m.remove();pvOpenFilterSave()},false));
    const cl=card.querySelector('[data-close]');card.insertBefore(box,cl)};
  const wi=document.querySelector('.welcome .wi');if(wi){const b=h('button',{class:'btn',style:'margin:10px auto 0;display:flex'},'Gemini-Bild zurückholen');b.onclick=()=>pvOpenReturn();const p=wi.querySelector('.priv');wi.insertBefore(b,p)}
})();
async function pvOpenFilterSave(){
  // Gesichter/Kennzeichen verpixeln und nur lokal sichern (z. B. für Kleinanzeigen)
  const s=await pvOpenShare();if(!s)return;const h2=s.querySelector('h2');h2.textContent='Gefiltert sichern';s.querySelector('.pvmode').remove();s.querySelectorAll('.pvtpl,.pvwish,.pvdet').forEach(x=>x.remove());s.querySelectorAll('h3').forEach(x=>x.remove());
  s.querySelectorAll('.card2 > p.note').forEach((p,i)=>{if(i===0)p.innerHTML='Gesichter und Kennzeichen werden auf dem Gerät erkannt und verpixelt. Tippe auf einen Bereich, um ihn auszunehmen.';else if(!p.classList.contains('pvinfo'))p.remove()});
  const go=s.querySelector('.pvgo');go.onclick=async()=>{const c=pvApply(PV.src,PV.regions,PV.style);s.remove();const b=await pvBlob(c,'image/jpeg',.93);saveBlob(b,'lumea-gefiltert-'+Date.now()+'.jpg')};
  const tick=setInterval(()=>{if(!document.body.contains(s)){clearInterval(tick);return}go.textContent='Gefiltert sichern'},300)}
