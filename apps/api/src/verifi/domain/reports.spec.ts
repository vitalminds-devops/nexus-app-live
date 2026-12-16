import { mostRetaken, technicianReports, type ReportPhoto } from './reports.js';

const photo = (over: Partial<ReportPhoto>): ReportPhoto => ({
  category: 'POWER_NIU',
  status: 'PASSED',
  technicianId: 'teo',
  technician: 'Teo Ramos',
  replacesId: null,
  replacedWasSentBack: false,
  ...over,
});

describe('technician reports', () => {
  it('counts photos, first-try passes, own retakes, admin send-backs and submitted jobs per technician', () => {
    // Ana's photo was sent back in the window but taken before it: she still gets a row for the send-back.
    const photos = [
      photo({}),
      photo({ status: 'RETAKE_REQUIRED', category: 'SPEED_TEST' }),
      photo({ category: 'SPEED_TEST', replacesId: 'p2' }),
      // A retake an admin asked for isn't the technician's retake.
      photo({ category: 'MODEM_SERIAL', replacesId: 'p9', replacedWasSentBack: true }),
      photo({ technicianId: 'lia', technician: 'Lia Cruz', status: 'PENDING' }),
    ];
    const decisions = [{ technicianId: 'teo', technician: 'Teo Ramos' }, { technicianId: 'ana', technician: 'Ana Diaz' }];
    const rows = technicianReports(photos, decisions, [{ technicianId: 'teo', technician: 'Teo Ramos' }]);
    expect(rows).toEqual([
      { technicianId: 'teo', technician: 'Teo Ramos', jobsSubmitted: 1, photos: 4, firstTryPass: 0.5, retakes: 1, sentBack: 1 },
      { technicianId: 'lia', technician: 'Lia Cruz', jobsSubmitted: 0, photos: 1, firstTryPass: 0, retakes: 0, sentBack: 0 },
      { technicianId: 'ana', technician: 'Ana Diaz', jobsSubmitted: 0, photos: 0, firstTryPass: null, retakes: 0, sentBack: 1 },
    ]);
  });

  it('has no first-try rate without first photos, and lists technicians with only a submitted job', () => {
    expect(technicianReports([photo({ replacesId: 'x' })], [], [{ technicianId: 'mia', technician: 'Mia Lopez' }])).toEqual([
      { technicianId: 'mia', technician: 'Mia Lopez', jobsSubmitted: 1, photos: 0, firstTryPass: null, retakes: 0, sentBack: 0 },
      { technicianId: 'teo', technician: 'Teo Ramos', jobsSubmitted: 0, photos: 1, firstTryPass: null, retakes: 1, sentBack: 0 },
    ]);
  });

  it('ranks the steps retaken most, ignoring admin-requested retakes', () => {
    const photos = [
      photo({ category: 'SPEED_TEST', replacesId: 'a' }),
      photo({ category: 'SPEED_TEST', replacesId: 'b' }),
      photo({ category: 'NAP_STENCIL', replacesId: 'c' }),
      photo({ category: 'MODEM_SERIAL', replacesId: 'd', replacedWasSentBack: true }),
    ];
    expect(mostRetaken(photos)).toEqual([
      { category: 'SPEED_TEST', retakes: 2 },
      { category: 'NAP_STENCIL', retakes: 1 },
    ]);
  });
});
