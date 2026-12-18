// Corrections to published figures of the record (W39, 2026-12-18). The ledger and the track record
// keep every figure and grade exactly as published. A correction is a separate, dated statement,
// shown beside the original wherever the record restates that figure. An entry matches one grade
// exactly: edition, call date, graded session and the figure as stored. If the stored figure is
// different, the entry does not apply and the stored figure is shown as it is.
// Prepended by the workflow builder to the nodes that restate the record.
const MP_CORRECTIONS = (() => {
  const LIST = [
    // US, the call of 2026-12-15, graded on the Dec 15 session. The S&P 500's change was measured from
    // the Dec 11 close: Yahoo's Dec 15 bar was missing, so "the second-to-last close" was a session
    // older. Official closes, S&P Dow Jones Indices via FRED: 6,984.58 (Dec 14), 6,893.46 (Dec 15).
    // A Cautiously Bearish call is a hit with either figure.
    {edition: 'US', priorDate: '2026-12-15', session: '2026-12-15', published: '-2.44%', corrected: '-1.30%',
      correctedOn: '2026-12-18', baseUsed: '2026-12-11', baseCorrect: '2026-12-14', gradeChanged: false},
  ];
  const forGrade = (edition, grade) => (grade && LIST.find(c => c.edition === edition && c.priorDate === grade.priorDate &&
    c.session === grade.session && c.published === grade.actualChange)) || null;
  return {LIST, forGrade};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = MP_CORRECTIONS;
