/* ============================================================================
 * Derived values (PO / PAY totals, VAT, amount in words) — pure, unit-tested.
 * Every line is rounded to 2 decimals first, so what you read on paper always
 * adds up exactly (and matches the Excel export, which uses ROUND()).
 * ========================================================================== */
function computeDerived(id, d, s) {
  const out = {};
  if (id !== "PO" && id !== "PAY") return out;
  const b = formBlock(id, "table"); let sum = 0;
  for (let r = 0; r < b.n; r++) {
    const qRaw = d[`items.${r}.qty`], pRaw = d[`items.${r}.price`];
    const t = round2(num(qRaw) * num(pRaw));
    out[`items.${r}.total`] = (String(qRaw ?? "").trim() || String(pRaw ?? "").trim()) ? money(t) : "";
    sum += t;
  }
  sum = round2(sum);
  if (id === "PO") {
    const vat = round2(sum * (s.vat || 0) / 100);
    out.subtotal = money(sum); out.vat = sum ? money(vat) : ""; out.grand = money(round2(sum + vat));
  } else {
    out.total = money(sum); out.words = amountWords(sum, s.wordsLang);
  }
  return out;
}
