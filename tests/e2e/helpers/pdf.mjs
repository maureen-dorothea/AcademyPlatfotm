import assert from 'node:assert/strict';
import { PDFDict, PDFDocument, PDFName, PDFRef, PDFStream } from 'pdf-lib';

/**
 * Validates raw PDF bytes using pdf-lib:
 * - Verifies `%PDF-` magic header
 * - Parses document structure via PDFDocument.load()
 * - Counts pages
 * - Counts embedded /Image XObjects across all pages (for signature-gating checks)
 */
export async function inspectPdfBytes(input, options = {}) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  assert.ok(bytes.length > 64, `PDF byte length too small: ${bytes.length}`);

  const magic = Buffer.from(bytes.subarray(0, 5)).toString('ascii');
  assert.equal(magic, '%PDF-', `Expected %PDF- magic header, got ${JSON.stringify(magic)}`);

  const pdfDoc = await PDFDocument.load(bytes, { ignoreEncryption: false });
  const pageCount = pdfDoc.getPageCount();

  if (options.minPages !== undefined) {
    assert.ok(
      pageCount >= options.minPages,
      `Expected at least ${options.minPages} PDF page(s), got ${pageCount}`
    );
  }

  let imageXObjectCount = 0;
  const pages = pdfDoc.getPages();

  for (const page of pages) {
    const resources = page.node.Resources();
    if (!resources) continue;

    const xObjectEntry = resources.lookup(PDFName.of('XObject'));
    if (!(xObjectEntry instanceof PDFDict)) continue;

    for (const [, rawVal] of xObjectEntry.entries()) {
      const resolved = rawVal instanceof PDFRef ? pdfDoc.context.lookup(rawVal) : rawVal;
      if (resolved instanceof PDFStream) {
        const subtype = resolved.dict.lookup(PDFName.of('Subtype'));
        if (subtype === PDFName.of('Image')) {
          imageXObjectCount += 1;
        }
      }
    }
  }

  return {
    byteLength: bytes.length,
    pageCount,
    imageXObjectCount,
    hasEmbeddedImage: imageXObjectCount > 0,
  };
}
