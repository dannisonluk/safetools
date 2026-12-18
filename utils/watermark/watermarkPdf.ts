import { PDFDocument, degrees } from "@cantoo/pdf-lib";
import {
	isEncryptedPdfError,
	removeDecryptionRemnants,
} from "@/utils/shared/pdfEncryption";
import { assertFileSize, assertPdfPageCount } from "@/utils/shared/limits";
import {
	computeWatermarkLayout,
	displayedPageSize,
	mapPlacementToPdf,
	type WatermarkLayoutMode,
} from "./layout";

export type WatermarkErrorCode = "invalid" | "encrypted" | "unsupported";

export class WatermarkError extends Error {
	readonly code: WatermarkErrorCode;

	constructor(code: WatermarkErrorCode, message: string) {
		super(message);
		this.name = "WatermarkError";
		this.code = code;
	}
}

export interface PdfSourceInfo {
	pageCount: number;
	/** True when the PDF was encrypted with owner restrictions (opens without a password). */
	encrypted: boolean;
}

interface LoadedPdf {
	pdfDoc: PDFDocument;
	encrypted: boolean;
}

async function loadPdfSource(bytes: Uint8Array): Promise<LoadedPdf> {
	try {
		return {
			pdfDoc: await PDFDocument.load(bytes, { updateMetadata: false }),
			encrypted: false,
		};
	} catch (err) {
		if (!isEncryptedPdfError(err)) {
			throw new WatermarkError(
				"invalid",
				"This file is not a valid PDF, or it is damaged.",
			);
		}
	}
	// Owner-password-only PDFs open with the empty user password.
	try {
		return {
			pdfDoc: await PDFDocument.load(bytes, {
				updateMetadata: false,
				password: "",
			}),
			encrypted: true,
		};
	} catch {
		throw new WatermarkError(
			"encrypted",
			"This PDF needs a password to open. Remove its open password first, then add a watermark.",
		);
	}
}

export async function inspectPdfForWatermark(
	source: Blob,
): Promise<PdfSourceInfo> {
	assertFileSize({ name: "This PDF", size: source.size });
	const bytes = new Uint8Array(await source.arrayBuffer());
	const { pdfDoc, encrypted } = await loadPdfSource(bytes);
	const pageCount = pdfDoc.getPageCount();
	assertPdfPageCount(pageCount);
	return { pageCount, encrypted };
}

export interface WatermarkPdfOptions {
	/** PNG bytes of the watermark element (text rasterised or logo converted). */
	elementPng: Uint8Array;
	/** Element width / height. */
	elementAspect: number;
	layout: WatermarkLayoutMode;
	/** Degrees, clockwise (canvas convention). */
	rotation: number;
	/** 0..1 */
	opacity: number;
	pages: "all" | "first";
	onProgress?: (done: number, total: number) => void;
}

export interface WatermarkPdfResult {
	blob: Blob;
	pageCount: number;
	pagesWatermarked: number;
}

/**
 * Stamps a transparent PNG over each selected page of a PDF. The watermark is
 * drawn as page content (image XObject) on top of the existing content, so
 * the original text stays selectable. Rotation and placement are computed in
 * display space and mapped into the page's user space, so pages with /Rotate
 * entries get the watermark the right way up.
 */
export async function watermarkPdf(
	source: Blob,
	options: WatermarkPdfOptions,
): Promise<WatermarkPdfResult> {
	if (
		!Number.isFinite(options.opacity) ||
		options.opacity <= 0 ||
		options.opacity > 1
	) {
		throw new WatermarkError(
			"invalid",
			"Opacity must be between 1% and 100%.",
		);
	}
	if (
		!Number.isFinite(options.elementAspect) ||
		options.elementAspect <= 0
	) {
		throw new WatermarkError("invalid", "The watermark element is not valid.");
	}
	if (!Number.isFinite(options.rotation)) {
		throw new WatermarkError("invalid", "Rotation must be a number.");
	}
	assertFileSize({ name: "This PDF", size: source.size });

	const bytes = new Uint8Array(await source.arrayBuffer());
	const { pdfDoc, encrypted } = await loadPdfSource(bytes);
	const pageCount = pdfDoc.getPageCount();
	assertPdfPageCount(pageCount);

	// Owner-password-only PDFs are opened through the decrypting parser; drop
	// the old encryption dictionary and stale objects before rewriting.
	if (encrypted) removeDecryptionRemnants(pdfDoc);

	const image = await pdfDoc.embedPng(options.elementPng).catch(() => {
		throw new WatermarkError(
			"invalid",
			"The watermark image could not be embedded.",
		);
	});

	const pages = pdfDoc.getPages();
	const targets = options.pages === "first" ? pages.slice(0, 1) : pages;

	for (let index = 0; index < targets.length; index++) {
		const page = targets[index];
		const pageRotation = page.getRotation().angle;
		const { width, height } = page.getSize();
		const display = displayedPageSize(width, height, pageRotation);
		const layoutResult = computeWatermarkLayout({
			layout: options.layout,
			rotation: options.rotation,
			elementAspect: options.elementAspect,
			pageAspect: display.height / display.width,
		});
		const drawWidth = layoutResult.elementWidth * display.width;
		const drawHeight = layoutResult.elementHeight * display.width;
		const halfWidth = drawWidth / 2;
		const halfHeight = drawHeight / 2;

		for (const placement of layoutResult.placements) {
			const mapped = mapPlacementToPdf(
				placement,
				width,
				height,
				pageRotation,
				options.rotation,
			);
			// pdf-lib rotates the image around its bottom-left anchor, so shift
			// the anchor by the rotated half-size to rotate around the centre.
			const radians = (mapped.rotate * Math.PI) / 180;
			const cos = Math.cos(radians);
			const sin = Math.sin(radians);
			const anchorX = mapped.x - (cos * halfWidth - sin * halfHeight);
			const anchorY = mapped.y - (sin * halfWidth + cos * halfHeight);

			page.drawImage(image, {
				x: anchorX,
				y: anchorY,
				width: drawWidth,
				height: drawHeight,
				rotate: degrees(mapped.rotate),
				opacity: options.opacity,
			});
		}

		if (options.onProgress) {
			options.onProgress(index + 1, targets.length);
			// Let the browser paint the progress update between pages.
			await new Promise<void>((resolve) => {
				setTimeout(resolve, 0);
			});
		}
	}

	const output = await pdfDoc.save({ updateFieldAppearances: false });
	return {
		blob: new Blob([output as unknown as BlobPart], {
			type: "application/pdf",
		}),
		pageCount,
		pagesWatermarked: targets.length,
	};
}
