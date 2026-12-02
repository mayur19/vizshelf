import { Dialect } from "../compile/types.js";
import { openMariadb } from "./mariadb.js";
import { openPostgres } from "./postgres.js";
import { openSqlite } from "./sqlite.js";
import { Db } from "./types.js";

export function openDb(d: Dialect): Promise<Db> {
  if (d === "postgres") return openPostgres();
  if (d === "mariadb") return openMariadb();
  return openSqlite();
}
