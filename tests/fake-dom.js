// テスト用の小さな DOM(画面の部品の動きを Node で確かめるため)。本物の DOM のうち、使うところだけ
// - 受け手は、イベントがその要素に届いた時点のものを呼ぶ(届く前に祖先へ足した受け手も、同じイベントで呼ばれる。本物と同じ)
// - セレクタは「タグ・#id・.class・:not(.class)・:enabled」の組み合わせと、空白で区切った子孫だけ

class ClassList {
  constructor(node) { this.node = node; this.set = new Set(); }
  [Symbol.iterator]() { return this.set.values(); }
  add(...c) { for (const x of c) this.set.add(x); }
  remove(...c) { for (const x of c) this.set.delete(x); }
  toggle(c, on = !this.set.has(c)) { if (on) this.set.add(c); else this.set.delete(c); return on; }
  contains(c) { return this.set.has(c); }
}

function parseCompound(s) {
  const out = { tag: null, id: null, cls: [], not: [], enabled: false };
  const re = /(:enabled)|:not\(\.([\w-]+)\)|#([\w-]+)|\.([\w-]+)|^([\w-]+)/g;
  for (const m of s.matchAll(re)) {
    if (m[1]) out.enabled = true;
    else if (m[2]) out.not.push(m[2]);
    else if (m[3]) out.id = m[3];
    else if (m[4]) out.cls.push(m[4]);
    else if (m[5]) out.tag = m[5].toUpperCase();
  }
  return out;
}
function matchCompound(node, c) {
  if (!(node instanceof FakeElement)) return false;
  if (c.tag && node.tagName !== c.tag) return false;
  if (c.id && node.id !== c.id) return false;
  if (c.enabled && node.disabled) return false;
  return c.cls.every(x => node.classList.contains(x)) && c.not.every(x => !node.classList.contains(x));
}
function matches(node, selector) {
  return selector.split(',').some(sel => {
    const parts = sel.trim().split(/\s+/).map(s => s === '>' ? '>' : parseCompound(s));
    if (!matchCompound(node, parts.at(-1))) return false;
    let cur = node.parentNode;
    for (let i = parts.length - 2; i >= 0; i--) {
      if (parts[i] === '>') {
        if (!cur || !matchCompound(cur, parts[--i])) return false;
        cur = cur.parentNode;
        continue;
      }
      while (cur && !matchCompound(cur, parts[i])) cur = cur.parentNode;
      if (!cur) return false;
      cur = cur.parentNode;
    }
    return true;
  });
}

class FakeNode {
  constructor(doc) { this.ownerDocument = doc; this.parentNode = null; this.childNodes = []; this.listeners = []; }
  get children() { return this.childNodes.filter(n => n instanceof FakeElement); }
  get childElementCount() { return this.children.length; }
  get firstChild() { return this.childNodes[0] ?? null; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === this.ownerDocument; }
  get textContent() { return this.childNodes.map(n => n.textContent).join(''); }
  set textContent(v) { this.replaceChildren(String(v)); }
  #adopt(n) {
    const node = typeof n === 'string' || typeof n === 'number' ? new FakeText(this.ownerDocument, String(n)) : n;
    node.parentNode?.removeChild(node);
    node.parentNode = this;
    return node;
  }
  append(...ns) { for (const n of ns) this.childNodes.push(this.#adopt(n)); }
  prepend(...ns) { this.childNodes.unshift(...ns.map(n => this.#adopt(n))); }
  replaceChildren(...ns) { for (const c of [...this.childNodes]) this.removeChild(c); this.append(...ns); }
  removeChild(n) { const i = this.childNodes.indexOf(n); if (i >= 0) this.childNodes.splice(i, 1); n.parentNode = null; return n; }
  remove() { this.parentNode?.removeChild(this); }
  replaceWith(...ns) {
    const p = this.parentNode; if (!p) return;
    const i = p.childNodes.indexOf(this);
    p.removeChild(this);
    const adopted = ns.map(n => p.#adopt(n));
    p.childNodes.splice(i, 0, ...adopted);
  }
  contains(n) { for (let c = n; c; c = c.parentNode) if (c === this) return true; return false; }
  addEventListener(type, fn, opts = {}) {
    const o = typeof opts === 'boolean' ? { capture: opts } : opts;
    if (o.signal?.aborted) return;
    const l = { type, fn, capture: !!o.capture };
    this.listeners.push(l);
    o.signal?.addEventListener('abort', () => this.removeEventListener(type, fn, o));
  }
  removeEventListener(type, fn, opts = {}) {
    const capture = typeof opts === 'boolean' ? opts : !!opts.capture;
    const i = this.listeners.findIndex(l => l.type === type && l.fn === fn && l.capture === capture);
    if (i >= 0) this.listeners.splice(i, 1);
  }
  querySelectorAll(sel) {
    const out = [];
    const walk = n => { for (const c of n.children) { if (matches(c, sel)) out.push(c); walk(c); } };
    walk(this);
    return out;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; }
  // 本物の dispatchEvent と同じ順番: 捕捉(祖先 → 対象)、対象、泡立ち(対象 → 祖先)
  dispatchEvent(ev) {
    const path = [];
    for (let n = this; n; n = n.parentNode) path.push(n);
    let stopped = false, immediate = false;
    Object.assign(ev, {
      target: this,
      stopPropagation() { stopped = true; },
      stopImmediatePropagation() { stopped = immediate = true; },
      preventDefault() { ev.defaultPrevented = true; },
    });
    const run = (node, capture) => {
      const handlers = node.listeners.filter(l => l.type === ev.type && (node === this || l.capture === capture)).map(l => l.fn);
      if ((!capture || node === this) && typeof node['on' + ev.type] === 'function') handlers.push(node['on' + ev.type]);
      ev.currentTarget = node;
      for (const fn of handlers) {
        if (immediate) break;
        fn.call(node, ev);
      }
    };
    for (const n of path.slice(1).reverse()) { if (stopped) break; run(n, true); }
    if (!stopped) run(this, true);
    if (ev.bubbles !== false) for (const n of path.slice(1)) { if (stopped) break; run(n, false); }
    return !ev.defaultPrevented;
  }
}

class FakeText extends FakeNode {
  constructor(doc, text) { super(doc); this.data = text; }
  get textContent() { return this.data; }
  set textContent(v) { this.data = String(v); }
}

class FakeElement extends FakeNode {
  constructor(doc, tag) {
    super(doc);
    this.tagName = tag.toUpperCase();
    this.classList = new ClassList(this);
    this.attrs = new Map();
    this.dataset = {};
    const props = {};
    this.style = { setProperty: (k, v) => { props[k] = v; }, getPropertyValue: k => props[k] ?? '' };
    this.hidden = false; this.inert = false; this.disabled = false; this.tabIndex = 0;
    this.offsetWidth = 0; this.offsetTop = 0; this.clientHeight = 0; this.scrollTop = 0;
    this.id = '';
  }
  get className() { return [...this.classList.set].join(' '); }
  set className(v) { this.classList.set = new Set(String(v).split(/\s+/).filter(Boolean)); }
  set innerHTML(v) { this.replaceChildren(); this.html = v; }
  get innerHTML() { return this.html ?? ''; }
  setAttribute(k, v) { this.attrs.set(k, String(v)); if (k === 'id') this.id = String(v); }
  getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
  hasAttribute(k) { return this.attrs.has(k); }
  removeAttribute(k) { this.attrs.delete(k); }
  matches(sel) { return matches(this, sel); }
  cloneNode() {
    const c = new FakeElement(this.ownerDocument, this.tagName);
    c.className = this.className;
    for (const [k, v] of this.attrs) c.attrs.set(k, v);
    for (const k of ['id', 'src', 'alt']) if (this[k] != null) c[k] = this[k];
    return c;
  }
  closest(sel) { for (let n = this; n instanceof FakeElement; n = n.parentNode) if (matches(n, sel)) return n; return null; }
  focus() { this.ownerDocument.activeElement = this; }
  blur() { if (this.ownerDocument.activeElement === this) this.ownerDocument.activeElement = this.ownerDocument.body; }
  click() { if (!this.disabled) this.dispatchEvent({ type: 'click', detail: 1 }); }
  getClientRects() { return this.isConnected && !this.hidden ? [{}] : []; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 }; }
  animate() { return { finished: Promise.resolve(), cancel() {}, onfinish: null }; }
  pause() { this.paused = true; } load() {} play() { return Promise.resolve(); }
}

class FakeDocument extends FakeNode {
  constructor() {
    super(null);
    this.ownerDocument = this;
    this.defaultView = { getComputedStyle: () => ({ visibility: 'visible' }) };
    this.body = new FakeElement(this, 'body');
    this.append(this.body);
    this.activeElement = this.body;
    this.images = [];   // new Image() で作った絵
  }
  createElement(tag) { return new FakeElement(this, tag); }
  createElementNS(ns, tag) { return new FakeElement(this, tag); }
  createTextNode(text) { return new FakeText(this, text); }
  getElementById(id) {
    const walk = n => { for (const c of n.children) { if (c.id === id) return c; const f = walk(c); if (f) return f; } return null; };
    return walk(this);
  }
}

// 要素を作る小さな道具: h('div', { id: 'x', class: 'a b' }, ...子)
export function h(doc, tag, attrs = {}, ...kids) {
  const e = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'hidden') e.hidden = v;
    else if (k === 'id') e.id = v;
    else e.setAttribute(k, v);
  }
  e.append(...kids);
  return e;
}

// document などを globalThis に置く。テストの終わりに片付ける
export function installDom(t) {
  const doc = new FakeDocument();
  const saved = {};
  const globals = {
    document: doc,
    window: { addEventListener() {}, removeEventListener() {} },
    MutationObserver: class { observe() {} disconnect() {} },
    matchMedia: () => ({ matches: false }),
    Image: function Image() { const img = doc.createElement('img'); doc.images.push(img); return img; },
  };
  for (const [k, v] of Object.entries(globals)) {
    saved[k] = Object.getOwnPropertyDescriptor(globalThis, k);
    Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  }
  t.after(() => {
    for (const [k, d] of Object.entries(saved)) {
      if (d) Object.defineProperty(globalThis, k, d);
      else delete globalThis[k];
    }
  });
  return doc;
}

export const click = (node, init = {}) => node.dispatchEvent({ type: 'click', detail: 1, ...init });
export const key = (node, k) => node.dispatchEvent({ type: 'keydown', key: k });
