import { ColKind } from "../ref/decimal.js";

export type Dialect = "postgres" | "mariadb" | "sqlite";
export const DIALECTS: Dialect[] = ["postgres", "mariadb", "sqlite"];

export interface CompiledQuery {
  dialect: Dialect;
  sql: string;
  params: (number | string)[];
  /** Output columns in order, with the kind used to canonicalise each value. */
  columns: string[];
  kinds: ColKind[];
}
