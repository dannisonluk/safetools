import {
	decodeUtf8,
	readAscii,
	readU16BE,
	readU32BE,
	concatBytes,
	startsWithText,
} from "./bytes";
import { parseExifTiff } from "./exif";
import { cleanText, truncateText } from "./format";
import {
	addFinding,
	MetadataError,
	type FindingKind,
	type MetadataFinding,
} from "./types";
import { extractXmpFindings } from "./xmp";

export interface ImageScanResult {
	present: string[];
	kept: string[];
	findings: MetadataFinding[];
}

export interface ImageStripResult {
	bytes: Uint8Array;
	removed: string[];
}

const EXIF_PREFIX = "Exif\0\0";
const XMP_PREFIX = "http://ns.adobe.com/xap/1.0/\0";
const XMP_EXTENSION_PREFIX = "http://ns.adobe.com/xmp/extension/\0";
const ICC_PREFIX = "ICC_PROFILE\0";
const PHOTOSHOP_PREFIX = "Photoshop 3.0\0";

interface JpegSegment {
	marker: number;
	start: number;
	end: number;
	payloadStart: number;
	payloadEnd: number;
}

interface JpegClassification {
	remove: boolean;
	name?: string;
	icc?: boolean;
	exif?: { start: number; end: number };
	xmp?: { start: number; end: number };
	iptc?: { start: number; end: number };
	comment?: { start: number; end: number };
	c2pa?: boolean;
}

export function isJpegBytes(bytes: Uint8Array): boolean {
	return (
		bytes.length >= 3 &&
		bytes[0] === 0xff &&
		bytes[1] === 0xd8 &&
		bytes[2] === 0xff
	);
}

function* jpegSegments(bytes: Uint8Array): Generator<JpegSegment> {
	if (!isJpegBytes(bytes)) {
		throw new MetadataError("invalid", "This file is not a valid JPEG image.");
	}
	let offset = 2;
	while (offset < bytes.length) {
		if (bytes[offset] !== 0xff) {
			throw new MetadataError(
				"invalid",
				"This JPEG contains a malformed segment.",
			);
		}
		let markerOffset = offset + 1;
		// Fill bytes (0xFF) may pad the space before a marker code.
		while (markerOffset < bytes.length && bytes[markerOffset] === 0xff) {
			markerOffset++;
		}
		if (markerOffset >= bytes.length) {
			throw new MetadataError("invalid", "This JPEG is truncated.");
		}
		const marker = bytes[markerOffset];
		const start = offset;
		const afterMarker = markerOffset + 1;

		if (marker === 0xda) {
			// Start of scan: everything from here to the end of file is
			// entropy-coded image data and is copied verbatim.
			yield {
				marker,
				start,
				end: bytes.length,
				payloadStart: afterMarker,
				payloadEnd: bytes.length,
			};
			return;
		}
		if (marker === 0xd9) {
			yield {
				marker,
				start,
				end: afterMarker,
				payloadStart: afterMarker,
				payloadEnd: afterMarker,
			};
			return;
		}
		if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
			// Standalone markers without a length field.
			offset = afterMarker;
			continue;
		}
		if (afterMarker + 2 > bytes.length) {
			throw new MetadataError("invalid", "This JPEG is truncated.");
		}
		const length = (bytes[afterMarker] << 8) | bytes[afterMarker + 1];
		if (length < 2 || afterMarker + length > bytes.length) {
			throw new MetadataError(
				"invalid",
				"This JPEG contains a malformed segment.",
			);
		}
		yield {
			marker,
			start,
			end: afterMarker + length,
			payloadStart: afterMarker + 2,
			payloadEnd: afterMarker + length,
		};
		offset = afterMarker + length;
	}
	throw new MetadataError("invalid", "This JPEG is truncated.");
}

function containsAscii(
	bytes: Uint8Array,
	start: number,
	end: number,
	needle: string,
): boolean {
	const limit = end - needle.length;
	outer: for (let i = start; i <= limit; i++) {
		for (let j = 0; j < needle.length; j++) {
			if ((bytes[i + j] | 0x20) !== needle.charCodeAt(j)) continue outer;
		}
		return true;
	}
	return false;
}

function classifyJpegSegment(
	bytes: Uint8Array,
	segment: JpegSegment,
): JpegClassification {
	const { marker, payloadStart: ps, payloadEnd: pe } = segment;

	// APP0 (JFIF) and APP14 (Adobe colour transform) affect decoding.
	if (marker === 0xe0 || marker === 0xee) return { remove: false };

	if (marker === 0xfe) {
		return { remove: true, name: "Comment", comment: { start: ps, end: pe } };
	}
	if (marker === 0xe1) {
		if (startsWithText(bytes, ps, EXIF_PREFIX)) {
			return {
				remove: true,
				name: "EXIF",
				exif: { start: ps + EXIF_PREFIX.length, end: pe },
			};
		}
		if (startsWithText(bytes, ps, XMP_PREFIX)) {
			return {
				remove: true,
				name: "XMP",
				xmp: { start: ps + XMP_PREFIX.length, end: pe },
			};
		}
		if (startsWithText(bytes, ps, XMP_EXTENSION_PREFIX)) {
			return {
				remove: true,
				name: "XMP",
				xmp: { start: ps + XMP_EXTENSION_PREFIX.length, end: pe },
			};
		}
		return { remove: true, name: "APP1" };
	}
	if (marker === 0xe2) {
		if (startsWithText(bytes, ps, ICC_PREFIX)) {
			return { remove: false, icc: true };
		}
		return { remove: true, name: "APP2" };
	}
	if (marker >= 0xe3 && marker <= 0xef) {
		if (marker === 0xeb) {
			const isC2pa = containsAscii(bytes, ps, pe, "c2pa");
			return {
				remove: true,
				name: isC2pa ? "C2PA" : "APP11",
				c2pa: isC2pa,
			};
		}
		if (marker === 0xed) {
			const isPhotoshop = startsWithText(bytes, ps, PHOTOSHOP_PREFIX);
			return {
				remove: true,
				name: isPhotoshop ? "IPTC" : "APP13",
				iptc: isPhotoshop ? { start: ps, end: pe } : undefined,
			};
		}
		return { remove: true, name: `APP${marker - 0xe0}` };
	}
	return { remove: false };
}

const IPTC_LABELS: Record<string, { kind: FindingKind; label: string }> = {
	"2:80": { kind: "identity", label: "Author" },
	"2:85": { kind: "identity", label: "Job title" },
	"2:90": { kind: "location", label: "City" },
	"2:92": { kind: "location", label: "Sub-location" },
	"2:95": { kind: "location", label: "State/Province" },
	"2:101": { kind: "location", label: "Country" },
	"2:105": { kind: "other", label: "Headline" },
	"2:110": { kind: "identity", label: "Credit" },
	"2:115": { kind: "identity", label: "Source" },
	"2:116": { kind: "identity", label: "Copyright" },
	"2:120": { kind: "other", label: "Caption" },
};

function parseIptcDatasets(data: Uint8Array, findings: MetadataFinding[]): void {
	let i = 0;
	while (i + 5 <= data.length) {
		if (data[i] !== 0x1c) {
			i++;
			continue;
		}
		const record = data[i + 1];
		const dataset = data[i + 2];
		let length = (data[i + 3] << 8) | data[i + 4];
		let valueStart = i + 5;
		if (length & 0x8000) {
			const extBytes = length & 0x7fff;
			if (extBytes === 0 || extBytes > 4 || valueStart + extBytes > data.length)
				break;
			length = 0;
			for (let k = 0; k < extBytes; k++) {
				length = length * 256 + data[valueStart + k];
			}
			valueStart += extBytes;
		}
		const valueEnd = valueStart + length;
		if (valueEnd > data.length) break;
		const mapping = IPTC_LABELS[`${record}:${dataset}`];
		if (mapping) {
			const text = cleanText(decodeUtf8(data.subarray(valueStart, valueEnd)));
			if (text) {
				addFinding(findings, {
					kind: mapping.kind,
					label: mapping.label,
					value: truncateText(text, 160),
				});
			}
		}
		i = valueEnd;
	}
}

function parsePhotoshopIptc(payload: Uint8Array): {
	hasIptc: boolean;
	findings: MetadataFinding[];
} {
	const findings: MetadataFinding[] = [];
	let hasIptc = false;
	let offset = PHOTOSHOP_PREFIX.length;
	while (offset + 12 <= payload.length) {
		if (readAscii(payload, offset, 4) !== "8BIM") break;
		const resourceId = readU16BE(payload, offset + 4);
		if (resourceId === null) break;
		let cursor = offset + 6;
		const nameLength = payload[cursor] ?? 0;
		const nameField = 1 + nameLength;
		cursor += nameField + (nameField % 2);
		const size = readU32BE(payload, cursor);
		if (size === null) break;
		cursor += 4;
		const dataEnd = cursor + size;
		if (dataEnd > payload.length) break;
		if (resourceId === 0x0404) {
			hasIptc = true;
			parseIptcDatasets(payload.subarray(cursor, dataEnd), findings);
		}
		offset = dataEnd + (size % 2);
	}
	return { hasIptc, findings };
}

export function scanJpeg(bytes: Uint8Array): ImageScanResult {
	const present: string[] = [];
	const kept: string[] = [];
	const findings: MetadataFinding[] = [];
	const addPresent = (name: string) => {
		if (!present.includes(name)) present.push(name);
	};

	for (const segment of jpegSegments(bytes)) {
		const info = classifyJpegSegment(bytes, segment);
		if (info.icc) {
			if (!kept.includes("ICC colour profile")) kept.push("ICC colour profile");
			continue;
		}
		if (!info.remove || !info.name) continue;

		if (info.exif) {
			addPresent("EXIF");
			const summary = parseExifTiff(
				bytes.subarray(info.exif.start, info.exif.end),
			);
			for (const finding of summary.findings) addFinding(findings, finding);
		} else if (info.xmp) {
			addPresent("XMP");
			const xml = decodeUtf8(bytes.subarray(info.xmp.start, info.xmp.end));
			for (const finding of extractXmpFindings(xml)) {
				addFinding(findings, finding);
			}
		} else if (info.iptc) {
			const parsed = parsePhotoshopIptc(
				bytes.subarray(info.iptc.start, info.iptc.end),
			);
			addPresent("IPTC");
			for (const finding of parsed.findings) addFinding(findings, finding);
		} else if (info.comment) {
			addPresent("Comment");
			const text = cleanText(
				decodeUtf8(bytes.subarray(info.comment.start, info.comment.end)),
			);
			if (text) {
				addFinding(findings, {
					kind: "other",
					label: "Comment",
					value: truncateText(text, 160),
				});
			}
		} else if (info.c2pa) {
			addPresent("C2PA");
			addFinding(findings, {
				kind: "other",
				label: "Content credentials",
				value: "C2PA / JUMBF manifest",
			});
		} else {
			addPresent(info.name);
		}
	}
	return { present, kept, findings };
}

/**
 * Removes metadata segments from a JPEG without touching the compressed
 * image data. APP0 (JFIF), APP2 (ICC profile) and APP14 (Adobe colour
 * transform) are kept; EXIF/XMP/APPn/COM segments are dropped whole.
 */
export function stripJpegMetadata(bytes: Uint8Array): ImageStripResult {
	const removed: string[] = [];
	const parts: Uint8Array[] = [bytes.subarray(0, 2)];
	for (const segment of jpegSegments(bytes)) {
		const info = classifyJpegSegment(bytes, segment);
		if (info.remove) {
			const name = info.name ?? "APP";
			if (!removed.includes(name)) removed.push(name);
			continue;
		}
		parts.push(bytes.subarray(segment.start, segment.end));
	}
	return { bytes: concatBytes(parts), removed };
}
