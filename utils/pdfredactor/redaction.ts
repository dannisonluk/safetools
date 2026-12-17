import { PDFDocument } from "@cantoo/pdf-lib";
import { loadPdfJs } from "./pdfjs";
import { assertPdfPageCount } from "@/utils/shared/limits";
export { isPdfFile } from "@/utils/shared/fileTypes";

export interface RedactionRect {
	id: string;
	/** Normalized 0..1 relative to the rendered page width. */
	x: number;
	/** Normalized 0..1 relative to the rendered page height. */
	y: number;
	width: number;
	height: number;
}

/** One array of redaction rectangles per page (index 0 = page 1). */
export type RedactionsByPage = RedactionRect[][];

export const DPI_OPTIONS = [150, 200, 300] as const;
export type RedactionDpi = (typeof DPI_OPTIONS)[number];

export interface RedactPdfOptions {
	dpi: RedactionDpi;
	onProgress?: (completedPages: number, totalPages: number) => void;
}

export interface RedactPdfResult {
	blob: Blob;
	pageCount: number;
	boxCount: number;
}

const JPEG_QUALITY = 0.92;

export function formatFileSize(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getRedactedFileName(originalName: string): string {
	const base = originalName.replace(/\.pdf$/i, "").trim() || "document";
	return `${base}-redacted.pdf`;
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

export function countRedactions(redactions: RedactionsByPage): number {
	return redactions.reduce((sum, page) => sum + page.length, 0);
}

/**
 * Paints solid black rectangles onto a rendered page canvas. Coordinates are
 * normalized to the canvas size. Edges are rounded outwards (floor/ceil) so
 * anti-aliased edge pixels of the content underneath can never survive.
 */
export function applyRedactionRects(
	ctx: CanvasRenderingContext2D,
	rects: RedactionRect[],
	width: number,
	height: number,
): void {
	ctx.save();
	ctx.fillStyle = "#000000";
	for (const rect of rects) {
		if (rect.width <= 0 || rect.height <= 0) continue;

		const rawX0 = Math.floor(rect.x * width);
		const rawY0 = Math.floor(rect.y * height);
		const rawX1 = Math.ceil((rect.x + rect.width) * width);
		const rawY1 = Math.ceil((rect.y + rect.height) * height);

		const x0 = Math.max(0, Math.min(width, rawX0));
		const y0 = Math.max(0, Math.min(height, rawY0));
		const x1 = Math.max(0, Math.min(width, rawX1));
		const y1 = Math.max(0, Math.min(height, rawY1));

		if (x1 > x0 && y1 > y0) {
			ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
		}
	}
	ctx.restore();
}

function canvasToJpegBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
	return new Promise((resolve, reject) => {
		canvas.toBlob(
			(blob) => {
				if (!blob) {
					reject(new Error("Could not encode the page image."));
					return;
				}
				blob.arrayBuffer()
					.then((buffer) => resolve(new Uint8Array(buffer)))
					.catch(reject);
			},
			"image/jpeg",
			JPEG_QUALITY,
		);
	});
}

/**
 * Clears identifying metadata from a freshly built redacted PDF and stamps it
 * as produced by this tool. Kept separate from the rendering loop so the
 * output-metadata guarantee can be unit-tested without a canvas.
 */
export function finalizeRedactedPdf(
	outputPdf: PDFDocument,
	now: Date = new Date(),
): void {
	outputPdf.setTitle("");
	outputPdf.setAuthor("");
	outputPdf.setSubject("");
	outputPdf.setKeywords([]);
	outputPdf.setCreator("Safetools PDF Redactor");
	outputPdf.setProducer("Safetools PDF Redactor");
	outputPdf.setCreationDate(now);
	outputPdf.setModificationDate(now);
}

/**
 * Builds a brand-new PDF made only of flattened page images with the black
 * boxes burned in. The original document is never copied into the output, so
 * redacted text, hidden layers, annotations, attachments, links and metadata
 * cannot be recovered from the downloaded file.
 */
export async function redactPdf(
	source: Blob,
	redactions: RedactionsByPage,
	options: RedactPdfOptions,
): Promise<RedactPdfResult> {
	const { dpi, onProgress } = options;
	if (!DPI_OPTIONS.includes(dpi)) {
		throw new Error("Unsupported output quality.");
	}

	const sourceBytes = await source.arrayBuffer();
	const pdfjs = await loadPdfJs();
	const loadingTask = pdfjs.getDocument({
		data: new Uint8Array(sourceBytes),
		isEvalSupported: false,
	});
	const pdfDoc = await loadingTask.promise;

	try {
		const totalPages = pdfDoc.numPages;
		assertPdfPageCount(totalPages);
		const outputPdf = await PDFDocument.create();
		const scale = dpi / 72;
		let boxCount = 0;

		onProgress?.(0, totalPages);

		for (let pageNumber = 1; pageNumber <= totalPages; pageNumber++) {
			const page = await pdfDoc.getPage(pageNumber);
			const baseViewport = page.getViewport({ scale: 1 });
			const viewport = page.getViewport({ scale });
			const width = Math.max(1, Math.round(viewport.width));
			const height = Math.max(1, Math.round(viewport.height));

			const canvas = document.createElement("canvas");
			canvas.width = width;
			canvas.height = height;

			try {
				const renderTask = page.render({
					canvas,
					viewport,
					background: "#ffffff",
				});
				await renderTask.promise;

				const ctx = canvas.getContext("2d");
				if (!ctx) {
					throw new Error("Canvas 2D context is unavailable.");
				}

				const rects = (redactions[pageNumber - 1] ?? []).filter(
					(rect) => rect.width > 0 && rect.height > 0,
				);
				if (rects.length > 0) {
					applyRedactionRects(ctx, rects, width, height);
					boxCount += rects.length;
				}

				const jpegBytes = await canvasToJpegBytes(canvas);
				const image = await outputPdf.embedJpg(jpegBytes);
				const outputPage = outputPdf.addPage([
					baseViewport.width,
					baseViewport.height,
				]);
				outputPage.drawImage(image, {
					x: 0,
					y: 0,
					width: baseViewport.width,
					height: baseViewport.height,
				});
			} finally {
				canvas.width = 0;
				canvas.height = 0;
				page.cleanup();
			}

			onProgress?.(pageNumber, totalPages);

			// Let the browser paint the progress update between pages.
			await new Promise<void>((resolve) => {
				window.setTimeout(resolve, 0);
			});
		}

		finalizeRedactedPdf(outputPdf);

		const outputBytes = await outputPdf.save();
		return {
			blob: new Blob([outputBytes as unknown as BlobPart], {
				type: "application/pdf",
			}),
			pageCount: totalPages,
			boxCount,
		};
	} finally {
		await pdfDoc.destroy();
	}
}
