type Listener = (tables: ReadonlySet<string>) => void;

const listeners = new Set<Listener>();

/** Repositories call this after writing, so screens showing those tables reload. */
export function notifyTablesChanged(...tables: string[]): void {
  const changed = new Set(tables);
  for (const listener of listeners) listener(changed);
}

export function subscribeToTables(tables: readonly string[], onChange: () => void): () => void {
  const listener: Listener = (changed) => {
    if (tables.some((t) => changed.has(t))) onChange();
  };
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
