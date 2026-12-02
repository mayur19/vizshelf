import { Dataset } from "../data/dataset.js";
import { Dialect } from "../compile/types.js";

export interface Db {
  dialect: Dialect;
  /** Loads the dataset, replacing whatever was there. */
  load(ds: Dataset): Promise<void>;
  /** Runs a query and returns rows as arrays in select-list order. */
  query(sql: string, params: (number | string)[]): Promise<unknown[][]>;
  close(): Promise<void>;
}

/** Why a database could not be used; the runner reports these instead of failing hard. */
export class DbUnavailable extends Error {
  constructor(readonly dialect: Dialect, reason: string) {
    super(`${dialect} unavailable: ${reason}`);
    this.name = "DbUnavailable";
  }
}
