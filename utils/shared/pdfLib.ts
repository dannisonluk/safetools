let pdfLibPromise: Promise<typeof import("@cantoo/pdf-lib")> | null = null;

/**
 * Lazily loads `@cantoo/pdf-lib` on demand so initial route bundles stay
 * light until the user actually processes or exports a PDF.
 */
export function loadPdfLib(): Promise<typeof import("@cantoo/pdf-lib")> {
	if (!pdfLibPromise) {
		pdfLibPromise = import("@cantoo/pdf-lib");
	}
	return pdfLibPromise;
}
