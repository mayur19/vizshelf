// Chart builder: drag fields onto two shelves, ask the server, draw a bar chart.
// Everything beyond one dimension and simple bars is in docs/TASKS.md (M11).

interface FieldInfo { ref: string; type: string; nullable: boolean }
interface Measure { name: string; agg: string; field?: string }
interface Result { columns: string[]; kinds: string[]; rows: (string | null)[][] }

const dims: string[] = [];
const measures: Measure[] = [];
const AGGS = ["sum", "avg", "count", "count_distinct", "min", "max"];

const $ = (id: string) => document.getElementById(id)!;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}

async function loadFields(): Promise<void> {
  const fields = (await (await fetch("/api/fields")).json()) as FieldInfo[];
  const box = $("fields");
  for (const f of fields) {
    const d = el("div", { className: "field", draggable: true }, f.ref, " ", el("small", {}, f.type));
    d.addEventListener("dragstart", (ev) => ev.dataTransfer!.setData("text/plain", JSON.stringify(f)));
    box.append(d);
  }
}

function setupDrop(node: HTMLElement): void {
  node.addEventListener("dragover", (ev) => { ev.preventDefault(); node.classList.add("over"); });
  node.addEventListener("dragleave", () => node.classList.remove("over"));
  node.addEventListener("drop", (ev) => {
    ev.preventDefault();
    node.classList.remove("over");
    const f = JSON.parse(ev.dataTransfer!.getData("text/plain")) as FieldInfo;
    if (node.dataset.shelf === "dims") {
      if (!dims.includes(f.ref)) dims.push(f.ref);
    } else {
      const numeric = f.type !== "text";
      measures.push({ name: `m${measures.length}`, agg: numeric ? "sum" : "count_distinct", field: f.ref });
    }
    renderShelves();
    void run();
  });
}

function renderShelves(): void {
  $("dims").replaceChildren(...dims.map((d, i) => {
    const x = el("button", { textContent: "×" });
    x.onclick = () => { dims.splice(i, 1); renderShelves(); void run(); };
    return el("span", { className: "pill" }, d, x);
  }));
  $("measures").replaceChildren(...measures.map((m, i) => {
    const sel = document.createElement("select");
    for (const a of AGGS) {
      const o = document.createElement("option");
      o.value = a;
      o.textContent = a;
      o.selected = a === m.agg;
      sel.append(o);
    }
    sel.onchange = () => { m.agg = sel.value; void run(); };
    const x = el("button", { textContent: "×" });
    x.onclick = () => { measures.splice(i, 1); renderShelves(); void run(); };
    return el("span", { className: "pill" }, sel, m.field ?? "*", x);
  }));
}

async function run(): Promise<void> {
  if (measures.length === 0) return;
  const spec = { version: 1, id: "ui", mark: "bar", dimensions: dims.map((field) => ({ field })), measures };
  const res = await fetch("/api/chart", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(spec) });
  const body = await res.json();
  if (!res.ok) { $("status").textContent = body.error + (body.details ? `: ${body.details.join("; ")}` : ""); return; }
  draw(body.result as Result);
  $("sql").textContent = Object.entries(body.sql as Record<string, string>).map(([d, s]) => `-- ${d}\n${s}`).join("\n\n");
  $("status").textContent = `${body.result.rows.length} rows in ${(body.elapsedMs as number).toFixed(1)} ms (reference evaluator)`;
}

function draw(r: Result): void {
  const chart = $("chart");
  const nd = dims.length;
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  const values = r.rows.map((row) => Number(row[nd] ?? 0));
  const max = Math.max(1, ...values);
  const barH = 18, labelW = 160, width = 640;
  svg.setAttribute("width", String(labelW + width + 80));
  svg.setAttribute("height", String(r.rows.length * (barH + 4) + 10));
  r.rows.slice(0, 200).forEach((row, i) => {
    const y = i * (barH + 4);
    const label = document.createElementNS(svgNS, "text");
    label.setAttribute("x", "0"); label.setAttribute("y", String(y + 13));
    label.textContent = nd ? row.slice(0, nd).map((v) => v ?? "(null)").join(" · ") : "(all)";
    const rect = document.createElementNS(svgNS, "rect");
    rect.setAttribute("x", String(labelW)); rect.setAttribute("y", String(y));
    rect.setAttribute("height", String(barH)); rect.setAttribute("width", String((values[i]! / max) * width));
    rect.setAttribute("fill", "#2f6fdf");
    const val = document.createElementNS(svgNS, "text");
    val.setAttribute("x", String(labelW + (values[i]! / max) * width + 6)); val.setAttribute("y", String(y + 13));
    val.textContent = row[nd] ?? "null";
    svg.append(label, rect, val);
  });
  const table = el("table", {}, el("tr", {}, ...r.columns.map((c) => el("th", {}, c))));
  for (const row of r.rows.slice(0, 50)) table.append(el("tr", {}, ...row.map((v) => el("td", {}, v ?? "null"))));
  chart.replaceChildren(svg, table);
}

setupDrop($("dims"));
setupDrop($("measures"));
void loadFields();
