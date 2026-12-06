/* ============================================================================
 * Pagination engine (pure — unit-tested in Node)
 *
 * Input  : an ordered list of "units" (the smallest pieces that may not be
 *          split: a field row, a table row, a photo row, a signature block…)
 *          with their measured height in px.
 * Output : which units go on which A4 sheet.
 *
 * unit = { h, keepNext?, group?, head? }
 *   keepNext : must be on the same sheet as the unit that follows (section
 *              bars never sit alone at the bottom of a sheet)
 *   group    : units sharing a group form one table; `head` is the height of
 *              the table header that is repeated on every sheet the group
 *              touches (so continuation sheets keep their column titles)
 * caps = { first, rest } : usable body height of the first / following sheets
 * ========================================================================== */
function paginate(units, caps, tol = 0.5) {
  const pages = [[]];
  let used = 0, cap = caps.first, seen = new Set();

  // cost of a keepNext chain starting at i, given the groups already on the sheet
  const chainCost = (i, groups) => {
    const g = new Set(groups); let sum = 0;
    for (let j = i; j < units.length; j++) {
      const u = units[j];
      sum += u.h + ((u.group && !g.has(u.group)) ? (u.head || 0) : 0);
      if (u.group) g.add(u.group);
      if (!u.keepNext) break;
    }
    return sum;
  };

  for (let i = 0; i < units.length; i++) {
    const u = units[i], cur = pages[pages.length - 1];
    if (cur.length && used + chainCost(i, seen) > cap + tol) {
      pages.push([]); used = 0; cap = caps.rest; seen = new Set();
    }
    const page = pages[pages.length - 1];
    used += u.h + ((u.group && !seen.has(u.group)) ? (u.head || 0) : 0);
    if (u.group) seen.add(u.group);
    page.push(i);
  }
  return pages;
}

/** Stable text fingerprint of a layout, used to skip needless re-renders. */
const layoutSignature = (pages, keys) => pages.map(p => p.map(i => keys[i]).join(",")).join("|");

/** How many A4 sheets a set of unit heights needs (used by tests and the status line). */
const sheetCount = (units, caps) => paginate(units, caps).length;
