/**
 * Small HTTP server for the chart builder. Charts are answered by the
 * reference evaluator over an in-memory dataset for now; answering from a
 * real database with the compiled SQL is VS-1004.
 */
import { createServer, IncomingMessage, ServerResponse, Server } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { compile } from "../compile/compile.js";
import { DIALECTS } from "../compile/types.js";
import { Dataset } from "../data/dataset.js";
import { allFields } from "../data/schema.js";
import { isNotImplemented, notImplemented } from "../notimpl.js";
import { evaluate } from "../ref/evaluate.js";
import { generateSpecs } from "../specgen/generate.js";
import { ChartSpec } from "../spec/types.js";
import { validate } from "../spec/validate.js";

const MAX_BODY = 256 * 1024;
const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".map": "application/json" };

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

async function body(req: IncomingMessage): Promise<unknown> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > MAX_BODY) throw new Error("body too large");
    chunks.push(c as Buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export interface ServerOptions {
  ds: Dataset;
  staticDirs: string[];
}

export function makeServer(opts: ServerOptions): Server {
  const sample = generateSpecs(1, 200);
  return createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    try {
      if (url.pathname === "/api/fields" && req.method === "GET") {
        return send(res, 200, allFields().map((f) => ({ ref: f.ref, type: f.column.type, nullable: f.column.nullable })));
      }
      if (url.pathname === "/api/specs" && req.method === "GET") {
        const fam = url.searchParams.get("family");
        return send(res, 200, sample.filter((s) => !fam || s.family === fam).slice(0, 50));
      }
      if (url.pathname === "/api/chart" && req.method === "POST") {
        const spec = (await body(req)) as ChartSpec;
        const errs = validate(spec);
        if (errs.length) return send(res, 400, { error: "invalid spec", details: errs });
        if (url.searchParams.get("source") === "db") notImplemented("VS-1004", "answering charts from a database");
        const t0 = performance.now();
        const result = evaluate(opts.ds, spec);
        const elapsedMs = performance.now() - t0;
        const sql: Record<string, string> = {};
        for (const d of DIALECTS) {
          try {
            sql[d] = compile(spec, d).sql;
          } catch (err) {
            if (!isNotImplemented(err)) throw err;
            sql[d] = `-- ${err.message}`;
          }
        }
        return send(res, 200, { result, sql, elapsedMs });
      }
      if (req.method === "GET" && !url.pathname.startsWith("/api/")) return serveStatic(res, opts.staticDirs, url.pathname);
      return send(res, 404, { error: "not found" });
    } catch (err) {
      if (isNotImplemented(err)) return send(res, 501, { error: err.message, task: err.task });
      return send(res, 400, { error: (err as Error).message });
    }
  });
}

async function serveStatic(res: ServerResponse, dirs: string[], path: string): Promise<void> {
  const rel = normalize(path === "/" ? "/index.html" : path).replace(/^(\.\.[/\\])+/, "");
  for (const dir of dirs) {
    try {
      const data = await readFile(join(dir, rel));
      res.writeHead(200, { "content-type": TYPES[extname(rel)] ?? "application/octet-stream" });
      res.end(data);
      return;
    } catch {
      // try the next directory
    }
  }
  send(res, 404, { error: "not found" });
}
