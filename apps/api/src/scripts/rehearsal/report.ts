import type { MergeResult } from './customer-merge.js';
import type { StockResult } from './stock-rules.js';
import type { Rejection } from './types.js';

export interface Reconciliation {
  banner: string;
  sections: { title: string; lines: string[] }[];
  /** Controls that did not agree. */
  failures: number;
}

const rows = (list: Rejection[]) => list.map((r) => `${r.table} ${r.key || '(blank)'}: ${r.reason}`);
const values = (counts: Record<string, number>) => Object.entries(counts).map(([value, n]) => `${value}: ${n}`);

/** Legacy ids, material codes and counts only: no names, account numbers or phone numbers, so a report can be shared. */
export function buildReport(stock: StockResult | null, merge: MergeResult | null, opts: { snapshotLabel?: string }): Reconciliation {
  const failures = stock?.controls.filter((c) => !c.ok).length ?? 0;
  const sections: Reconciliation['sections'] = [];
  const add = (title: string, lines: string[]) => sections.push({ title, lines: lines.length ? lines : ['none'] });

  if (!stock) add('Stock: not run', ['A file or header is missing.']);
  else {
    add('Stock: rows', Object.entries(stock.counts).map(([t, c]) => `${t}: input ${c.input} = accepted ${c.accepted} + rejected ${c.rejected} + review ${c.review}`));
    add('Stock: opening lines', [`${stock.lines.length} approved pairs of material and location with stock`]);
    add('Stock: controls', [...new Set(stock.controls.map((c) => c.name))].flatMap((name) => {
      const checks = stock.controls.filter((c) => c.name === name);
      const bad = checks.filter((c) => !c.ok);
      return [`${name}: ${checks.length} checked, ${bad.length} failed`, ...bad.map((c) => `  FAILED ${c.key}: expected ${c.expected}, actual ${c.actual}`)];
    }));
    add('Stock: rejected rows', rows(stock.rejected));
    add('Stock: rows that need review', rows(stock.needsReview));
    add('Stock: Values without a mapping (rows)', values(stock.unmapped));
  }

  if (!merge) add('Customers: not run', ['A file or header is missing.']);
  else {
    const review = merge.customers.filter((c) => c.needsReview);
    add('Customers: rows', Object.entries(merge.counts).map(([t, c]) => `${t}: input ${c.input} = created ${c.created} + merged ${c.merged} + rejected ${c.rejected}; flagged for review ${c.review}`));
    add('Customers: result', [`${merge.customers.length} customers, ${review.length} need review, ${merge.crosswalk.length} crosswalk entries`]);
    add('Customers: rejected rows', rows(merge.rejected));
    add('Customers: need review', review.map((c) => `${c.key}: ${c.reasons.join(', ')}${c.candidateKeys.length ? `; compare with ${c.candidateKeys.join(', ')}` : ''}`));
    add('Customers: subscriber_status_code values (rows)', values(merge.statusProfile));
    add('Customers: links', [`Clients with more than one subscriber (Q0007-2): ${merge.clientsWithManySubscribers.length}`, ...merge.clientsWithManySubscribers.map((id) => `  client ${id}`)]);
  }

  add('Not checked here', [
    'Compare every "input" figure with the row count taken from the legacy database.',
    'LEDGER_SUM shows only that running the import again adds nothing. It says nothing about the data.',
    'Units, categories, location types, crew links, customer and job order of installed serials, dates and addresses.',
    'Stock balance and stock view after a real import, and customers already in Nexus: both need a database.',
  ]);
  return {
    banner: opts.snapshotLabel
      ? `Rules rehearsal on snapshot "${opts.snapshotLabel}". Nothing was imported.`
      : 'This is a synthetic rules rehearsal, not real data. Nothing was imported.',
    sections,
    failures,
  };
}

export const renderReport = (r: Reconciliation) =>
  [r.banner, ...r.sections.flatMap((s) => ['', `== ${s.title}`, ...s.lines]), '', `Failed controls: ${r.failures}`].join('\n');
