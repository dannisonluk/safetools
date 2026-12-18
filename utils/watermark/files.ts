export type WatermarkImageFormat = "jpeg" | "png" | "webp";

export function detectImageFormat(file: {
	name: string;
	type: string;
}): WatermarkImageFormat | null {
	const type = file.type.toLowerCase();
	if (type === "image/jpeg" || type === "image/jpg") return "jpeg";
	if (type === "image/png") return "png";
	if (type === "image/webp") return "webp";
	if (/\.jpe?g$/i.test(file.name)) return "jpeg";
	if (/\.png$/i.test(file.name)) return "png";
	if (/\.webp$/i.test(file.name)) return "webp";
	return null;
}

export function getWatermarkedPdfName(originalName: string): string {
	const base = originalName.replace(/\.pdf$/i, "").trim() || "document";
	return `${base}-watermarked.pdf`;
}

export function getWatermarkedImageName(
	originalName: string,
	outputExt: "jpg" | "png",
): string {
	const base = originalName.replace(/\.[^./\\]+$/, "").trim() || "image";
	return `${base}-watermarked.${outputExt}`;
}

export { formatFileSize } from "@/utils/shared/format";
