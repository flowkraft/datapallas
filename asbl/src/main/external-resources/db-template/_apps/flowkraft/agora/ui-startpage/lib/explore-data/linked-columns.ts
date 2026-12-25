// A column of a linked table in a question: "the country of the order's customer". The question keeps it once, with a name of its own and the way
// to it, as it keeps a calculated column, and says that name wherever it filters, groups, sums or sorts.
//
// The way is kept as it was found (`linked-tables.ts`), and not looked for again: a saved canvas asks tomorrow what it asked today, also when
// a table came to the database meanwhile and a guess would come out differently.

/** One step from a table to another: the columns `from` of the table before are the `key` of the other, pair by pair. */
export interface Link {
  from: string[];
  table: string;
  /** Only when it is not the default schema of the connection, as everywhere. */
  tableSchema?: string;
  key: string[];
}

export interface LinkedColumn {
  /** What the question and its answer call it: `customer_country`. */
  name: string;
  /** What its own table calls it: `country`. */
  column: string;
  /** From the table of the question to the one that has the column. */
  way: Link[];
}
