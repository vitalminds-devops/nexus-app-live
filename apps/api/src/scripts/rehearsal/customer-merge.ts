// The merge order of decision 0007 as pure functions, following docs/plan/CUSTOMER-MERGE-IMPORTER.md.
// A name alone never merges: 0007 step 3 contradicts itself there, and the stricter sentence wins.
import { normalizeName, normalizeText, type CustomerStatus } from '@nexus/shared';
import { fold, mapped, tally, type LegacyMap, type Rejection, type Row } from './types.js';

export interface SourceRef {
  system: 'CRM' | 'INVENTORY';
  table: 'subscribers' | 'clients';
  id: string;
}

export interface MergedCustomer {
  /** `<system>:<table>:<legacy id>` of the row that created it. */
  key: string;
  /** UNMAPPED: no approved Nexus status, so this customer could not be written yet. */
  status: CustomerStatus | 'UNMAPPED';
  needsReview: boolean;
  reasons: string[];
  sources: SourceRef[];
  /** Customers a person should compare this one with. */
  candidateKeys: string[];
}

type Source = 'crmSubscribers' | 'crmClients' | 'invSubscribers';
export type MergeInput = Record<Source, Row[]>;

export interface MergeResult {
  customers: MergedCustomer[];
  crosswalk: (SourceRef & { customerKey: string })[];
  rejected: Rejection[];
  /** Raw subscriber_status_code -> rows. */
  statusProfile: Record<string, number>;
  /** Evidence for Q0007-2. */
  clientsWithManySubscribers: string[];
  /** input = created + merged + rejected. `review` is how many of the created and merged rows raised a flag. */
  counts: Record<Source, { input: number; created: number; merged: number; rejected: number; review: number }>;
}

/** Whether a first and a last name can be stored: split on the last space, as DATA-MAPPING § 2 proposes (Q-new-2). Not for one word or "Last, First". */
function splits(name: string): boolean {
  const at = name.lastIndexOf(' ');
  return at > 0 && !name.includes(',') && normalizeName(name.slice(0, at), name.slice(at + 1)) !== null;
}

export function mergeCustomers(input: MergeInput, map: LegacyMap): MergeResult {
  const customers = new Map<string, MergedCustomer>();
  const names = new Map<string, Set<string>>();
  const byAccount = new Map<string, string[]>();
  const crosswalk: MergeResult['crosswalk'] = [];
  const rejected: Rejection[] = [];
  const counts = {} as MergeResult['counts'];

  type Flag = [reason: string, candidates: string[]];
  /** One step of 0007. `flags` returns what else a person must know about the row, given the customer it merges into, if any. */
  const step = (
    source: Source,
    ref: Omit<SourceRef, 'id'>,
    /** The row's name; two forms for a client, with and without the middle name. Compared whole, so it need not split. */
    namesOf: (row: Row) => string[],
    canSplit: (row: Row) => boolean,
    statusOf: (row: Row) => MergedCustomer['status'],
    flags: (row: Row, target: string | null) => Flag[],
  ) => {
    const rows = input[source];
    const c = (counts[source] = { input: rows.length, created: 0, merged: 0, rejected: 0, review: 0 });
    const keyOf = (row: Row) => `${ref.system}:${ref.table}:${row.id}`;
    const ids = tally(rows.map((r) => r.id));
    const accounts = tally(rows.map((r) => fold(r.account_number)));
    const usable = rows.filter((r) => ids.get(r.id) === 1);
    // Read before this step adds its own customers, so the order of the rows does not matter.
    const earlier = new Map([...byAccount].map(([account, keys]) => [account, [...keys]]));

    for (const row of rows) {
      if (ids.get(row.id) !== 1) {
        c.rejected++;
        rejected.push({ table: `${ref.system === 'CRM' ? 'crm' : 'inv'}_${ref.table}`, key: row.id, reason: row.id ? 'DUPLICATE_KEY' : 'MISSING_KEY' });
        continue;
      }
      const account = fold(row.account_number);
      const matches = earlier.get(account) ?? [];
      const target = accounts.get(account) === 1 && matches.length === 1 ? matches[0] : null;
      const rowNames = namesOf(row).map(normalizeText).filter(Boolean);
      const found: Flag[] = [];
      if (accounts.get(account)! > 1) {
        found.push(['DUPLICATE_ACCOUNT', [...matches, ...usable.filter((r) => r !== row && fold(r.account_number) === account).map(keyOf)]]);
      } else if (matches.length > 1) found.push(['AMBIGUOUS_ACCOUNT', matches]);
      if (!canSplit(row)) found.push(['UNSPLITTABLE_NAME', []]);

      const key = target ?? keyOf(row);
      if (target) {
        c.merged++;
        const known = names.get(target)!;
        if (rowNames.length && known.size && !rowNames.some((n) => known.has(n))) found.push(['NAME_CONFLICT', []]);
      } else {
        c.created++;
        customers.set(key, { key, status: statusOf(row), needsReview: false, reasons: [], sources: [], candidateKeys: [] });
        names.set(key, new Set());
        if (account) byAccount.set(account, [...(byAccount.get(account) ?? []), key]);
      }
      found.push(...flags(row, target));

      const customer = customers.get(key)!;
      customer.sources.push({ ...ref, id: row.id });
      customer.needsReview ||= found.length > 0;
      customer.reasons = [...new Set([...customer.reasons, ...found.map(([reason]) => reason)])];
      customer.candidateKeys = [...new Set([...customer.candidateKeys, ...found.flatMap(([, keys]) => keys)])];
      rowNames.forEach((n) => names.get(key)!.add(n));
      crosswalk.push({ ...ref, id: row.id, customerKey: key });
      if (found.length) c.review++;
    }
  };

  step('crmSubscribers', { system: 'CRM', table: 'subscribers' }, (s) => [s.subscriber_name], (s) => splits(s.subscriber_name),
    (s) => mapped(map.subscriberStatus, s.subscriber_status_code) ?? 'UNMAPPED',
    (s) => {
      const flags: Flag[] = [];
      if (!fold(s.account_number)) flags.push(['NO_ACCOUNT', []]);
      if (!mapped(map.subscriberStatus, s.subscriber_status_code)) flags.push(['UNMAPPED_STATUS', []]);
      return flags;
    });

  const linked = new Map<string, string[]>();
  for (const s of input.crmSubscribers) {
    const key = `CRM:subscribers:${s.id}`;
    if (s.client_id && customers.has(key)) linked.set(s.client_id, [...(linked.get(s.client_id) ?? []), key]);
  }
  const subscriberAccounts = new Set(byAccount.keys());
  step('crmClients', { system: 'CRM', table: 'clients' }, (c) => [`${c.first_name} ${c.last_name}`, `${c.first_name} ${c.middle_name} ${c.last_name}`],
    (c) => normalizeName(c.first_name, c.last_name) !== null, () => 'PROSPECT', (c, target) => {
    const others = (linked.get(c.id) ?? []).filter((k) => k !== target);
    if (target) return others.length ? [['LINK_CONFLICT', others]] : [];
    if (others.length) return [['LINKED_NOT_MATCHED', others]];
    return fold(c.account_number) && !subscriberAccounts.has(fold(c.account_number)) ? [['ACCOUNT_WITHOUT_SUBSCRIBER', []]] : [];
  });

  const byName = new Map<string, string[]>();
  for (const [key, set] of names) for (const n of set) byName.set(n, [...(byName.get(n) ?? []), key]);
  step('invSubscribers', { system: 'INVENTORY', table: 'subscribers' }, (s) => [s.name], (s) => splits(s.name), () => 'UNMAPPED', (s, target) => {
    if (target) return [];
    const same = byName.get(normalizeText(s.name)) ?? [];
    return [same.length ? ['NAME_ONLY_CANDIDATE', same] : ['NO_MATCH', []]];
  });

  const links = tally(input.crmSubscribers.map((s) => s.client_id));
  return {
    customers: [...customers.values()],
    crosswalk,
    rejected,
    statusProfile: Object.fromEntries(tally(input.crmSubscribers.map((s) => s.subscriber_status_code || '(blank)'))),
    clientsWithManySubscribers: [...links].filter(([, n]) => n > 1).map(([id]) => id),
    counts,
  };
}
