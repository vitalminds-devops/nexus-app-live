import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { Prisma } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { bearer, createApp, createSuperAdmin, createTenant, createUser, deferred, resetDb } from './helpers.js';

// Enough of a PNG for magic-byte detection (signature + IHDR chunk header).
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489', 'hex');

describe('sales pipeline (Phase 2: 0002, 0006, 0011)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tenantA: string;
  let admin: string;
  let support: string;
  let agent: string;
  let agentId: string;
  let otherAgent: string;
  let bc: string;
  let adminB: string;
  let root: string;
  let tenantBId: string;

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
  });
  afterAll(() => app.close());

  beforeEach(async () => {
    await resetDb(prisma);
    const superAdmin = await createSuperAdmin(prisma);
    root = await bearer(app, superAdmin);
    tenantA = (await createTenant(prisma, superAdmin.id)).id;
    const tenantB = (await createTenant(prisma, superAdmin.id)).id;
    tenantBId = tenantB;
    admin = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'ADMIN' }));
    support = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'SALES_SUPPORT' }));
    const a = await createUser(prisma, { tenantId: tenantA, role: 'SALES_AGENT' });
    agentId = a.id;
    agent = await bearer(app, a);
    otherAgent = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'SALES_AGENT' }));
    bc = await bearer(app, await createUser(prisma, { tenantId: tenantA, role: 'BC_OFFICER' }));
    adminB = await bearer(app, await createUser(prisma, { tenantId: tenantB, role: 'ADMIN' }));
  });

  const http = () => request(app.getHttpServer());
  const post = (auth: string, url: string, body: object) => http().post(url).set('Authorization', auth).send(body);

  async function setup(requiredKycKinds: string[] = [], sourceRoles: string[] = []) {
    const plan = (await post(admin, '/plans', { family: 'Fiber', name: 'Fiber 100', requiredKycKinds }).expect(201)).body;
    const source = (await post(admin, '/sales-sources', { name: 'Walk-in', roles: sourceRoles }).expect(201)).body;
    const customer = (await post(agent, '/customers', { firstName: 'Lea', lastName: 'Lead' }).expect(201)).body;
    const lead = (await post(agent, '/leads', { customerId: customer.id, status: 'OPPORTUNITY' }).expect(201)).body;
    return { plan, source, customer, lead };
  }
  const deal = (planId: string, salesSourceId: string) => ({ planId, salesSourceId, installationType: 'New', closedDealAt: new Date().toISOString() });
  const upload = (auth: string, customerId: string, kind: string, bytes = PNG, name = 'id.png') =>
    http().post(`/customers/${customerId}/kyc-files`).set('Authorization', auth).field('kind', kind).attach('file', bytes, name);

  describe('reference data', () => {
    it('is read by sales roles, maintained under SETTINGS, and isolated per tenant', async () => {
      const plan = (await post(admin, '/plans', { family: 'Fiber', name: 'Fiber 100' }).expect(201)).body;
      expect(plan.tenantId).toBe(tenantA);
      await post(agent, '/plans', { family: 'Fiber', name: 'X' }).expect(403);
      await http().patch(`/plans/${plan.id}`).set('Authorization', support).send({ points: 3 }).expect(403);
      await post(admin, '/plans', { family: 'Other', name: 'FIBER 100' }).expect(409);
      await http().patch(`/plans/${plan.id}`).set('Authorization', adminB).send({ points: 3 }).expect(404);
      expect((await http().get('/plans').set('Authorization', adminB).expect(200)).body).toEqual([]);

      await http().patch(`/plans/${plan.id}`).set('Authorization', admin).send({ isActive: false }).expect(200);
      expect((await http().get('/plans').set('Authorization', agent).expect(200)).body).toEqual([]);
      expect((await http().get('/plans?includeInactive=true').set('Authorization', agent).expect(200)).body).toHaveLength(1);
    });

    it('lets SUPER_ADMIN narrow a list to one tenant; tenantId means nothing to anyone else', async () => {
      await post(admin, '/plans', { family: 'Fiber', name: 'A plan' }).expect(201);
      await post(adminB, '/plans', { family: 'Fiber', name: 'B plan' }).expect(201);
      const names = async (auth: string, query = '') => (await http().get(`/plans${query}`).set('Authorization', auth).expect(200)).body.map((p: { name: string }) => p.name);
      expect(await names(root)).toHaveLength(2);
      expect(await names(root, `?tenantId=${tenantA}`)).toEqual(['A plan']);
      expect(await names(admin, `?tenantId=${tenantBId}`)).toEqual(['A plan']);
      await post(adminB, '/log-options', { kind: 'CHANNEL', name: 'Walk-in' }).expect(201);
      expect((await http().get(`/log-options?tenantId=${tenantA}`).set('Authorization', root).expect(200)).body).toEqual([]);
    });

    it('rejects a sales team from another tenant on external agents', async () => {
      const teamB = (await post(adminB, '/sales-teams', { name: 'Team B' }).expect(201)).body;
      await post(admin, '/external-agents', { firstName: 'F', lastName: 'L', salesTeamId: teamB.id }).expect(400);
      const teamA = (await post(admin, '/sales-teams', { name: 'Team A' }).expect(201)).body;
      await post(admin, '/external-agents', { firstName: 'F', lastName: 'L', salesTeamId: teamA.id, salesStep: 'STEP_1' }).expect(201);
    });
  });

  describe('customers (UI-2)', () => {
    const get = (auth: string, url: string) => http().get(url).set('Authorization', auth);

    it('keep account terms, assign only active users of the tenant, and page newest first', async () => {
      const people = (await get(support, '/users/lookup?role=SALES_AGENT').expect(200)).body;
      expect(people.map((p: { id: string }) => p.id)).toContain(agentId);
      expect(Object.keys(people[0]).sort()).toEqual(['firstName', 'id', 'lastName', 'role']);
      expect((await get(adminB, '/users/lookup?role=SALES_AGENT').expect(200)).body).toEqual([]);

      const terms = { firstName: 'Ana', lastName: 'Terms', creditLimit: '25000.00', paymentTerms: 'Net 30', taxId: '123-456-789', assignedToId: agentId };
      const c = (await post(support, '/customers', terms).expect(201)).body;
      expect(c).toMatchObject({ paymentTerms: 'Net 30', taxId: '123-456-789', assignedTo: { id: agentId } });
      expect(Number(c.creditLimit)).toBe(25000);
      await post(support, '/customers', { ...terms, creditLimit: '-1' }).expect(400);
      const userB = await prisma.user.findFirstOrThrow({ where: { tenantId: { not: tenantA }, role: 'ADMIN' } });
      await post(support, '/customers', { ...terms, assignedToId: userB.id }).expect(400);
      await http().patch(`/customers/${c.id}`).set('Authorization', support).send({ assignedToId: null }).expect(200);

      for (let i = 0; i < 3; i++) await post(support, '/customers', { firstName: `P${i}`, lastName: 'Page' }).expect(201);
      const first = (await get(support, '/customers?limit=2').expect(200)).body;
      const next = (await get(support, `/customers?limit=2&after=${first[1].id}`).expect(200)).body;
      expect(first.map((x: { firstName: string }) => x.firstName)).toEqual(['P2', 'P1']);
      expect(next.map((x: { firstName: string }) => x.firstName)).toEqual(['P0', 'Ana']);
    });
  });

  async function queueWrites(
    acquire: (tx: Prisma.TransactionClient) => PromiseLike<unknown>,
    statement: string,
    ...requests: (() => PromiseLike<request.Response>)[]
  ) {
    const locked = deferred<void>();
    const release = deferred<void>();
    const lock = prisma.$transaction(async (tx) => {
      await acquire(tx);
      locked.resolve();
      await release.promise;
    }, { timeout: 10_000 });
    const pending: Promise<request.Response>[] = [];
    try {
      await Promise.race([locked.promise, lock]);
      for (const send of requests) {
        pending.push(Promise.resolve(send()));
        await vi.waitFor(async () => {
          const [row] = await prisma.$queryRaw<{ waiting: number }[]>`
            SELECT count(*)::int AS waiting FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock' AND query ILIKE ${statement}
          `;
          expect(row.waiting).toBe(pending.length);
        }, { timeout: 3_000 });
      }
    } finally {
      release.resolve();
      await Promise.all([lock, ...pending]);
    }
    return Promise.all(pending);
  }

  describe('leads and close deal', () => {
    const queueLeadWrites = (id: string, ...requests: (() => PromiseLike<request.Response>)[]) =>
      queueWrites((tx) => tx.$queryRaw`SELECT id FROM leads WHERE id = ${id}::uuid FOR UPDATE`, '%leads%', ...requests);

    it.each(['edit first', 'close first'] as const)('keeps persisted attribution consistent with %s', async (order) => {
      const { plan, source, lead, customer } = await setup();
      const anotherAgent = await createUser(prisma, { tenantId: tenantA, role: 'SALES_AGENT' });
      const { id: externalAgentId } = (await post(admin, '/external-agents', { firstName: 'Ari', lastName: 'External' }).expect(201)).body;
      const edit = () => http().patch(`/leads/${lead.id}`).set('Authorization', support).send({ agentId: anotherAgent.id, externalAgentId });
      const close = () => post(support, `/leads/${lead.id}/close-deal`, deal(plan.id, source.id));
      const editFirst = order === 'edit first';
      const [first, second] = await queueLeadWrites(lead.id, editFirst ? edit : close, editFirst ? close : edit);
      const [edited, closed] = editFirst ? [first, second] : [second, first];
      expect(closed.status).toBe(200);
      const attribution = { agentId: editFirst ? anotherAgent.id : agentId, externalAgentId: editFirst ? externalAgentId : null };
      expect(await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).toMatchObject({
        ...attribution, jobOrderId: closed.body.jobOrder.id,
      });
      expect(await prisma.jobOrder.findMany({
        where: { customerId: customer.id }, select: { id: true, agentId: true, externalAgentId: true },
      })).toEqual([{ ...attribution, id: closed.body.jobOrder.id }]);
      expect(edited.status).toBe(editFirst ? 200 : 409);
      if (!editFirst) expect(edited.body.message).toMatch(/already a close deal/);
    });

    it('creates one order and one initial history entry when close is requested twice', async () => {
      const { plan, source, lead, customer } = await setup();
      const close = () => post(agent, `/leads/${lead.id}/close-deal`, deal(plan.id, source.id));
      const [winner, duplicate] = await queueLeadWrites(lead.id, close, close);
      expect(winner.status).toBe(200);
      expect(duplicate.status).toBe(409);
      const id = winner.body.jobOrder.id;
      expect(await prisma.jobOrder.findMany({ where: { customerId: customer.id }, select: { id: true } })).toEqual([{ id }]);
      expect(await prisma.jobOrderStatusHistory.count({ where: { jobOrderId: id } })).toBe(1);
    });

    it('does not give an unassigned lead to the support user who closes it', async () => {
      const { plan, source, customer } = await setup();
      const lead = (await post(admin, '/leads', { customerId: customer.id, status: 'OPPORTUNITY' }).expect(201)).body;
      expect(lead.agentId).toBeNull();
      const closed = await post(support, `/leads/${lead.id}/close-deal`, deal(plan.id, source.id)).expect(200);
      expect(await prisma.jobOrder.findUniqueOrThrow({ where: { id: closed.body.jobOrder.id } })).toMatchObject({ agentId: null });
    });

    it('an agent sees only their own leads', async () => {
      const { lead } = await setup();
      expect((await http().get('/leads').set('Authorization', agent).expect(200)).body.map((l: { id: string }) => l.id)).toEqual([lead.id]);
      expect((await http().get('/leads').set('Authorization', otherAgent).expect(200)).body).toEqual([]);
      await http().get(`/leads/${lead.id}`).set('Authorization', otherAgent).expect(404);
      await http().get(`/leads/${lead.id}`).set('Authorization', adminB).expect(404);
      expect((await http().get('/leads').set('Authorization', support).expect(200)).body).toHaveLength(1);
    });

    it('closes once into an ACTIVATION job order in FOR_VERIFICATION', async () => {
      const { plan, source, lead } = await setup();
      const { id: externalAgentId } = (await post(admin, '/external-agents', { firstName: 'Ari', lastName: 'External' }).expect(201)).body;
      await http().patch(`/leads/${lead.id}`).set('Authorization', agent).send({ externalAgentId }).expect(200);
      const res = await post(agent, `/leads/${lead.id}/close-deal`, deal(plan.id, source.id)).expect(200);
      expect(res.body.jobOrder).toMatchObject({ status: 'FOR_VERIFICATION' });
      const jo = await prisma.jobOrder.findUniqueOrThrow({ where: { id: res.body.jobOrder.id } });
      expect(jo).toMatchObject({ type: 'ACTIVATION', agentId, externalAgentId, planId: plan.id, salesSourceId: source.id, customerId: lead.customerId });

      await post(agent, `/leads/${lead.id}/close-deal`, deal(plan.id, source.id)).expect(409);
      await http().patch(`/leads/${lead.id}`).set('Authorization', agent).send({ status: 'OTHERS' }).expect(409);
      expect(await prisma.jobOrder.count()).toBe(1);
    });

    it('enforces the source-of-sales role subset on the server', async () => {
      const { plan, source, lead } = await setup([], ['BC_OFFICER']);
      const res = await post(agent, `/leads/${lead.id}/close-deal`, deal(plan.id, source.id)).expect(403);
      expect(res.body.message).toMatch(/sales source/);
      await post(bc, `/leads/${lead.id}/close-deal`, deal(plan.id, source.id)).expect(200);
    });

    it('rejects plans and sources of another tenant', async () => {
      const { lead } = await setup();
      const planB = (await post(adminB, '/plans', { family: 'F', name: 'P' }).expect(201)).body;
      const sourceB = (await post(adminB, '/sales-sources', { name: 'S' }).expect(201)).body;
      const sourceA = (await http().get('/sales-sources').set('Authorization', agent)).body[0];
      await post(agent, `/leads/${lead.id}/close-deal`, deal(planB.id, sourceA.id)).expect(400);
      const planA = (await http().get('/plans').set('Authorization', agent)).body[0];
      await post(agent, `/leads/${lead.id}/close-deal`, deal(planA.id, sourceB.id)).expect(400);
    });
  });

  describe('quick-add prospect and lead', () => {
    const prospect = () => ({
      submissionId: randomUUID(),
      customer: { firstName: 'Rae', lastName: 'Retry' },
      lead: { status: 'OPPORTUNITY' },
    });

    it('rejects changed intent under a committed submission ID', async () => {
      const body = prospect();
      const saved = await post(agent, '/leads/prospect', body).expect(201);
      const changed = await post(agent, '/leads/prospect', { ...body, customer: { ...body.customer, firstName: 'Changed' } }).expect(409);
      expect(changed.body.code).toBe('PROSPECT_SUBMISSION_COMMITTED');
      expect(await prisma.customer.findMany()).toEqual([
        expect.objectContaining({ id: saved.body.customerId, firstName: 'Rae', tenantId: tenantA, createdById: agentId }),
      ]);
      expect(await prisma.lead.findMany()).toEqual([
        expect.objectContaining({ id: saved.body.id, customerId: saved.body.customerId, prospectSubmissionId: body.submissionId, createdById: agentId, agentId }),
      ]);
    });

    it('normalizes equivalent intent, permits distinct identical submissions, and recovers legacy IDs explicitly', async () => {
      const body = prospect();
      const saved = await post(agent, '/leads/prospect', {
        ...body, customer: { ...body.customer, birthday: '2000-01-01', creditLimit: '002.0', email: 'RAE@example.test' },
      }).expect(201);
      const equivalent = {
        lead: { remarks: null, agentId: agentId.toUpperCase(), ...body.lead },
        customer: { creditLimit: '2.00', birthday: '2000-01-01T00:00:00', middleName: null, email: 'RAE@example.test', ...body.customer },
        submissionId: body.submissionId,
      };
      const replay = await post(agent, '/leads/prospect', equivalent).expect(201);
      expect(replay.body).toEqual(saved.body);
      expect(replay.body).not.toHaveProperty('prospectIntentHash');
      const distinct = await post(agent, '/leads/prospect', { ...equivalent, submissionId: randomUUID() }).expect(201);
      expect(distinct.body.id).not.toBe(saved.body.id);
      expect(distinct.body.customerId).not.toBe(saved.body.customerId);
      expect(await prisma.customer.count()).toBe(2);
      expect(await prisma.lead.count()).toBe(2);

      await prisma.customer.update({ where: { id: saved.body.customerId }, data: { firstName: 'Edited' } });
      await prisma.lead.update({ where: { id: saved.body.id }, data: { remarks: 'Edited lead' } });
      const afterEdit = await post(agent, '/leads/prospect', equivalent).expect(201);
      expect(afterEdit.body).toMatchObject({ id: saved.body.id, customer: { firstName: 'Edited' }, remarks: 'Edited lead' });
      await post(agent, '/leads/prospect', {
        ...equivalent, customer: { ...equivalent.customer, firstName: 'Edited' }, lead: { ...equivalent.lead, remarks: 'Edited lead' },
      }).expect(409);

      await prisma.lead.update({ where: { id: saved.body.id }, data: { prospectIntentHash: null } });
      await post(agent, '/leads/prospect', equivalent).expect(409);
      const recovery = `/leads/prospect/${body.submissionId}`;
      await http().get(recovery).set('Authorization', otherAgent).expect(404);
      await http().get(recovery).set('Authorization', adminB).expect(404);
      const recovered = await http().get(recovery).set('Authorization', agent).expect(200);
      expect(recovered.body).toMatchObject({ id: saved.body.id, customerId: saved.body.customerId, prospectSubmissionId: body.submissionId });
      expect(await prisma.customer.count()).toBe(2);
      expect(await prisma.lead.count()).toBe(2);
    });

    it('preserves distinct Unicode email spellings in the submission intent', async () => {
      const body = prospect();
      await post(agent, '/leads/prospect', { ...body, customer: { ...body.customer, email: 'ΟΣ@example.test' } }).expect(201);
      await post(agent, '/leads/prospect', { ...body, customer: { ...body.customer, email: 'ος@example.test' } }).expect(409);
      expect(await prisma.customer.findMany()).toEqual([expect.objectContaining({ email: 'ΟΣ@example.test' })]);
      expect(await prisma.lead.count()).toBe(1);
    });

    it.each([false, true])('rejects a different intent from the uniqueness-race fallback (account collision: %s)', async (sharedAccount) => {
      const body = prospect();
      const save = (firstName: string) => post(agent, '/leads/prospect', {
        ...body, customer: { ...body.customer, firstName, accountNumber: sharedAccount ? 'RACE-01' : undefined },
      });
      const [first, second] = await queueWrites(
        (tx) => tx.$executeRaw`LOCK TABLE customers IN SHARE MODE`, 'INSERT INTO %customers%',
        () => save('Rae'), () => save('Changed'),
      );
      expect([first.status, second.status].sort((a, b) => a - b)).toEqual([201, 409]);
      expect((first.status === 409 ? first : second).body.code).toBe('PROSPECT_SUBMISSION_COMMITTED');
      const winning = first.status === 201 ? first : second;
      expect(await prisma.customer.findMany()).toEqual([
        expect.objectContaining({ id: winning.body.customerId, firstName: first.status === 201 ? 'Rae' : 'Changed', tenantId: tenantA, createdById: agentId }),
      ]);
      expect(await prisma.lead.findMany()).toEqual([
        expect.objectContaining({ id: winning.body.id, customerId: winning.body.customerId, prospectSubmissionId: body.submissionId, createdById: agentId }),
      ]);
    });

    it('rolls back the customer when the lead fails and saves one pair on retry', async () => {
      const body = prospect();
      await post(agent, '/leads/prospect', { ...body, lead: { ...body.lead, externalAgentId: randomUUID() } }).expect(400);
      expect(await prisma.customer.count()).toBe(0);
      expect(await prisma.lead.count()).toBe(0);

      const saved = await post(agent, '/leads/prospect', body).expect(201);
      const replay = await post(agent, '/leads/prospect', body).expect(201);
      expect(replay.body.id).toBe(saved.body.id);
      expect(await prisma.customer.findMany()).toEqual([
        expect.objectContaining({ id: saved.body.customerId, tenantId: tenantA, status: 'PROSPECT' }),
      ]);
      expect(await prisma.lead.findMany()).toEqual([
        expect.objectContaining({ id: saved.body.id, customerId: saved.body.customerId, agentId }),
      ]);
    });

    it('recovers a prospect after losing the transaction acknowledgement', async () => {
      const body = prospect();
      const transact = prisma.$transaction.bind(prisma);
      const loseAcknowledgement = vi.spyOn(prisma, '$transaction').mockImplementationOnce(async (operation, options) => {
        await transact(operation, options);
        throw new Error('Test disconnect after prospect commit');
      });
      try {
        await post(agent, '/leads/prospect', body).expect(500);
      } finally {
        loseAcknowledgement.mockRestore();
      }
      const committed = await prisma.lead.findUniqueOrThrow({
        where: { tenantId_createdById_prospectSubmissionId: { tenantId: tenantA, createdById: agentId, prospectSubmissionId: body.submissionId } },
      });
      expect(committed).toMatchObject({ tenantId: tenantA, createdById: agentId, agentId, prospectIntentHash: expect.stringMatching(/^[0-9a-f]{64}$/) });
      const replay = await post(agent, '/leads/prospect', body).expect(201);
      expect(replay.body).toMatchObject({ id: committed.id, customerId: committed.customerId, prospectSubmissionId: body.submissionId });
      expect(await prisma.customer.findMany()).toEqual([expect.objectContaining({ id: committed.customerId, tenantId: tenantA, createdById: agentId })]);
      expect(await prisma.lead.count()).toBe(1);
    });

    it('replays concurrent submissions within the creator and tenant scope', async () => {
      const body = prospect();
      const save = () => post(agent, '/leads/prospect', body);
      const [first, second] = await queueWrites((tx) => tx.$executeRaw`LOCK TABLE customers IN SHARE MODE`, 'INSERT INTO %customers%', save, save);
      expect(first.status).toBe(201);
      expect(second.status).toBe(201);
      expect(second.body.id).toBe(first.body.id);
      expect(await prisma.customer.count({ where: { tenantId: tenantA } })).toBe(1);
      expect(await prisma.lead.count({ where: { tenantId: tenantA } })).toBe(1);
      const another = await post(otherAgent, '/leads/prospect', body).expect(201);
      expect(another.body.id).not.toBe(first.body.id);
      const otherTenant = await post(adminB, '/leads/prospect', { ...body, customer: { ...body.customer, tenantId: tenantA } }).expect(201);
      expect(otherTenant.body).toMatchObject({ tenantId: tenantBId });
      expect(otherTenant.body.customerId).not.toBe(first.body.customerId);
      const rootSave = (tenantId: string) => post(root, '/leads/prospect', { ...body, customer: { ...body.customer, tenantId } }).expect(201);
      const rootA = await rootSave(tenantA);
      const rootB = await rootSave(tenantBId);
      expect(rootB.body).toMatchObject({ tenantId: tenantBId });
      expect(rootB.body.id).not.toBe(rootA.body.id);
    });

    it('replays a concurrent save even when the customer also has a unique account number', async () => {
      const body = prospect();
      const save = () => post(agent, '/leads/prospect', { ...body, customer: { ...body.customer, accountNumber: 'RETRY-01' } });
      const [first, second] = await queueWrites((tx) => tx.$executeRaw`LOCK TABLE customers IN SHARE MODE`, 'INSERT INTO %customers%', save, save);
      expect(first.status).toBe(201);
      expect(second.status).toBe(201);
      expect(second.body.id).toBe(first.body.id);
      expect(await prisma.customer.count()).toBe(1);
      expect(await prisma.lead.count()).toBe(1);
      await post(agent, '/leads/prospect', { ...prospect(), customer: { ...body.customer, accountNumber: 'RETRY-01' } }).expect(409);
      expect(await prisma.customer.count()).toBe(1);
    });

    it.each(['lead status', 'customer first name'] as const)('rejects a missing %s', async (field) => {
      const body = prospect();
      const incomplete = field === 'lead status'
        ? { ...body, lead: {} }
        : { ...body, customer: { lastName: body.customer.lastName } };
      await post(agent, '/leads/prospect', incomplete).expect(400);
      expect(await prisma.customer.count()).toBe(0);
    });

    it.each(['SALES', 'JOB_ORDERS'] as const)('honors tenant restrictions on %s', async (module) => {
      await http().put('/role-restrictions').set('Authorization', admin).send({ role: 'SALES_AGENT', module, restricted: true }).expect(200);
      await post(agent, '/leads/prospect', prospect()).expect(403);
      expect(await prisma.customer.count()).toBe(0);
    });
  });

  describe('KYC files', () => {
    it('blocks a close deal until the plan’s KYC files are uploaded', async () => {
      const { plan, source, customer, lead } = await setup(['ID_FRONT', 'ID_BACK']);
      const res = await post(agent, `/leads/${lead.id}/close-deal`, deal(plan.id, source.id)).expect(400);
      expect(res.body.message).toBe('Missing KYC files: ID_FRONT, ID_BACK');

      await upload(agent, customer.id, 'ID_FRONT').expect(201);
      await upload(agent, customer.id, 'ID_BACK').expect(201);
      await post(agent, `/leads/${lead.id}/close-deal`, deal(plan.id, source.id)).expect(200);
    });

    it('accepts only JPEG, PNG or PDF by content, whatever the name says', async () => {
      const { customer } = await setup();
      await upload(agent, customer.id, 'ID_FRONT', Buffer.from('<html><script>alert(1)</script></html>'), 'id.png').expect(400);
      await upload(agent, customer.id, 'NOT_A_KIND').expect(400);
      await http().post(`/customers/${customer.id}/kyc-files`).set('Authorization', agent).field('kind', 'ID_FRONT').expect(400);
    });

    it('serves files only through the owner’s scope, privately, and soft-deletes', async () => {
      const { customer } = await setup();
      const file = (await upload(agent, customer.id, 'ID_FRONT').expect(201)).body;
      expect(file).not.toHaveProperty('storageKey');

      const res = await http().get(`/customers/${customer.id}/kyc-files/${file.id}`).set('Authorization', agent).buffer(true).expect(200);
      expect(res.headers['content-type']).toBe('image/png');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['cache-control']).toBe('private, no-store');
      expect(Buffer.compare(res.body, PNG)).toBe(0);

      await http().get(`/customers/${customer.id}/kyc-files/${file.id}`).expect(401);
      await http().get(`/customers/${customer.id}/kyc-files/${file.id}`).set('Authorization', otherAgent).expect(404);
      await http().get(`/customers/${customer.id}/kyc-files/${file.id}`).set('Authorization', adminB).expect(404);
      await upload(otherAgent, customer.id, 'ID_BACK').expect(404);

      await http().delete(`/customers/${customer.id}/kyc-files/${file.id}`).set('Authorization', agent).expect(403);
      await http().delete(`/customers/${customer.id}/kyc-files/${file.id}`).set('Authorization', support).expect(204);
      await http().get(`/customers/${customer.id}/kyc-files/${file.id}`).set('Authorization', support).expect(404);
      expect((await prisma.file.findUniqueOrThrow({ where: { id: file.id } })).deletedAt).not.toBeNull();
    });
  });
});
