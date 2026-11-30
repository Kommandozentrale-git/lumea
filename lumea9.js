/* =========================================================
   Version 9: Gemini-Knopf direkt im Bearbeiten-Bildschirm
   Sobald ein Foto offen ist, steht oben rechts unter „Sichern“
   ein Knopf „Gemini“. Er öffnet sofort „An Gemini teilen“.
   Es geht weiterhin erst etwas raus, wenn man dort „Freigeben“ tippt.
   ========================================================= */
{const st=document.createElement('style');st.textContent=`
.gemchip{position:absolute;z-index:6;right:max(12px,env(safe-area-inset-right,0px));top:calc(env(safe-area-inset-top,0px) + 60px);height:36px;padding:0 14px 0 11px;border-radius:18px;display:flex;align-items:center;gap:7px;font-weight:700;font-size:14px;color:var(--text);border:1px solid rgba(160,180,255,.35);box-shadow:0 6px 22px rgba(90,110,255,.22);transition:transform .2s var(--ease),opacity .25s}
.gemchip:active{transform:scale(.95)}
.gemchip svg{width:19px;height:19px;flex:none}
.gemchip[hidden]{display:none}
.zoomchip{right:auto;left:14px}
.gemtop{display:flex;flex-direction:column;gap:8px;margin:2px 0 4px}
.gemtop .btn{width:100%;justify-content:center}
`;document.head.appendChild(st)}
const V9_GEM_SVG='<svg viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="v9g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8fb4ff"/><stop offset=".55" stop-color="#b58cff"/><stop offset="1" stop-color="#f39ac7"/></linearGradient></defs><path fill="url(#v9g)" d="M12 2c.6 5.4 4.6 9.4 10 10-5.4.6-9.4 4.6-10 10-.6-5.4-4.6-9.4-10-10 5.4-.6 9.4-4.6 10-10z"/></svg>';
function v9Gemini(){
  if(!S.photo){toast(T('Erst ein Foto öffnen'));return}
  if(S.live)liveCommit();
  PV.wish='';
  const p=pvOpenShare();
  // Das Teilen-Fenster steht sofort; oben den Rückweg ergänzen
  const s=[...document.querySelectorAll('.modal')].pop();
  if(s&&!s.querySelector('.gemtop')){const h2=s.querySelector('h2');
    const box=h('div',{class:'gemtop'},btn('Schon in Gemini bearbeitet? Bild zurückholen',()=>{s.remove();pvOpenReturn()},false,ICONS.ki));
    if(h2)h2.after(box)}
  return p}
{const top=$('#top');
  const b=h('button',{class:'gemchip glass',id:'bGem','aria-label':'Mit Gemini bearbeiten',html:V9_GEM_SVG+'<span>Gemini</span>'});
  b.onclick=v9Gemini;top.after(b);
  // Nur zeigen, wenn ein Foto offen ist und kein 3D-Vollbild läuft
  const upd=()=>{const w=$('#welcome');b.hidden=!S.photo||(w&&!w.hidden)||$('#stage')?.classList.contains('holo')};
  if(window.MutationObserver){const mo=new MutationObserver(upd);const w=$('#welcome');if(w)mo.observe(w,{attributes:true,attributeFilter:['hidden']});const sg=$('#stage');if(sg)mo.observe(sg,{attributes:true,attributeFilter:['class']})}
  upd()}
// Auch im „…“-Menü
{const m=$('#bMenu');const old=m.onclick;m.onclick=(e)=>{old&&old.call(m,e);const s=[...document.querySelectorAll('.modal')].pop();if(!s||!S.photo)return;const h2=s.querySelector('h2');if(!h2)return;
  const box=h('div',{class:'gemtop'},btn('Foto an Gemini schicken …',()=>{s.remove();v9Gemini()},true,ICONS.ki),btn('Gemini-Bild zurückholen',()=>{s.remove();pvOpenReturn()},false));
  h2.after(box)}}
Object.assign(I18N.ro||{},{'Gemini':'Gemini','Mit Gemini bearbeiten':'Editează cu Gemini','Schon in Gemini bearbeitet? Bild zurückholen':'Deja editată în Gemini? Adu imaginea înapoi','Foto an Gemini schicken …':'Trimite fotografia la Gemini …','Gemini-Bild zurückholen':'Adu înapoi imaginea Gemini'});
Object.assign(I18N.it||{},{'Gemini':'Gemini','Mit Gemini bearbeiten':'Modifica con Gemini','Schon in Gemini bearbeitet? Bild zurückholen':'Già modificata in Gemini? Recupera l’immagine','Foto an Gemini schicken …':'Invia la foto a Gemini …','Gemini-Bild zurückholen':'Recupera immagine Gemini'});
// Gemini auch im KI-Assistenten: Knopf ganz oben und Befehl „Gemini“
{const _oa=openAssistant;openAssistant=function(){const r=_oa.apply(this,arguments);const s=[...document.querySelectorAll('.modal')].pop();if(!s||!S.photo)return r;const h2=s.querySelector('h2');
  if(h2&&!s.querySelector('.gemtop'))h2.after(h('div',{class:'gemtop'},btn('Foto an Gemini schicken …',()=>{s.remove();v9Gemini()},true,ICONS.ki)));return r}
 const _as9=asRun;asRun=async function(txt){const t=' '+asNorm(txt||'')+' ';
  if(S.photo&&/gemini/.test(t)&&!/frisur|haarschnitt|coafur|tunsoare|acconciatura|unscharf|erweitern/.test(t)){[...document.querySelectorAll('.modal')].forEach(m=>{if(m.querySelector('.asst'))m.remove()});setTimeout(v9Gemini,50);return [T('„An Gemini teilen“ geöffnet.')]}
  return _as9(txt)}}
Object.assign(I18N.ro||{},{'„An Gemini teilen“ geöffnet.':'„Trimite la Gemini” deschis.'});
Object.assign(I18N.it||{},{'„An Gemini teilen“ geöffnet.':'„Condividi con Gemini” aperto.'});
// Version 9.2: In Gemini „Teilen → Lumea“ tippen. Das Bild kommt direkt hier an und die Originale werden eingesetzt.
async function v9TakeShared(){
  if(!/[?&]geteilt=1/.test(location.search))return;
  try{history.replaceState(null,'',location.pathname)}catch(e){}
  let blob=null;try{const c=await caches.open('lumea-share');const r=await c.match('shared-image');if(r){blob=await r.blob();await c.delete('shared-image')}}catch(e){console.warn(e)}
  if(!blob||!blob.size){toast(T('Kein Bild angekommen. Bitte über „Gemini-Bild zurückholen“ wählen.'));return}
  const file=new File([blob],'gemini-'+Date.now()+'.jpg',{type:blob.type||'image/jpeg'});
  await pvOpenReturn();
  const s=[...document.querySelectorAll('.modal')].pop();const inp=s&&s.querySelector('input[type=file]');
  if(!inp||!window.DataTransfer){const R=await pvImg(file).catch(()=>null);if(R)setImage(R);return}
  const dt=new DataTransfer();dt.items.add(file);inp.files=dt.files;inp.onchange()}
setTimeout(v9TakeShared,300);
Object.assign(I18N.ro||{},{'Kein Bild angekommen. Bitte über „Gemini-Bild zurückholen“ wählen.':'Nu a sosit nicio imagine. Alege prin „Adu înapoi imaginea Gemini”.'});
Object.assign(I18N.it||{},{'Kein Bild angekommen. Bitte über „Gemini-Bild zurückholen“ wählen.':'Nessuna immagine arrivata. Sceglila con „Recupera immagine Gemini”.'});
// Version 9.3: Sichern auf Android landet sicher im Ordner „Download“ (Galerie → Alben → Download)
// Vorher öffnete Android nur das Teilen-Menü; ohne Auswahl wurde nichts gespeichert.
{const _sb=saveBlob;saveBlob=async function(blob,name){
  if(IS_IOS||IN_FRAME)return _sb(blob,name);
  try{const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},60000)}catch(e){return _sb(blob,name)}
  const isV=blob.type.startsWith('video');
  const s=sheet(`<h2>${T('Gespeichert')}</h2>
    <p class="note"><b>${esc(name)}</b></p>
    <p class="note">${T('Die Datei liegt auf deinem Handy im Ordner <b>Download</b>. Du findest sie in der <b>Galerie → Alben → Download</b> oder in <b>Eigene Dateien → Downloads</b>. Oben in der Benachrichtigung steht kurz „Download abgeschlossen“.')}</p>
    <div class="btns v9sb"></div><button class="btn" data-close>${T('Fertig')}</button>`);
  const row=s.querySelector('.v9sb');
  if(canShareFile(blob,name))row.append(btn(isV?'Video teilen (WhatsApp, Instagram …)':'Bild teilen (WhatsApp, Instagram …)',async()=>{try{await shareFile(blob,name)}catch(e){}},false));
  row.append(btn('Nochmal speichern',()=>{s.remove();saveBlob(blob,name)},false))}}
Object.assign(I18N.ro||{},{'Gespeichert':'Salvat','Fertig':'Gata','Nochmal speichern':'Salvează din nou','Bild teilen (WhatsApp, Instagram …)':'Trimite imaginea (WhatsApp, Instagram …)','Video teilen (WhatsApp, Instagram …)':'Trimite videoclipul (WhatsApp, Instagram …)',
  'Die Datei liegt auf deinem Handy im Ordner <b>Download</b>. Du findest sie in der <b>Galerie → Alben → Download</b> oder in <b>Eigene Dateien → Downloads</b>. Oben in der Benachrichtigung steht kurz „Download abgeschlossen“.':'Fișierul este pe telefon în dosarul <b>Download</b>. Îl găsești în <b>Galerie → Albume → Download</b> sau în <b>Fișierele mele → Descărcări</b>.'});
Object.assign(I18N.it||{},{'Gespeichert':'Salvato','Fertig':'Fatto','Nochmal speichern':'Salva di nuovo','Bild teilen (WhatsApp, Instagram …)':'Condividi immagine (WhatsApp, Instagram …)','Video teilen (WhatsApp, Instagram …)':'Condividi video (WhatsApp, Instagram …)',
  'Die Datei liegt auf deinem Handy im Ordner <b>Download</b>. Du findest sie in der <b>Galerie → Alben → Download</b> oder in <b>Eigene Dateien → Downloads</b>. Oben in der Benachrichtigung steht kurz „Download abgeschlossen“.':'Il file è sul telefono nella cartella <b>Download</b>. Lo trovi in <b>Galleria → Album → Download</b> o in <b>I miei file → Download</b>.'});
