/**
 * The star schema every chart runs against. One fact table of sales lines
 * and four dimensions. Field references in chart specs use the short table
 * alias, e.g. "store.region" or "sales.amount_cents".
 */

export type FieldType = "int" | "money" | "text" | "datekey";

export interface ColumnDef {
  name: string;
  type: FieldType;
  nullable: boolean;
}

export interface TableDef {
  alias: string;
  sqlName: string;
  key: string;
  columns: ColumnDef[];
}

const col = (name: string, type: FieldType, nullable = false): ColumnDef => ({ name, type, nullable });

export const FACT: TableDef = {
  alias: "sales",
  sqlName: "fact_sales",
  key: "sale_id",
  columns: [
    col("sale_id", "int"),
    col("date_key", "datekey"),
    col("store_id", "int"),
    col("product_id", "int"),
    col("customer_id", "int", true),
    col("channel", "text", true),
    col("units", "int"),
    col("amount_cents", "money"),
    col("discount_cents", "money", true),
  ],
};

export const DIMENSIONS: TableDef[] = [
  {
    alias: "store",
    sqlName: "dim_store",
    key: "store_id",
    columns: [col("store_id", "int"), col("region", "text"), col("country", "text"), col("city", "text", true)],
  },
  {
    alias: "product",
    sqlName: "dim_product",
    key: "product_id",
    columns: [
      col("product_id", "int"),
      col("category", "text"),
      col("subcategory", "text"),
      col("brand", "text", true),
      col("list_price_cents", "money"),
    ],
  },
  {
    alias: "customer",
    sqlName: "dim_customer",
    key: "customer_id",
    columns: [col("customer_id", "int"), col("segment", "text", true), col("signup_year", "int")],
  },
  {
    alias: "date",
    sqlName: "dim_date",
    key: "date_key",
    columns: [
      col("date_key", "datekey"),
      col("year", "int"),
      col("quarter", "int"),
      col("month", "int"),
      col("month_key", "int"),
      col("weekday", "int"),
    ],
  },
];

/** Fact column holding the foreign key for each dimension. */
export const FOREIGN_KEYS: Record<string, string> = {
  store: "store_id",
  product: "product_id",
  customer: "customer_id",
  date: "date_key",
};

export interface FieldInfo {
  ref: string;
  table: TableDef;
  column: ColumnDef;
  isFact: boolean;
}

const FIELD_INDEX = new Map<string, FieldInfo>();
for (const t of [FACT, ...DIMENSIONS]) {
  for (const c of t.columns) {
    FIELD_INDEX.set(`${t.alias}.${c.name}`, { ref: `${t.alias}.${c.name}`, table: t, column: c, isFact: t === FACT });
  }
}

export function field(ref: string): FieldInfo {
  const f = FIELD_INDEX.get(ref);
  if (!f) throw new Error(`unknown field "${ref}"`);
  return f;
}

export function hasField(ref: string): boolean {
  return FIELD_INDEX.has(ref);
}

export function allFields(): FieldInfo[] {
  return [...FIELD_INDEX.values()];
}

export function isNumeric(t: FieldType): boolean {
  return t === "int" || t === "money" || t === "datekey";
}
