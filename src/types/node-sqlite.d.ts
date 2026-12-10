declare module 'node:sqlite' {
  export interface StatementResultingChanges {
    changes: number | bigint;
    lastInsertRowid: number | bigint;
  }

  export class StatementSync {
    all(...params: Array<string | number | bigint | Uint8Array | null>): Array<Record<string, any>>;
    get(...params: Array<string | number | bigint | Uint8Array | null>): Record<string, any> | undefined;
    run(...params: Array<string | number | bigint | Uint8Array | null>): StatementResultingChanges;
  }

  export class DatabaseSync {
    constructor(location: string, options?: { open?: boolean; readOnly?: boolean });
    exec(sql: string): void;
    prepare(sql: string): StatementSync;
    close(): void;
  }
}
