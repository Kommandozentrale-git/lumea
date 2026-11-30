const C='lumea-v9b';const F=['./','index.html','lumea6.js','lumea6b.js','lumea7.js','lumea8.js','lumea9.js','manifest.webmanifest','icon-192.png','icon-512.png','apple-touch-icon.png','mp/vision_bundle.mjs','mp/vision_wasm_internal.js','mp/vision_wasm_internal.wasm','mp/face.m.wasm','mp/pose.m.wasm','mp/hand.m.wasm','mp/seg0.m.wasm','mp/seg1.m.wasm','mp/depth0.m.wasm','mp/depth1.m.wasm','mp/matte.m.wasm','mp/parts.m.wasm','mp/fill.m.wasm','mp/plate.m.wasm','mp/fdet0.m.wasm','mp/ort.wasm.min.mjs','mp/ort-wasm-simd-threaded.mjs','mp/ort-wasm-simd-threaded.wasm'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(F)));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C&&x!=='lumea-models-v1').map(x=>caches.delete(x)))));self.clients.claim()});
// Die App-Seite immer zuerst frisch aus dem Netz holen (damit Updates sofort ankommen), offline aus dem Speicher
self.addEventListener('fetch',e=>{if(e.request.method!=='GET')return;const u=new URL(e.request.url);
  const isPage=e.request.mode==='navigate'||u.pathname.endsWith('/')||u.pathname.endsWith('index.html');const isCode=/\/lumea(6b?|7|8|9)\.js$/.test(u.pathname);
  if(isPage||isCode){const key=isPage?'index.html':u.pathname.split('/').pop();e.respondWith(fetch(e.request,{cache:'no-store'}).then(r=>{if(r.ok){const cl=r.clone();caches.open(C).then(c=>c.put(key,cl))}return r}).catch(()=>caches.match(key)));return}
  e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request)))});
