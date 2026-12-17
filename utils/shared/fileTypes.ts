/**
 * File-type detection shared by every tool.
 *
 * Browsers sometimes report an empty or generic MIME type (e.g. for files
 * dragged from other apps), so the extension is used as a fallback. These
 * checks only route a file to the right parser — the parsers themselves
 * still validate content and limits.
 */

export function isPdfFile(file: File): boolean {
	return (
		file.type === "application/pdf" || /\.pdf$/i.test(file.name)
	);
}

export function isImageFile(file: File): boolean {
	if (file.type.startsWith("image/")) return true;
	return /\.(png|jpe?g|webp|gif|bmp|svg|avif)$/i.test(file.name);
}

export function isSupportedFile(file: File): boolean {
	return isPdfFile(file) || isImageFile(file);
}
