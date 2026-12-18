export type WatermarkLayoutMode = "tiled" | "single";

export interface LayoutParams {
	layout: WatermarkLayoutMode;
	/** Degrees, clockwise (canvas convention). */
	rotation: number;
	/** Watermark element width / height. */
	elementAspect: number;
	/** Displayed page height / width. */
	pageAspect: number;
}

export interface Placement {
	/** Normalised centre x (0..1 of the displayed page width). */
	x: number;
	/** Normalised centre y (0..1 of the displayed page height, top-left origin). */
	y: number;
}

export interface WatermarkLayoutResult {
	placements: Placement[];
	/** Degrees, clockwise (canvas convention). */
	rotation: number;
	/** Element width as a fraction of the displayed page width. */
	elementWidth: number;
	/** Element height in the same units (fraction of the displayed page width). */
	elementHeight: number;
}

const TILED_MAX_WIDTH = 0.3;
const TILED_MAX_HEIGHT = 0.16;
const SINGLE_MAX_WIDTH = 0.6;
const SINGLE_MAX_HEIGHT = 0.35;
const TILE_GAP = 1.25;

function positiveOr(value: number, fallback: number): number {
	return Number.isFinite(value) && value > 0 ? value : fallback;
}

/**
 * Computes watermark positions in normalised display space. Layout is done in
 * "page-width units" (page width = 1, page height = pageAspect) so rotation
 * and spacing behave the same on canvas and in PDF points.
 */
export function computeWatermarkLayout(
	params: LayoutParams,
): WatermarkLayoutResult {
	const aspect = positiveOr(params.elementAspect, 1);
	const pageHeight = positiveOr(params.pageAspect, 1);
	const rotation = Number.isFinite(params.rotation) ? params.rotation : 0;

	const maxWidth =
		params.layout === "single" ? SINGLE_MAX_WIDTH : TILED_MAX_WIDTH;
	const maxHeight =
		params.layout === "single" ? SINGLE_MAX_HEIGHT : TILED_MAX_HEIGHT;

	let elementWidth = maxWidth;
	let elementHeight = elementWidth / aspect;
	if (elementHeight > maxHeight) {
		elementHeight = maxHeight;
		elementWidth = elementHeight * aspect;
	}

	if (params.layout === "single") {
		return {
			placements: [{ x: 0.5, y: 0.5 }],
			rotation,
			elementWidth,
			elementHeight,
		};
	}

	const radians = (rotation * Math.PI) / 180;
	const absCos = Math.abs(Math.cos(radians));
	const absSin = Math.abs(Math.sin(radians));
	// Rotated bounding box of the element, so neighbouring tiles never overlap.
	const boxWidth = elementWidth * absCos + elementHeight * absSin;
	const boxHeight = elementWidth * absSin + elementHeight * absCos;
	const stepX = Math.max(boxWidth * TILE_GAP, 1e-6);
	const stepY = Math.max(boxHeight * TILE_GAP, 1e-6);

	// Enough columns/rows that the tiles' bounding boxes cover the whole page;
	// edge tiles are allowed to bleed past the page edge.
	const cols = Math.max(1, Math.ceil((1 - boxWidth) / stepX) + 1);
	const rows = Math.max(1, Math.ceil((pageHeight - boxHeight) / stepY) + 1);
	const startX = 0.5 - ((cols - 1) * stepX) / 2;
	const startY = pageHeight / 2 - ((rows - 1) * stepY) / 2;

	const placements: Placement[] = [];
	for (let row = 0; row < rows; row++) {
		for (let col = 0; col < cols; col++) {
			placements.push({
				x: startX + col * stepX,
				y: (startY + row * stepY) / pageHeight,
			});
		}
	}

	return { placements, rotation, elementWidth, elementHeight };
}

export type PageRotation = 0 | 90 | 180 | 270;

export function normalizePageRotation(angle: number): PageRotation {
	if (!Number.isFinite(angle)) return 0;
	const rounded = Math.round(angle / 90) * 90;
	return ((((rounded % 360) + 360) % 360) as PageRotation);
}

/** Size of a PDF page as the viewer displays it after applying /Rotate. */
export function displayedPageSize(
	width: number,
	height: number,
	pageRotation: number,
): { width: number; height: number } {
	const rotation = normalizePageRotation(pageRotation);
	return rotation === 90 || rotation === 270
		? { width: height, height: width }
		: { width, height };
}

export interface PdfPlacement {
	/** Centre in PDF user space (points, origin bottom-left). */
	x: number;
	y: number;
	/** Rotation in degrees, counter-clockwise (PDF convention). */
	rotate: number;
}

/**
 * Maps a placement on the displayed page (normalised, top-left origin) into
 * the page's unrotated user space and converts the canvas rotation into a
 * PDF rotation, accounting for the page's /Rotate entry.
 */
export function mapPlacementToPdf(
	placement: Placement,
	pageWidth: number,
	pageHeight: number,
	pageRotation: number,
	displayRotation: number,
): PdfPlacement {
	const rotation = normalizePageRotation(pageRotation);
	const display = displayedPageSize(pageWidth, pageHeight, rotation);
	const xd = placement.x * display.width;
	const yd = placement.y * display.height;

	let x: number;
	let y: number;
	switch (rotation) {
		case 90:
			x = yd;
			y = xd;
			break;
		case 180:
			x = pageWidth - xd;
			y = yd;
			break;
		case 270:
			x = pageWidth - yd;
			y = pageHeight - xd;
			break;
		default:
			x = xd;
			y = pageHeight - yd;
			break;
	}

	return { x, y, rotate: rotation - displayRotation };
}
