import {
	EncryptedPDFError,
	PDFDict,
	PDFDocument,
	PDFInvalidObject,
	PDFName,
	PDFRef,
} from "@cantoo/pdf-lib";

const INFO_DICT_MARKERS = [
	"Producer",
	"Creator",
	"CreationDate",
	"ModDate",
	"Author",
	"Title",
	"Subject",
	"Keywords",
];

export function isEncryptedPdfError(err: unknown): boolean {
	return (
		err instanceof EncryptedPDFError ||
		(err instanceof Error && /is encrypted/i.test(err.message))
	);
}

/** True for a PDF Info dictionary (document information, not a typed object). */
export function isInfoDictionary(obj: PDFDict): boolean {
	if (obj.get(PDFName.of("Type"))) return false;
	return INFO_DICT_MARKERS.some(
		(key) => obj.get(PDFName.of(key)) !== undefined,
	);
}

function isEncryptionDictionary(obj: PDFDict): boolean {
	const filter = obj.get(PDFName.of("Filter"));
	return (
		filter instanceof PDFName &&
		filter.decodeText() === "Standard" &&
		obj.get(PDFName.of("V")) !== undefined &&
		obj.get(PDFName.of("R")) !== undefined &&
		obj.get(PDFName.of("O")) !== undefined &&
		obj.get(PDFName.of("U")) !== undefined
	);
}

/**
 * When a PDF is loaded through pdf-lib's decrypting parser, the old
 * encryption dictionary, the old Info dictionary and the old cross-reference
 * stream stay in the object table. pdf-lib serialises every indirect object
 * it knows about, so those orphans would be written into the next output
 * (including the old Info fields and an /Encrypt entry). Remove them before
 * saving or re-encrypting.
 */
export function removeDecryptionRemnants(pdfDoc: PDFDocument): void {
	const { context } = pdfDoc;
	const stale: PDFRef[] = [];
	for (const [ref, obj] of context.enumerateIndirectObjects()) {
		if (obj instanceof PDFDict) {
			if (isEncryptionDictionary(obj) || isInfoDictionary(obj)) {
				stale.push(ref);
				continue;
			}
		}
		if (obj instanceof PDFInvalidObject) stale.push(ref);
	}
	for (const ref of stale) context.delete(ref);
	if (context.trailerInfo.Info !== undefined) {
		delete context.trailerInfo.Info;
	}
}
