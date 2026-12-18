import {
	concatBytes,
	decodeUtf8,
	readAscii,
	readU32LE,
	startsWithText,
	writeU32LE,
} from "./bytes";
import { parseExifTiff } from "./exif";
import type { ImageScanResult, ImageStripResult } from "./jpeg";
import { addFinding, MetadataError, type MetadataFinding } from "./types";
import { extractXmpFindings } from "./xmp";

const VP8X_EXIF_FLAG = 0x08;
const VP8X_XMP_FLAG = 0x04;
const STRIP_CHUNKS = new Set(["EXIF", "XMP ", "C2PA"]);

interface WebpChunk {
	fourcc: string;
	start: number;
	dataStart: number;
	dataEnd: number;
	end: number;
}

export function isWebpBytes(bytes: Uint8Array): boolean {
	return (
		bytes.length >= 12 &&
		readAscii(bytes, 0, 4) === "RIFF" &&
		readAscii(bytes, 8, 4) === "WEBP"
	);
}

function* webpChunks(bytes: Uint8Array): Generator<WebpChunk> {
	if (!isWebpBytes(bytes)) {
		throw new MetadataError("invalid", "This file is not a valid WebP image.");
	}
	let offset = 12;
	while (offset + 8 <= bytes.length) {
		const fourcc = readAscii(bytes, offset, 4);
		const size = readU32LE(bytes, offset + 4);
		if (size === null || offset + 8 + size > bytes.length) {
			throw new MetadataError(
				"invalid",
				"This WebP contains a malformed chunk.",
			);
		}
		const dataStart = offset + 8;
		const dataEnd = dataStart + size;
		const end = Math.min(bytes.length, dataEnd + (size & 1));
		yield { fourcc, start: offset, dataStart, dataEnd, end };
		offset = end;
	}
}

export function scanWebp(bytes: Uint8Array): ImageScanResult {
	const present: string[] = [];
	const kept: string[] = [];
	const findings: MetadataFinding[] = [];
	const addPresent = (name: string) => {
		if (!present.includes(name)) present.push(name);
	};

	for (const chunk of webpChunks(bytes)) {
		const data = bytes.subarray(chunk.dataStart, chunk.dataEnd);
		if (chunk.fourcc === "ICCP") {
			if (!kept.includes("ICC colour profile")) kept.push("ICC colour profile");
			continue;
		}
		if (chunk.fourcc === "EXIF") {
			addPresent("EXIF");
			const tiff = startsWithText(data, 0, "Exif\0\0") ? data.subarray(6) : data;
			for (const finding of parseExifTiff(tiff).findings) {
				addFinding(findings, finding);
			}
		} else if (chunk.fourcc === "XMP ") {
			addPresent("XMP");
			for (const finding of extractXmpFindings(decodeUtf8(data))) {
				addFinding(findings, finding);
			}
		} else if (chunk.fourcc === "C2PA") {
			addPresent("C2PA");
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
 * Removes EXIF/XMP/C2PA chunks from a WebP and clears the matching VP8X
 * feature flags, then rewrites the RIFF container size. Image bitstreams
 * (VP8, VP8L, ALPH, ANIM/ANMF) are copied verbatim.
 */
export function stripWebpMetadata(bytes: Uint8Array): ImageStripResult {
	const removed: string[] = [];
	const addRemoved = (name: string) => {
		if (!removed.includes(name)) removed.push(name);
	};
	const parts: Uint8Array[] = [];

	for (const chunk of webpChunks(bytes)) {
		if (STRIP_CHUNKS.has(chunk.fourcc)) {
			addRemoved(chunk.fourcc === "XMP " ? "XMP" : chunk.fourcc);
			continue;
		}
		const data = bytes.subarray(chunk.dataStart, chunk.dataEnd);
		if (chunk.fourcc === "VP8X" && data.length >= 1) {
			const flags = data[0];
			const cleared = flags & ~(VP8X_EXIF_FLAG | VP8X_XMP_FLAG);
			if (flags & VP8X_EXIF_FLAG) addRemoved("EXIF");
			if (flags & VP8X_XMP_FLAG) addRemoved("XMP");
			if (cleared !== flags) {
				const updated = new Uint8Array(data.length);
				updated.set(data);
				updated[0] = cleared;
				parts.push(bytes.subarray(chunk.start, chunk.dataStart), updated);
				if (data.length % 2 === 1) parts.push(new Uint8Array(1));
				continue;
			}
		}
		parts.push(bytes.subarray(chunk.start, chunk.end));
	}

	let payloadLength = 0;
	for (const part of parts) payloadLength += part.length;
	const header = new Uint8Array(12);
	header.set(bytes.subarray(0, 4), 0);
	writeU32LE(header, 4, 4 + payloadLength);
	header.set(bytes.subarray(8, 12), 8);
	return { bytes: concatBytes([header, ...parts]), removed };
}
