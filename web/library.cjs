'use strict';

// Server counterpart to preload.js. The library stays in NEO's plain-file
// format; every operation is scoped to the configured library directory.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function createLibrary(directory) {
  fs.mkdirSync(directory, { recursive: true });
  const root = fs.realpathSync(directory);
  const segment = value => {
    if (typeof value !== 'string' || !value || value.length > 200 ||
        value === '.' || value === '..' || /[\\/\x00-\x1f]/.test(value)) throw new Error('Invalid library name');
    return value;
  };
  function safe(...parts) {
    let target = root;
    for (const part of parts) {
      target = path.join(target, segment(part));
      try {
        const stat = fs.lstatSync(target);
        if (stat.isSymbolicLink() || (!stat.isFile() && !stat.isDirectory())) throw new Error('Unsupported library entry');
      } catch (e) { if (e.code !== 'ENOENT') throw e; }
    }
    return target;
  }
  const bookId = id => {
    if (!segment(id).startsWith('book-')) throw new Error('Invalid book ID');
    return id;
  };
  const book = (id, ...parts) => safe(bookId(id), ...parts);
  const chapter = (id, ch) => book(id, 'chapters', segment(ch) + '.html');
  const aux = (id, name) => book(id, segment(name) + '.html');
  const json = (id, name) => book(id, segment(name) + '.json');
  function snapshot(id, name, file) {
    if (!/^[a-zA-Z0-9-]+$/.test(segment(name))) throw new Error('Invalid snapshot name');
    if (file !== undefined && !/^[\w-][\w.-]*\.(html|json)$/.test(segment(file))) throw new Error('Invalid snapshot file');
    return file === undefined ? book(id, 'snapshots', name) : book(id, 'snapshots', name, file);
  }
  function entries(dir) {
    try { return fs.readdirSync(dir, { withFileTypes: true }); }
    catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  }
  const exists = file => fs.existsSync(file);
  function text(file) {
    try { return fs.readFileSync(file, 'utf8'); }
    catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  }
  function sibling(file, suffix) {
    return safe(...path.relative(root, file).split(path.sep).slice(0, -1), path.basename(file) + suffix);
  }
  function durable(file, data) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = sibling(file, '.tmp-' + crypto.randomBytes(6).toString('hex'));
    const fd = fs.openSync(tmp, 'wx', 0o600);
    try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); }
    finally { fs.closeSync(fd); }
    try {
      fs.renameSync(tmp, file);
      const d = fs.openSync(path.dirname(file), 'r');
      try { fs.fsyncSync(d); } finally { fs.closeSync(d); }
    } finally { if (exists(tmp)) fs.unlinkSync(tmp); }
  }
  function readJSON(file, fallback) {
    for (const candidate of [file, sibling(file, '.tmp'), sibling(file, '.bak')]) {
      const raw = text(candidate);
      if (raw === null) continue;
      try { return JSON.parse(raw); } catch { /* try the previous complete version */ }
    }
    return fallback;
  }
  function writeJSON(file, data) {
    const raw = text(file);
    if (raw !== null) {
      let valid = false;
      try { JSON.parse(raw); valid = true; } catch { /* preserve earlier backup */ }
      if (valid) durable(sibling(file, '.bak'), raw);
    }
    durable(file, JSON.stringify(data, null, 2));
  }
  function trash(file, label) {
    if (!exists(file)) return true;
    const dest = safe('Trash', Date.now() + '-' + crypto.randomBytes(6).toString('hex') + '-' + segment(label));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.renameSync(file, dest);
    return true;
  }
  function copyTree(from, to) {
    fs.mkdirSync(to, { recursive: true });
    for (const ent of entries(from)) {
      if (ent.isSymbolicLink()) throw new Error('Cannot copy a symbolic link');
      if (/\.(tmp|bak)$|\.tmp-/.test(ent.name)) continue;
      const a = path.join(from, ent.name), b = path.join(to, ent.name);
      if (ent.isDirectory()) copyTree(a, b);
      else if (ent.isFile()) durable(b, fs.readFileSync(a));
    }
  }
  const libraryFile = () => safe('library.json');
  function readMeta(id) {
    const result = readJSON(json(id, 'book'), null);
    if (result) return { ...result, id };
    if (!exists(book(id, 'chapters'))) return null;
    // Recover a book whose metadata was lost, rather than hide its chapters.
    const chapterOrder = entries(book(id, 'chapters')).filter(x => x.isFile() && x.name.endsWith('.html')).map(x => x.name.slice(0, -5)).sort();
    return { id, title: 'Untitled', author: '', chapterOrder, tabNames: { notes: 'Notes', outline: 'Outline' } };
  }
  function listBooks() {
    return entries(root).filter(x => x.isDirectory() && x.name.startsWith('book-')).map(x => readMeta(x.name)).filter(Boolean);
  }
  function catalog() {
    const lib = readJSON(libraryFile(), { shelves: [] });
    const shelves = new Map((lib.shelves || []).flatMap(s => (s.bookIds || []).map(id => [id, s.name])));
    const lines = listBooks().map(b => (b.title || 'Untitled') + '  —  ' + b.id + '  —  ' + (shelves.get(b.id) || '(unshelved)'));
    const file = safe('_catalog.txt');
    const body = 'NEO LIBRARY CATALOG\n\n' + lines.sort().join('\n') + '\n';
    if (text(file) !== body) durable(file, body);
  }
  function newId(title) {
    const slug = String(title || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
    return 'book-' + (slug ? slug + '-' : '') + Date.now().toString(36) + '-' + crypto.randomBytes(5).toString('hex');
  }
  function diverged(cur, expected, next) {
    return cur !== null && cur !== expected && cur !== next && !!cur.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').trim();
  }
  const methods = {
    readLibrary() {
      const saved = readJSON(libraryFile(), null);
      if (saved) return saved;
      const ids = listBooks().map(b => b.id);
      const value = { authorName: '', penNames: [], firstRunDone: ids.length > 0, pageTheme: 'night', shelves: [{ id: 'shelf-1', name: 'Works in Progress', bookIds: ids }] };
      writeJSON(libraryFile(), value);
      return value;
    },
    writeLibrary(data) { if (!data || !Array.isArray(data.shelves)) throw new Error('Invalid library'); writeJSON(libraryFile(), data); catalog(); return true; },
    libraryPath() { return 'NEO Library'; },
    listBooks() { return listBooks().map(b => ({ id: b.id, title: b.title, author: b.author, modified: b.modified, kind: b.kind })); },
    createBook(meta) {
      const id = newId(meta.title);
      const now = new Date().toISOString();
      const b = { id, title: meta.title || 'Untitled', subtitle: '', series: '', author: meta.author || 'Anonymous', wordGoal: 0, created: now, modified: now, chapterOrder: [], tabNames: { notes: 'Notes', outline: 'Outline' } };
      fs.mkdirSync(book(id, 'chapters'), { recursive: true });
      writeJSON(json(id, 'book'), b);
      for (const name of ['notes', 'outline']) durable(aux(id, name), '');
      for (const name of ['darlings', 'stickies']) writeJSON(json(id, name), []);
      return b;
    },
    duplicateBook(id, title) {
      const old = readMeta(id);
      if (!old) throw new Error('Book not found');
      const next = newId(title || old.title);
      copyTree(book(id), book(next));
      const now = new Date().toISOString();
      const b = { ...old, id: next, title: title || old.title, created: now, modified: now };
      delete b.uuid;
      writeJSON(json(next, 'book'), b);
      catalog(); return b;
    },
    readBookMeta: readMeta,
    writeBookMeta(id, meta, known) {
      const disk = readMeta(id);
      const unseen = Array.isArray(known) && disk && (disk.chapterOrder || []).filter(ch => !known.includes(ch));
      if (unseen && unseen.length) return { unseen };
      const modified = new Date().toISOString();
      writeJSON(json(id, 'book'), { ...meta, id, modified });
      catalog(); return modified;
    },
    deleteBook(id) { return trash(book(id), id); },
    chapterStamps(id) {
      return Object.fromEntries(entries(book(id, 'chapters')).filter(e => e.isFile() && e.name.endsWith('.html')).map(e => {
        const st = fs.statSync(book(id, 'chapters', e.name)); return [e.name.slice(0, -5), st.mtimeMs + ':' + st.size];
      }));
    },
    readChapter(id, ch) { return text(chapter(id, ch)) ?? text(sibling(chapter(id, ch), '.tmp')) ?? ''; },
    writeChapter(id, ch, html, expected) {
      if (typeof html !== 'string') throw new Error('Invalid chapter text');
      const file = chapter(id, ch), cur = text(file);
      if (typeof expected === 'string' && diverged(cur, expected, html)) return { conflict: cur };
      if (cur !== html) {
        if (cur !== null) durable(sibling(file, '.bak'), cur);
        durable(file, html);
      }
      return true;
    },
    deleteChapter(id, ch) { return trash(chapter(id, ch), id + '-' + ch + '.html'); },
    readAux(id, name) { return text(aux(id, name)) ?? ''; },
    writeAux(id, name, html, expected) {
      if (typeof html !== 'string') throw new Error('Invalid note');
      const file = aux(id, name), cur = text(file);
      let kept = null;
      if (typeof expected === 'string' && diverged(cur, expected, html)) {
        const bak = sibling(file, '.bak-' + crypto.randomBytes(6).toString('hex'));
        durable(bak, cur); kept = path.basename(bak);
      }
      if (cur !== html) durable(file, html);
      return kept ? { kept } : true;
    },
    readJSON(id, name, fallback) { return readJSON(json(id, name), fallback); },
    writeJSON(id, name, data) { if (name === 'book') throw new Error('Use writeBookMeta'); writeJSON(json(id, name), data); return true; },
    snapshotList(id) {
      return entries(book(id, 'snapshots')).filter(e => e.isDirectory() && /^[a-zA-Z0-9-]+$/.test(e.name)).map(e => ({ name: e.name, files: entries(snapshot(id, e.name)).filter(f => f.isFile() && /\.(html|json)$/.test(f.name)).map(f => f.name) }));
    },
    snapshotRead(id, name, file) { return fs.readFileSync(snapshot(id, name, file), 'utf8'); },
    snapshotWrite(id, name, file, value) { const dest = snapshot(id, name, file); if (exists(dest)) return false; durable(dest, String(value)); return true; },
    snapshotTrash(id, name) { return trash(snapshot(id, name), id + '-snapshot-' + name); },
    snapshotRemove(id, name) { return trash(snapshot(id, name), id + '-snapshot-' + name); },
    readCover(id, name) {
      if (typeof name !== 'string' || !/^(?:cover|art)-\d+\.(png|jpg|webp)$/.test(name)) return null;
      const fp = book(id, name); if (!exists(fp)) return null;
      const ext = name.split('.').pop();
      return { base64: fs.readFileSync(fp).toString('base64'), ext, mime: 'image/' + (ext === 'jpg' ? 'jpeg' : ext) };
    },
    setCover(id, image) {
      const ext = image && image.ext;
      if (!['png', 'jpg', 'webp'].includes(ext) || typeof image.base64 !== 'string') throw new Error('Invalid image');
      const buf = Buffer.from(image.base64, 'base64');
      if (!buf.length || buf.length > 10 * 1024 * 1024) throw new Error('Image too large');
      const good = ext === 'png' ? buf.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) : ext === 'jpg' ? buf[0] === 255 && buf[1] === 216 : buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
      if (!good) throw new Error('Invalid image data');
      const filename = 'cover-' + Date.now() + '.' + ext;
      durable(book(id, filename), buf);
      return filename;
    },
    removeCover(id) { for (const e of entries(book(id))) if (e.isFile() && /^cover-\d+\./.test(e.name)) trash(book(id, e.name), id + '-' + e.name); return true; },
    logError(message) { console.error('NEO Web:', String(message).slice(0, 1000)); return true; },
  };
  return Object.freeze(methods);
}
module.exports = { createLibrary };
