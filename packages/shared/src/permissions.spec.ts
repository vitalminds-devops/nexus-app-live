import { describe, expect, it } from 'vitest';
import { MODULES, permissionScope } from './permissions.js';

describe('permissionScope', () => {
  it('reads plain and own-scoped cells', () => {
    expect(permissionScope('ADMIN', 'JOB_ORDERS', 'A')).toBe('all');
    expect(permissionScope('SALES_AGENT', 'SALES', 'R')).toBe('own');
    expect(permissionScope('SALES_AGENT', 'SALES', 'C')).toBe('all');
    expect(permissionScope('SALES_AGENT', 'SALES', 'A')).toBeNull();
    expect(permissionScope('TECHNICIAN', 'WAREHOUSE', 'R')).toBeNull();
  });

  it('keeps VIEWER read-only everywhere', () => {
    for (const m of MODULES) {
      for (const a of ['C', 'U', 'A'] as const) expect(permissionScope('VIEWER', m, a)).toBeNull();
    }
  });

  it('gives SUPER_ADMIN read on every module', () => {
    for (const m of MODULES) expect(permissionScope('SUPER_ADMIN', m, 'R')).toBe('all');
  });

  it('lets inventory staff record recoveries but not edit them', () => {
    expect(permissionScope('INVENTORY_STAFF', 'TERMINATED_SUBSCRIBERS', 'C')).not.toBeNull();
    expect(permissionScope('INVENTORY_STAFF', 'TERMINATED_SUBSCRIBERS', 'U')).toBeNull();
    expect(permissionScope('DISPATCH', 'TERMINATED_SUBSCRIBERS', 'R')).toBeNull();
  });
});
