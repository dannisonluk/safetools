/**
 * Shared input limits.
 *
 * Every tool parses untrusted files in the browser, so oversized inputs can
 * exhaust memory or freeze the tab. These limits are enforced both in the UI
 * (early, friendly errors) and in the processing utilities (defence in depth).
 */

export const MAX_FILE_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB per file
export const MAX_FILES_PER_TOOL = 50;
export const MAX_PDF_PAGES_PER_FILE = 500;
export const MAX_TOTAL_PDF_PAGES = 1000;
export const MAX_IMAGE_PIXELS = 50_000_000; // 50 MP
export const MAX_IMAGE_DIMENSION = 16_384; // px per side

export class InputLimitError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "InputLimitError";
	}
}

export function formatLimitBytes(bytes: number): string {
	if (bytes >= 1024 * 1024) {
		return `${Math.round(bytes / (1024 * 1024))} MB`;
	}
	if (bytes >= 1024) {
		return `${Math.round(bytes / 1024)} KB`;
	}
	return `${bytes} B`;
}

export function assertFileSize(file: { name: string; size: number }): void {
	if (file.size > MAX_FILE_SIZE_BYTES) {
		throw new InputLimitError(
			`"${file.name}" is ${formatLimitBytes(
				file.size
			)}, above the ${formatLimitBytes(MAX_FILE_SIZE_BYTES)} per-file limit.`
		);
	}
}

export function assertFileCount(count: number): void {
	if (count > MAX_FILES_PER_TOOL) {
		throw new InputLimitError(
			`Too many files. A maximum of ${MAX_FILES_PER_TOOL} files can be processed at once.`
		);
	}
}

export function assertPdfPageCount(count: number, name?: string): void {
	if (count > MAX_PDF_PAGES_PER_FILE) {
		const label = name ? `"${name}"` : "This PDF";
		throw new InputLimitError(
			`${label} has ${count} pages, above the ${MAX_PDF_PAGES_PER_FILE}-page limit.`
		);
	}
}

export function assertTotalPageCount(count: number): void {
	if (count > MAX_TOTAL_PDF_PAGES) {
		throw new InputLimitError(
			`The output would have ${count} pages, above the ${MAX_TOTAL_PDF_PAGES}-page limit.`
		);
	}
}

export function assertImageDimensions(
	width: number,
	height: number,
	name?: string
): void {
	const label = name ? `"${name}"` : "This image";
	if (width <= 0 || height <= 0) {
		throw new InputLimitError(`${label} has no readable dimensions.`);
	}
	if (
		width > MAX_IMAGE_DIMENSION ||
		height > MAX_IMAGE_DIMENSION ||
		width * height > MAX_IMAGE_PIXELS
	) {
		throw new InputLimitError(
			`${label} is ${width}×${height} px, above the ${
				MAX_IMAGE_PIXELS / 1_000_000
			} MP / ${MAX_IMAGE_DIMENSION} px limit.`
		);
	}
}
