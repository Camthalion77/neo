/* Browser implementation of the same window.neo API exposed by preload.js. */
(() => {
  'use strict';
  const config = window.NEO_WEB_CONFIG;
  const id = sessionStorage.getItem('neo-web-client') || Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2, '0')).join('');
  sessionStorage.setItem('neo-web-client', id);
  let blocked = false;
  const pendingWrites = new Set();
  const writeMethods = /^(write|create|duplicate|delete|setCover|removeCover|snapshotWrite|snapshotRemove|snapshotTrash)/;
  function connectionError(message) {
    let panel = document.getElementById('neo-web-error');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'neo-web-error';
      panel.setAttribute('role', 'alert');
      document.body.appendChild(panel);
    }
    panel.textContent = message;
  }
  async function rpc(method, ...args) {
    const token = {};
    if (writeMethods.test(method)) pendingWrites.add(token);
    try {
    const reply = await fetch('/api', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-NEO-Client': id }, body: JSON.stringify({ method, args }), keepalive: false });
    const payload = await reply.json();
    if (!reply.ok) {
      if (reply.status === 409) {
        blocked = true;
        const greek = config.i18n.locale === 'el';
        connectionError(greek ? 'Το NEO είναι ανοικτό σε άλλη καρτέλα. Κλείσε την και περίμενε 45 δευτερόλεπτα πριν ανανεώσεις αυτή τη σελίδα.' : payload.error);
      }
      throw new Error(payload.error || 'NEO server unavailable');
    }
    return payload.result;
    } catch (error) {
      if (writeMethods.test(method) && !blocked) connectionError(config.i18n.locale === 'el' ? 'Η αποθήκευση απέτυχε. Μην κλείσεις τη σελίδα μέχρι να επανέλθει η σύνδεση.' : 'Saving failed. Keep this page open until the connection returns.');
      throw error;
    } finally { pendingWrites.delete(token); }
  }
  window.addEventListener('beforeunload', event => {
    // Let the browser warn if a write was still in flight or a changed
    // chapter had not yet reached the renderer's debounce timer.
    const dirty = typeof book !== 'undefined' && book && typeof chapterHTML !== 'undefined' && Object.keys(chapterHTML).some(ch => chapterHTML[ch] !== savedHTML[ch] || writing[ch]);
    if (dirty || pendingWrites.size) { event.preventDefault(); event.returnValue = ''; }
  });
  setInterval(() => { if (!blocked) rpc('heartbeat').catch(error => connectionError(error.message)); }, 15000);
  const mapping = ['readLibrary','writeLibrary','libraryPath','listBooks','createBook','duplicateBook','readBookMeta','writeBookMeta','chapterStamps','readChapter','writeChapter','deleteChapter','readAux','writeAux','snapshotList','snapshotRead','snapshotWrite','snapshotRemove','snapshotTrash','readJSON','writeJSON','readCover','removeCover','logError'];
  const neo = Object.fromEntries(mapping.map(method => [method, (...args) => rpc(method, ...args)]));
  const files = new Map();
  function pathForFile(file) {
    const key = crypto.randomUUID() + '/' + file.name; files.set(key, file); return key;
  }
  function pick(accept, multiple = false) {
    return new Promise(resolve => {
      const input = document.createElement('input');
      input.type = 'file'; input.accept = accept; input.multiple = multiple;
      input.hidden = true; document.body.append(input);
      const finish = result => { input.remove(); resolve(result); };
      input.onchange = () => finish(Array.from(input.files || []).map(pathForFile));
      input.oncancel = () => finish([]);
      input.click();
    });
  }
  function paragraphs(raw) {
    return raw.replace(/^\uFEFF/, '').split(/\r?\n/).map(x => x.trim()).filter(Boolean).map(line => /^\s*[*#•~⁂—–-]{3,}\s*$/.test(line) ? { scene: true } : { text: line });
  }
  async function importFiles(paths) {
    const out = [];
    for (const key of paths) {
      const file = files.get(key); files.delete(key);
      if (!file) continue;
      const name = file.name.replace(/\.[^.]+$/, '');
      const ext = file.name.split('.').pop().toLowerCase();
      try {
        if (file.size > 20 * 1024 * 1024) throw new Error('File is too large');
        if (['fountain','fdx'].includes(ext)) { out.push({ name, script: ext, source: await file.text() }); continue; }
        let raw;
        if (['txt','md'].includes(ext)) raw = await file.text();
        else if (ext === 'docx') {
          const zip = await JSZip.loadAsync(await file.arrayBuffer());
          const xml = new DOMParser().parseFromString(await zip.file('word/document.xml').async('string'), 'application/xml');
          const ns = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
          raw = Array.from(xml.getElementsByTagNameNS(ns, 'p'), p => Array.from(p.getElementsByTagNameNS(ns, 't'), n => n.textContent).join('')).join('\n');
        } else throw new Error('Unsupported file');
        const chapters = []; let part = { title: '', paras: [] };
        for (const para of paragraphs(raw)) {
          const heading = para.text && /^#{1,6}\s+(.+)$/.exec(para.text);
          if (heading) {
            if (part.paras.length) chapters.push(part);
            part = { title: heading[1], paras: [] };
          } else part.paras.push(para);
        }
        if (part.paras.length) chapters.push(part);
        if (!chapters.length) throw new Error('No text found');
        out.push({ name, chapters });
      } catch (e) { out.push({ name, error: e.message }); }
    }
    return out;
  }
  function download(blob, name) {
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    return name;
  }
  function unavailable() { return Promise.reject(new Error(config.i18n.locale === 'el' ? 'Η λειτουργία δεν είναι ακόμη διαθέσιμη στην έκδοση Web.' : 'Not yet available in the Web edition.')); }
  let menu = () => {};
  let spellCodes = null;   // { code: label }, from dict/languages.json
  let spellReady = null;   // { language, ok: Promise<boolean> }
  const spellAdded = new Set(); // the writer's own words, given to the checker
  let engine = null;
  window.pocketSpellLanguages = () => spellCodes || {};
  window.pocketSpellLanguage = () => (spellReady ? spellReady.language : spellCodes ? wantedLanguage(spellCodes) : null);

  async function spellLanguages() {
    if (!spellCodes) {
      try { spellCodes = JSON.parse(await (await fetch('dict/languages.json')).text()); } catch { spellCodes = null; return {}; }
    }
    return spellCodes;
  }
  const lib = () => (typeof library !== 'undefined' && library) || {}; // app.js's library.json
  function wantedLanguage(codes) {
    const chosen = lib().spellLanguage;
    if (codes[chosen]) return chosen;
    const ui = String((window.neo.i18n && window.neo.i18n.locale) || 'en');
    if (codes[ui]) return ui;
    if (ui === 'pt' || ui === 'pt-BR') return 'pt-BR';
    const base = ui.split('-')[0];
    return codes[base] ? base : 'en-US';
  }

  function spellEngine() {
    if (engine) return engine;
    // an older web view without module workers: check on the page instead
    let direct = null;
    let queue = Promise.resolve();
    const onPage = (msg) => (queue = queue.then(async () => {
      if (!direct) direct = await import('/pocket-spell.js');
      return direct.handle(msg);
    }).catch((err) => ({ ok: false, error: String(err && err.message || err) })));
    let worker = null;
    try { worker = new Worker('/pocket-spell.js', { type: 'module' }); } catch { worker = null; }
    if (!worker) return (engine = onPage);
    const waiting = new Map();
    let seq = 0;
    let broken = false;
    worker.onmessage = (e) => {
      const w = waiting.get(e.data && e.data.id);
      if (w) { waiting.delete(e.data.id); w.done(e.data); }
    };
    worker.onerror = (e) => {
      if (e && e.preventDefault) e.preventDefault();
      broken = true;
      try { worker.terminate(); } catch { /* gone */ }
      for (const w of waiting.values()) onPage(w.msg).then(w.done);
      waiting.clear();
    };
    return (engine = (msg) => broken ? onPage(msg) : new Promise((resolve) => {
      const id = ++seq;
      waiting.set(id, { msg, done: resolve });
      worker.postMessage({ ...msg, id });
    }));
  }

  spellLanguages(); // the list is tiny; the ⋯ sheet wants it at hand

  // load the dictionary the writer wants (or the one asked for), once
  async function spellEnsure(code) {
    const codes = await spellLanguages();
    const language = code || wantedLanguage(codes);
    if (!codes[language]) return false;
    if (spellReady && spellReady.language === language) return spellReady.ok;
    const custom = (lib().customWords || []).filter((w) => typeof w === 'string' && w);
    const ready = {
      language,
      ok: spellEngine()({ type: 'load', language, custom }).then((r) => {
        if (!r.ok) window.neo.logError('spell: ' + language + ' did not load: ' + r.error);
        return !!r.ok;
      })
    };
    spellReady = ready;
    spellAdded.clear();
    for (const w of custom) spellAdded.add(w);
    return ready.ok;
  }

  // words learned on another device since the dictionary loaded
  function spellCatchUp() {
    for (const w of lib().customWords || []) {
      if (typeof w !== 'string' || !w || spellAdded.has(w)) continue;
      spellAdded.add(w);
      spellEngine()({ type: 'add', word: w });
    }
  }


  Object.assign(neo, {
    platform: 'web', paper: 'A4', i18n: config.i18n, pathForFile,
    libraryPath: async () => location.origin + '/covers',
    importFiles, importPick: async () => importFiles(await pick('.docx,.txt,.md,.fountain,.fdx', true)),
    pickCover: async () => (await pick('image/png,image/jpeg,image/webp'))[0] || null,
    async setCover(id, key) {
      const file = files.get(key); files.delete(key); if (!file) return null;
      if (file.size > 10 * 1024 * 1024) throw new Error('Cover too large');
      const ext = file.name.split('.').pop().toLowerCase().replace(/^jpeg$/, 'jpg');
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader(); reader.onload = () => resolve(reader.result.split(',')[1]); reader.onerror = reject; reader.readAsDataURL(file);
      });
      return rpc('setCover', id, { ext, base64: data });
    },
    deleteBook: async (id, name) => confirm((config.i18n.locale === 'el' ? 'Μεταφορά στον κάδο του διακομιστή: ' : 'Move to the server trash: ') + name + '?') ? rpc('deleteBook', id) : false,
    async exportSave({ format, defaultName, content, zipEntries, base64 }) {
      if (!['txt','md','html','docx','epub','fountain','fdx'].includes(format)) return unavailable();
      const filename = String(defaultName || 'book').replace(/[\\/:*?"<>|]/g, '_') + '.' + format;
      let blob;
      if (zipEntries) {
        const zip = new JSZip();
        for (const entry of zipEntries) zip.file(entry.path, entry.content, { base64: !!entry.base64, compression: entry.store ? 'STORE' : 'DEFLATE' });
        blob = await zip.generateAsync({ type: 'blob', mimeType: format === 'epub' ? 'application/epub+zip' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
      } else if (base64) blob = new Blob([Uint8Array.from(atob(base64), c => c.charCodeAt(0))]);
      else blob = new Blob([String(content || '')], { type: 'text/plain;charset=utf-8' });
      return download(blob, filename);
    },
    uiLanguages: async () => ({ list: config.languages, current: config.i18n.locale }),
    setUiLanguage(code) { if (config.languages.some(x => x.code === code)) { document.cookie = 'neo_locale=' + code + '; Path=/; SameSite=Strict; Secure; Max-Age=31536000'; menu({ type: 'uiLanguage', value: code }); } },
    reloadForLanguage: () => location.reload(),
    appVersion: async () => config.version + ' Web alpha',
    isPackaged: () => false,
    onMenu(fn) { menu = fn; },
    sendMenu(message) { return menu(message); },
    refreshBook: async () => true,
    fullscreenToggle: async () => { if (document.fullscreenElement) await document.exitFullscreen(); else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen(); },
    fullscreenEscape: async () => { if (document.fullscreenElement) await document.exitFullscreen(); },
    hasSecret: async () => false, setSecret: unavailable, paintCover: unavailable,
    emailDraft: unavailable, printPaperback: unavailable, printManuscript: unavailable,
    checkForUpdate: unavailable, installUpdate: unavailable,
    openRelease: () => window.open('https://github.com/Camthalion77/neo/tree/web', '_blank', 'noopener'),
    pocketLibrary: async () => null, usePocketLibrary: unavailable, lookUpText: async () => false,
    pressHold: () => false, scriptContext: () => true,
spellCheckWords: async (words) => {
      const out = {};
      for (const w of words) out[w] = true; // no checker: nothing is wrong
      if (!(await spellEnsure())) return out;
      spellCatchUp();
      const r = await spellEngine()({ type: 'check', words });
      return r.ok ? r.result : out;
    },
    spellSuggest: async (word) => {
      if (!(await spellEnsure())) return [];
      const r = await spellEngine()({ type: 'suggest', word });
      return r.ok ? r.result : [];
    },
    spellLearn: async (word) => {
      if (typeof word === 'string' && word) {
        spellAdded.add(word);
        if (spellReady) await spellEngine()({ type: 'add', word });
      }
      return true;
    },
    setSpellLanguage: async (code) => spellEnsure(code),
  });
  for (const name of ['poetryState','flushState','scriptState','typewriterState','nbspMarksState','pagesState','pageWidthState','vimState','uiZoomState','writingStyleState','featuresState','setPressHold','viewState']) neo[name] = () => {};
  document.addEventListener('fullscreenchange', () => menu({ type: 'fullScreen', value: !!document.fullscreenElement }));
  window.neo = neo;
  window.addEventListener('unhandledrejection', event => { if (!blocked) connectionError(event.reason?.message || 'NEO Web error'); });
})();
