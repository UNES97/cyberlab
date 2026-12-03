/**
 * LabSQL — a deliberately small, deterministic SQL engine used by the SQL
 * Injection lab. It runs only against an in-memory, fictional database and
 * supports just enough grammar to demonstrate how injected input changes the
 * structure of a query:
 *
 *   SELECT items [FROM t] [WHERE expr] [ORDER BY n|col] [LIMIT n]
 *     [UNION [ALL] SELECT ...]
 *   DROP TABLE t | DELETE FROM t [WHERE] | UPDATE t SET c = v [, ...] [WHERE]
 *   statements separated by ';'   comments: --  #  /* *\/
 *   functions: VERSION() DATABASE() USER() CURRENT_USER()
 */

export type Value = string | number | null;
export type Row = Record<string, Value>;
export interface Table {
  columns: string[];
  rows: Row[];
}
export type Database = Record<string, Table>;

export type Privilege = "owner" | "least";

export function createDatabase(): Database {
  return {
    users: {
      columns: ["id", "username", "password", "role", "email"],
      rows: [
        { id: 1, username: "admin", password: "Tr0ub4dor&3", role: "admin", email: "ops@northwind-lab.test" },
        { id: 2, username: "alice", password: "correct-horse", role: "customer", email: "alice@mail.test" },
        { id: 3, username: "bob", password: "hunter2", role: "customer", email: "bob@mail.test" },
        { id: 4, username: "carol", password: "s3cret-garden", role: "support", email: "carol@northwind-lab.test" },
      ],
    },
    cards: {
      columns: ["id", "user_id", "number", "holder", "expiry"],
      rows: [
        { id: 1, user_id: 2, number: "4111-1111-1111-1111", holder: "Alice Moreau", expiry: "09/29" },
        { id: 2, user_id: 3, number: "5555-5555-5555-4444", holder: "Bob Tanaka", expiry: "02/28" },
      ],
    },
  };
}

export function cloneDatabase(db: Database): Database {
  const out: Database = {};
  for (const [name, t] of Object.entries(db)) {
    out[name] = { columns: [...t.columns], rows: t.rows.map((r) => ({ ...r })) };
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Tokenizer                                                           */
/* ------------------------------------------------------------------ */

export type TokenType = "keyword" | "ident" | "string" | "number" | "op" | "punct" | "param" | "comment" | "ws";

export interface Token {
  type: TokenType;
  text: string;
  /** Canonical value: uppercased keyword, unescaped string, etc. */
  value: string;
  start: number;
  end: number;
}

const KEYWORDS = new Set([
  "SELECT", "FROM", "WHERE", "AND", "OR", "NOT", "UNION", "ALL", "DROP", "TABLE", "DELETE",
  "UPDATE", "SET", "LIKE", "NULL", "TRUE", "FALSE", "LIMIT", "ORDER", "BY", "ASC", "DESC",
]);

export class SqlError extends Error {
  code: "syntax" | "permission" | "schema";
  constructor(message: string, code: "syntax" | "permission" | "schema") {
    super(message);
    this.code = code;
  }
}

function near(sql: string, pos: number) {
  return sql.slice(pos, pos + 24);
}

export function tokenize(sql: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < sql.length) {
    const c = sql[i];
    const start = i;
    if (/\s/.test(c)) {
      while (i < sql.length && /\s/.test(sql[i])) i++;
      tokens.push({ type: "ws", text: sql.slice(start, i), value: " ", start, end: i });
      continue;
    }
    if (c === "-" && sql[i + 1] === "-") {
      while (i < sql.length && sql[i] !== "\n") i++;
      tokens.push({ type: "comment", text: sql.slice(start, i), value: "", start, end: i });
      continue;
    }
    if (c === "#") {
      while (i < sql.length && sql[i] !== "\n") i++;
      tokens.push({ type: "comment", text: sql.slice(start, i), value: "", start, end: i });
      continue;
    }
    if (c === "/" && sql[i + 1] === "*") {
      const close = sql.indexOf("*/", i + 2);
      i = close === -1 ? sql.length : close + 2;
      tokens.push({ type: "comment", text: sql.slice(start, i), value: "", start, end: i });
      continue;
    }
    if (c === "'") {
      i++;
      let value = "";
      let closed = false;
      while (i < sql.length) {
        if (sql[i] === "'") {
          if (sql[i + 1] === "'") {
            value += "'";
            i += 2;
            continue;
          }
          i++;
          closed = true;
          break;
        }
        value += sql[i];
        i++;
      }
      if (!closed) {
        throw new SqlError(
          `You have an error in your SQL syntax; unclosed quotation mark near '${near(sql, start)}' at position ${start}`,
          "syntax",
        );
      }
      tokens.push({ type: "string", text: sql.slice(start, i), value, start, end: i });
      continue;
    }
    if (/[0-9]/.test(c)) {
      while (i < sql.length && /[0-9.]/.test(sql[i])) i++;
      tokens.push({ type: "number", text: sql.slice(start, i), value: sql.slice(start, i), start, end: i });
      continue;
    }
    if (/[A-Za-z_@]/.test(c)) {
      while (i < sql.length && /[A-Za-z0-9_@]/.test(sql[i])) i++;
      const text = sql.slice(start, i);
      const up = text.toUpperCase();
      tokens.push({
        type: KEYWORDS.has(up) ? "keyword" : "ident",
        text,
        value: KEYWORDS.has(up) ? up : text.toLowerCase(),
        start,
        end: i,
      });
      continue;
    }
    const two = sql.slice(i, i + 2);
    if (two === "<=" || two === ">=" || two === "<>" || two === "!=") {
      i += 2;
      tokens.push({ type: "op", text: two, value: two === "!=" ? "<>" : two, start, end: i });
      continue;
    }
    if (c === "=" || c === "<" || c === ">") {
      i++;
      tokens.push({ type: "op", text: c, value: c, start, end: i });
      continue;
    }
    if ("(),;*".includes(c)) {
      i++;
      tokens.push({ type: "punct", text: c, value: c, start, end: i });
      continue;
    }
    if (c === "?") {
      i++;
      tokens.push({ type: "param", text: c, value: c, start, end: i });
      continue;
    }
    throw new SqlError(`You have an error in your SQL syntax near '${near(sql, start)}' at position ${start}`, "syntax");
  }
  return tokens;
}

/* ------------------------------------------------------------------ */
/* Parser                                                              */
/* ------------------------------------------------------------------ */

export type Expr =
  | { t: "lit"; v: Value }
  | { t: "col"; name: string }
  | { t: "param"; index: number }
  | { t: "fn"; name: string }
  | { t: "bin"; op: string; l: Expr; r: Expr }
  | { t: "not"; e: Expr };

export interface SelectItem {
  star?: boolean;
  expr?: Expr;
  name: string;
}

export interface Select {
  items: SelectItem[];
  table?: string;
  where?: Expr;
  orderBy?: { ref: string | number; desc: boolean };
  limit?: number;
}

export type Statement =
  | { type: "query"; selects: Select[]; unionAll: boolean[] }
  | { type: "drop"; table: string }
  | { type: "delete"; table: string; where?: Expr }
  | { type: "update"; table: string; sets: { col: string; value: Expr }[]; where?: Expr };

class Parser {
  private i = 0;
  private paramIndex = 0;
  private toks: Token[];
  private sql: string;
  constructor(toks: Token[], sql: string) {
    this.toks = toks;
    this.sql = sql;
  }

  private peek(): Token | undefined {
    return this.toks[this.i];
  }
  private next(): Token {
    const t = this.toks[this.i++];
    if (!t) this.fail();
    return t;
  }
  private fail(tok?: Token): never {
    const pos = tok ? tok.start : this.sql.length;
    const snippet = tok ? near(this.sql, pos) : "";
    throw new SqlError(`You have an error in your SQL syntax near '${snippet}' at position ${pos}`, "syntax");
  }
  private isKw(kw: string) {
    const t = this.peek();
    return !!t && t.type === "keyword" && t.value === kw;
  }
  private acceptKw(kw: string) {
    if (this.isKw(kw)) {
      this.i++;
      return true;
    }
    return false;
  }
  private expectKw(kw: string) {
    const t = this.peek();
    if (!this.acceptKw(kw)) this.fail(t);
  }
  private isPunct(p: string) {
    const t = this.peek();
    return !!t && t.type === "punct" && t.value === p;
  }
  private ident(): string {
    const t = this.next();
    if (t.type !== "ident") this.fail(t);
    return t.value;
  }

  script(): Statement[] {
    const out: Statement[] = [];
    while (this.peek()) {
      if (this.isPunct(";")) {
        this.i++;
        continue;
      }
      out.push(this.statement());
      if (this.peek() && !this.isPunct(";")) this.fail(this.peek());
    }
    return out;
  }

  private statement(): Statement {
    const t = this.peek()!;
    if (this.isKw("SELECT")) {
      const selects = [this.select()];
      const unionAll: boolean[] = [];
      while (this.acceptKw("UNION")) {
        unionAll.push(this.acceptKw("ALL"));
        selects.push(this.select());
      }
      return { type: "query", selects, unionAll };
    }
    if (this.acceptKw("DROP")) {
      this.expectKw("TABLE");
      return { type: "drop", table: this.ident() };
    }
    if (this.acceptKw("DELETE")) {
      this.expectKw("FROM");
      const table = this.ident();
      const where = this.acceptKw("WHERE") ? this.expr() : undefined;
      return { type: "delete", table, where };
    }
    if (this.acceptKw("UPDATE")) {
      const table = this.ident();
      this.expectKw("SET");
      const sets: { col: string; value: Expr }[] = [];
      do {
        const col = this.ident();
        const eq = this.next();
        if (eq.type !== "op" || eq.value !== "=") this.fail(eq);
        sets.push({ col, value: this.primary() });
      } while (this.isPunct(",") && this.next());
      const where = this.acceptKw("WHERE") ? this.expr() : undefined;
      return { type: "update", table, sets, where };
    }
    return this.fail(t);
  }

  private select(): Select {
    this.expectKw("SELECT");
    const items: SelectItem[] = [];
    do {
      if (this.isPunct("*")) {
        this.i++;
        items.push({ star: true, name: "*" });
      } else {
        const start = this.peek();
        const expr = this.additive();
        const name = expr.t === "col" ? expr.name : start ? start.text : "?";
        items.push({ expr, name });
      }
    } while (this.isPunct(",") && this.next());
    const sel: Select = { items };
    if (this.acceptKw("FROM")) sel.table = this.ident();
    if (this.acceptKw("WHERE")) sel.where = this.expr();
    if (this.acceptKw("ORDER")) {
      this.expectKw("BY");
      const t = this.next();
      if (t.type === "number") sel.orderBy = { ref: Number(t.value), desc: false };
      else if (t.type === "ident") sel.orderBy = { ref: t.value, desc: false };
      else this.fail(t);
      if (this.acceptKw("DESC")) sel.orderBy.desc = true;
      else this.acceptKw("ASC");
    }
    if (this.acceptKw("LIMIT")) {
      const t = this.next();
      if (t.type !== "number") this.fail(t);
      sel.limit = Number(t.value);
    }
    return sel;
  }

  private expr(): Expr {
    let l = this.andExpr();
    while (this.acceptKw("OR")) l = { t: "bin", op: "OR", l, r: this.andExpr() };
    return l;
  }
  private andExpr(): Expr {
    let l = this.notExpr();
    while (this.acceptKw("AND")) l = { t: "bin", op: "AND", l, r: this.notExpr() };
    return l;
  }
  private notExpr(): Expr {
    if (this.acceptKw("NOT")) return { t: "not", e: this.notExpr() };
    return this.comparison();
  }
  private comparison(): Expr {
    const l = this.additive();
    const t = this.peek();
    if (t && t.type === "op") {
      this.i++;
      return { t: "bin", op: t.value, l, r: this.additive() };
    }
    if (this.acceptKw("LIKE")) return { t: "bin", op: "LIKE", l, r: this.additive() };
    return l;
  }
  private additive(): Expr {
    return this.primary();
  }
  private primary(): Expr {
    const t = this.next();
    if (t.type === "string") return { t: "lit", v: t.value };
    if (t.type === "number") return { t: "lit", v: Number(t.value) };
    if (t.type === "param") return { t: "param", index: this.paramIndex++ };
    if (t.type === "keyword") {
      if (t.value === "NULL") return { t: "lit", v: null };
      if (t.value === "TRUE") return { t: "lit", v: 1 };
      if (t.value === "FALSE") return { t: "lit", v: 0 };
      this.fail(t);
    }
    if (t.type === "ident") {
      if (this.isPunct("(")) {
        this.i++;
        const close = this.next();
        if (close.type !== "punct" || close.value !== ")") this.fail(close);
        return { t: "fn", name: t.value };
      }
      return { t: "col", name: t.value };
    }
    if (t.type === "punct" && t.value === "(") {
      const e = this.expr();
      const close = this.next();
      if (close.type !== "punct" || close.value !== ")") this.fail(close);
      return e;
    }
    return this.fail(t);
  }
}

export function parse(sql: string): Statement[] {
  const all = tokenize(sql);
  const significant = all.filter((t) => t.type !== "ws" && t.type !== "comment");
  return new Parser(significant, sql).script();
}

/* ------------------------------------------------------------------ */
/* Executor                                                            */
/* ------------------------------------------------------------------ */

export interface StatementResult {
  kind: "rows" | "drop" | "delete" | "update";
  table: string;
  columns?: string[];
  rows?: Row[];
  /** Index of the SELECT (in a UNION chain) each row came from. */
  rowSources?: number[];
  tablesRead?: string[];
  affected?: number;
}

export interface ExecResult {
  statements: StatementResult[];
  error?: { code: SqlError["code"]; message: string };
  db: Database;
}

const DB_USER: Record<Privilege, string> = { owner: "app_owner", least: "app_readonly" };

function truthy(v: Value): boolean {
  if (v === null) return false;
  if (typeof v === "number") return v !== 0;
  const n = parseFloat(v);
  return !Number.isNaN(n) && n !== 0;
}

function compare(a: Value, b: Value, op: string): Value {
  if (a === null || b === null) return null;
  if (op === "LIKE") {
    const pattern = String(b)
      .replace(/[.+^${}()|[\]\\]/g, "\\$&")
      .replace(/%/g, ".*")
      .replace(/_/g, ".");
    return new RegExp(`^${pattern}$`, "i").test(String(a)) ? 1 : 0;
  }
  let x: string | number = a;
  let y: string | number = b;
  if (typeof a === "number" || typeof b === "number") {
    x = typeof a === "number" ? a : parseFloat(a) || 0;
    y = typeof b === "number" ? b : parseFloat(b) || 0;
  } else {
    // Mirrors the case-insensitive default collation of common databases.
    x = a.toLowerCase();
    y = b.toLowerCase();
  }
  switch (op) {
    case "=":
      return x === y ? 1 : 0;
    case "<>":
      return x !== y ? 1 : 0;
    case "<":
      return x < y ? 1 : 0;
    case ">":
      return x > y ? 1 : 0;
    case "<=":
      return x <= y ? 1 : 0;
    case ">=":
      return x >= y ? 1 : 0;
  }
  return 0;
}

interface EvalCtx {
  row: Row | null;
  columns: string[];
  params: Value[];
  privilege: Privilege;
  clause: string;
}

function evaluate(e: Expr, ctx: EvalCtx): Value {
  switch (e.t) {
    case "lit":
      return e.v;
    case "param":
      return ctx.params[e.index] ?? null;
    case "col":
      if (!ctx.row || !ctx.columns.includes(e.name)) {
        throw new SqlError(`Unknown column '${e.name}' in '${ctx.clause}'`, "schema");
      }
      return ctx.row[e.name] ?? null;
    case "fn": {
      const n = e.name.toLowerCase();
      if (n === "version") return "8.0.36-labsql";
      if (n === "database") return "shopdb";
      if (n === "user" || n === "current_user") return `${DB_USER[ctx.privilege]}@web-01`;
      throw new SqlError(`FUNCTION shopdb.${e.name} does not exist`, "schema");
    }
    case "not":
      return truthy(evaluate(e.e, ctx)) ? 0 : 1;
    case "bin": {
      if (e.op === "AND") return truthy(evaluate(e.l, ctx)) && truthy(evaluate(e.r, ctx)) ? 1 : 0;
      if (e.op === "OR") return truthy(evaluate(e.l, ctx)) || truthy(evaluate(e.r, ctx)) ? 1 : 0;
      return compare(evaluate(e.l, ctx), evaluate(e.r, ctx), e.op);
    }
  }
}

function checkPrivilege(privilege: Privilege, action: "SELECT" | "DROP" | "DELETE" | "UPDATE", table: string) {
  if (privilege === "owner") return;
  if (action === "SELECT" && table === "users") return;
  throw new SqlError(
    `${action} command denied to user '${DB_USER[privilege]}'@'web-01' for table '${table}'`,
    "permission",
  );
}

function getTable(db: Database, name: string): Table {
  const t = db[name];
  if (!t) throw new SqlError(`Table 'shopdb.${name}' doesn't exist`, "schema");
  return t;
}

function runSelect(sel: Select, db: Database, params: Value[], privilege: Privilege) {
  let source: Row[] = [{}];
  let columns: string[] = [];
  if (sel.table) {
    const table = getTable(db, sel.table);
    checkPrivilege(privilege, "SELECT", sel.table);
    source = table.rows;
    columns = table.columns;
  }
  const outCols: string[] = [];
  for (const it of sel.items) {
    if (it.star) {
      if (!sel.table) throw new SqlError("No tables used", "syntax");
      outCols.push(...columns);
    } else outCols.push(it.name);
  }
  const filtered = source.filter((row) =>
    sel.where ? truthy(evaluate(sel.where, { row, columns, params, privilege, clause: "where clause" })) : true,
  );
  let rows = filtered.map((row) => {
    const values: Value[] = [];
    for (const it of sel.items) {
      if (it.star) values.push(...columns.map((c) => row[c] ?? null));
      else values.push(evaluate(it.expr!, { row, columns, params, privilege, clause: "field list" }));
    }
    return values;
  });
  if (sel.orderBy) {
    const ref = sel.orderBy.ref;
    const idx = typeof ref === "number" ? ref - 1 : outCols.indexOf(ref);
    if (idx < 0 || idx >= outCols.length) throw new SqlError(`Unknown column '${ref}' in 'order clause'`, "schema");
    rows = [...rows].sort((a, b) => {
      const x = a[idx];
      const y = b[idx];
      const r = x === y ? 0 : x === null ? -1 : y === null ? 1 : x < y ? -1 : 1;
      return sel.orderBy!.desc ? -r : r;
    });
  }
  if (sel.limit !== undefined) rows = rows.slice(0, sel.limit);
  return { columns: outCols, rows };
}

export function execute(sql: string, db: Database, opts: { privilege: Privilege; params?: Value[] }): ExecResult {
  const work = cloneDatabase(db);
  const params = opts.params ?? [];
  let statements: Statement[];
  try {
    statements = parse(sql);
  } catch (e) {
    const err = e as SqlError;
    return { statements: [], error: { code: err.code ?? "syntax", message: err.message }, db: work };
  }
  const results: StatementResult[] = [];
  try {
    for (const st of statements) {
      if (st.type === "query") {
        let columns: string[] = [];
        let rows: Value[][] = [];
        const sources: number[] = [];
        const tablesRead: string[] = [];
        st.selects.forEach((sel, i) => {
          const r = runSelect(sel, work, params, opts.privilege);
          if (sel.table) tablesRead.push(sel.table);
          if (i === 0) columns = r.columns;
          else if (r.columns.length !== columns.length) {
            throw new SqlError("The used SELECT statements have a different number of columns", "syntax");
          }
          let incoming = r.rows;
          if (i > 0 && !st.unionAll[i - 1]) {
            const seen = new Set(rows.map((x) => JSON.stringify(x)));
            incoming = incoming.filter((x) => !seen.has(JSON.stringify(x)));
          }
          rows = rows.concat(incoming);
          incoming.forEach(() => sources.push(i));
        });
        results.push({
          kind: "rows",
          table: st.selects[0].table ?? "(none)",
          columns,
          rows: rows.map((vals) => Object.fromEntries(columns.map((c, i) => [c, vals[i] ?? null]))),
          rowSources: sources,
          tablesRead,
        });
      } else if (st.type === "drop") {
        getTable(work, st.table);
        checkPrivilege(opts.privilege, "DROP", st.table);
        delete work[st.table];
        results.push({ kind: "drop", table: st.table });
      } else if (st.type === "delete") {
        const t = getTable(work, st.table);
        checkPrivilege(opts.privilege, "DELETE", st.table);
        const before = t.rows.length;
        t.rows = t.rows.filter(
          (row) =>
            !(st.where
              ? truthy(evaluate(st.where, { row, columns: t.columns, params, privilege: opts.privilege, clause: "where clause" }))
              : true),
        );
        results.push({ kind: "delete", table: st.table, affected: before - t.rows.length });
      } else {
        const t = getTable(work, st.table);
        checkPrivilege(opts.privilege, "UPDATE", st.table);
        let affected = 0;
        for (const row of t.rows) {
          const ctx = { row, columns: t.columns, params, privilege: opts.privilege, clause: "where clause" };
          if (!st.where || truthy(evaluate(st.where, ctx))) {
            for (const s of st.sets) {
              if (!t.columns.includes(s.col)) throw new SqlError(`Unknown column '${s.col}' in 'field list'`, "schema");
              row[s.col] = evaluate(s.value, ctx);
            }
            affected++;
          }
        }
        results.push({ kind: "update", table: st.table, affected });
      }
    }
  } catch (e) {
    const err = e as SqlError;
    return { statements: results, error: { code: err.code ?? "syntax", message: err.message }, db: work };
  }
  return { statements: results, db: work };
}

/* ------------------------------------------------------------------ */
/* Query construction analysis                                         */
/* ------------------------------------------------------------------ */

export type SegmentClass = "template" | "data" | "injected" | "neutralized";
export interface Segment {
  text: string;
  cls: SegmentClass;
}

export const QUERY_PREFIX = "SELECT id, username, role FROM users WHERE username = '";
export const QUERY_MID = "' AND password = '";
export const QUERY_SUFFIX = "'";
export const PARAM_QUERY = "SELECT id, username, role FROM users WHERE username = ? AND password = ?";

export function buildConcatenated(username: string, password: string) {
  const sql = QUERY_PREFIX + username + QUERY_MID + password + QUERY_SUFFIX;
  const uStart = QUERY_PREFIX.length;
  const uEnd = uStart + username.length;
  const pStart = uEnd + QUERY_MID.length;
  const pEnd = pStart + password.length;
  return { sql, ranges: [[uStart, uEnd], [pStart, pEnd]] as [number, number][] };
}

/**
 * Classify every character of a concatenated query: did user input stay
 * inside a string literal (data), or did it become SQL syntax (injected)?
 */
export function analyzeConcatenation(username: string, password: string) {
  const { sql, ranges } = buildConcatenated(username, password);
  const rangeOf = (pos: number) => ranges.findIndex(([a, b]) => pos >= a && pos < b);
  const inInput = (pos: number) => rangeOf(pos) !== -1;
  let tokens: Token[] | null = null;
  try {
    tokens = tokenize(sql);
  } catch {
    tokens = null;
  }
  const classes: SegmentClass[] = [];
  if (!tokens) {
    // Unterminated literal: everything after the first input quote is broken structure.
    for (let i = 0; i < sql.length; i++) classes.push(inInput(i) ? "injected" : "template");
  } else {
    for (const tok of tokens) {
      const startsInInput = inInput(tok.start);
      const endsInInput = inInput(tok.end - 1);
      for (let p = tok.start; p < tok.end; p++) {
        if (inInput(p) && tok.type === "comment" && rangeOf(p) !== rangeOf(tok.start)) {
          // Input from another field swallowed by an attacker-opened comment.
          classes.push("neutralized");
        } else if (inInput(p)) {
          const confined = tok.type === "string" && !startsInInput && !endsInInput;
          const harmless = tok.type === "ws";
          classes.push(confined ? "data" : harmless && classes[classes.length - 1] === "data" ? "data" : "injected");
        } else {
          classes.push(tok.type === "comment" && startsInInput ? "neutralized" : "template");
        }
      }
    }
  }
  const segments: Segment[] = [];
  for (let i = 0; i < sql.length; i++) {
    const cls = classes[i];
    const last = segments[segments.length - 1];
    if (last && last.cls === cls) last.text += sql[i];
    else segments.push({ text: sql[i], cls });
  }
  const injected = classes.includes("injected");
  const firstInjected = classes.indexOf("injected");
  return { sql, segments, injected, firstInjected, tokenizes: !!tokens };
}
