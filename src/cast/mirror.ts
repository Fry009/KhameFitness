/** Copia de los marcadores y menús del juego (DOM) en otra pantalla: se manda como árbol y se aplica solo lo que cambia. */
export type Tree = string | { i: number; n: string; s?: 1; f?: 1; a: Record<string, string>; c: Tree[] };

const ids = new WeakMap<Element, number>();
const byId = new Map<number, WeakRef<Element>>();
let last = 0;
const idOf = (e: Element) => {
  let id = ids.get(e);
  if (!id) {
    ids.set(e, (id = ++last));
    byId.set(id, new WeakRef(e));
  }
  return id;
};
/** Elemento original de una copia, para llevarle las pulsaciones hechas en la tele. */
export const original = (id: number) => byId.get(id)?.deref();

const SKIP = /^(script|style|iframe|canvas|video)$/i;
export function capture(node: Element, skip: (e: Element) => boolean): Tree {
  const a: Record<string, string> = {};
  for (const { name, value } of Array.from(node.attributes)) a[name] = value;
  const c: Tree[] = [];
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === 3) c.push(child.nodeValue ?? '');
    else if (child instanceof Element && !SKIP.test(child.tagName) && !skip(child)) c.push(capture(child, skip));
  }
  const svg = node.namespaceURI === 'http://www.w3.org/2000/svg';
  return { i: idOf(node), n: node.localName, ...(svg && { s: 1 as const }), ...(node === node.ownerDocument.activeElement && { f: 1 as const }), a, c };
}

/** Aplica el árbol sin rehacer lo que sigue igual: así no se reinician las animaciones. */
export class Mirror {
  private made = new Map<number, Element>();
  constructor(private root: Element) {}

  apply(tree: Tree) {
    if (typeof tree === 'string') return;
    const live = new Set<number>();
    let focus: Element | null = null;
    const build = (t: Exclude<Tree, string>): Element => {
      let e = this.made.get(t.i);
      if (!e) {
        e = t.s ? document.createElementNS('http://www.w3.org/2000/svg', t.n) : document.createElement(t.n);
        this.made.set(t.i, e);
      }
      live.add(t.i);
      if (t.f) focus = e;
      for (const { name } of Array.from(e.attributes)) if (!(name in t.a)) e.removeAttribute(name);
      for (const k in t.a) if (e.getAttribute(k) !== t.a[k]) e.setAttribute(k, t.a[k]);
      children(e, t.c);
      return e;
    };
    const children = (parent: Element, list: Tree[]) => {
      const wanted = list.map((t) => (typeof t === 'string' ? t : build(t)));
      const keep = new Set<unknown>(wanted);
      for (const n of Array.from(parent.childNodes)) if (n.nodeType !== 3 && !keep.has(n)) n.remove();
      let at: ChildNode | null = parent.firstChild;
      for (const w of wanted) {
        if (typeof w !== 'string') {
          while (at && at.nodeType === 3) {
            const old: ChildNode = at;
            at = at.nextSibling;
            old.remove();
          }
          if (at === w) at = at.nextSibling;
          else parent.insertBefore(w, at);
        } else if (at && at.nodeType === 3) {
          if (at.nodeValue !== w) at.nodeValue = w;
          at = at.nextSibling;
        } else parent.insertBefore(document.createTextNode(w), at);
      }
      while (at) {
        const old: ChildNode = at;
        at = at.nextSibling;
        old.remove();
      }
    };
    children(this.root, tree.c);
    for (const id of Array.from(this.made.keys())) if (!live.has(id)) this.made.delete(id);
    if (focus !== document.activeElement) (focus as HTMLElement | null)?.focus?.({ preventScroll: false });
  }

  idOf(e: Element) {
    for (const [id, made] of this.made) if (made === e) return id;
    return 0;
  }
}
