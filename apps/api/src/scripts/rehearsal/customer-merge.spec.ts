import { client, customers, invSubscriber, map, subscriber } from './fixtures.js';
import { mergeCustomers } from './customer-merge.js';

type Input = ReturnType<typeof customers>;
const run = (change: (s: Input) => void = () => {}, m = map) => {
  const input = customers();
  change(input);
  return mergeCustomers(input, m);
};
const find = (r: ReturnType<typeof run>, key: string) => r.customers.find((c) => c.key === key);

describe('mergeCustomers', () => {
  it('takes subscribers first, merges on the account number and makes the other clients prospects', () => {
    const r = run();
    expect(r.customers).toEqual([
      {
        key: 'CRM:subscribers:1', status: 'ACTIVE', needsReview: false, reasons: [], candidateKeys: [],
        sources: [{ system: 'CRM', table: 'subscribers', id: '1' }, { system: 'CRM', table: 'clients', id: '1' }, { system: 'INVENTORY', table: 'subscribers', id: '1' }],
      },
      { key: 'CRM:subscribers:2', status: 'ADS', needsReview: false, reasons: [], candidateKeys: [], sources: [{ system: 'CRM', table: 'subscribers', id: '2' }] },
      { key: 'CRM:clients:2', status: 'PROSPECT', needsReview: false, reasons: [], candidateKeys: [], sources: [{ system: 'CRM', table: 'clients', id: '2' }] },
    ]);
    expect(r.crosswalk).toEqual([
      { system: 'CRM', table: 'subscribers', id: '1', customerKey: 'CRM:subscribers:1' },
      { system: 'CRM', table: 'subscribers', id: '2', customerKey: 'CRM:subscribers:2' },
      { system: 'CRM', table: 'clients', id: '1', customerKey: 'CRM:subscribers:1' },
      { system: 'CRM', table: 'clients', id: '2', customerKey: 'CRM:clients:2' },
      { system: 'INVENTORY', table: 'subscribers', id: '1', customerKey: 'CRM:subscribers:1' },
    ]);
  });

  it('never matches a blank account number', () => {
    const r = run((s) => {
      s.crmSubscribers.push(subscriber(3, '', 'Dan Cruz'));
      s.crmClients.push(client(3, '', 'Dan', 'Cruz'));
    });
    expect(find(r, 'CRM:subscribers:3')).toMatchObject({ reasons: ['NO_ACCOUNT'], sources: [{ id: '3' }] });
    expect(find(r, 'CRM:clients:3')).toMatchObject({ status: 'PROSPECT', needsReview: false });
  });

  it('does not merge an Inventory subscriber on the name alone', () => {
    const r = run((s) => s.invSubscribers.push(invSubscriber(2, '', 'Bén  Reyes'), invSubscriber(3, 'Z-9', 'ben reyes'), invSubscriber(4, 'Z-8', 'Nobody Known')));
    expect(r.customers).toHaveLength(6);
    for (const id of [2, 3]) {
      expect(find(r, `INVENTORY:subscribers:${id}`)).toMatchObject({
        needsReview: true, status: 'UNMAPPED', reasons: ['NAME_ONLY_CANDIDATE'], candidateKeys: ['CRM:subscribers:2'], sources: [{ id: String(id) }],
      });
    }
    expect(find(r, 'CRM:subscribers:2')!.sources).toHaveLength(1);
    expect(find(r, 'INVENTORY:subscribers:4')).toMatchObject({ needsReview: true, reasons: ['NO_MATCH'], candidateKeys: [] });
  });

  it('finds name candidates whatever the order of the Inventory rows', () => {
    const rows = [invSubscriber(1, 'A-1', 'Anita Santos'), invSubscriber(2, '', 'Anita Santos')];
    const forward = run((s) => { s.invSubscribers = rows; });
    const backward = run((s) => { s.invSubscribers = [...rows].reverse(); });
    expect(find(forward, 'INVENTORY:subscribers:2')).toEqual(find(backward, 'INVENTORY:subscribers:2'));
  });

  it('merges the same account under different names, but flags it', () => {
    const r = run((s) => {
      s.crmClients[0] = client(1, 'A-1', 'Rosa', 'Santos');
      s.invSubscribers.push(invSubscriber(2, 'A-2', 'Benito Reyes'));
    });
    expect(find(r, 'CRM:subscribers:1')).toMatchObject({ needsReview: true, reasons: ['NAME_CONFLICT'], sources: [{}, {}, {}] });
    expect(find(r, 'CRM:subscribers:2')).toMatchObject({ needsReview: true, reasons: ['NAME_CONFLICT'] });
  });

  it('accepts a client name with or without the middle name', () => {
    expect(find(run((s) => { s.crmSubscribers[0].subscriber_name = 'Ana Lim Santos'; s.invSubscribers = []; }), 'CRM:subscribers:1')!.reasons).toEqual([]);
  });

  it('flags a name it cannot split into first and last', () => {
    const r = run((s) => s.crmSubscribers.push(subscriber(3, 'A-3', 'Madonna'), subscriber(4, 'A-4', 'Cruz, Juan'), subscriber(5, 'A-5', '')));
    for (const id of [3, 4, 5]) expect(find(r, `CRM:subscribers:${id}`)!.reasons).toEqual(['UNSPLITTABLE_NAME']);
  });

  it('still compares names it cannot split, whole', () => {
    const r = run((s) => {
      s.crmSubscribers.push(subscriber(3, 'A-3', 'Cruz, Juan'), subscriber(4, 'A-4', 'Madonna'));
      s.invSubscribers.push(invSubscriber(2, '', 'CRUZ, JUAN'), invSubscriber(3, '', 'madonna'), invSubscriber(4, 'A-4', 'Prince'));
    });
    expect(find(r, 'INVENTORY:subscribers:2')).toMatchObject({ reasons: ['UNSPLITTABLE_NAME', 'NAME_ONLY_CANDIDATE'], candidateKeys: ['CRM:subscribers:3'] });
    expect(find(r, 'INVENTORY:subscribers:3')).toMatchObject({ reasons: ['UNSPLITTABLE_NAME', 'NAME_ONLY_CANDIDATE'], candidateKeys: ['CRM:subscribers:4'] });
    expect(find(r, 'CRM:subscribers:4')!.reasons).toEqual(['UNSPLITTABLE_NAME', 'NAME_CONFLICT']);
  });

  it('merges nothing on an account number that a table holds twice', () => {
    const r = run((s) => {
      s.crmSubscribers.push(subscriber(3, 'a-2', 'Ben Reyes'));
      s.crmClients.push(client(3, 'A-2', 'Ben', 'Reyes'), client(4, 'A-1', 'Ana', 'Santos'));
    });
    expect(find(r, 'CRM:subscribers:2')).toMatchObject({ reasons: ['DUPLICATE_ACCOUNT'], candidateKeys: ['CRM:subscribers:3'] });
    expect(find(r, 'CRM:subscribers:3')).toMatchObject({ reasons: ['DUPLICATE_ACCOUNT'], candidateKeys: ['CRM:subscribers:2'] });
    // One client, two subscribers with that number: which one is meant is unknown.
    expect(find(r, 'CRM:clients:3')).toMatchObject({ reasons: ['AMBIGUOUS_ACCOUNT'], candidateKeys: ['CRM:subscribers:2', 'CRM:subscribers:3'] });
    // Two clients, one subscriber.
    for (const id of [1, 4]) expect(find(r, `CRM:clients:${id}`)).toMatchObject({ reasons: expect.arrayContaining(['DUPLICATE_ACCOUNT']) });
    expect(find(r, 'CRM:subscribers:1')!.sources.filter((s) => s.table === 'clients')).toEqual([]);
  });

  it('flags a client that is linked by id but not by account, or has an account nobody else has', () => {
    const r = run((s) => {
      s.crmClients[0] = client(1, '', 'Ana', 'Santos');
      s.crmClients.push(client(3, 'Z-1', 'Dan', 'Cruz'), client(4, 'A-2', 'Ben', 'Reyes'));
      s.crmSubscribers.push(subscriber(3, 'A-3', 'Ben Reyes', 'ACT', '4'));
    });
    expect(find(r, 'CRM:clients:1')).toMatchObject({ status: 'PROSPECT', reasons: ['LINKED_NOT_MATCHED'], candidateKeys: ['CRM:subscribers:1'] });
    expect(find(r, 'CRM:clients:3')).toMatchObject({ status: 'PROSPECT', reasons: ['ACCOUNT_WITHOUT_SUBSCRIBER'] });
    // Merged on the account, while the link points to someone else.
    expect(find(r, 'CRM:subscribers:2')).toMatchObject({ reasons: ['LINK_CONFLICT'], candidateKeys: ['CRM:subscribers:3'] });
  });

  it('maps no unknown status and profiles every raw value', () => {
    const r = run((s) => s.crmSubscribers.push(...['APL', 'CNL', 'DEA', '', 'odd', 'odd'].map((code, i) => subscriber(10 + i, `B-${i}`, 'Some One', code))));
    for (let i = 10; i < 16; i++) expect(find(r, `CRM:subscribers:${i}`)).toMatchObject({ status: 'UNMAPPED', needsReview: true, reasons: ['UNMAPPED_STATUS'] });
    expect(r.statusProfile).toEqual({ ACT: 1, ADS: 1, APL: 1, CNL: 1, DEA: 1, '(blank)': 1, odd: 2 });
    // An owner decision, blank included, is applied.
    const decided = run((s) => s.crmSubscribers.push(subscriber(10, 'B-0', 'Some One', '')), { ...map, subscriberStatus: { ...map.subscriberStatus, '': 'TERMINATED' } });
    expect(find(decided, 'CRM:subscribers:10')).toMatchObject({ status: 'TERMINATED', needsReview: false });
  });

  it('lists clients with more than one subscriber', () => {
    const r = run((s) => s.crmSubscribers.push(subscriber(3, 'A-3', 'Ana Santos', 'ACT', '1')));
    expect(r.clientsWithManySubscribers).toEqual(['1']);
  });

  it('rejects rows without a usable legacy id and counts every row once', () => {
    const r = run((s) => {
      s.crmSubscribers.push(subscriber(2, 'A-9', 'Twin Id'), { ...subscriber(0, 'A-8', 'No Id'), id: '' });
      s.invSubscribers.push(invSubscriber(5, '', 'New Person'));
    });
    expect(r.rejected).toEqual([
      { table: 'crm_subscribers', key: '2', reason: 'DUPLICATE_KEY' }, { table: 'crm_subscribers', key: '2', reason: 'DUPLICATE_KEY' }, { table: 'crm_subscribers', key: '', reason: 'MISSING_KEY' },
    ]);
    expect(r.counts).toEqual({
      crmSubscribers: { input: 4, created: 1, merged: 0, rejected: 3, review: 0 },
      crmClients: { input: 2, created: 1, merged: 1, rejected: 0, review: 0 },
      invSubscribers: { input: 2, created: 1, merged: 1, rejected: 0, review: 1 },
    });
    for (const c of Object.values(r.counts)) expect(c.input).toBe(c.created + c.merged + c.rejected);
  });
});
