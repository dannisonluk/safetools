import type { WatermarkLayoutResult } from "./layout";
import { WatermarkError } from "./watermarkPdf";

const TEXT_FONT_FAMILY =
	'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const TEXT_BASE_FONT_SIZE = 200;
const TEXT_PADDING = 28;
const MAX_TEXT_CANVAS_WIDTH = 4096;
const JPEG_QUALITY = 0.92;

export interface TextElement {
	canvas: HTMLCanvasElement;
	aspect: number;
}

/**
 * Renders the watermark text onto a transparent canvas with the device's
 * fonts. Rasterising means any script (Chinese, emoji, symbols) works without
 * bundling or uploading a font, and the same element can be drawn in previews
 * and embedded in PDFs.
 */
export function buildTextElement(
	text: string,
	color: string,
): TextElement | null {
	const measureCanvas = document.createElement("canvas");
	const measureContext = measureCanvas.getContext("2d");
	if (!measureContext) return null;

	measureContext.font = `700 ${TEXT_BASE_FONT_SIZE}px ${TEXT_FONT_FAMILY}`;
	const measuredWidth = Math.max(1, measureContext.measureText(text).width);
	// Shrink very long strings so the canvas never exceeds browser limits.
	const fontSize = Math.max(
		24,
		Math.min(
			TEXT_BASE_FONT_SIZE,
			Math.floor(
				((MAX_TEXT_CANVAS_WIDTH - TEXT_PADDING * 2) / measuredWidth) *
					TEXT_BASE_FONT_SIZE,
			),
		),
	);
	const textWidth = (measuredWidth * fontSize) / TEXT_BASE_FONT_SIZE;

	const canvas = document.createElement("canvas");
	canvas.width = Math.min(
		MAX_TEXT_CANVAS_WIDTH,
		Math.ceil(textWidth) + TEXT_PADDING * 2,
	);
	canvas.height = Math.ceil(fontSize * 1.25) + TEXT_PADDING * 2;

	const context = canvas.getContext("2d");
	if (!context) return null;
	context.clearRect(0, 0, canvas.width, canvas.height);
	context.font = `700 ${fontSize}px ${TEXT_FONT_FAMILY}`;
	context.fillStyle = color;
	context.textAlign = "center";
	context.textBaseline = "middle";
	context.fillText(text, canvas.width / 2, canvas.height / 2);

	return { canvas, aspect: canvas.width / canvas.height };
}

export function canvasToBlob(
	canvas: HTMLCanvasElement,
	type: string,
	quality?: number,
): Promise<Blob> {
	return new Promise((resolve, reject) => {
		canvas.toBlob(
			(blob) => {
				if (blob) resolve(blob);
				else {
					reject(
						new WatermarkError(
							"invalid",
							"The image is too large to export in this browser.",
						),
					);
				}
			},
			type,
			quality,
		);
	});
}

export async function canvasToPngBytes(
	canvas: HTMLCanvasElement,
): Promise<Uint8Array> {
	const blob = await canvasToBlob(canvas, "image/png");
	return new Uint8Array(await blob.arrayBuffer());
}

/** Converts a logo image to PNG bytes for embedding in a PDF. */
export async function imageToPngBytes(
	bitmap: ImageBitmap,
	maxSide = 2048,
): Promise<Uint8Array> {
	const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
	const canvas = document.createElement("canvas");
	canvas.width = Math.max(1, Math.round(bitmap.width * scale));
	canvas.height = Math.max(1, Math.round(bitmap.height * scale));
	const context = canvas.getContext("2d");
	if (!context) {
		throw new WatermarkError(
			"invalid",
			"This image is too large to process in your browser.",
		);
	}
	try {
		context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
		return await canvasToPngBytes(canvas);
	} finally {
		canvas.width = 0;
		canvas.height = 0;
	}
}

export function drawWatermarkOnCanvas(
	context: CanvasRenderingContext2D,
	params: {
		width: number;
		height: number;
		element: CanvasImageSource;
		layout: WatermarkLayoutResult;
		opacity: number;
	},
): void {
	const { width, height, element, layout, opacity } = params;
	// elementWidth / elementHeight are in page-width units, so both scale by width.
	const elementWidth = layout.elementWidth * width;
	const elementHeight = layout.elementHeight * width;
	const radians = (layout.rotation * Math.PI) / 180;

	context.save();
	context.globalAlpha = opacity;
	for (const placement of layout.placements) {
		context.save();
		context.translate(placement.x * width, placement.y * height);
		context.rotate(radians);
		context.drawImage(
			element,
			-elementWidth / 2,
			-elementHeight / 2,
			elementWidth,
			elementHeight,
		);
		context.restore();
	}
	context.restore();
}

export interface RenderImageOptions {
	bitmap: ImageBitmap;
	width: number;
	height: number;
	outputMime: "image/jpeg" | "image/png";
	element: CanvasImageSource;
	layout: WatermarkLayoutResult;
	opacity: number;
}

/** Draws the image at full resolution with the watermark and encodes it. */
export async function renderWatermarkedImage(
	options: RenderImageOptions,
): Promise<Blob> {
	const { bitmap, width, height, outputMime, element, layout, opacity } =
		options;
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const context = canvas.getContext("2d");
	if (!context) {
		throw new WatermarkError(
			"invalid",
			"This image is too large to process in your browser.",
		);
	}
	try {
		if (outputMime === "image/jpeg") {
			context.fillStyle = "#ffffff";
			context.fillRect(0, 0, width, height);
		}
		context.drawImage(bitmap, 0, 0, width, height);
		drawWatermarkOnCanvas(context, {
			width,
			height,
			element,
			layout,
			opacity,
		});
		return await canvasToBlob(canvas, outputMime, JPEG_QUALITY);
	} finally {
		canvas.width = 0;
		canvas.height = 0;
	}
}
