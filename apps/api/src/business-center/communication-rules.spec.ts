import { communicationError } from './communication-rules.js';

// The legacy matrix expressed as data: No Connection allows Hard Reset / System Refresh / Ticket Creation (technical)
// and Hard Reset / System Refresh (non-technical); Ticket Creation forces FOR_JO.
const reset = { id: 'reset', forcesJobOrder: false };
const ticket = { id: 'ticket', forcesJobOrder: true };
const refer = { id: 'refer', forcesJobOrder: false };
const noConnection = { technicalActionIds: ['reset', 'ticket'], nonTechnicalActionIds: ['reset'] };
const other = { technicalActionIds: [], nonTechnicalActionIds: [] };

describe('communicationError', () => {
  it('technical logs always need an action, from the concern list when it has one', () => {
    expect(communicationError('TECHNICAL', 'RESOLVED', other, null)).toMatch(/needs an action/);
    expect(communicationError('TECHNICAL', 'RESOLVED', other, refer)).toBeNull();
    expect(communicationError('TECHNICAL', 'RESOLVED', noConnection, refer)).toMatch(/not allowed/);
    expect(communicationError('TECHNICAL', 'RESOLVED', noConnection, reset)).toBeNull();
  });

  it('an action that opens a ticket forces FOR_JO', () => {
    expect(communicationError('TECHNICAL', 'CALLBACK', noConnection, ticket)).toMatch(/FOR_JO/);
    expect(communicationError('TECHNICAL', 'FOR_JO', noConnection, ticket)).toBeNull();
  });

  it('non-technical logs check the action only when the concern restricts it', () => {
    expect(communicationError('NON_TECHNICAL', 'RESOLVED', other, null)).toBeNull();
    expect(communicationError('NON_TECHNICAL', 'RESOLVED', noConnection, null)).toMatch(/not allowed/);
    expect(communicationError('NON_TECHNICAL', 'RESOLVED', noConnection, ticket)).toMatch(/not allowed/);
    expect(communicationError('NON_TECHNICAL', 'RESOLVED', noConnection, reset)).toBeNull();
  });

  it('after-sales logs validate only the status', () => {
    expect(communicationError('AFTER_SALES', 'FOR_REQUEST', noConnection, null)).toBeNull();
  });
});
