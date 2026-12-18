import { zip, type Zippable } from "fflate";
import { assertFileSize } from "@/utils/shared/limits";
import { readAscii } from "./bytes";
import { isJpegBytes, scanJpeg, stripJpegMetadata } from "./jpeg";
import { isPngBytes, scanPng, stripPngMetadata } from "./png";
import {
	scanPdfMetadata,
	stripPdfMetadata,
	type PdfCleanOptions,
} from "./pdfMetadata";
import {
	MetadataError,
	type CleanResult,
	type FileFormat,
	type ScanResult,
} from "./types";
import { isWebpBytes, scanWebp, stripWebpMetadata } from "./webp";

export { formatFileSize } from "./format";
export { MetadataError } from "./types";
export type {
	CleanResult,
	FileAttachmentInfo,
	FileFormat,
	FindingKind,
	MetadataFinding,
	ScanResult,
} from "./types";
export type { PdfCleanOptions } from "./pdfMetadata";

const FORMAT_EXTENSIONS: Record<FileFormat, string> = {
	jpeg: "jpg",
	png: "png",
	webp: "webp",
	pdf: "pdf",
};

const FORMAT_MIME_TYPES: Record<FileFormat, string> = {
	jpeg: "image/jpeg",
	png: "image/png",
	webp: "image/webp",
	pdf: "application/pdf",
};

export function detectFormat(bytes: Uint8Array): FileFormat | null {
	if (isJpegBytes(bytes)) return "jpeg";
	if (isPngBytes(bytes)) return "png";
	if (isWebpBytes(bytes)) return "webp";
	if (bytes.length >= 5 && readAscii(bytes, 0, 5) === "%PDF-") return "pdf";
	return null;
}

function isIsobmffImage(bytes: Uint8Array): boolean {
	if (bytes.length < 12 || readAscii(bytes, 4, 4) !== "ftyp") return false;
	const brand = readAscii(bytes, 8, 4).toLowerCase();
	return [
		"heic",
		"heix",
		"hevc",
		"hevx",
		"mif1",
		"msf1",
		"avif",
		"avis",
	].includes(brand);
}

function unsupportedMessage(bytes: Uint8Array): string {
	if (isIsobmffImage(bytes)) {
		return "HEIC, HEIF and AVIF images aren't supported yet. Convert the image to JPEG or PNG first.";
	}
	return "Unsupported file type. Choose a JPEG, PNG, WebP or PDF file.";
}

export async function scanFile(file: File): Promise<ScanResult> {
	assertFileSize(file);
	const bytes = new Uint8Array(await file.arrayBuffer());
	const format = detectFormat(bytes);
	if (!format) {
		throw new MetadataError("unsupported", unsupportedMessage(bytes));
	}
	if (format === "jpeg") return { format, ...scanJpeg(bytes) };
	if (format === "png") return { format, ...scanPng(bytes) };
	if (format === "webp") return { format, ...scanWebp(bytes) };
	return scanPdfMetadata(bytes);
}

export async function cleanFile(
	file: File,
	options: PdfCleanOptions = {},
): Promise<CleanResult> {
	assertFileSize(file);
	const bytes = new Uint8Array(await file.arrayBuffer());
	const format = detectFormat(bytes);
	if (!format) {
		throw new MetadataError("unsupported", unsupportedMessage(bytes));
	}

	let output: Uint8Array;
	let removed: string[];
	if (format === "jpeg") {
		({ bytes: output, removed } = stripJpegMetadata(bytes));
	} else if (format === "png") {
		({ bytes: output, removed } = stripPngMetadata(bytes));
	} else if (format === "webp") {
		({ bytes: output, removed } = stripWebpMetadata(bytes));
	} else {
		({ bytes: output, removed } = await stripPdfMetadata(bytes, options));
	}

	return {
		blob: new Blob([output as unknown as BlobPart], {
			type: FORMAT_MIME_TYPES[format],
		}),
		name: getCleanedFileName(file.name, format),
		removed,
		bytesBefore: bytes.length,
		bytesAfter: output.length,
	};
}

export function getCleanedFileName(
	originalName: string,
	format: FileFormat,
): string {
	const base = originalName.replace(/\.[^./\\]+$/, "").trim() || "file";
	return `${base}-clean.${FORMAT_EXTENSIONS[format]}`;
}

/** Appends " (2)", " (3)"… to duplicate names so zip entries stay distinct. */
export function uniqueNames(names: string[]): string[] {
	const used = new Set<string>();
	return names.map((name) => {
		if (!used.has(name)) {
			used.add(name);
			return name;
		}
		const dot = name.lastIndexOf(".");
		const stem = dot > 0 ? name.slice(0, dot) : name;
		const extension = dot > 0 ? name.slice(dot) : "";
		let index = 2;
		let candidate = `${stem} (${index})${extension}`;
		while (used.has(candidate)) {
			index++;
			candidate = `${stem} (${index})${extension}`;
		}
		used.add(candidate);
		return candidate;
	});
}

export interface ZipEntry {
	name: string;
	data: Uint8Array;
}

/**
 * Builds a zip archive. Entries are stored uncompressed (level 0): images
 * and most PDFs are already compressed, so this is fast and avoids burning
 * CPU on multi-megabyte batches.
 */
export function buildZip(entries: ZipEntry[]): Promise<Blob> {
	const input: Zippable = {};
	for (const entry of entries) {
		input[entry.name] = [entry.data, { level: 0 }];
	}
	return new Promise((resolve, reject) => {
		zip(input, { level: 0 }, (err, data) => {
			if (err) reject(err);
			else {
				resolve(
					new Blob([data as unknown as BlobPart], {
						type: "application/zip",
					}),
				);
			}
		});
	});
}
