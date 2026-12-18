let pdfjsPromise: Promise<typeof import("pdfjs-dist")> | null = null;

/**
 * Lazily loads pdf.js in the browser and points it at the bundled worker.
 * Kept dynamic so pdf.js is never evaluated during server rendering.
 */
export function loadPdfJs(): Promise<typeof import("pdfjs-dist")> {
	if (!pdfjsPromise) {
		pdfjsPromise = import("pdfjs-dist").then((pdfjs) => {
			pdfjs.GlobalWorkerOptions.workerSrc = new URL(
				"pdfjs-dist/build/pdf.worker.min.mjs",
				import.meta.url
			).toString();
			return pdfjs;
		});
	}
	return pdfjsPromise;
}
