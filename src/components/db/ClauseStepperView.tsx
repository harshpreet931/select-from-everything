"use client";

import { Fragment, useEffect, useMemo, useRef, type ReactNode } from "react";
import { StepControls, useStepper } from "@/components/viz/stepper";
import { Dot, useDotMotion, Narration, ResultTable, Sql, SqlPanel, clauseRanges, distinctOnKey, distinctRange, fmt, foldGaps, foldRows, ring, tint, useReducedMotion, type Cell, type Column } from "@/components/figures/kit";

// the client half of <ClauseStepper> (ClauseStepper.tsx is the part mdx uses): it gets only
// the stages and a provenance line, never a whole capture.
//
// the logical order of a query, one clause at a time. every clause takes a table and hands
// a table to the next. the active clause is hot in the sql; rows a clause removes stay on
// screen struck through for that step and are gone in the next; GROUP BY buckets alternate
// a neutral tint. stages are real prefix queries (pgtrace @stages), so the counts are real.

export type Stage = {
  clause: string;
  columns: Column[];
  rows: Cell[][];
  note?: ReactNode;
  /** the prefix query that produced this table (pgtrace @stages records it) */
  sql?: string;
  /** rows of the previous stage to draw struck through. default: the previous rows missing here,
   *  when this stage's rows all come from the previous one. [] draws this stage's own table */
  drop?: number[];
  group?: string | number;
  /** column types parallel to string columns (stagesOf passes them): drawn in the header like ResultTable */
  types?: string[];
};

const colName = (c: Column) => (typeof c === "string" ? c : c.name);
const keyOf = (r: Cell[]) => JSON.stringify(r.map((c) => (c !== null && typeof c === "object" ? c.v : c)).map((v) => (v === null ? null : String(v))));
const sameCols = (a: Column[], b: Column[]) => a.length === b.length && a.every((c, i) => colName(c) === colName(b[i]));

/** rows of prev that are not in cur (multiset difference), by index. null when cur has rows prev
 *  doesn't: then the clause made a new table (a recursive step, a set operation), it didn't filter */
function dropped(prev: Cell[][], cur: Cell[][]): number[] | null {
  const left = new Map<string, number>();
  for (const r of cur) left.set(keyOf(r), (left.get(keyOf(r)) ?? 0) + 1);
  const out: number[] = [];
  prev.forEach((r, i) => {
    const k = keyOf(r);
    const n = left.get(k) ?? 0;
    if (n > 0) left.set(k, n - 1);
    else out.push(i);
  });
  for (const n of left.values()) if (n > 0) return null;
  return out;
}

function groupKey(sql: string): string | undefined {
  const g = clauseRanges(sql).find((c) => c.clause === "GROUP BY");
  if (!g) return undefined;
  return sql
    .slice(g.from, g.to)
    .replace(/^GROUP\s+BY\s+/i, "")
    .split(",")[0]
    ?.trim()
    .replace(/^"|"$/g, "");
}

function aliases(sql: string): string[] {
  const s = clauseRanges(sql).find((c) => c.clause === "SELECT");
  if (!s) return [];
  return [...sql.slice(s.from, s.to).matchAll(/\bAS\s+("?)([A-Za-z_][\w]*)\1/gi)].map((m) => m[2]);
}

/** what step k draws: the previous table with this clause's removals struck, or the new table */
function display(stages: Stage[], k: number): { columns: Column[]; rows: Cell[][]; ghosts: number[] } {
  const st = stages[k];
  const prev = k > 0 ? stages[k - 1] : undefined;
  if (prev && sameCols(prev.columns, st.columns)) {
    const d = st.drop ?? dropped(prev.rows, st.rows) ?? [];
    if (d.length) return { columns: prev.columns, rows: prev.rows, ghosts: d };
  }
  return { columns: st.columns, rows: st.rows, ghosts: [] };
}

const TRAY_ROWS = 12;
const TRAY_COLS = 6;

/**
 * one station of the line as a tray of dots: a row of dots per row of the table (folded to 12
 * dot rows when there are more), a dot per column (up to 6). rows this clause throws out are
 * hollow rings: they drain when you step onto the clause, and are gone from the next tray.
 */
function Tray({ rows, cols, ghosts, on, past, i }: { rows: number; cols: number; ghosts: Set<number>; on: boolean; past: boolean; i: number }) {
  const p = 6.5;
  const R = Math.min(rows, TRAY_ROWS);
  const C = Math.max(1, Math.min(cols, TRAY_COLS));
  const H = TRAY_ROWS * p;
  return (
    <svg width={TRAY_COLS * p} height={H} viewBox={`0 0 ${TRAY_COLS * p} ${H}`} className="df block overflow-visible" aria-hidden>
      <g className="df-lit">
        {Array.from({ length: R }, (_, j) => {
          const row = rows <= TRAY_ROWS ? j : Math.floor((j * rows) / R);
          const out = ghosts.has(row);
          return Array.from({ length: C }, (_, c) => (
            <Dot
              key={`${j}-${c}`}
              cx={(TRAY_COLS - C) * (p / 2) + c * p + p / 2}
              cy={H - (R - j) * p + p / 2}
              p={p}
              t={out ? "faint" : on ? "hot" : past ? "dot" : "faint"}
              k={out ? "ring" : "fill"}
              o={out ? 1 : 0.8 + (((j * 7 + c * 3) % 5) / 5) * 0.2}
              g={out ? `out${i}` : `in${i}`}
              step={j}
            />
          ));
        })}
      </g>
    </svg>
  );
}

const Chevron = () => (
  <svg width="10" height="12" viewBox="0 0 10 12" aria-hidden className="block">
    <path d="M3 2 L7 6 L3 10" fill="none" stroke="var(--edge)" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export function ClauseStepperView({
  sql,
  stages,
  maxRows = 10,
  start = 0,
  provenance,
}: {
  sql: string;
  stages: Stage[];
  maxRows?: number;
  start?: number;
  provenance?: ReactNode;
}) {
  const reduce = useReducedMotion();
  const s = useStepper(Math.max(1, stages.length), { interval: 2200, start });
  // stepping onto a clause that filters: its thrown-out rows drain to rings, top to bottom, and
  // the kept rows light up hot as the clause takes the table
  const m = useDotMotion<HTMLOListElement>();
  const lastK = useRef<number | null>(null);
  useEffect(() => {
    const k = Math.min(s.i, stages.length - 1);
    const before = lastK.current;
    lastK.current = k;
    if (before === null || before === k) return;
    m.cancel();
    m.drain(m.q(`[data-g="out${k}"]`), { order: "step", stagger: 22, dur: 650 });
    m.light(m.q(`[data-g="in${k}"]`), { order: "step", stagger: 9, dur: 300, delay: 60 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.i]);
  const ranges = useMemo(() => clauseRanges(sql), [sql]);
  const gk = useMemo(() => groupKey(sql), [sql]);
  const dk = useMemo(() => distinctOnKey(sql), [sql]);
  const dr = useMemo(() => distinctRange(sql), [sql]);
  const names = useMemo(() => aliases(sql), [sql]);

  if (!stages.length) return null;
  const k = Math.min(s.i, stages.length - 1);
  const st = stages[k];
  const prev = k > 0 ? stages[k - 1] : undefined;
  const { columns, rows, ghosts } = display(stages, k);
  const upper = st.clause.toUpperCase();
  // shade runs of equal values: the stage's own group, GROUP BY's key, or DISTINCT ON's first key
  // (on the ORDER BY that lines the groups up, and on DISTINCT ON itself)
  const has = (c?: string) => !!c && columns.some((x) => colName(x) === c);
  const distinctOnStep = upper === "DISTINCT ON" || (upper === "ORDER BY" && stages.some((x) => x.clause.toUpperCase() === "DISTINCT ON"));
  const grouped =
    st.group ?? ((upper === "GROUP BY" || upper === "HAVING") && has(gk) ? gk : distinctOnStep && has(dk) ? dk : undefined);
  const kept = rows.length - ghosts.length;
  const range = upper.startsWith("DISTINCT") && dr ? dr : ranges.find((r) => r.clause === upper);
  const marks = range ? [{ from: range.from, to: range.to, tone: "hot" as const }] : [];

  const groups = (rs: Cell[][], col?: string | number) => {
    if (col == null) return 0;
    const j = typeof col === "number" ? col : st.columns.findIndex((c) => colName(c) === col);
    return new Set(rs.map((r) => JSON.stringify(r[j] !== null && typeof r[j] === "object" ? (r[j] as { v: unknown }).v : r[j]))).size;
  };

  const auto = (): ReactNode => {
    if (upper === "FROM") return `FROM: ${fmt(st.rows.length)} rows, ${st.columns.length} columns. every clause after this one takes a table like this and hands a table on.`;
    if (upper === "WHERE") return `WHERE kept ${fmt(kept)} of ${fmt(rows.length)} rows. it looks at one row at a time: no groups exist yet, and neither do the SELECT aliases.`;
    if (upper === "GROUP BY")
      return `GROUP BY ${gk ?? ""}: the same ${fmt(st.rows.length)} rows, now in ${groups(st.rows, grouped)} buckets. each bucket will turn into one row.`;
    if (upper === "HAVING") return `HAVING kept ${groups(st.rows, grouped)} of ${groups(prev?.rows ?? [], grouped)} groups (${fmt(st.rows.length)} rows). it filters whole groups, after grouping.`;
    if (upper === "SELECT")
      return `SELECT: one row per group, ${st.columns.length} columns.${names.length ? ` the names ${names.join(" and ")} exist from here on.` : ""}`;
    if (upper === "ORDER BY") return `ORDER BY sorts the ${fmt(st.rows.length)} rows. it runs after SELECT, so it can use the aliases.`;
    if (upper === "LIMIT") return `LIMIT kept ${fmt(kept)} of ${fmt(rows.length)} rows. it's the very last step.`;
    return `${st.clause}: ${fmt(st.rows.length)} rows.`;
  };

  // a stable height: the tallest table any step will draw (folded rows plus their "… n more" lines)
  const tallest = Math.max(
    ...stages.map((_, i) => {
      const d = display(stages, i);
      const v = foldRows(d.rows.length, maxRows, d.ghosts);
      return v.length + foldGaps(d.rows.length, v).length;
    }),
  );

  return (
    <div {...s.keys} className="@container grid min-w-0 gap-4 outline-none grid-cols-[minmax(0,1fr)]" aria-label="the clauses of a query, in the order they run">
      <SqlPanel code={sql} marks={marks} file="query.sql" right={`step ${k + 1}: ${st.clause}`} />

      <ol ref={m.ref} className="flex flex-wrap items-end gap-x-0.5 gap-y-3 text-11" aria-label="logical order">
        {stages.map((x, i) => {
          const d = display(stages, i);
          return (
            <Fragment key={i}>
              {i > 0 && (
                <li aria-hidden className="pb-[30px]">
                  <Chevron />
                </li>
              )}
              <li>
                <button
                  type="button"
                  onClick={() => s.go(i)}
                  aria-current={i === k ? "step" : undefined}
                  aria-label={`${x.clause}: ${x.rows.length} rows, ${x.columns.length} columns${d.ghosts.length ? `, ${d.ghosts.length} thrown out` : ""}`}
                  className="flex min-h-[44px] flex-col items-center gap-1 rounded-md px-1.5 pt-1 pb-1 transition-[box-shadow,background-color,color] duration-200 ease-sfe"
                  style={{
                    boxShadow: i === k ? ring("hot") : undefined,
                    background: i === k ? tint("hot", 7) : undefined,
                    color: i === k ? "var(--hot)" : i < k ? "var(--ink)" : "var(--faint)",
                  }}
                >
                  <span className="leading-[16px] whitespace-nowrap">{x.clause}</span>
                  <Tray rows={d.rows.length} cols={d.columns.length} ghosts={new Set(d.ghosts)} on={i === k} past={i < k} i={i} />
                  <span className="text-[10px] leading-3 text-faint tabular">
                    {x.rows.length}×{x.columns.length}
                  </span>
                </button>
              </li>
            </Fragment>
          );
        })}
      </ol>

      <div style={{ minHeight: `${tallest * 29 + 62}px` }}>
        <ResultTable
          key={reduce ? "r" : k}
          columns={columns}
          rows={rows}
          ghostRows={ghosts}
          focusRows={ghosts}
          group={grouped}
          maxRows={maxRows}
          dense
          caption={`the table after ${st.clause}`}
          footer={
            ghosts.length ? (
              <>
                {fmt(kept)} rows kept, <span className="line-through">{fmt(ghosts.length)}</span> removed
              </>
            ) : (
              "auto"
            )
          }
        />
      </div>

      <Narration minLines={2}>{st.note || auto()}</Narration>
      {st.sql ? (
        <details className="text-11">
          <summary className="cursor-pointer text-faint select-none hover:text-ink">the query that produced this table</summary>
          <div className="mt-1.5 overflow-x-auto rounded-md bg-well px-3 py-2 whitespace-pre-wrap shadow-[inset_0_0_0_1px_var(--line)]">
            <Sql code={st.sql} />
          </div>
        </details>
      ) : null}
      <StepControls s={s} label="clause" compact={reduce} />
      {provenance != null && provenance !== "" ? typeof provenance === "string" ? <div className="text-right text-[10px] leading-4 text-faint">{provenance}</div> : provenance : null}
    </div>
  );
}
