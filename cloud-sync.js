/* KuliahKu Cloud Sync
 * Firebase Auth (Google) + Cloud Firestore.
 * Tidak mengubah app.js: penyimpanan lokal dipantau melalui Storage.setItem.
 */
(() => {
  'use strict';

  const STORAGE_KEY = 'kuliahku-v1';
  const BACKUP_PREFIX = 'kuliahku-v1-sebelum-cloud-';
  const nativeSetItem = Storage.prototype.setItem;
  const nativeGetItem = Storage.prototype.getItem;
  const writerId = `web-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;

  let auth = null;
  let firestore = null;
  let cloudDoc = null;
  let currentUser = null;
  let unsubscribe = null;
  let ready = false;
  let applyingCloud = false;
  let localDirty = false;
  let pendingRemote = null;
  let debounceTimer = null;
  let lastDataJSON = '';
  let lastRemoteVersion = '0';
  let statusMessage = 'Belum terhubung.';

  const emptyData = () => ({ mk: [], todo: [], notes: [] });
  const normalize = value => ({
    mk: Array.isArray(value?.mk) ? value.mk : [],
    todo: Array.isArray(value?.todo) ? value.todo : [],
    notes: Array.isArray(value?.notes) ? value.notes : []
  });
  const readLocal = () => {
    try { return normalize(JSON.parse(nativeGetItem.call(localStorage, STORAGE_KEY) || '{}')); }
    catch { return emptyData(); }
  };
  const readCloud = value => normalize(value?.data || value || {});
  const hasContent = data => data.mk.length + data.todo.length + data.notes.length > 0;
  const serialize = data => JSON.stringify(normalize(data));
  const same = (a, b) => serialize(a) === serialize(b);
  const updateStatus = message => {
    statusMessage = message;
    const el = document.getElementById('kuliahku-cloud-status');
    if (el) el.textContent = message;
    updatePanelButtons();
  };

  function backupCurrentLocal() {
    try {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      nativeSetItem.call(localStorage, BACKUP_PREFIX + stamp, nativeGetItem.call(localStorage, STORAGE_KEY) || '{}');
    } catch (error) {
      console.warn('KuliahKu: backup lokal sebelum sinkronisasi gagal dibuat.', error);
    }
  }

  function writeLocal(data, makeBackup = true) {
    if (makeBackup) backupCurrentLocal();
    const safe = normalize(data);
    applyingCloud = true;
    try {
      // Pertahankan Client ID Google Calendar yang memang lokal dan terpisah.
      if (typeof db !== 'undefined') {
        db.mk = safe.mk;
        db.todo = safe.todo;
        db.notes = safe.notes;
      }
      const current = (() => {
        try { return JSON.parse(nativeGetItem.call(localStorage, STORAGE_KEY) || '{}'); }
        catch { return {}; }
      })();
      nativeSetItem.call(localStorage, STORAGE_KEY, JSON.stringify({ ...current, ...safe }));
      if (typeof render === 'function') render();
    } finally {
      applyingCloud = false;
    }
  }

  function mergeById(local, remote) {
    const map = new Map();
    [...(local || []), ...(remote || [])].forEach(item => {
      if (item && item.id != null) map.set(String(item.id), item);
    });
    return [...map.values()];
  }

  function mergeData(local, remote) {
    const mergedCourses = mergeById(local.mk, remote.mk).map(course => {
      const left = (local.mk || []).find(x => x.id === course.id);
      const right = (remote.mk || []).find(x => x.id === course.id);
      if (!left || !right) return course;
      return { ...left, ...right, p: mergeById(left.p, right.p) };
    });
    return {
      mk: mergedCourses,
      todo: mergeById(local.todo, remote.todo),
      notes: mergeById(local.notes, remote.notes)
    };
  }

  function openChoiceDialog(title, description, choices) {
    return new Promise(resolve => {
      const old = document.getElementById('kuliahku-cloud-dialog');
      if (old) old.remove();
      const backdrop = document.createElement('div');
      backdrop.id = 'kuliahku-cloud-dialog';
      backdrop.className = 'kcloud-backdrop';
      const panel = document.createElement('section');
      panel.className = 'kcloud-dialog';
      const heading = document.createElement('h3');
      heading.textContent = title;
      const body = document.createElement('p');
      body.textContent = description;
      panel.append(heading, body);
      choices.forEach(choice => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = choice.primary ? 'kcloud-primary' : 'kcloud-secondary';
        button.textContent = choice.label;
        button.addEventListener('click', () => { backdrop.remove(); resolve(choice.value); });
        panel.append(button);
      });
      backdrop.append(panel);
      document.body.append(backdrop);
    });
  }

  function firebaseReady() {
    const config = window.KULIAHKU_FIREBASE_CONFIG;
    if (!window.firebase || !config) return false;
    return ['apiKey', 'authDomain', 'projectId', 'appId'].every(key =>
      typeof config[key] === 'string' && config[key].trim() && !config[key].startsWith('ISI_') && !config[key].startsWith('NAMA-')
    );
  }

  async function initializeFirebase() {
    if (!firebaseReady()) {
      updateStatus('Firebase belum dikonfigurasi. Salin firebase-config.example.js menjadi firebase-config.js dan isi konfigurasi project.');
      return;
    }
    try {
      if (!firebase.apps.length) firebase.initializeApp(window.KULIAHKU_FIREBASE_CONFIG);
      auth = firebase.auth();
      firestore = firebase.firestore();
      auth.onAuthStateChanged(handleAuthState);
    } catch (error) {
      console.error(error);
      updateStatus('Firebase gagal dimulai: ' + (error.message || error));
    }
  }

  async function handleAuthState(user) {
    if (unsubscribe) { unsubscribe(); unsubscribe = null; }
    currentUser = user || null;
    ready = false;
    localDirty = false;
    pendingRemote = null;
    lastRemoteVersion = '0';
    if (!user) {
      cloudDoc = null;
      updateStatus('Belum terhubung. Data tetap tersimpan di perangkat ini.');
      return;
    }

    cloudDoc = firestore.collection('users').doc(user.uid).collection('kuliahku').doc('main');
    updateStatus('Memeriksa data cloud untuk ' + (user.email || 'akun Google') + '…');
    try {
      const snap = await cloudDoc.get();
      lastRemoteVersion = snap.exists ? docVersion(snap.data()) : '0';
      const local = readLocal();
      if (!snap.exists) {
        if (hasContent(local)) {
          const choice = await openChoiceDialog(
            'Siapkan sinkronisasi pertama',
            'Belum ada data KuliahKu di cloud. Data perangkat ini akan tetap aman. Pilih bagaimana memulai.',
            [
              { label: 'Unggah data perangkat ini', value: 'upload', primary: true },
              { label: 'Batal, jangan hubungkan dulu', value: 'cancel' }
            ]
          );
          if (choice === 'upload') await writeCloud(local, false);
          else { await auth.signOut(); return; }
        } else {
          await writeCloud(local, true);
        }
      } else {
        const remote = readCloud(snap.data());
        if (hasContent(local) && !same(local, remote)) {
          const choice = await openChoiceDialog(
            'Data lokal dan cloud berbeda',
            'Pilih sumber data. Opsi gabung mempertahankan item berdasarkan ID; item yang pernah dihapus di salah satu perangkat bisa muncul kembali.',
            [
              { label: 'Pertahankan data perangkat ini', value: 'local', primary: true },
              { label: 'Gunakan data cloud', value: 'cloud' },
              { label: 'Gabungkan kedua data', value: 'merge' }
            ]
          );
          if (choice === 'local') await writeCloud(local, false);
          else if (choice === 'cloud') {
            writeLocal(remote, true);
            lastDataJSON = serialize(remote);
          } else if (choice === 'merge') {
            const merged = mergeData(local, remote);
            writeLocal(merged, true);
            await writeCloud(merged, false);
          } else { await auth.signOut(); return; }
        } else {
          if (!same(local, remote)) writeLocal(remote, hasContent(local));
          lastDataJSON = serialize(remote);
        }
      }
      ready = true;
      localDirty = false;
      updateStatus('Tersinkron sebagai ' + (user.email || 'akun Google') + '.');
      attachRealtimeListener();
    } catch (error) {
      console.error(error);
      if (pendingRemote) {
        ready = true;
        attachRealtimeListener();
        updateStatus('Cloud berubah ketika sinkronisasi awal berlangsung. Pilih tindakan pada panel konflik.');
      } else {
        updateStatus('Gagal menyiapkan cloud: ' + (error.message || error));
      }
    }
  }

  const docVersion = value => `${Number(value?.updatedAt || 0)}:${value?.writerId || ''}`;

  async function writeCloud(data, force = false) {
    if (!cloudDoc || !currentUser) throw new Error('Masuk dengan Google terlebih dahulu.');
    if (pendingRemote && !force) throw new Error('Ada perubahan dari perangkat lain. Selesaikan konflik terlebih dahulu.');
    const safe = normalize(data);
    const json = serialize(safe);
    const payload = { schemaVersion: 1, data: safe, writerId, updatedAt: Date.now() };
    const expectedVersion = lastRemoteVersion;
    await firestore.runTransaction(async transaction => {
      const latest = await transaction.get(cloudDoc);
      const actualVersion = latest.exists ? docVersion(latest.data()) : '0';
      if (!force && actualVersion !== expectedVersion) {
        if (latest.exists) {
          pendingRemote = readCloud(latest.data());
          lastRemoteVersion = actualVersion;
        }
        throw new Error('Versi cloud berubah sebelum data sempat dikirim. Periksa konflik terlebih dahulu.');
      }
      transaction.set(cloudDoc, payload);
    });
    lastRemoteVersion = docVersion(payload);
    lastDataJSON = json;
    localDirty = false;
    pendingRemote = null;
    updateStatus('Tersinkron · ' + new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }));
  }

  function attachRealtimeListener() {
    if (!cloudDoc) return;
    if (unsubscribe) unsubscribe();
    unsubscribe = cloudDoc.onSnapshot(snapshot => {
      if (!snapshot.exists) return;
      const value = snapshot.data();
      const remote = readCloud(value);
      const remoteJSON = serialize(remote);
      lastRemoteVersion = docVersion(value);
      if (value.writerId === writerId) {
        lastDataJSON = remoteJSON;
        localDirty = false;
        updateStatus('Tersinkron · ' + new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }));
        return;
      }
      if (remoteJSON === lastDataJSON) return;
      if (localDirty) {
        pendingRemote = remote;
        clearTimeout(debounceTimer);
        updateStatus('Ada perubahan dari perangkat lain. Pilih tindakan di panel sinkronisasi.');
        return;
      }
      writeLocal(remote, hasContent(readLocal()));
      lastDataJSON = remoteJSON;
      updateStatus('Data terbaru dari perangkat lain sudah dimuat.');
    }, error => {
      console.error(error);
      updateStatus('Realtime sync terputus: ' + (error.message || error));
    });
  }

  async function pushLocal(force = false) {
    if (!currentUser || !ready) return updateStatus('Masuk dan selesaikan sinkronisasi awal terlebih dahulu.');
    try {
      await writeCloud(readLocal(), force);
    } catch (error) {
      updateStatus(pendingRemote
        ? 'Cloud berubah saat sinkronisasi. Pilih tindakan pada panel konflik.'
        : 'Sinkronisasi gagal: ' + (error.message || error));
    }
  }

  async function usePendingCloud() {
    if (!pendingRemote) return;
    const remote = pendingRemote;
    writeLocal(remote, true);
    lastDataJSON = serialize(remote);
    pendingRemote = null;
    localDirty = false;
    updateStatus('Data cloud digunakan di perangkat ini.');
  }

  async function mergePendingCloud() {
    if (!pendingRemote) return;
    const merged = mergeData(readLocal(), pendingRemote);
    writeLocal(merged, true);
    pendingRemote = null;
    await pushLocal(false);
  }

  function queueCloudWrite() {
    if (!ready || !currentUser || applyingCloud) return;
    const currentJSON = serialize(readLocal());
    if (currentJSON === lastDataJSON) return;
    localDirty = true;
    if (pendingRemote) {
      updateStatus('Ada konflik data dari perangkat lain. Selesaikan sebelum mengirim perubahan.');
      return;
    }
    updateStatus('Ada perubahan lokal · menunggu sinkronisasi…');
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => pushLocal(false), 1100);
  }

  // Kaitkan penyimpanan lokal aplikasi tanpa mengubah app.js.
  Storage.prototype.setItem = function(key, value) {
    nativeSetItem.call(this, key, value);
    if (this === localStorage && key === STORAGE_KEY) queueCloudWrite();
  };

  function updatePanelButtons() {
    const signedIn = !!currentUser;
    const signIn = document.getElementById('kuliahku-cloud-signin');
    const signOut = document.getElementById('kuliahku-cloud-signout');
    const sync = document.getElementById('kuliahku-cloud-sync');
    const conflict = document.getElementById('kuliahku-cloud-conflict-actions');
    if (signIn) signIn.hidden = signedIn;
    if (signOut) signOut.hidden = !signedIn;
    if (sync) sync.hidden = !signedIn;
    if (conflict) conflict.hidden = !pendingRemote;
    const account = document.getElementById('kuliahku-cloud-account');
    if (account) account.textContent = currentUser ? (currentUser.email || 'Google terhubung') : 'Belum ada akun terhubung';
    const status = document.getElementById('kuliahku-cloud-status');
    if (status) status.textContent = statusMessage;
  }

  function injectPanel() {
    const main = document.getElementById('main');
    if (!main || main.querySelector('h2')?.textContent.trim() !== 'Pengaturan') return;
    if (document.getElementById('kuliahku-cloud-panel')) { updatePanelButtons(); return; }
    const section = document.createElement('section');
    section.id = 'kuliahku-cloud-panel';
    section.className = 'card kcloud-panel';
    section.innerHTML = `
      <div class="kcloud-heading"><div><b>Sinkronisasi Antarperangkat</b><div class="mut">Simpan mata kuliah, tugas, dan catatan di akun Google.</div></div><span class="kcloud-mark">CLOUD</span></div>
      <div class="kcloud-account" id="kuliahku-cloud-account">Belum ada akun terhubung</div>
      <p id="kuliahku-cloud-status" class="mut" aria-live="polite">${statusMessage}</p>
      <div class="row kcloud-actions">
        <button type="button" class="p" id="kuliahku-cloud-signin">Masuk dengan Google</button>
        <button type="button" id="kuliahku-cloud-sync" hidden>Sinkronkan sekarang</button>
        <button type="button" id="kuliahku-cloud-signout" hidden>Keluar</button>
      </div>
      <div id="kuliahku-cloud-conflict-actions" class="kcloud-conflict" hidden>
        <b>Perubahan dari perangkat lain terdeteksi.</b>
        <div class="row"><button type="button" id="kuliahku-cloud-use-remote">Gunakan data cloud</button><button type="button" id="kuliahku-cloud-merge">Gabungkan</button><button type="button" class="p" id="kuliahku-cloud-use-local">Kirim data perangkat ini</button></div>
      </div>
      <p class="mut">Data utama tetap punya salinan lokal di perangkat. Google Calendar memakai Client ID dan izin OAuth yang terpisah.</p>`;
    main.append(section);
    updatePanelButtons();
  }

  document.addEventListener('click', async event => {
    const button = event.target.closest('[id^="kuliahku-cloud-"]');
    if (!button) return;
    try {
      switch (button.id) {
        case 'kuliahku-cloud-signin': {
          if (!auth) return updateStatus('Konfigurasi Firebase belum siap.');
          const provider = new firebase.auth.GoogleAuthProvider();
          provider.setCustomParameters({ prompt: 'select_account' });
          await auth.signInWithPopup(provider);
          break;
        }
        case 'kuliahku-cloud-signout':
          if (auth) await auth.signOut();
          break;
        case 'kuliahku-cloud-sync':
          await pushLocal(false);
          break;
        case 'kuliahku-cloud-use-remote':
          await usePendingCloud();
          break;
        case 'kuliahku-cloud-merge':
          await mergePendingCloud();
          break;
        case 'kuliahku-cloud-use-local':
          if (pendingRemote && confirm('Kirim seluruh data perangkat ini ke cloud dan menggantikan versi cloud?')) await pushLocal(true);
          break;
      }
    } catch (error) {
      console.error(error);
      updateStatus('Aksi cloud gagal: ' + (error.message || error));
    }
  });

  const observer = new MutationObserver(injectPanel);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', injectPanel);
  setTimeout(injectPanel, 0);
  initializeFirebase();
})();
