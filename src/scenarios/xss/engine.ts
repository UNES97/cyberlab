/**
 * A tiny, deterministic HTML-context analyser for the XSS lab.
 *
 * It never executes or evaluates anything. It tokenizes a rendered HTML
 * fragment (template + inserted input) roughly the way a browser's HTML
 * tokenizer would, and reports which parts of the input became markup or
 * script, and which script vectors would run under the configured sink and
 * Content Security Policy.
 */

export type XssType = "reflected" | "stored" | "dom";
export type Context = "html" | "attr" | "url";
export type FilterMode = "none" | "strip" | "reject";
export type CspMode = "none" | "unsafe-inline" | "strict";
export type Sink = "parser" | "innerHTML" | "safe";

/* ------------------------------------------------------------------ */
/* Defensive transforms                                                */
/* ------------------------------------------------------------------ */

/** The naive blacklist: one pass, case-insensitive, removes <script…> and </script…> tags only. */
export const STRIP_RE = /<\/?script\b[^>]*>/gi;

export interface FilterResult {
  value: string;
  rejected: boolean;
  removed: string[];
  /** Raw input split into kept / removed parts (for the inspector). */
  parts: { text: string; removed: boolean }[];
}

export function applyFilter(mode: FilterMode, raw: string): FilterResult {
  if (mode === "reject") {
    const rejected = /[<>]/.test(raw);
    return { value: rejected ? "" : raw, rejected, removed: [], parts: [{ text: raw, removed: false }] };
  }
  if (mode === "none") return { value: raw, rejected: false, removed: [], parts: [{ text: raw, removed: false }] };
  const parts: FilterResult["parts"] = [];
  const removed: string[] = [];
  let last = 0;
  for (const m of raw.matchAll(STRIP_RE)) {
    const i = m.index ?? 0;
    if (i > last) parts.push({ text: raw.slice(last, i), removed: false });
    parts.push({ text: m[0], removed: true });
    removed.push(m[0]);
    last = i + m[0].length;
  }
  if (last < raw.length) parts.push({ text: raw.slice(last), removed: false });
  return { value: raw.replace(STRIP_RE, ""), rejected: false, removed, parts };
}

const ENC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#x27;" };
/** HTML entity encoding, safe for element content and quoted attribute values. */
export const encodeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ENC[c]);

export function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);?/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16) % 0x110000))
    .replace(/&#(\d+);?/g, (_, d: string) => String.fromCodePoint(parseInt(d, 10) % 0x110000))
    .replace(/&(lt|gt|quot|apos|amp|colon|tab|newline);/gi, (_, n: string) =>
      ({ lt: "<", gt: ">", quot: '"', apos: "'", amp: "&", colon: ":", tab: "\t", newline: "\n" })[n.toLowerCase()] ?? "",
    );
}

/** Scheme of a URL the way a browser's URL parser sees it (leading C0/space trimmed, tabs/newlines removed). */
export function urlScheme(value: string): string | null {
  // eslint-disable-next-line no-control-regex
  const v = value.replace(/^[\u0000- ]+/, "").replace(/[\t\n\r]/g, "");
  const m = /^([a-z][a-z0-9+.-]*):/i.exec(v);
  return m ? m[1].toLowerCase() : null;
}

export const SAFE_SCHEMES = ["http", "https", "mailto"];
export const isSafeUrl = (value: string) => {
  const s = urlScheme(value);
  return s === null || SAFE_SCHEMES.includes(s);
};

/* ------------------------------------------------------------------ */
/* Templates                                                           */
/* ------------------------------------------------------------------ */

export interface Template {
  /** Markup before and after the inserted value. */
  before: string;
  after: string;
  /** Where the value comes from. */
  field: string;
  /** Server-side template line or client-side sink line. */
  code: string;
  safeCode: string;
}

export function templateFor(type: XssType, context: Context): Template {
  if (type === "dom") {
    if (context === "html")
      return {
        before: '<div id="results">Results for ',
        after: "</div>",
        field: "location.hash",
        code: 'results.innerHTML = "Results for " + q;',
        safeCode: 'results.textContent = "Results for " + q;',
      };
    if (context === "attr")
      return {
        before: '<div id="box"><input value="',
        after: '"></div>',
        field: "location.hash",
        code: "box.innerHTML = '<input value=\"' + q + '\">';",
        safeCode: "input.value = q;  // property, never parsed",
      };
    return {
      before: '<div id="back"><a href="',
      after: '">Back</a></div>',
      field: "location.hash",
      code: "back.innerHTML = '<a href=\"' + q + '\">Back</a>';",
      safeCode: 'link.href = isHttpUrl(q) ? q : "/";',
    };
  }
  if (type === "reflected") {
    if (context === "html") return { before: "<h2>Results for ", after: "</h2>", field: "q", code: "<h2>Results for {{ q }}</h2>", safeCode: "<h2>Results for {{ q | html }}</h2>" };
    if (context === "attr") return { before: '<input name="q" value="', after: '">', field: "q", code: '<input name="q" value="{{ q }}">', safeCode: '<input name="q" value="{{ q | attr }}">' };
    return { before: '<a href="', after: '">Back to previous page</a>', field: "next", code: '<a href="{{ next }}">Back…</a>', safeCode: '<a href="{{ next | safe_url | attr }}">Back…</a>' };
  }
  if (context === "html") return { before: '<p class="comment">', after: "</p>", field: "comment", code: '<p class="comment">{{ c.text }}</p>', safeCode: '<p class="comment">{{ c.text | html }}</p>' };
  if (context === "attr")
    return { before: '<img src="/img/avatar.png" alt="', after: '">', field: "name", code: '<img src="/img/avatar.png" alt="{{ c.name }}">', safeCode: '<img src="/img/avatar.png" alt="{{ c.name | attr }}">' };
  return { before: '<a rel="nofollow" href="', after: '">Visit my website</a>', field: "website", code: '<a href="{{ c.website }}">…</a>', safeCode: '<a href="{{ c.website | safe_url | attr }}">…</a>' };
}

/* ------------------------------------------------------------------ */
/* Tokenizer                                                           */
/* ------------------------------------------------------------------ */

type Role = "text" | "markup" | "value" | "script" | "comment";

interface AttrTok {
  name: string;
  nameStart: number;
  value: string;
  valueStart: number;
  valueEnd: number;
}

interface TagTok {
  name: string;
  start: number;
  end: number;
  attrs: AttrTok[];
  script?: { start: number; end: number; terminated: boolean };
}

function tokenize(doc: string): { roles: Role[]; tags: TagTok[] } {
  const n = doc.length;
  const roles: Role[] = new Array(n).fill("text");
  const fill = (a: number, b: number, r: Role) => {
    for (let k = a; k < b && k < n; k++) roles[k] = r;
  };
  const tags: TagTok[] = [];
  const lower = doc.toLowerCase();
  const ws = (c: string | undefined) => c !== undefined && /\s/.test(c);
  let i = 0;
  while (i < n) {
    if (doc[i] !== "<") {
      i++;
      continue;
    }
    if (doc.startsWith("<!--", i)) {
      const e = doc.indexOf("-->", i + 4);
      const end = e < 0 ? n : e + 3;
      fill(i, end, "comment");
      i = end;
      continue;
    }
    const next = doc[i + 1] ?? "";
    if (next === "/" && /[a-z]/i.test(doc[i + 2] ?? "")) {
      const e = doc.indexOf(">", i);
      const end = e < 0 ? n : e + 1;
      fill(i, end, "markup");
      i = end;
      continue;
    }
    if (!/[a-z]/i.test(next)) {
      i++; // "<3", "a < b": a lone "<" is just text
      continue;
    }
    let j = i + 1;
    while (j < n && !/[\s/>]/.test(doc[j])) j++;
    const name = lower.slice(i + 1, j);
    const attrs: AttrTok[] = [];
    let closed = false;
    while (j < n) {
      const ch = doc[j];
      if (ws(ch) || ch === "/") {
        j++;
        continue;
      }
      if (ch === ">") {
        j++;
        closed = true;
        break;
      }
      const ns = j;
      j++;
      while (j < n && !/[\s/>=]/.test(doc[j])) j++;
      const aname = lower.slice(ns, j);
      let k = j;
      while (ws(doc[k])) k++;
      let vs = j;
      let ve = j;
      if (doc[k] === "=") {
        k++;
        while (ws(doc[k])) k++;
        const q = doc[k];
        if (q === '"' || q === "'") {
          const e = doc.indexOf(q, k + 1);
          vs = k + 1;
          ve = e < 0 ? n : e;
          j = e < 0 ? n : e + 1;
        } else {
          let e = k;
          while (e < n && !/[\s>]/.test(doc[e])) e++;
          vs = k;
          ve = e;
          j = e;
        }
      }
      attrs.push({ name: aname, nameStart: ns, value: doc.slice(vs, ve), valueStart: vs, valueEnd: ve });
    }
    if (!closed) {
      // EOF inside a tag: the browser discards the unfinished tag.
      fill(i, n, "markup");
      break;
    }
    fill(i, j, "markup");
    for (const a of attrs) fill(a.valueStart, a.valueEnd, "value");
    const tag: TagTok = { name, start: i, end: j, attrs };
    tags.push(tag);
    if (name === "script") {
      const e = lower.indexOf("</script", j);
      const end = e < 0 ? n : e;
      fill(j, end, "script");
      tag.script = { start: j, end, terminated: e >= 0 };
      i = end;
    } else i = j;
  }
  return { roles, tags };
}

/* ------------------------------------------------------------------ */
/* Vectors                                                             */
/* ------------------------------------------------------------------ */

export type VectorKind = "inline-script" | "external-script" | "handler" | "js-url";
export type VectorStatus = "runs" | "csp" | "innerhtml" | "unterminated" | "dormant";

export interface Vector {
  kind: VectorKind;
  tag: string;
  attr?: string;
  code: string;
  trigger: string;
  status: VectorStatus;
}

const AUTO_ERROR_TAGS = ["img", "image", "video", "audio", "source", "input", "script", "object", "embed"];
const AUTO_LOAD_TAGS = ["body", "svg", "iframe", "frame", "style", "link", "object", "img"];
const INTERACTION: Record<string, string> = {
  click: "when the victim clicks it",
  dblclick: "when the victim double-clicks",
  mousedown: "when the victim clicks it",
  mouseup: "when the victim clicks it",
  mouseover: "when the victim hovers over it",
  mouseenter: "when the victim hovers over it",
  mousemove: "when the mouse moves over it",
  mouseout: "when the mouse leaves it",
  mouseleave: "when the mouse leaves it",
  pointerover: "when the victim hovers over it",
  pointerenter: "when the victim hovers over it",
  pointerdown: "when the victim clicks it",
  pointermove: "when the mouse moves over it",
  focus: "when the field gets focus",
  focusin: "when the field gets focus",
  blur: "when the field loses focus",
  keydown: "when the victim types",
  keyup: "when the victim types",
  keypress: "when the victim types",
  input: "when the victim types",
  change: "when the value changes",
  submit: "when the form is submitted",
  wheel: "when the victim scrolls over it",
  contextmenu: "on right-click",
  touchstart: "when the victim taps it",
  copy: "when the victim copies text",
  paste: "when the victim pastes",
};
const IMAGE_PATH = /\.(png|jpe?g|gif|svg|webp|avif)(\?.*)?$/i;

function handlerTrigger(tag: TagTok, event: string): { trigger: string; fires: boolean } {
  const src = tag.attrs.find((a) => a.name === "src");
  if (event === "error") {
    if (AUTO_ERROR_TAGS.includes(tag.name) && src && !IMAGE_PATH.test(src.value)) return { trigger: "automatically (the src fails to load)", fires: true };
    return { trigger: src ? "only if the resource fails to load — it doesn't" : "never: nothing here can fail to load", fires: false };
  }
  if (event === "load") {
    if (AUTO_LOAD_TAGS.includes(tag.name) && !(tag.name === "img" && (!src || !IMAGE_PATH.test(src.value)))) return { trigger: "automatically on load", fires: true };
    return { trigger: `never: <${tag.name}> has no load event here`, fires: false };
  }
  if ((event === "focus" || event === "focusin") && tag.attrs.some((a) => a.name === "autofocus")) return { trigger: "automatically (autofocus)", fires: true };
  if (INTERACTION[event]) return { trigger: INTERACTION[event], fires: true };
  return { trigger: `never: "on${event}" does not fire on <${tag.name}>`, fires: false };
}

const JS_URL_ATTRS: Record<string, { tags: string[]; trigger: string }> = {
  href: { tags: ["a", "area"], trigger: "when the victim clicks the link" },
  src: { tags: ["iframe", "frame"], trigger: "automatically when the frame loads" },
  action: { tags: ["form"], trigger: "when the form is submitted" },
  formaction: { tags: ["button", "input"], trigger: "when the button is clicked" },
};

/* ------------------------------------------------------------------ */
/* Analysis                                                            */
/* ------------------------------------------------------------------ */

export type SegCls = "template" | "data" | "injected" | "encoded";
export interface Segment {
  text: string;
  cls: SegCls;
}

export interface Analysis {
  doc: string;
  segments: Segment[];
  vectors: Vector[];
  injectedTags: string[];
  /** Did any input character become markup (tag, attribute, quote that closes a value)? */
  injectedMarkup: boolean;
  /** Did a quote in the input close the surrounding attribute value? */
  breakout: boolean;
}

/** Visible, content-bearing elements: injecting these defaces the page or plants a fake form. */
export const VISIBLE_TAGS = new Set([
  "form", "input", "button", "textarea", "select", "iframe", "a", "h1", "h2", "h3", "h4", "h5", "h6", "p", "div", "span", "b", "strong", "i", "em", "u", "marquee", "font", "center", "table", "style", "label", "video",
]);

export function analyze(before: string, value: string, after: string, sink: Sink, csp: CspMode, encodedSpans: boolean): Analysis {
  const doc = before + value + after;
  const s0 = before.length;
  const s1 = s0 + value.length;
  const inInj = (k: number) => k >= s0 && k < s1;
  const { roles, tags } = tokenize(doc);

  const vectors: Vector[] = [];
  const codeAttrs = new Set<AttrTok>();
  const injectedAttrs = new Set<AttrTok>();
  const injectedTags: string[] = [];

  const status = (kind: VectorKind, fires: boolean, external?: { selfHost: boolean }): VectorStatus => {
    if (!fires) return "dormant";
    if (sink === "innerHTML" && (kind === "inline-script" || kind === "external-script")) return "innerhtml";
    if (kind === "external-script") return csp !== "none" && !external?.selfHost ? "csp" : "runs";
    if (csp === "strict") return "csp";
    return "runs";
  };

  for (const t of tags) {
    const tagInjected = inInj(t.start);
    if (tagInjected) injectedTags.push(t.name);
    if (t.name === "script" && tagInjected) {
      const src = t.attrs.find((a) => a.name === "src");
      if (src) {
        const v = decodeEntities(src.value);
        const scheme = urlScheme(v);
        const selfHost = scheme === null && !v.startsWith("//") ? true : /^(https?:)?\/\/app\.northwind\.test(\/|$)/i.test(v);
        vectors.push({ kind: "external-script", tag: "script", attr: "src", code: v, trigger: "as soon as it is parsed", status: status("external-script", true, { selfHost }) });
      } else if (t.script) {
        const code = doc.slice(t.script.start, t.script.end);
        const st = !t.script.terminated ? "unterminated" : status("inline-script", true);
        vectors.push({ kind: "inline-script", tag: "script", code, trigger: "as soon as it is parsed", status: st });
      }
    }
    for (const a of t.attrs) {
      const nameInj = inInj(a.nameStart);
      const valueInj = a.valueStart < s1 && a.valueEnd > s0;
      if (nameInj) injectedAttrs.add(a);
      if (/^on[a-z]+$/.test(a.name) && nameInj) {
        const { trigger, fires } = handlerTrigger(t, a.name.slice(2));
        vectors.push({ kind: "handler", tag: t.name, attr: a.name, code: decodeEntities(a.value), trigger, status: status("handler", fires) });
        codeAttrs.add(a);
      }
      const js = JS_URL_ATTRS[a.name];
      if (js && js.tags.includes(t.name) && (nameInj || valueInj) && urlScheme(decodeEntities(a.value)) === "javascript") {
        vectors.push({ kind: "js-url", tag: t.name, attr: a.name, code: decodeEntities(a.value), trigger: js.trigger, status: status("js-url", true) });
        codeAttrs.add(a);
      }
    }
  }

  // Classify each inserted character for the rendered-HTML view.
  const attrOf = (k: number) => {
    for (const t of tags) for (const a of t.attrs) if (k >= a.valueStart && k < a.valueEnd) return a;
    return undefined;
  };
  const cls: SegCls[] = [];
  let injectedMarkup = false;
  for (let k = 0; k < doc.length; k++) {
    if (!inInj(k)) {
      cls.push("template");
      continue;
    }
    const r = roles[k];
    if (r === "markup" || r === "script" || r === "comment") {
      cls.push("injected");
      injectedMarkup = true;
    } else if (r === "value") {
      const a = attrOf(k);
      cls.push(a && (codeAttrs.has(a) || injectedAttrs.has(a)) ? "injected" : "data");
    } else cls.push("data");
  }
  if (encodedSpans) {
    const slice = doc.slice(s0, s1);
    for (const m of slice.matchAll(/&(lt|gt|amp|quot|#x27);/g)) {
      for (let k = 0; k < m[0].length; k++) cls[s0 + (m.index ?? 0) + k] = "encoded";
    }
  }
  const segments: Segment[] = [];
  for (let k = 0; k < doc.length; k++) {
    const last = segments[segments.length - 1];
    if (last && last.cls === cls[k]) last.text += doc[k];
    else segments.push({ text: doc[k], cls: cls[k] });
  }

  // Breakout: the attribute value that starts at the insertion point ends inside the input.
  let breakout = false;
  for (const t of tags)
    for (const a of t.attrs) if (a.valueStart <= s0 && a.valueEnd >= s0 && a.valueEnd < s1 && !inInj(a.nameStart)) breakout = true;

  return { doc, segments, vectors, injectedTags, injectedMarkup, breakout };
}
