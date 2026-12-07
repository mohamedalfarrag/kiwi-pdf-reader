// Study edition: highlights and notes, saved inside the PDF.
//
// Each open document keeps its annotations in `state.annots`:
//   list         highlights and notes shown and edited by KIWI
//   importedIds  PDF.js ids of annotations read from the file (replaced on save)
//   managed      names (NM) of annotations KIWI has written to the file
//   dirty        true when there are changes not saved yet
// Annotations read from the file are hidden from the page canvas and drawn
// by KIWI instead, so they can be edited and deleted.

import { t } from './i18n.js';

export const COLORS = {
  yellow: [255, 226, 77],
  green: [159, 198, 81],
  pink: [255, 140, 180],
  blue: [120, 190, 255],
};
const COLOR_KEYS = Object.keys(COLORS);
const NOTE_SIZE = 20; // PDF points

let ctx = null; // { state, el, $, goToPage, showToast, openDialog, onChange }
let lastColor = 'yellow';
let noteMode = false;
let popover = null; // { annot, view }
let activeId = null; // the highlight or note being edited, drawn larger
let selecting = false; // notes list: choosing several items to delete
const chosen = new Set(); // ids chosen in the notes list

export function newAnnotState() {
  return { list: [], importedIds: [], managed: new Set(), dirty: false, scanned: false };
}

function makeId() {
  return `kiwi-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function colorKey(rgb) {
  let best = 'yellow';
  let bestDist = Infinity;
  for (const k of COLOR_KEYS) {
    const c = COLORS[k];
    const d = (c[0] - rgb[0]) ** 2 + (c[1] - rgb[1]) ** 2 + (c[2] - rgb[2]) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = k;
    }
  }
  return best;
}

function css(rgb, alpha = 1) {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

// ------------------------------------------------------------ Reading the file

// Annotations of one page, fetched once and shared with the link layer.
export function pageAnnotations(view) {
  if (!view.annotations) view.annotations = view.page.getAnnotations({ intent: 'display' }).catch(() => []);
  return view.annotations;
}

// Before a page is drawn for the first time, take over its highlights and
// notes so KIWI can show and edit them.
export async function preparePage(view, doc, annots) {
  if (view.studyReady) return;
  const list = await pageAnnotations(view);
  if (view.studyReady) return;
  view.studyReady = true;
  const pageNumber = Number(view.el.dataset.page);
  for (const a of list) {
    const isHighlight = a.subtype === 'Highlight' && a.quadPoints && a.quadPoints.length >= 8;
    const isNote = a.subtype === 'Text' && !a.inReplyTo;
    if (!isHighlight && !isNote) continue;
    doc.annotationStorage.setValue(a.id, { noView: true });
    annots.importedIds.push(a.id);
    const color = a.color && a.color.length === 3 ? [...a.color] : COLORS.yellow;
    const item = {
      id: makeId(),
      page: pageNumber,
      type: isHighlight ? 'highlight' : 'note',
      color,
      contents: a.contentsObj?.str || '',
      text: '',
    };
    if (isHighlight) {
      const q = [...a.quadPoints];
      item.quads = [];
      for (let i = 0; i + 7 < q.length; i += 8) item.quads.push(q.slice(i, i + 8));
    } else {
      const [x1, , , y2] = a.rect;
      item.rect = [x1, y2 - NOTE_SIZE, x1 + NOTE_SIZE, y2];
    }
    annots.list.push(item);
  }
}

// The notes list needs every page, including ones not shown yet.
async function scanAll() {
  const { state } = ctx;
  const annots = state.annots;
  if (annots.scanned) return;
  const doc = state.doc;
  for (const view of state.views) await preparePage(view, doc, annots);
  annots.scanned = true;
}

// ------------------------------------------------------------ Drawing

function quadBox(view, q) {
  const vp = view.page.getViewport({ scale: 1 });
  const pts = [];
  for (let i = 0; i < 8; i += 2) pts.push(vp.convertToViewportPoint(q[i], q[i + 1]));
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return {
    left: (Math.min(...xs) / vp.width) * 100,
    top: (Math.min(...ys) / vp.height) * 100,
    width: ((Math.max(...xs) - Math.min(...xs)) / vp.width) * 100,
    height: ((Math.max(...ys) - Math.min(...ys)) / vp.height) * 100,
  };
}

function notePoint(view, rect) {
  const vp = view.page.getViewport({ scale: 1 });
  const [x, y] = vp.convertToViewportPoint(rect[0], rect[3]);
  return { left: (x / vp.width) * 100, top: (y / vp.height) * 100 };
}

// Highlights and notes of one page, top to bottom, numbered from 1. The
// same numbers appear on the page and in the notes list.
function pageItems(pageNumber) {
  return ctx.state.annots.list.filter((a) => a.page === pageNumber).sort((a, b) => topOf(b) - topOf(a));
}

// Draw the highlights (under the text) and note icons (above it) of a page.
export function renderPageAnnots(view) {
  const { state } = ctx;
  if (!view.canvas) return;
  const items = pageItems(Number(view.el.dataset.page));
  view.hlLayer?.remove();
  view.noteLayer?.remove();
  view.hlLayer = null;
  view.noteLayer = null;
  if (!items.length) return;

  const hl = document.createElement('div');
  hl.className = 'hlLayer';
  const notes = document.createElement('div');
  notes.className = 'noteLayer';
  items.forEach((a, index) => {
    const number = index + 1;
    const active = a.id === activeId;
    if (a.type === 'highlight') {
      for (const q of a.quads) {
        const b = quadBox(view, q);
        const d = document.createElement('div');
        d.className = active ? 'hl is-active' : 'hl';
        d.dataset.id = a.id;
        Object.assign(d.style, { left: `${b.left}%`, top: `${b.top}%`, width: `${b.width}%`, height: `${b.height}%`, background: css(a.color) });
        hl.append(d);
      }
      if (a.contents) {
        // A small mark at the end of the highlight shows it has a note.
        const last = quadBox(view, a.quads[a.quads.length - 1]);
        const m = noteButton(a, view, number);
        m.classList.add('note-mark');
        Object.assign(m.style, { left: `${last.left + last.width}%`, top: `${last.top}%` });
        notes.append(m);
      }
    } else {
      const p = notePoint(view, a.rect);
      const n = noteButton(a, view, number);
      Object.assign(n.style, { left: `${p.left}%`, top: `${p.top}%` });
      notes.append(n);
    }
  });
  view.canvas.after(hl);
  view.el.append(notes);
  view.hlLayer = hl;
  view.noteLayer = notes;
}

function noteButton(a, view, number) {
  const n = document.createElement('button');
  n.className = a.id === activeId ? 'note-icon is-active' : 'note-icon';
  n.dataset.id = a.id;
  n.textContent = String(number);
  n.style.setProperty('--note-color', css(a.color));
  const label = t('noteNumber', { n: number });
  n.title = a.contents ? `${label}: ${a.contents}` : label;
  n.setAttribute('aria-label', n.title);
  n.addEventListener('click', (e) => {
    e.stopPropagation();
    openPopover(a, view, n.getBoundingClientRect());
  });
  return n;
}

function refreshPage(pageNumber) {
  const view = ctx.state.views[pageNumber - 1];
  if (view) renderPageAnnots(view);
}

function changed(pageNumber) {
  ctx.state.annots.dirty = true;
  if (pageNumber) refreshPage(pageNumber);
  ctx.onChange();
}

// ------------------------------------------------------------ Highlighting

// Client rectangles of the selected text inside one text layer, joined
// into one rectangle per line.
function selectedLineRects(range, layer) {
  const rects = [];
  const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!range.intersectsNode(node) || !node.textContent.trim()) continue;
    const r = document.createRange();
    r.selectNodeContents(node);
    if (node === range.startContainer) r.setStart(node, range.startOffset);
    if (node === range.endContainer) r.setEnd(node, range.endOffset);
    for (const rect of r.getClientRects()) if (rect.width > 0.5 && rect.height > 0.5) rects.push(rect);
  }
  rects.sort((a, b) => a.top - b.top || a.left - b.left);
  const lines = [];
  for (const r of rects) {
    const line = lines.find((l) => Math.abs(l.top - r.top) < Math.min(l.bottom - l.top, r.height) * 0.5
      && r.left <= l.right + r.height && r.right >= l.left - r.height);
    if (line) {
      line.left = Math.min(line.left, r.left);
      line.right = Math.max(line.right, r.right);
      line.top = Math.min(line.top, r.top);
      line.bottom = Math.max(line.bottom, r.bottom);
    } else {
      lines.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
    }
  }
  return lines;
}

// The selected text of one text layer, with a space wherever the text moves
// to another line (the layer has no line breaks of its own).
function selectedText(range, layer) {
  let out = '';
  let prevTop = null;
  const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!range.intersectsNode(node)) continue;
    let s = node.textContent;
    if (node === range.endContainer) s = s.slice(0, range.endOffset);
    if (node === range.startContainer) s = s.slice(range.startOffset);
    const top = node.parentElement.getBoundingClientRect().top;
    if (prevTop !== null && Math.abs(top - prevTop) > 2) out += ' ';
    out += s;
    prevTop = top;
  }
  return out;
}

export function highlightSelection(colorName = lastColor, withNote = false) {
  const { state, pdfjsLib } = ctx;
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) {
    ctx.showToast(t('selectTextFirst'), 3000);
    return;
  }
  lastColor = colorName;
  const range = sel.getRangeAt(0);
  let created = null;
  for (const view of state.views) {
    if (!view.textDiv || !range.intersectsNode(view.textDiv)) continue;
    const lines = selectedLineRects(range, view.textDiv);
    if (!lines.length) continue;
    const box = view.el.getBoundingClientRect();
    const vp = view.page.getViewport({ scale: box.width / view.width });
    const quads = lines.map((l) => {
      const x1 = l.left - box.left;
      const x2 = l.right - box.left;
      const y1 = l.top - box.top;
      const y2 = l.bottom - box.top;
      return [
        ...vp.convertToPdfPoint(x1, y1), ...vp.convertToPdfPoint(x2, y1),
        ...vp.convertToPdfPoint(x1, y2), ...vp.convertToPdfPoint(x2, y2),
      ];
    });
    const text = pdfjsLib.normalizeUnicode(selectedText(range, view.textDiv)).replace(/\s+/g, ' ').trim();
    const item = { id: makeId(), page: Number(view.el.dataset.page), type: 'highlight', color: [...COLORS[colorName]], quads, text, contents: '' };
    state.annots.list.push(item);
    created = created || { item, view };
    changed(item.page);
  }
  sel.removeAllRanges();
  hideSelectionBar();
  if (created && withNote) {
    const first = created.view.el.querySelector(`.hl[data-id="${created.item.id}"]`);
    openPopover(created.item, created.view, first ? first.getBoundingClientRect() : created.view.el.getBoundingClientRect(), true);
  }
}

// ------------------------------------------------------------ Notes

export function setNoteMode(on) {
  noteMode = on && ctx.state.views.length > 0;
  document.body.classList.toggle('note-mode', noteMode);
  ctx.$('btn-note').setAttribute('aria-pressed', String(noteMode));
  if (noteMode) ctx.showToast(t('noteModeHint'), 4000);
}

// The note button and the N key: with text selected, highlight it and
// write a note on it; otherwise wait for a click on the page.
export function noteAction() {
  if (noteMode) return setNoteMode(false);
  if (hasPageSelection()) return highlightSelection(lastColor, true);
  setNoteMode(true);
}

export function hasPageSelection() {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount || !sel.toString().trim()) return false;
  const node = sel.getRangeAt(0).commonAncestorContainer;
  return Boolean((node.nodeType === 1 ? node : node.parentElement)?.closest('.pages'));
}

export function isNoteMode() {
  return noteMode;
}

// Right-click > Add a note here.
export function addNoteAtPoint(clientX, clientY) {
  const pageEl = document.elementFromPoint(clientX, clientY)?.closest('.pages .page');
  const view = pageEl && ctx.state.views[Number(pageEl.dataset.page) - 1];
  if (view) addNoteAt(view, clientX, clientY);
}

function addNoteAt(view, clientX, clientY) {
  const box = view.el.getBoundingClientRect();
  const vp = view.page.getViewport({ scale: box.width / view.width });
  const [x, y] = vp.convertToPdfPoint(clientX - box.left, clientY - box.top);
  const item = {
    id: makeId(), page: Number(view.el.dataset.page), type: 'note', color: [...COLORS.yellow],
    rect: [x, y - NOTE_SIZE, x + NOTE_SIZE, y], text: '', contents: '',
  };
  ctx.state.annots.list.push(item);
  changed(item.page);
  setNoteMode(false);
  ctx.$('toast').hidden = true;
  const icon = view.el.querySelector(`.note-icon[data-id="${item.id}"]`);
  openPopover(item, view, icon ? icon.getBoundingClientRect() : box, true);
}

// A click on the page: place a note, or open the highlight under the pointer.
function onPageClick(e) {
  if (e.button !== 0) return;
  const pageEl = e.target.closest?.('.page');
  if (!pageEl || e.target.closest('.linkLayer a, .note-icon')) return;
  const view = ctx.state.views[Number(pageEl.dataset.page) - 1];
  if (!view) return;
  if (noteMode) {
    e.preventDefault();
    addNoteAt(view, e.clientX, e.clientY);
    return;
  }
  const sel = window.getSelection();
  if (sel && !sel.isCollapsed) return;
  for (const d of view.el.querySelectorAll('.hl')) {
    const r = d.getBoundingClientRect();
    if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
      const item = ctx.state.annots.list.find((a) => a.id === d.dataset.id);
      if (item) openPopover(item, view, r);
      return;
    }
  }
}

// ------------------------------------------------------------ Pop-up editor

function openPopover(item, view, anchor, focusText = false) {
  hideSelectionBar();
  const pop = ctx.$('annot-pop');
  const previous = popover?.item;
  popover = { item, view };
  setActive(item, previous);
  ctx.$('annot-quote').textContent = item.text || '';
  ctx.$('annot-quote').hidden = !item.text;
  const text = ctx.$('annot-text');
  text.value = item.contents || '';
  pop.querySelectorAll('[data-color]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.color === colorKey(item.color))));
  pop.hidden = false;
  placeNear(pop, anchor);
  if (focusText) text.focus();
  else ctx.$('annot-done').focus();
}

export function closePopover() {
  const pop = ctx.$('annot-pop');
  if (pop.hidden) return;
  pop.hidden = true;
  const p = popover;
  popover = null;
  setActive(null, p?.item);
  // An empty new note is removed when the editor closes.
  if (p && p.item.type === 'note' && !p.item.contents.trim()) deleteItem(p.item);
}

// Draw one highlight or note as the selected one (and the previous one as normal).
function setActive(item, previous) {
  activeId = item ? item.id : null;
  if (previous && previous !== item) refreshPage(previous.page);
  if (item) refreshPage(item.page);
  document.querySelectorAll('.notes-list button').forEach((b) => b.classList.toggle('is-active', b.dataset.id === activeId));
}

// From the notes list: scroll to the exact place on the page, then open it.
async function focusItem(item) {
  const { state, el } = ctx;
  const view = state.views[item.page - 1];
  if (!view) return;
  ctx.goToPage(item.page);
  const vp = view.page.getViewport({ scale: 1 });
  const [, y] = item.type === 'note' ? vp.convertToViewportPoint(item.rect[0], item.rect[3]) : vp.convertToViewportPoint(item.quads[0][0], item.quads[0][1]);
  const pageRect = view.el.getBoundingClientRect();
  const boxRect = el.container.getBoundingClientRect();
  el.container.scrollTop += pageRect.top - boxRect.top + (y / vp.height) * pageRect.height - el.container.clientHeight / 3;
  // Wait for the page to be drawn, then open the editor on it.
  const selector = item.type === 'note' ? `.note-icon[data-id="${item.id}"]` : `.hl[data-id="${item.id}"]`;
  for (let i = 0; i < 40; i++) {
    const target = view.el.querySelector(selector);
    if (target) {
      openPopover(item, view, target.getBoundingClientRect());
      return;
    }
    await new Promise((r) => setTimeout(r, 50));
  }
}

function deleteItem(item) {
  deleteItems([item]);
}

// Remove highlights and notes, redraw their pages, and say how many went.
function deleteItems(items) {
  if (!items.length) return;
  if (popover && items.includes(popover.item)) {
    ctx.$('annot-pop').hidden = true;
    popover = null;
    activeId = null;
  }
  const list = ctx.state.annots.list;
  const pages = new Set();
  for (const item of items) {
    const i = list.indexOf(item);
    if (i >= 0) list.splice(i, 1);
    pages.add(item.page);
  }
  ctx.state.annots.dirty = true;
  pages.forEach(refreshPage);
  ctx.onChange();
  if (items.length > 1) ctx.showToast(t('deletedCount', { count: items.length }), 3000);
}

function placeNear(box, anchor) {
  const margin = 8;
  const w = box.offsetWidth;
  const h = box.offsetHeight;
  let left = anchor.left + anchor.width / 2 - w / 2;
  let top = anchor.bottom + margin;
  if (top + h > window.innerHeight - margin) top = anchor.top - h - margin;
  left = Math.max(margin, Math.min(left, window.innerWidth - w - margin));
  top = Math.max(margin, top);
  box.style.left = `${left}px`;
  box.style.top = `${top}px`;
}

// ------------------------------------------------------------ Selection bar

function showSelectionBar() {
  const sel = window.getSelection();
  const bar = ctx.$('sel-bar');
  if (!sel || sel.isCollapsed || !sel.rangeCount || noteMode) return hideSelectionBar();
  const range = sel.getRangeAt(0);
  const node = range.commonAncestorContainer;
  const inPages = (node.nodeType === 1 ? node : node.parentElement)?.closest('.pages');
  if (!inPages || !sel.toString().trim()) return hideSelectionBar();
  const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
  if (!rects.length) return hideSelectionBar();
  const first = rects[0];
  bar.hidden = false;
  const w = bar.offsetWidth;
  const h = bar.offsetHeight;
  const left = Math.max(8, Math.min(first.left, window.innerWidth - w - 8));
  let top = first.top - h - 8;
  if (top < 70) top = rects[rects.length - 1].bottom + 8;
  bar.style.left = `${left}px`;
  bar.style.top = `${top}px`;
}

export function hideSelectionBar() {
  ctx.$('sel-bar').hidden = true;
}

// ------------------------------------------------------------ Notes list (sidebar)

export async function renderNotesList(panel, emptyNote) {
  const { state } = ctx;
  const doc = state.doc;
  await scanAll();
  if (state.doc !== doc || state.prefs.sidebarTab !== 'notes') return;
  const pages = [...new Set(state.annots.list.map((a) => a.page))].sort((a, b) => a - b);
  const items = pages.flatMap((p) => pageItems(p).map((a, i) => ({ a, number: i + 1 })));
  panel.replaceChildren();
  for (const id of [...chosen]) if (!state.annots.list.some((a) => a.id === id)) chosen.delete(id);
  if (!items.length) {
    selecting = false;
    panel.append(emptyNote(t('noNotes')));
    return;
  }
  const rerender = () => renderNotesList(panel, emptyNote);

  // Tools: choose several, choose all, delete the chosen ones.
  const tools = document.createElement('div');
  tools.className = 'notes-tools';
  const toolButton = (label, onClick, cls = '') => {
    const b = document.createElement('button');
    b.className = `notes-tool ${cls}`;
    b.textContent = label;
    b.addEventListener('click', onClick);
    tools.append(b);
    return b;
  };
  if (!selecting) {
    toolButton(t('selectItems'), () => {
      selecting = true;
      chosen.clear();
      rerender();
    });
  } else {
    const all = chosen.size === items.length;
    toolButton(all ? t('selectNone') : t('selectAllItems'), () => {
      if (all) chosen.clear();
      else items.forEach(({ a }) => chosen.add(a.id));
      rerender();
    });
    const del = toolButton(t('deleteChosen', { count: chosen.size }), () => {
      deleteItems(state.annots.list.filter((a) => chosen.has(a.id)));
      chosen.clear();
      selecting = false;
    }, 'danger');
    del.disabled = !chosen.size;
    toolButton(t('cancel'), () => {
      selecting = false;
      chosen.clear();
      rerender();
    });
  }
  panel.append(tools);

  const ul = document.createElement('ul');
  ul.className = selecting ? 'notes-list selecting' : 'notes-list';
  for (const { a, number } of items) {
    const li = document.createElement('li');
    if (selecting) {
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.className = 'notes-check';
      box.checked = chosen.has(a.id);
      box.setAttribute('aria-label', `${t('pageN', { page: a.page })} · ${number}`);
      box.addEventListener('change', () => {
        if (box.checked) chosen.add(a.id);
        else chosen.delete(a.id);
        rerender();
      });
      li.append(box);
    }
    const b = document.createElement('button');
    b.dataset.id = a.id;
    if (a.id === activeId) b.classList.add('is-active');
    b.style.setProperty('--note-color', css(a.color));
    const head = document.createElement('span');
    head.className = 'notes-page';
    const badge = document.createElement('span');
    badge.className = 'notes-number';
    badge.textContent = String(number);
    head.append(badge, `${t('pageN', { page: a.page })} · ${a.type === 'note' ? t('noteN') : t('highlight')}`);
    b.append(head);
    if (a.text) {
      const q = document.createElement('span');
      q.className = 'notes-quote';
      q.textContent = a.text.length > 160 ? `${a.text.slice(0, 160)}…` : a.text;
      b.append(q);
    }
    if (a.contents) {
      const c = document.createElement('span');
      c.className = 'notes-text';
      c.textContent = a.contents;
      b.append(c);
    }
    b.addEventListener('click', () => {
      if (!selecting) return focusItem(a);
      if (chosen.has(a.id)) chosen.delete(a.id);
      else chosen.add(a.id);
      rerender();
    });
    li.append(b);
    if (!selecting) {
      // Quick delete for one item.
      const x = document.createElement('button');
      x.className = 'notes-delete';
      x.textContent = '×';
      x.title = t('deleteAnnot');
      x.setAttribute('aria-label', `${t('deleteAnnot')}: ${t('pageN', { page: a.page })} · ${number}`);
      x.addEventListener('click', () => deleteItems([a]));
      li.append(x);
    }
    ul.append(li);
  }
  panel.append(ul);
}

function topOf(a) {
  return a.type === 'note' ? a.rect[3] : Math.max(a.quads[0][1], a.quads[0][3]);
}

// ------------------------------------------------------------ Saving

export function saveData(annots) {
  return {
    annotations: annots.list.map((a) => ({
      id: a.id, page: a.page, type: a.type, color: a.color, quads: a.quads, rect: a.rect, contents: a.contents,
    })),
    removeIds: annots.importedIds,
    managedNames: [...annots.managed],
  };
}

export function markSaved(annots) {
  for (const a of annots.list) annots.managed.add(a.id);
  // The file's own copies were replaced by KIWI's, which are found by name.
  annots.importedIds = [];
  annots.dirty = false;
}

// ------------------------------------------------------------ Setup

export function initStudy(context) {
  ctx = context;
  const { $, el } = ctx;

  el.container.addEventListener('click', onPageClick);
  document.addEventListener('mouseup', (e) => {
    if (e.button !== 0 || e.target.closest?.('#sel-bar, #annot-pop')) return;
    setTimeout(showSelectionBar, 0);
  });
  document.addEventListener('keyup', (e) => {
    if (e.shiftKey) showSelectionBar();
  });
  el.container.addEventListener('scroll', hideSelectionBar, { passive: true });
  document.addEventListener('contextmenu', hideSelectionBar);
  document.addEventListener('mousedown', (e) => {
    if (!e.target.closest?.('#sel-bar')) hideSelectionBar();
    if (!e.target.closest?.('#annot-pop, .note-icon') && popover) closePopover();
  });

  // Selection bar
  const bar = $('sel-bar');
  // Pressing a button must not clear the text selection.
  bar.addEventListener('mousedown', (e) => e.preventDefault());
  bar.querySelectorAll('[data-color]').forEach((b) => b.addEventListener('click', () => highlightSelection(b.dataset.color)));
  $('sel-note').addEventListener('click', () => highlightSelection(lastColor, true));
  $('sel-copy').addEventListener('click', () => {
    document.execCommand('copy');
    hideSelectionBar();
  });

  // Editor
  const pop = $('annot-pop');
  pop.querySelectorAll('[data-color]').forEach((b) =>
    b.addEventListener('click', () => {
      if (!popover) return;
      popover.item.color = [...COLORS[b.dataset.color]];
      lastColor = b.dataset.color;
      pop.querySelectorAll('[data-color]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      changed(popover.item.page);
    }),
  );
  $('annot-text').addEventListener('input', (e) => {
    if (!popover) return;
    popover.item.contents = e.target.value;
    changed(popover.item.page);
  });
  $('annot-delete').addEventListener('click', () => {
    if (!popover) return;
    const item = popover.item;
    popover = null;
    pop.hidden = true;
    deleteItem(item);
  });
  $('annot-done').addEventListener('click', closePopover);
  pop.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      closePopover();
      el.container.focus();
    }
  });
}
