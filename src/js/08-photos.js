/* ============================================================================
 * Site photos
 * Photos are stored as Blobs in their own IndexedDB store (never inside the
 * record), resized to max 1600px JPEG so reports stay light but print sharp.
 * cur.photos = [{id, blob, url, w, h, mime, size, isNew}]   (ordered)
 * cur.data.photos = [id, …]                                  (what the record keeps)
 * ========================================================================== */
const PHOTO_MAX_PX = 1600, PHOTO_QUALITY = 0.82;

/** Decode (honouring EXIF rotation), shrink and re-encode as JPEG. */
async function processPhoto(file) {
  let src, w, h, bmp = null, url = null;
  try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); } catch (e) { bmp = null; }
  if (bmp) { src = bmp; w = bmp.width; h = bmp.height; }
  else {
    url = URL.createObjectURL(file);
    src = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("decode")); i.src = url; });
    w = src.naturalWidth; h = src.naturalHeight;
  }
  if (!w || !h) throw new Error("empty image");
  const k = Math.min(1, PHOTO_MAX_PX / Math.max(w, h)), cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k));
  const c = document.createElement("canvas"); c.width = cw; c.height = ch;
  const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, cw, ch); g.drawImage(src, 0, 0, cw, ch);
  if (bmp && bmp.close) bmp.close(); if (url) URL.revokeObjectURL(url);
  const blob = await new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error("encode")), "image/jpeg", PHOTO_QUALITY));
  return { blob, w: cw, h: ch, mime: "image/jpeg", size: blob.size };
}

/** `data.photos` exists only on forms that have a photos block (keeps other documents free of an empty list). */
const syncPhotoIds = () => { if (hasBlock(cur.form, "photos")) cur.data.photos = cur.photos.map(p => p.id); else delete cur.data.photos; };
function releasePhotos() { if (cur && cur.photos) cur.photos.forEach(p => { if (p.url) URL.revokeObjectURL(p.url); }); }

/** Load the photos referenced by a saved record into the editor. */
async function loadPhotosInto(c, ids) {
  const list = await DB.getPhotos(ids || []), byId = new Map(list.map(p => [p.id, p]));
  c.photos = (ids || []).map(id => byId.get(id)).filter(Boolean).map(p => ({ id: p.id, blob: p.blob, url: URL.createObjectURL(p.blob), w: p.w, h: p.h, mime: p.mime, size: p.size, isNew: false }));
  c.origPhotoIds = c.photos.map(p => p.id);
  if (hasBlock(c.form, "photos")) c.data.photos = c.photos.map(p => p.id); else delete c.data.photos;
}

/** Add picked/captured image files. Returns how many were added. */
async function addPhotoFiles(files) {
  if (!cur || !hasBlock(cur.form, "photos")) return 0;
  const imgs = [...files].filter(f => f.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif|gif|bmp)$/i.test(f.name));
  let added = 0, failed = 0;
  busy(t("photo.processing"));
  try {
    for (const f of imgs) {
      if (cur.photos.length >= MAX_PHOTOS) { toast(t("photo.limit", { n: MAX_PHOTOS })); break; }
      try {
        const p = await processPhoto(f);
        cur.photos.push({ id: uid("p"), ...p, url: URL.createObjectURL(p.blob), isNew: true }); added++;
      } catch (e) { failed++; }
    }
  } finally { busy(false); }
  syncPhotoIds();
  if (added) { setDirty(true); await layoutForm(true); fit(); }
  toast(failed ? t("photo.addedPartial", { ok: added, bad: failed }) : t("photo.added", { n: added }));
  return added;
}

function removePhoto(id) {
  const i = cur.photos.findIndex(p => p.id === id); if (i < 0) return;
  URL.revokeObjectURL(cur.photos[i].url); cur.photos.splice(i, 1); delete cur.data["pcap." + id];
  syncPhotoIds(); setDirty(true);
}
function movePhoto(id, dir) {
  const i = cur.photos.findIndex(p => p.id === id), j = dir === "earlier" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= cur.photos.length) return;
  [cur.photos[i], cur.photos[j]] = [cur.photos[j], cur.photos[i]]; syncPhotoIds(); setDirty(true);
}
async function clearPhotos() {
  if (!cur.photos.length) return;
  if (!(await uiConfirm(t("photo.confirmClear", { n: cur.photos.length }), { danger: true, ok: t("photo.clear") }))) return;
  releasePhotos(); for (const p of cur.photos) delete cur.data["pcap." + p.id];
  cur.photos = []; syncPhotoIds(); setDirty(true); await layoutForm(true); fit();
}
