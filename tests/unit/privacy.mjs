// Guard against the private data of the application's original company reappearing anywhere in the product.
//
// The words to look for are stored only as SHA-256 hashes, so this repository itself never contains them:
// a text is split into words, each word is normalised and hashed, and the hash is looked up here.
import crypto from "node:crypto";

const norm = s => s.normalize("NFKC").replace(/[ً-ٰٟـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").toLowerCase();
const sha = s => crypto.createHash("sha256").update(norm(s)).digest("hex");

const BANNED = new Set([
  "658b737c13598247f9c7a215845d4aa111c73f6c0564089a0ddb1265b79b7561",
  "98df71f35de9af0377ac8bac46ea879eb6fe37ee5c4c9e30cc398c471509b2b8",
  "fc4b1388062a09df8fea2d47c78e30dd54428a3d57e85333af4458c4ccb664c2",
  "6417e1752060b74162e8030972cb0b838f35d4fdb5d902b267f3aaf68ff29b0e",
  "d6867011ec8f9c1dae4c803e955d966d465634baa735fa0c9835d45090ffd532",
  "85acb81e7e16b4df279a7d9fd6a0006131bf822bb7b5858694f4743165d3722b",
  "9932be37f5cc90bdeea5c193bccffafbe026a3b697fbbeaf8e01a3a5ee29729c",
  "9087d38fceaa1f0427651deb8d0d6fe3bc1605608a262dba67cd6b29cc7901fb"
]);

/** Which words of `text` are on the banned list? (Returns the hash prefixes, never the words.) */
export function privateHits(text) {
  const hits = new Set(), seen = new Set();
  for (const w of String(text).split(/[^\p{L}\p{N}]+/u)) {
    if (w.length < 3 || w.length > 40 || seen.has(w)) continue;
    seen.add(w);
    const h = sha(w);
    if (BANNED.has(h)) hits.add(h.slice(0, 8));
  }
  return [...hits];
}
/** Used by tests: no banned word may appear in `text`. */
export const noPrivateText = (assert, text, label = "text") => assert.deepEqual(privateHits(text), [], `${label} contains private text of the original company (hash prefixes shown)`);
