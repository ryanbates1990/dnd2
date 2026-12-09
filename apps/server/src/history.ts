import { and, count, desc, eq, gt, inArray, lt, max, sql } from 'drizzle-orm';
import type { ChangesetDto } from '@dnd/shared';
import type { Db } from './db/db';
import {
  type RevisionRow,
  changesets,
  entities,
  hexes,
  maps,
  revisions,
  storySeeds,
} from './models';

/**
 * Per-world undo log. Live tables stay plain current-state tables (reads never touch history);
 * every tracked write also records a before/after row image under a changeset. Undo and rollback
 * apply the `before` images in reverse and are themselves recorded as changesets, so redo works.
 *
 * Deliberately app-level (no SQLite triggers) so it ports to Postgres unchanged.
 */

export const TRACKED = { maps, hexes, entities, story_seeds: storySeeds } as const;
export type TrackedName = keyof typeof TRACKED;
type Row<N extends TrackedName> = (typeof TRACKED)[N]['$inferSelect'];
type NewRow<N extends TrackedName> = (typeof TRACKED)[N]['$inferInsert'];

/** Columns that never take part in conflict checks and are never restored by undo. */
const UNTRACKED: Record<TrackedName, string[]> = {
  maps: ['rev'],
  hexes: ['rev', 'revealed'], // fog-of-war is play-time state, not an authoring change
  entities: ['rev'],
  story_seeds: ['rev'],
};

export const DEFAULT_MAX_CHANGESETS = 20;

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
// Drizzle's per-table generics don't compose over a runtime table name; the public API is typed.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyTable = any;

export class ConflictError extends Error {}

/** What a `mutate` callback can do. Every write through it is recorded. */
export interface Tracker {
  insert<N extends TrackedName>(name: N, values: NewRow<N>): Promise<Row<N>>;
  insertMany<N extends TrackedName>(name: N, values: NewRow<N>[]): Promise<Row<N>[]>;
  /**
   * `expectedRev` is checked against the row as read inside the transaction; a mismatch throws
   * `ConflictError` and rolls the whole mutation back.
   */
  update<N extends TrackedName>(
    name: N,
    id: number,
    set: Partial<NewRow<N>>,
    opts?: { expectedRev?: number },
  ): Promise<Row<N> | undefined>;
  /**
   * Deletes rows, recording their images so undo can re-insert them. Undo re-inserts in the
   * reverse of the order recorded, so delete rows that others point at last (hexes, then the
   * maps they sit on, then entities), and clear circular links with `update` first.
   */
  deleteMany<N extends TrackedName>(name: N, ids: number[]): Promise<void>;
}

interface Meta {
  label: string;
  authorId?: number | null;
  pinned?: boolean;
  undoes?: number | null;
  /** Create the changeset even if nothing was written (save points). */
  force?: boolean;
}

const canon = (row: Record<string, unknown>, ignore: string[]) =>
  JSON.stringify(
    Object.keys(row)
      .filter((k) => !ignore.includes(k))
      .sort()
      .map((k) => [k, row[k]]),
  );

const omit = (row: Record<string, unknown>, keys: string[]) =>
  Object.fromEntries(Object.entries(row).filter(([k]) => !keys.includes(k)));

export type HistoryResult<T = { seq: number }> =
  ({ ok: true } & T) | { ok: false; kind: 'not_found' | 'conflict' | 'pruned'; error: string };

export function createHistory(db: Db, opts: { maxChangesets?: number } = {}) {
  const maxChangesets = opts.maxChangesets ?? DEFAULT_MAX_CHANGESETS;

  async function run<T>(
    worldId: number,
    meta: Meta,
    body: (tx: Tx, tracker: Tracker, record: Recorder) => Promise<T>,
  ): Promise<{ result: T; seq: number | null }> {
    return db.transaction(async (tx) => {
      const st = { id: null as number | null, seq: null as number | null };
      const ensure = async (): Promise<number> => {
        if (st.id != null) return st.id;
        const last = (
          await tx
            .select({ m: max(changesets.seq) })
            .from(changesets)
            .where(eq(changesets.worldId, worldId))
        )[0];
        st.seq = (last?.m ?? 0) + 1;
        const [cs] = await tx
          .insert(changesets)
          .values({
            worldId,
            seq: st.seq,
            label: meta.label,
            authorId: meta.authorId ?? null,
            pinned: meta.pinned ?? false,
            undoes: meta.undoes ?? null,
          })
          .returning({ id: changesets.id });
        st.id = cs!.id;
        return st.id;
      };

      const record: Recorder = async (entries) => {
        if (entries.length === 0) return;
        const changesetId = await ensure();
        for (let i = 0; i < entries.length; i += 100) {
          await tx.insert(revisions).values(
            entries.slice(i, i + 100).map((e) => ({
              changesetId,
              tableName: e.name,
              rowId: e.id,
              before: e.before ? JSON.stringify(e.before) : null,
              after: e.after ? JSON.stringify(e.after) : null,
            })),
          );
        }
      };

      const tracker: Tracker = {
        async insert(name, values) {
          const [row] = await insertTracked(tx, record, name, [values]);
          return row as never;
        },
        async insertMany(name, values) {
          return insertTracked(tx, record, name, values) as never;
        },
        async update(name, id, set, opts) {
          const t: AnyTable = TRACKED[name];
          const before = (await tx.select().from(t).where(eq(t.id, id)).limit(1))[0];
          if (!before) return undefined;
          if (opts?.expectedRev !== undefined && opts.expectedRev !== before.rev) {
            throw new ConflictError(`${name} ${id} was changed since revision ${opts.expectedRev}`);
          }
          const [after] = (await tx
            .update(t)
            .set({ ...set, rev: sql`${t.rev} + 1` })
            .where(eq(t.id, id))
            .returning()) as Record<string, unknown>[];
          await record([{ name, id, before, after: after! }]);
          return after as never;
        },
        async deleteMany(name, ids) {
          const t: AnyTable = TRACKED[name];
          for (let i = 0; i < ids.length; i += 100) {
            const chunk = ids.slice(i, i + 100);
            const before = (await tx.select().from(t).where(inArray(t.id, chunk))) as Record<
              string,
              unknown
            >[];
            await tx.delete(t).where(inArray(t.id, chunk));
            await record(
              before.map((row) => ({ name, id: row.id as number, before: row, after: null })),
            );
          }
        },
      };

      const result = await body(tx, tracker, record);
      if (meta.force) await ensure();
      if (st.id != null) await prune(tx, worldId);
      return { result, seq: st.seq };
    });
  }

  type Recorder = (
    entries: {
      name: TrackedName;
      id: number;
      before: Record<string, unknown> | null;
      after: Record<string, unknown> | null;
    }[],
  ) => Promise<void>;

  async function insertTracked(
    tx: Tx,
    record: Recorder,
    name: TrackedName,
    values: Record<string, unknown>[],
  ) {
    const t: AnyTable = TRACKED[name];
    const out: Record<string, unknown>[] = [];
    // Chunked to stay under SQLite's bound-parameter limit.
    for (let i = 0; i < values.length; i += 50) {
      const rows = (await tx
        .insert(t)
        .values(values.slice(i, i + 50))
        .returning()) as Record<string, unknown>[];
      out.push(...rows);
    }
    await record(out.map((after) => ({ name, id: after.id as number, before: null, after })));
    return out;
  }

  /** Keep the newest `maxChangesets` unpinned changesets; pinned save points are never pruned. */
  async function prune(tx: Tx, worldId: number) {
    const cutoff = (
      await tx
        .select({ seq: changesets.seq })
        .from(changesets)
        .where(and(eq(changesets.worldId, worldId), eq(changesets.pinned, false)))
        .orderBy(desc(changesets.seq))
        .limit(1)
        .offset(maxChangesets - 1)
    )[0];
    if (!cutoff) return;
    await tx
      .delete(changesets)
      .where(
        and(
          eq(changesets.worldId, worldId),
          eq(changesets.pinned, false),
          lt(changesets.seq, cutoff.seq),
        ),
      );
  }

  /** Apply the `before` images of `revs` (already ordered newest-first), recording the reversal. */
  async function reverse(tx: Tx, record: Recorder, revs: RevisionRow[]) {
    for (const rev of revs) {
      const name = rev.tableName as TrackedName;
      const t: AnyTable = TRACKED[name];
      const ignore = UNTRACKED[name];
      const before = rev.before ? (JSON.parse(rev.before) as Record<string, unknown>) : null;
      const after = rev.after ? (JSON.parse(rev.after) as Record<string, unknown>) : null;
      const current = (await tx.select().from(t).where(eq(t.id, rev.rowId)).limit(1))[0] as
        Record<string, unknown> | undefined;
      const where = `${name} #${rev.rowId}`;

      try {
        if (after === null) {
          if (current)
            throw new ConflictError(`${where} exists again; it was deleted by this change`);
          await tx.insert(t).values(before!);
          await record([{ name, id: rev.rowId, before: null, after: before }]);
        } else {
          if (!current) throw new ConflictError(`${where} no longer exists`);
          if (canon(current, ignore) !== canon(after, ignore)) {
            throw new ConflictError(`${where} was changed after this change`);
          }
          if (before === null) {
            await tx.delete(t).where(eq(t.id, rev.rowId));
            await record([{ name, id: rev.rowId, before: current, after: null }]);
          } else {
            const [restored] = (await tx
              .update(t)
              .set({ ...omit(before, [...ignore, 'id']), rev: sql`${t.rev} + 1` })
              .where(eq(t.id, rev.rowId))
              .returning()) as Record<string, unknown>[];
            await record([{ name, id: rev.rowId, before: current, after: restored! }]);
          }
        }
      } catch (e) {
        if (e instanceof ConflictError) throw e;
        throw new ConflictError(`Cannot restore ${where}: ${(e as Error).message}`);
      }
    }
  }

  const revisionsOf = (tx: Tx, changesetIds: number[]) =>
    changesetIds.length === 0
      ? Promise.resolve([] as RevisionRow[])
      : tx
          .select()
          .from(revisions)
          .where(inArray(revisions.changesetId, changesetIds))
          .orderBy(desc(revisions.id));

  async function guard(fn: () => Promise<HistoryResult>): Promise<HistoryResult> {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof ConflictError) return { ok: false, kind: 'conflict', error: e.message };
      throw e;
    }
  }

  return {
    /** Run `fn`, recording every tracked write as one changeset (none if nothing was written). */
    mutate<T>(
      worldId: number,
      label: string,
      fn: (t: Tracker) => Promise<T>,
      meta: Omit<Meta, 'label'> = {},
    ) {
      return run(worldId, { label, ...meta }, (_tx, tracker) => fn(tracker));
    },

    /** Mark the current state as a named version that pruning never removes. */
    async savePoint(worldId: number, label: string): Promise<{ seq: number }> {
      const { seq } = await run(worldId, { label, pinned: true, force: true }, async () => {});
      return { seq: seq! };
    },

    /** Reverse a single changeset. Fails (changing nothing) if its rows were edited since. */
    undo(worldId: number, seq: number): Promise<HistoryResult> {
      return guard(async () => {
        const cs = (
          await db
            .select()
            .from(changesets)
            .where(and(eq(changesets.worldId, worldId), eq(changesets.seq, seq)))
            .limit(1)
        )[0];
        if (!cs) return { ok: false, kind: 'not_found', error: `No version ${seq}` };
        const out = await run(
          worldId,
          { label: `Undo: ${cs.label}`, undoes: seq },
          async (tx, _t, record) => reverse(tx, record, await revisionsOf(tx, [cs.id])),
        );
        return { ok: true, seq: out.seq ?? seq };
      });
    },

    /** Return to the state right after version `targetSeq`, as one new changeset. */
    rollbackTo(worldId: number, targetSeq: number): Promise<HistoryResult> {
      return guard(async () => {
        const newer = await db
          .select()
          .from(changesets)
          .where(and(eq(changesets.worldId, worldId), gt(changesets.seq, targetSeq)))
          .orderBy(desc(changesets.seq));
        if (newer.length === 0)
          return { ok: false, kind: 'not_found', error: 'Nothing to roll back' };
        // The changesets right after the target must all still exist, with no pruned gaps.
        const contiguous =
          newer[newer.length - 1]!.seq === targetSeq + 1 &&
          newer.every((c, i) => c.seq === newer[0]!.seq - i);
        if (!contiguous) {
          return {
            ok: false,
            kind: 'pruned',
            error: `Version ${targetSeq} is no longer in history`,
          };
        }
        const out = await run(
          worldId,
          { label: `Rollback to version ${targetSeq}`, undoes: targetSeq },
          async (tx, _t, record) => {
            for (const cs of newer) await reverse(tx, record, await revisionsOf(tx, [cs.id]));
          },
        );
        return { ok: true, seq: out.seq ?? targetSeq };
      });
    },

    async list(worldId: number, limit = 50): Promise<ChangesetDto[]> {
      const rows = await db
        .select({
          seq: changesets.seq,
          label: changesets.label,
          pinned: changesets.pinned,
          undoes: changesets.undoes,
          createdAt: changesets.createdAt,
          changes: count(revisions.id),
        })
        .from(changesets)
        .leftJoin(revisions, eq(revisions.changesetId, changesets.id))
        .where(eq(changesets.worldId, worldId))
        .groupBy(changesets.id)
        .orderBy(desc(changesets.seq))
        .limit(limit);
      return rows;
    },
  };
}

export type History = ReturnType<typeof createHistory>;
