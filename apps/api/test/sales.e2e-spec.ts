import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { bearer, createApp, createSuperAdmin, createTenant, createUser, resetDb } from './helpers.js';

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

  describe('leads and close deal', () => {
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
