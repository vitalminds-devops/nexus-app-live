import { ROLES } from '@nexus/shared';
import { verifiRole } from './verifi-roles.js';

describe('verifiRole', () => {
  it('maps Nexus roles to VeriFi roles (0013 § 7)', () => {
    expect(Object.fromEntries(ROLES.map((role) => [role, verifiRole(role)]))).toEqual({
      SUPER_ADMIN: 'ADMIN',
      ADMIN: 'ADMIN',
      SALES_SUPPORT: null,
      SALES_AGENT: null,
      DISPATCH: 'ADMIN',
      BC_OFFICER: null,
      TECHNICIAN: 'TECHNICIAN',
      INVENTORY_STAFF: null,
      VIEWER: null,
    });
  });
});
