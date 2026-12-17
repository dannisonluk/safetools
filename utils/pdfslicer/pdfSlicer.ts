import { assertPdfPageCount } from "@/utils/shared/limits";
export { isPdfFile } from "@/utils/shared/fileTypes";

export class EncryptedPdfError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "EncryptedPdfError";
	}
}

// pdf-lib is only needed when exporting, so load it on demand instead of
// shipping it with the initial page bundle.
let pdfLibPromise: Promise<typeof import("@cantoo/pdf-lib")> | null = null;
function loadPdfLib() {
	if (!pdfLibPromise) pdfLibPromise = import("@cantoo/pdf-lib");
	return pdfLibPromise;
}

/**
 * Loads a source PDF for page copying. Encrypted PDFs that open without a
 * password (owner-password / permission restrictions only, e.g. "no printing"
 * or "no copying" flags) are decrypted losslessly with the empty user
 * password, so their pages can still be copied as complete vector/text pages.
 */
async function loadSourcePdf(bytes: ArrayBuffer) {
	const { PDFDocument, EncryptedPDFError } = await loadPdfLib();

	try {
		return await PDFDocument.load(bytes, { updateMetadata: false });
	} catch (err) {
		const isEncrypted =
			err instanceof EncryptedPDFError ||
			(err instanceof Error && /is encrypted/i.test(err.message));
		if (!isEncrypted) throw err;
	}

	try {
		return await PDFDocument.load(bytes, {
			password: "",
			updateMetadata: false,
		});
	} catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		if (/password/i.test(message)) {
			throw new EncryptedPdfError(
				"This PDF needs a password to open, so its pages cannot be extracted."
			);
		}
		throw new EncryptedPdfError(
			"This PDF uses an encryption method that cannot be decrypted here. Remove the encryption and try again."
		);
	}
}

export interface PageRangeResult {
	/** Sorted, unique, 0-based page indices. */
	indices: number[];
	error: string | null;
}

/**
 * Parses a page range expression such as "1-3, 5, 8-10, 12-" into sorted,
 * unique, 0-based page indices. Returns a human-readable error when the
 * expression is malformed or points outside the document.
 */
export function parsePageRanges(
	input: string,
	pageCount: number
): PageRangeResult {
	const trimmed = input.trim();
	if (!trimmed) {
		return {
			indices: [],
			error: "Enter at least one page or range, e.g. 1-3, 5.",
		};
	}

	const tokens = trimmed.split(/[\s,，、;；]+/).filter(Boolean);
	const selected = new Set<number>();

	for (const token of tokens) {
		const match = token.match(/^(\d+)(?:\s*[-–—~]\s*(\d*))?$/);
		if (!match) {
			return {
				indices: [],
				error: `"${token}" is not a valid page or range. Use formats like 1-3, 5, 8-10.`,
			};
		}

		const start = Number.parseInt(match[1], 10);
		const end =
			match[2] === undefined
				? start
				: match[2] === ""
					? pageCount
					: Number.parseInt(match[2], 10);

		if (start < 1 || end < 1) {
			return {
				indices: [],
				error: `Page numbers start at 1 ("${token}").`,
			};
		}

		if (start > pageCount || end > pageCount) {
			return {
				indices: [],
				error: `"${token}" is out of range — this PDF has ${pageCount} page${
					pageCount === 1 ? "" : "s"
				}.`,
			};
		}

		const low = Math.min(start, end);
		const high = Math.max(start, end);
		for (let page = low; page <= high; page++) {
			selected.add(page - 1);
		}
	}

	return {
		indices: Array.from(selected).sort((a, b) => a - b),
		error: null,
	};
}

/**
 * Copies the given pages (0-based indices) from the source PDF into a brand
 * new PDF. Pages are copied as complete PDF objects — no rasterising, no
 * cropping, no scaling — so text, vectors and page sizes stay intact.
 */
export async function extractPages(
	source: Blob,
	pageIndices: number[]
): Promise<Blob> {
	const indices = Array.from(new Set(pageIndices)).sort((a, b) => a - b);
	if (indices.length === 0) {
		throw new Error("No pages selected.");
	}

	const sourceBytes = await source.arrayBuffer();
	const sourcePdf = await loadSourcePdf(sourceBytes);
	const totalPages = sourcePdf.getPageCount();
	assertPdfPageCount(totalPages);

	for (const index of indices) {
		if (index < 0 || index >= totalPages) {
			throw new Error(`Page ${index + 1} is out of range.`);
		}
	}

	const outputPdf = await (await loadPdfLib()).PDFDocument.create();
	const copiedPages = await outputPdf.copyPages(sourcePdf, indices);
	for (const page of copiedPages) {
		outputPdf.addPage(page);
	}

	const outputBytes = await outputPdf.save();
	return new Blob([outputBytes as unknown as BlobPart], {
		type: "application/pdf",
	});
}

export function getSlicedFileName(originalName: string): string {
	const base = originalName.replace(/\.pdf$/i, "").trim() || "document";
	return `${base}-sliced.pdf`;
}

export function formatFileSize(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function downloadBlob(blob: Blob, filename: string) {
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = filename;
	document.body.appendChild(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 2000);
}
