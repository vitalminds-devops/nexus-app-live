import { describe, expect, it } from "vitest";
import { reportCsv } from "./components/reports-panel";

describe("report CSV", () => {
  it("quotes every cell, doubles quotes, and shows the first-try rate as a percentage", () => {
    const csv = reportCsv({
      days: 7,
      technicians: [
        { technicianId: "1", technician: 'Ramos, Teo "TR"', jobsSubmitted: 2, photos: 9, firstTryPass: 0.666, retakes: 1, sentBack: 0 },
        { technicianId: "2", technician: "Lia Cruz", jobsSubmitted: 0, photos: 0, firstTryPass: null, retakes: 0, sentBack: 0 },
      ],
      mostRetaken: [],
    });
    expect(csv.split("\r\n")).toEqual([
      '"Technician","Jobs submitted","Photos","First-try pass","Retakes","Sent back by admin"',
      '"Ramos, Teo ""TR""","2","9","67%","1","0"',
      '"Lia Cruz","0","0","—","0","0"',
    ]);
  });
});
