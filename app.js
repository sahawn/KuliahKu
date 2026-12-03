const KEY='kuliahku-v1', $=s=>document.querySelector(s);
let db={mk:[],todo:[],notes:[],clientId:''};
try{db={...db,...JSON.parse(localStorage.getItem(KEY))}}catch{}
let view='beranda', noteId=null, token=null, tokenExp=0, events=null, open=new Set();
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(db))}catch{alert('Gagal menyimpan. Segera unduh cadangan.')}};
const id=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=d=>d?new Date(d).toLocaleString('id-ID',{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'Belum dijadwalkan';
const meetings=()=>db.mk.flatMap(m=>m.p.map(p=>({m,p})));
const findP=i=>meetings().find(x=>x.p.id===i);
const noteFor=pid=>db.notes.find(n=>n.pid===pid);
const late=d=>d&&new Date(d)<new Date();
const gLink=(title,start)=>{const f=d=>d.toISOString().replace(/[-:]|\.\d{3}/g,'');const s=new Date(start);return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text='+encodeURIComponent(title)+'&dates='+f(s)+'/'+f(new Date(+s+36e5))};

function pRow({m,p},withName){
 return `<div class="item"><div class="row"><b class="grow">${withName?esc(m.nama)+' · ':''}Pertemuan ${p.no}</b>
 <label><input type="checkbox" data-c="hadir" data-id="${p.id}" ${p.hadir?'checked':''}> Hadir</label>
 <label><input type="checkbox" data-c="rangkum" data-id="${p.id}" ${p.rangkum?'checked':''}> Dirangkum</label></div>
 <div class="row"><input type="datetime-local" aria-label="Jadwal" data-c="waktu" data-id="${p.id}" value="${esc(p.waktu)}">
 <input class="grow" placeholder="Link Zoom/Meet/LMS" data-c="link" data-id="${p.id}" value="${esc(p.link)}">
 ${/^https?:\/\//.test(p.link)?`<a href="${esc(p.link)}" target="_blank" rel="noopener">Buka</a>`:''}
 <button data-a="rangkumBuka" data-id="${p.id}">Tulis rangkuman</button>
 ${p.waktu?`<a href="${esc(gLink(m.nama+' - Pertemuan '+p.no,p.waktu))}" target="_blank" rel="noopener">+ Calendar</a>`:''}</div>
 <div class="mut ${late(p.waktu)&&!p.rangkum?'bad':''}">${fmt(p.waktu)}${late(p.waktu)&&!p.rangkum?' · rangkuman belum selesai':''}</div></div>`}

function todoRow(t){return `<div class="item row"><input type="checkbox" aria-label="Selesai" data-c="done" data-id="${t.id}" ${t.done?'checked':''}>
 <div class="grow"><div style="${t.done?'text-decoration:line-through':''}">${esc(t.text)}</div><div class="mut ${!t.done&&late(t.due)?'bad':''}">${t.due?fmt(t.due):'Tanpa tenggat'}</div></div>
 <button data-a="delTodo" data-id="${t.id}">Hapus</button></div>`}

const views={
beranda(){
 const all=meetings(), n=all.length, r=all.filter(x=>x.p.rangkum).length;
 const soon=all.filter(x=>x.p.waktu&&!late(x.p.waktu)).sort((a,b)=>a.p.waktu.localeCompare(b.p.waktu)).slice(0,3);
 const debt=all.filter(x=>late(x.p.waktu)&&!x.p.rangkum);
 const td=db.todo.filter(t=>!t.done).sort((a,b)=>(a.due||'9').localeCompare(b.due||'9')).slice(0,5);
 return `<h2>Beranda</h2><div class="card">Rangkuman selesai: <b>${r} dari ${n}</b><progress max="${n||1}" value="${r}"></progress></div>
 <div class="card"><b>Utang rangkuman (${debt.length})</b>${debt.map(x=>pRow(x,1)).join('')||'<p class="mut">Aman, tidak ada.</p>'}</div>
 <div class="card"><b>Pertemuan berikutnya</b>${soon.map(x=>pRow(x,1)).join('')||'<p class="mut">Belum ada jadwal. Isi di menu Mata Kuliah.</p>'}</div>
 <div class="card"><b>To-do terdekat</b>${td.map(todoRow).join('')||'<p class="mut">Kosong.</p>'}</div>`},
kuliah(){return `<h2>Mata Kuliah</h2><form class="card row" data-f="mk"><input class="grow" name="nama" placeholder="Nama mata kuliah" required>
 <label>Pertemuan <input name="n" type="number" min="1" max="32" value="16" style="width:70px"></label>
 <label>Pertemuan 1 <input name="mulai" type="datetime-local"></label><button class="p">Tambah</button><div class="mut">Jika Pertemuan 1 diisi, jadwal berikutnya otomatis tiap minggu.</div></form>
 ${db.mk.map(m=>{const r=m.p.filter(p=>p.rangkum).length;return `<details class="card" data-mk="${m.id}" ${open.has(m.id)?'open':''}><summary>${esc(m.nama)} (${r}/${m.p.length})</summary><progress max="${m.p.length}" value="${r}"></progress>${m.p.map(p=>pRow({m,p})).join('')}<button data-a="delMk" data-id="${m.id}">Hapus mata kuliah</button></details>`}).join('')}`},
todo(){return `<h2>To-Do</h2><form class="card row" data-f="todo"><input class="grow" name="text" placeholder="Tugas apa?" required><input name="due" type="datetime-local" aria-label="Tenggat"><button class="p">Tambah</button></form>
 <div class="card">${[...db.todo].sort((a,b)=>a.done-b.done||(a.due||'9').localeCompare(b.due||'9')).map(todoRow).join('')||'<p class="mut">Belum ada tugas.</p>'}</div>`},
catatan(){const n=db.notes.find(x=>x.id===noteId);
 if(n)return `<div class="row"><button data-a="back">Kembali</button><button data-a="dl">Unduh .txt</button><button data-a="delNote">Hapus</button><span class="mut" id="wc"></span></div>
 <p><input style="width:100%" aria-label="Judul" data-n="title" value="${esc(n.title)}"></p><textarea data-n="body" placeholder="Poin utama, istilah penting, hal yang belum paham...">${esc(n.body)}</textarea><div class="mut">Tersimpan otomatis.</div>`;
 return `<h2>Catatan</h2><p><button class="p" data-a="newNote">Catatan baru</button></p>${db.notes.map(x=>`<div class="card row"><div class="grow"><b>${esc(x.title)}</b><div class="mut">${esc(x.body.slice(0,90))}</div></div><button data-a="openNote" data-id="${x.id}">Buka</button></div>`).join('')}`},
kalender(){return `<h2>Google Calendar</h2><div class="card row"><button class="p" data-a="gLoad">Hubungkan / muat agenda</button><button data-a="gPush">Kirim jadwal kuliah ke Calendar</button></div>
 <div class="card">${events===null?'<p class="mut">Belum dimuat. Isi Client ID di Pengaturan dulu.</p>':events.map(e=>`<div class="item"><b>${esc(e.summary||'(tanpa judul)')}</b><div class="mut">${e.start.dateTime?fmt(e.start.dateTime):esc(e.start.date)}</div></div>`).join('')||'<p class="mut">Tidak ada agenda mendatang.</p>'}</div>`},
atur(){return `<h2>Pengaturan</h2><div class="card"><b>Google OAuth Client ID</b><p><input style="width:100%" data-c="clientId" value="${esc(db.clientId)}" placeholder="xxxx.apps.googleusercontent.com"></p></div>
 <div class="card row"><button data-a="notif">Aktifkan notifikasi</button><span class="mut">Pengingat muncul selama aplikasi terbuka.</span></div>
 <div class="card row"><button data-a="backup">Unduh cadangan</button><label>Pulihkan: <input type="file" accept=".json" data-c="restore"></label></div>`}
};
function render(){$('#main').innerHTML=views[view]();document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('on',b.dataset.v===view));count()}
function count(){const t=$('textarea');if(t)$('#wc').textContent=(t.value.trim().match(/\S+/g)||[]).length+' kata'}
function download(name,text){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text]));a.download=name;a.click()}

function auth(){return new Promise((ok,no)=>{
 if(token&&Date.now()<tokenExp)return ok();
 if(!db.clientId)return no(Error('Isi Client ID di Pengaturan dulu.'));
 if(!window.google)return no(Error('Layanan Google belum termuat. Cek internet lalu coba lagi.'));
 google.accounts.oauth2.initTokenClient({client_id:db.clientId,scope:'https://www.googleapis.com/auth/calendar.events',
 callback:r=>{if(r.error)return no(Error(r.error));token=r.access_token;tokenExp=Date.now()+(r.expires_in-60)*1000;ok()},
 error_callback:e=>no(Error(e.message||e.type))}).requestAccessToken()})}
async function api(path,opt={}){const r=await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events'+path,{...opt,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'}});
 if(!r.ok){const e=Error('Google Calendar menolak ('+r.status+')');e.status=r.status;throw e}return r.json()}
async function gLoad(){await auth();events=(await api('?singleEvents=true&orderBy=startTime&maxResults=30&timeMin='+new Date().toISOString())).items;render()}
async function gPush(){await auth();let n=0;
 for(const {m,p} of meetings().filter(x=>x.p.waktu&&!late(x.p.waktu))){
  const s=new Date(p.waktu), body=JSON.stringify({summary:m.nama+' - Pertemuan '+p.no,description:p.link,start:{dateTime:s.toISOString()},end:{dateTime:new Date(+s+36e5).toISOString()},reminders:{useDefault:false,overrides:[{method:'popup',minutes:30}]}});
  let ev;try{ev=await api(p.gid?'/'+p.gid:'',{method:p.gid?'PATCH':'POST',body})}catch(e){if(p.gid&&(e.status===404||e.status===410))ev=await api('',{method:'POST',body});else throw e}
  p.gid=ev.id;save();n++}
 alert(n+' jadwal terkirim.');await gLoad()}

const actions={
 delTodo:i=>db.todo=db.todo.filter(t=>t.id!==i),
 delMk:i=>{if(confirm('Hapus mata kuliah ini? Catatannya tetap ada.'))db.mk=db.mk.filter(m=>m.id!==i)},
 newNote:()=>{noteId=id();db.notes.unshift({id:noteId,title:'Catatan baru',body:''})},
 openNote:i=>noteId=i, back:()=>noteId=null,
 delNote:()=>{if(confirm('Hapus catatan?')){db.notes=db.notes.filter(n=>n.id!==noteId);noteId=null}},
 dl:()=>{const n=db.notes.find(x=>x.id===noteId);download(n.title.replace(/[^\w ]/g,'')+'.txt',n.title+'\n\n'+n.body)},
 rangkumBuka:i=>{let n=noteFor(i);if(!n){const {m,p}=findP(i);n={id:id(),pid:i,title:m.nama+' - Pertemuan '+p.no,body:''};db.notes.unshift(n)}noteId=n.id;view='catatan'},
 backup:()=>download('kuliahku-cadangan.json',JSON.stringify({...db,clientId:''})),
 notif:()=>window.Notification&&Notification.requestPermission().then(r=>alert(r==='granted'?'Notifikasi aktif.':'Izin tidak diberikan.'))
};
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
 if(b.dataset.v){view=b.dataset.v;noteId=null;return render()}
 const a=b.dataset.a;if(!a)return;
 if(a==='gLoad'||a==='gPush')return (a==='gLoad'?gLoad():gPush()).catch(x=>alert(x.message));
 actions[a](b.dataset.id);save();render()});
document.addEventListener('submit',e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));
 if(e.target.dataset.f==='todo')db.todo.push({id:id(),text:f.text,due:f.due,done:false});
 else{const mid=id();open.add(mid);db.mk.push({id:mid,nama:f.nama,p:Array.from({length:Math.min(32,+f.n||16)},(_,i)=>{let w='';if(f.mulai){const d=new Date(f.mulai);d.setDate(d.getDate()+7*i);w=new Date(d-d.getTimezoneOffset()*6e4).toISOString().slice(0,16)}return {id:id(),no:i+1,waktu:w,link:'',hadir:false,rangkum:false}})})}
 save();render()});
document.addEventListener('change',e=>{const t=e.target,c=t.dataset.c;if(!c)return;
 if(c==='restore'){t.files[0].text().then(s=>{const d=JSON.parse(s);if(!['mk','todo','notes'].every(k=>Array.isArray(d[k])))throw 0;if(confirm('Ganti semua data dengan cadangan?')){db={...d,clientId:db.clientId};save();render()}}).catch(()=>alert('File cadangan tidak valid.'));return}
 if(c==='clientId'){db.clientId=t.value.trim();token=null}
 else if(c==='done')db.todo.find(x=>x.id===t.dataset.id).done=t.checked;
 else findP(t.dataset.id).p[c]=t.type==='checkbox'?t.checked:t.value;
 save();if(c!=='clientId')setTimeout(render)});
document.addEventListener('input',e=>{const k=e.target.dataset.n;if(k){db.notes.find(n=>n.id===noteId)[k]=e.target.value;save();count()}});
document.addEventListener('toggle',e=>{const i=e.target.dataset?.mk;if(i)e.target.open?open.add(i):open.delete(i)},true);
const sent=new Set();
setInterval(()=>{if(window.Notification?.permission!=='granted')return;
 [...meetings().map(({m,p})=>[p.id,m.nama+' - Pertemuan '+p.no,p.waktu,p.hadir]),...db.todo.map(t=>[t.id,t.text,t.due,t.done])].forEach(([i,title,w,done])=>{const d=new Date(w)-Date.now();
 if(w&&!done&&d>0&&d<=18e5&&!sent.has(i+w)){sent.add(i+w);navigator.serviceWorker?.ready.then(r=>r.showNotification('Sebentar lagi: '+title,{body:fmt(w)}))}})},30000);
const g=document.createElement('script');g.src='https://accounts.google.com/gsi/client';g.async=true;document.head.append(g);
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');
render();
