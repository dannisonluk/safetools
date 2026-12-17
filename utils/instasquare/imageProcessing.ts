/**
 * Image Processing Utilities
 *
 * PRIVACY GUARANTEE:
 * All image processing happens client-side using the HTML5 Canvas API.
 * No network requests are made. Images are processed entirely in the browser's memory.
 *
 * How it works:
 * 1. User selects image -> File is read using FileReader API (local)
 * 2. Image is loaded into an HTMLImageElement (in memory)
 * 3. Canvas API manipulates pixels directly in browser memory
 * 4. Result is converted to Blob (still in memory)
 * 5. Blob is offered as download (local file system)
 *
 * No server communication occurs at any point.
 */

import {
	assertImageDimensions,
	InputLimitError,
	MAX_IMAGE_DIMENSION,
	MAX_IMAGE_PIXELS,
} from "@/utils/shared/limits";
import { safeHexColor } from "@/utils/shared/color";

export function canvasToBlob(
	canvas: HTMLCanvasElement,
	type: "image/png" | "image/jpeg" | "image/webp" = "image/png",
	quality?: number
): Promise<Blob> {
	return new Promise<Blob>((resolve, reject) => {
		canvas.toBlob(
			(blob) => {
				if (blob) {
					resolve(blob);
				} else {
					reject(new Error("Failed to create blob from canvas"));
				}
			},
			type,
			quality
		);
	});
}

export function createCanvas(w: number, h: number): HTMLCanvasElement {
	const width = Math.max(1, Math.round(w));
	const height = Math.max(1, Math.round(h));
	if (
		width > MAX_IMAGE_DIMENSION ||
		height > MAX_IMAGE_DIMENSION ||
		width * height > MAX_IMAGE_PIXELS
	) {
		throw new InputLimitError(
			`The output image (${width}×${height} px) exceeds the ${
				MAX_IMAGE_PIXELS / 1_000_000
			} MP / ${MAX_IMAGE_DIMENSION} px limit. Choose a smaller output size.`
		);
	}
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	return canvas;
}

export function loadImage(src: string): Promise<HTMLImageElement> {
	return new Promise<HTMLImageElement>((resolve, reject) => {
		const img = new Image();
		img.onload = () => resolve(img);
		img.onerror = () => reject(new Error("Failed to load image"));
		img.src = src;
	});
}

// Square Processing Functions
export async function squareByCrop(
	img: HTMLImageElement,
	size: number
): Promise<Blob> {
	const iw = img.naturalWidth || img.width;
	const ih = img.naturalHeight || img.height;
	assertImageDimensions(iw, ih);

	const canvas = createCanvas(size, size);
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("Failed to get canvas context");

	// Calculate scale to cover the square (crop excess)
	const scale = Math.max(size / iw, size / ih);
	const dw = iw * scale;
	const dh = ih * scale;
	const dx = (size - dw) / 2;
	const dy = (size - dh) / 2;

	ctx.imageSmoothingQuality = "high";
	ctx.drawImage(img, dx, dy, dw, dh);

	return canvasToBlob(canvas);
}

export async function squareWithColor(
	img: HTMLImageElement,
	size: number,
	color = "#000000"
): Promise<Blob> {
	const iw = img.naturalWidth || img.width;
	const ih = img.naturalHeight || img.height;
	assertImageDimensions(iw, ih);

	const canvas = createCanvas(size, size);
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("Failed to get canvas context");

	// Fill background with color (only valid hex values reach the canvas)
	ctx.fillStyle = safeHexColor(color, "#000000");
	ctx.fillRect(0, 0, size, size);

	// Calculate scale to contain the image (add padding)
	const scale = Math.min(size / iw, size / ih);
	const dw = iw * scale;
	const dh = ih * scale;
	const dx = (size - dw) / 2;
	const dy = (size - dh) / 2;

	ctx.imageSmoothingQuality = "high";
	ctx.drawImage(img, dx, dy, dw, dh);

	return canvasToBlob(canvas);
}

export async function squareWithBlur(
	img: HTMLImageElement,
	size: number
): Promise<Blob> {
	const iw = img.naturalWidth || img.width;
	const ih = img.naturalHeight || img.height;
	assertImageDimensions(iw, ih);

	const canvas = createCanvas(size, size);
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("Failed to get canvas context");

	// Draw blurred background (cover)
	const coverScale = Math.max(size / iw, size / ih);
	const dwCover = iw * coverScale;
	const dhCover = ih * coverScale;
	const dxCover = (size - dwCover) / 2;
	const dyCover = (size - dhCover) / 2;

	ctx.filter = "blur(24px) brightness(0.9)";
	ctx.drawImage(img, dxCover, dyCover, dwCover, dhCover);
	ctx.filter = "none";

	// Draw sharp foreground (contain)
	const containScale = Math.min(size / iw, size / ih);
	const dw = iw * containScale;
	const dh = ih * containScale;
	const dx = (size - dw) / 2;
	const dy = (size - dh) / 2;

	ctx.imageSmoothingQuality = "high";
	ctx.drawImage(img, dx, dy, dw, dh);

	return canvasToBlob(canvas);
}

// Stitch direction (used by the Stitch editor)
export type StitchDirection = "horizontal" | "vertical";

