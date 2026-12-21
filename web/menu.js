// The desktop menu is native Electron chrome. In the browser, send the same
// menu messages from a compact bar, leaving the original editor untouched.
(() => {
  const bar = document.createElement('nav');
  bar.id = 'neo-web-menu';
  bar.setAttribute('aria-label', 'NEO');
  const tr = text => window.NeoI18n.t(text);
  const groups = [
    ['File', [
      ['Import Manuscripts…', 'import'], ['Import Chapters…', 'importChapters'],
      ['Take Snapshot', 'snapshot'], ['Goals…', 'stats'], ['Reshelve a Book…', 'reshelve'],
      ['Options…', 'options'],
      ['Plain Text (.txt)', 'export', 'txt'], ['Markdown (.md)', 'export', 'md'],
      ['Web Page (.html)', 'export', 'html'], ['Word (.docx)', 'export', 'docx'],
      ['EPUB (.epub)', 'export', 'epub']
    ]],
    ['Edit', [['Find & Replace','find'], ['Spellcheck Pass','spellcheck']]],
    ['Format', [
      ['Georgia','bodyFont','Georgia'], ['Jost','bodyFont','Jost'],
      ['iA Writer Quattro','bodyFont','iA Writer Quattro'],
      ['Larger Text','fontSize',1], ['Smaller Text','fontSize',-1],
      ['Reset Text Size','fontSize',0], ['Left','align','left'], ['Center','align','center'],
      ['Right','align','right'], ['Justify','align','justify'], ['Typewriter Scrolling','typewriter'],
      ['Show Pages','pagedView'], ['Two Pages Side by Side','twoPageView'],
      ['Literary','dropCap','literary'], ['Fantasy','dropCap','fantasy'], ['Sci-Fi','dropCap','scifi'], ['Off','dropCap','none']
    ]],
    ['View', [
      ['Night','pageTheme','night'], ['Paper','pageTheme','paper'], ['Light','pageTheme','light'],
      ['Brighter Interface','uiBright'], ['Focus','focusCycle'], ['Options…','options']
    ]],
    ['Help', [['Keyboard Shortcuts','help'], ['About NEO','about'], ["What's New",'whatsNew']]]
  ];
  const icon = document.createElement('img'); icon.src = '/build/icon.png'; icon.alt = ''; bar.append(icon);
  for (const [label, items] of groups) {
    const dropdown = document.createElement('details'), summary = document.createElement('summary');
    summary.textContent = tr(label); dropdown.append(summary);
    const choices = document.createElement('div'); choices.className = 'neo-web-menu-items';
    for (const [label, type, value] of items) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = tr(label);
      b.addEventListener('click', () => { dropdown.open = false; window.neo.sendMenu(type === 'export' ? { type, format: value } : { type, value }); });
      choices.append(b);
    }
    dropdown.append(choices); dropdown.addEventListener('toggle', () => { if (dropdown.open) for (const other of bar.querySelectorAll('details')) if (other !== dropdown) other.open = false; });
    bar.append(dropdown);
  }
  const full = document.createElement('button'); full.className = 'neo-web-full'; full.textContent = '⛶'; full.title = tr('Full Screen'); full.onclick = () => window.neo.fullscreenToggle(); bar.append(full);
  document.body.append(bar);
  document.addEventListener('pointerdown', e => { if (!bar.contains(e.target)) bar.querySelectorAll('details').forEach(x => x.open = false); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') bar.querySelectorAll('details').forEach(x => x.open = false);
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'f') { e.preventDefault(); window.neo.sendMenu({ type:'find' }); }
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key === ',') { e.preventDefault(); window.neo.sendMenu({ type:'options' }); }
  });
  // Touch has no screen-edge hover. The two buttons expose the original panes.
  for (const [id, label, pane] of [['neo-web-chapters','Chapters','nav-pane'],['neo-web-notes','Notes','side-pane']]) {
    const b = document.createElement('button'); b.id = id; b.className = 'neo-web-pane-button'; b.textContent = tr(label);
    b.onclick = () => document.getElementById(pane).classList.toggle('open'); bar.append(b);
  }
})();
