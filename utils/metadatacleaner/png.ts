import { unzlibSync } from "fflate";
import {
	concatBytes,
	decodeLatin1,
	decodeUtf8,
	readAscii,
	readU16BE,
	readU32BE,
} from "./bytes";
import { parseExifTiff } from "./exif";
import { cleanText, pad2, truncateText } from "./format";
import type { ImageScanResult, ImageStripResult } from "./jpeg";
import { addFinding, MetadataError, type MetadataFinding } from "./types";
import { extractXmpFindings } from "./xmp";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * Ancillary chunks that carry colour, transparency or animation data and
 * never personal information. Everything else that is not critical is
 * treated as metadata and removed.
 */
const SAFE_ANCILLARY = new Set([
	"iCCP",
	"sRGB",
	"gAMA",
	"cHRM",
	"pHYs",
	"bKGD",
	"tRNS",
	"sBIT",
	"hIST",
	"sPLT",
	"acTL",
	"fcTL",
	"fdAT",
	"cICP",
	"mDCv",
	"cLLi",
]);

const XMP_KEYWORD = "XML:com.adobe.xmp";

const AI_KEYWORDS = new Set([
	"parameters",
	"prompt",
	"workflow",
	"dream",
	"sd-metadata",
	"invokeai_metadata",
	"invokeai_graph",
	"comfyui",
]);

interface PngChunk {
	type: string;
	typeOffset: number;
	dataStart: number;
	dataEnd: number;
	end: number;
}

interface PngText {
	keyword: string;
	text: string;
}

export function isPngBytes(bytes: Uint8Array): boolean {
	if (bytes.length < PNG_SIGNATURE.length) return false;
	return PNG_SIGNATURE.every((value, index) => bytes[index] === value);
}

function* pngChunks(bytes: Uint8Array): Generator<PngChunk> {
	if (!isPngBytes(bytes)) {
		throw new MetadataError("invalid", "This file is not a valid PNG image.");
	}
	let offset = 8;
	let sawEnd = false;
	while (offset + 12 <= bytes.length) {
		const length = readU32BE(bytes, offset);
		if (length === null || length > bytes.length - offset - 12) {
			throw new MetadataError(
				"invalid",
				"This PNG contains a malformed chunk.",
			);
		}
		const type = readAscii(bytes, offset + 4, 4);
		if (!/^[A-Za-z]{4}$/.test(type)) {
			throw new MetadataError(
				"invalid",
				"This PNG contains a malformed chunk.",
			);
		}
		const chunk: PngChunk = {
			type,
			typeOffset: offset + 4,
			dataStart: offset + 8,
			dataEnd: offset + 8 + length,
			end: offset + 12 + length,
		};
		yield chunk;
		offset = chunk.end;
		if (type === "IEND") {
			sawEnd = true;
			break;
		}
	}
	if (!sawEnd) {
		throw new MetadataError("invalid", "This PNG is truncated.");
	}
}

function isCriticalChunk(type: string): boolean {
	const first = type.charCodeAt(0);
	return first >= 65 && first <= 90;
}

function readPngText(type: string, data: Uint8Array): PngText | null {
	const nul = data.indexOf(0);
	if (nul <= 0) return null;
	const keyword = decodeLatin1(data.subarray(0, nul));
	if (type === "tEXt") {
		return {
			keyword,
			text: cleanText(decodeUtf8(data.subarray(nul + 1))),
		};
	}
	if (type === "zTXt") {
		if (data[nul + 1] !== 0) return { keyword, text: "" };
		try {
			return {
				keyword,
				text: cleanText(decodeUtf8(unzlibSync(data.subarray(nul + 2)))),
			};
		} catch {
			return { keyword, text: "" };
		}
	}
	// iTXt: keyword\0 compFlag compMethod language\0 translated\0 text
	const compressed = data[nul + 1] === 1;
	const method = data[nul + 2];
	const languageEnd = data.indexOf(0, nul + 3);
	if (languageEnd === -1) return { keyword, text: "" };
	const translatedEnd = data.indexOf(0, languageEnd + 1);
	if (translatedEnd === -1) return { keyword, text: "" };
	let raw = data.subarray(translatedEnd + 1);
	if (compressed) {
		if (method !== 0) return { keyword, text: "" };
		try {
			raw = unzlibSync(raw);
		} catch {
			return { keyword, text: "" };
		}
	}
	return { keyword, text: cleanText(decodeUtf8(raw)) };
}

function textFinding(keyword: string, text: string): MetadataFinding | null {
	if (!text) return null;
	const lower = keyword.toLowerCase();
	const value = truncateText(text, 160);
	if (lower === "author" || lower === "artist") {
		return { kind: "identity", label: "Author", value };
	}
	if (lower === "copyright") {
		return { kind: "identity", label: "Copyright", value };
	}
	if (lower === "software") {
		return { kind: "software", label: "Software", value };
	}
	if (lower === "comment") return { kind: "other", label: "Comment", value };
	if (lower === "description") {
		return { kind: "other", label: "Description", value };
	}
	if (lower === "title") return { kind: "other", label: "Title", value };
	if (lower === "source") return { kind: "other", label: "Source", value };
	if (lower === "creation time") {
		return { kind: "date", label: "Created", value };
	}
	if (AI_KEYWORDS.has(lower)) {
		return { kind: "ai", label: "AI generation data", value };
	}
	return { kind: "other", label: truncateText(keyword, 40), value };
}

interface PngClassification {
	remove: boolean;
	name?: string;
}

function classifyPngChunk(
	bytes: Uint8Array,
	chunk: PngChunk,
): PngClassification {
	const { type } = chunk;
	if (type === "eXIf") return { remove: true, name: "EXIF" };
	if (type === "caBX") return { remove: true, name: "C2PA" };
	if (type === "tIME") return { remove: true, name: "Timestamp" };
	if (type === "dSIG") return { remove: true, name: "Digital signature" };
	if (type === "tEXt" || type === "zTXt" || type === "iTXt") {
		const parsed = readPngText(
			type,
			bytes.subarray(chunk.dataStart, chunk.dataEnd),
		);
		return {
			remove: true,
			name: parsed?.keyword === XMP_KEYWORD ? "XMP" : "Text chunks",
		};
	}
	if (isCriticalChunk(type)) return { remove: false };
	if (SAFE_ANCILLARY.has(type)) return { remove: false };
	return { remove: true, name: type };
}

export function scanPng(bytes: Uint8Array): ImageScanResult {
	const present: string[] = [];
	const kept: string[] = [];
	const findings: MetadataFinding[] = [];
	const addPresent = (name: string) => {
		if (!present.includes(name)) present.push(name);
	};

	for (const chunk of pngChunks(bytes)) {
		if (chunk.type === "iCCP") {
			if (!kept.includes("ICC colour profile")) kept.push("ICC colour profile");
			continue;
		}
		const info = classifyPngChunk(bytes, chunk);
		if (!info.remove || !info.name) continue;
		addPresent(info.name);
		const data = bytes.subarray(chunk.dataStart, chunk.dataEnd);

		if (chunk.type === "eXIf") {
			const summary = parseExifTiff(data);
			for (const finding of summary.findings) addFinding(findings, finding);
		} else if (chunk.type === "tIME") {
			const year = readU16BE(data, 0);
			if (year !== null && data.length >= 7) {
				addFinding(findings, {
					kind: "date",
					label: "Last modified",
					value: `${year}-${pad2(data[2])}-${pad2(data[3])} ${pad2(
						data[4],
					)}:${pad2(data[5])}:${pad2(data[6])}`,
				});
			}
		} else if (
			chunk.type === "tEXt" ||
			chunk.type === "zTXt" ||
			chunk.type === "iTXt"
		) {
			const parsed = readPngText(chunk.type, data);
			if (!parsed) continue;
			if (parsed.keyword === XMP_KEYWORD) {
				for (const finding of extractXmpFindings(parsed.text)) {
					addFinding(findings, finding);
				}
			} else {
				const finding = textFinding(parsed.keyword, parsed.text);
				if (finding) addFinding(findings, finding);
			}
		} else if (chunk.type === "caBX") {
			addFinding(findings, {
				kind: "other",
				label: "Content credentials",
				value: "C2PA manifest",
			});
		}
	}
	return { present, kept, findings };
}

/**
 * Removes metadata chunks from a PNG. Kept chunks are copied verbatim
 * (including their CRCs); IDAT image data is never touched.
 */
export function stripPngMetadata(bytes: Uint8Array): ImageStripResult {
	const removed: string[] = [];
	const parts: Uint8Array[] = [bytes.subarray(0, 8)];
	for (const chunk of pngChunks(bytes)) {
		const info = classifyPngChunk(bytes, chunk);
		if (info.remove) {
			const name = info.name ?? "Chunk";
			if (!removed.includes(name)) removed.push(name);
			continue;
		}
		parts.push(bytes.subarray(chunk.typeOffset - 4, chunk.end));
	}
	return { bytes: concatBytes(parts), removed };
}
