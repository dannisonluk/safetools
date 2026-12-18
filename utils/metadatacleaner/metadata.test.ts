import { strToU8, unzipSync, zlibSync } from "fflate";
import { describe, expect, it } from "vitest";

import { parseExifTiff } from "./exif";
import {
	buildZip,
	cleanFile,
	detectFormat,
	getCleanedFileName,
	MetadataError,
	scanFile,
	uniqueNames,
} from "./index";
import { scanJpeg, stripJpegMetadata } from "./jpeg";
import { scanPng, stripPngMetadata } from "./png";
import { scanWebp, stripWebpMetadata } from "./webp";
import { extractXmpFindings } from "./xmp";

function concat(parts: Uint8Array[]): Uint8Array {
	let total = 0;
	for (const part of parts) total += part.length;
	const out = new Uint8Array(total);
	let position = 0;
	for (const part of parts) {
		out.set(part, position);
		position += part.length;
	}
	return out;
}

function writeU16(bytes: Uint8Array, offset: number, value: number, little: boolean) {
	if (little) {
		bytes[offset] = value & 0xff;
		bytes[offset + 1] = (value >>> 8) & 0xff;
	} else {
		bytes[offset] = (value >>> 8) & 0xff;
		bytes[offset + 1] = value & 0xff;
	}
}

function writeU32(bytes: Uint8Array, offset: number, value: number, little: boolean) {
	if (little) {
		bytes[offset] = value & 0xff;
		bytes[offset + 1] = (value >>> 8) & 0xff;
		bytes[offset + 2] = (value >>> 16) & 0xff;
		bytes[offset + 3] = (value >>> 24) & 0xff;
	} else {
		bytes[offset] = (value >>> 24) & 0xff;
		bytes[offset + 1] = (value >>> 16) & 0xff;
		bytes[offset + 2] = (value >>> 8) & 0xff;
		bytes[offset + 3] = value & 0xff;
	}
}

type TestTag =
	| { tag: number; type: "ascii"; value: string }
	| { tag: number; type: "long"; value: number }
	| { tag: number; type: "shorts"; value: number[] }
	| { tag: number; type: "rationals"; value: Array<[number, number]> };

function tagData(tag: TestTag, little: boolean): { type: number; count: number; data: Uint8Array } {
	if (tag.type === "ascii") {
		const data = new Uint8Array(tag.value.length + 1);
		for (let i = 0; i < tag.value.length; i++) data[i] = tag.value.charCodeAt(i) & 0x7f;
		return { type: 2, count: data.length, data };
	}
	if (tag.type === "long") {
		const data = new Uint8Array(4);
		writeU32(data, 0, tag.value, little);
		return { type: 4, count: 1, data };
	}
	if (tag.type === "shorts") {
		const data = new Uint8Array(tag.value.length * 2);
		tag.value.forEach((value, index) => writeU16(data, index * 2, value, little));
		return { type: 3, count: tag.value.length, data };
	}
	const data = new Uint8Array(tag.value.length * 8);
	tag.value.forEach(([numerator, denominator], index) => {
		writeU32(data, index * 8, numerator, little);
		writeU32(data, index * 8 + 4, denominator, little);
	});
	return { type: 5, count: tag.value.length, data };
}

function ifdSize(tags: TestTag[], little: boolean): number {
	let size = 2 + 12 * tags.length + 4;
	for (const tag of tags) {
		const { data } = tagData(tag, little);
		if (data.length > 4) size += data.length + (data.length % 2);
	}
	return size;
}

function serializeIfd(tags: TestTag[], baseOffset: number, little: boolean, nextOffset: number): Uint8Array {
	const tableSize = 2 + 12 * tags.length + 4;
	const table = new Uint8Array(tableSize);
	writeU16(table, 0, tags.length, little);
	const extra: Uint8Array[] = [];
	let extraLength = 0;
	tags.forEach((tag, index) => {
		const { type, count, data } = tagData(tag, little);
		const entry = 2 + index * 12;
		writeU16(table, entry, tag.tag, little);
		writeU16(table, entry + 2, type, little);
		writeU32(table, entry + 4, count, little);
		if (data.length <= 4) {
			table.set(data, entry + 8);
		} else {
			writeU32(table, entry + 8, baseOffset + tableSize + extraLength, little);
			const padded = new Uint8Array(data.length + (data.length % 2));
			padded.set(data);
			extra.push(padded);
			extraLength += padded.length;
		}
	});
	writeU32(table, tableSize - 4, nextOffset, little);
	return concat([table, ...extra]);
}

function buildTiff(options: {
	little: boolean;
	ifd0: TestTag[];
	exif?: TestTag[];
	gps?: TestTag[];
	nextIfd?: number;
}): Uint8Array {
	const { little } = options;
	const ifd0 = [...options.ifd0];
	const pointerCount = (options.exif ? 1 : 0) + (options.gps ? 1 : 0);
	const ifd0WithPointers = ifd0.length + pointerCount;
	const ifd0Size = 2 + 12 * ifd0WithPointers + 4 + (ifdSize(ifd0, little) - (2 + 12 * ifd0.length + 4));
	const exifOffset = 8 + ifd0Size;
	const exifSize = options.exif ? ifdSize(options.exif, little) : 0;
	const gpsOffset = exifOffset + exifSize;

	if (options.exif) ifd0.push({ tag: 0x8769, type: "long", value: exifOffset });
	if (options.gps) ifd0.push({ tag: 0x8825, type: "long", value: gpsOffset });

	const header = new Uint8Array(8);
	header[0] = little ? 0x49 : 0x4d;
	header[1] = little ? 0x49 : 0x4d;
	writeU16(header, 2, 42, little);
	writeU32(header, 4, 8, little);

	const parts: Uint8Array[] = [header, serializeIfd(ifd0, 8, little, options.nextIfd ?? 0)];
	if (options.exif) {
		parts.push(serializeIfd(options.exif, exifOffset, little, 0));
	}
	if (options.gps) {
		parts.push(serializeIfd(options.gps, gpsOffset, little, 0));
	}
	return concat(parts);
}

function sampleExifTiff(little = true): Uint8Array {
	return buildTiff({
		little,
		ifd0: [
			{ tag: 0x010f, type: "ascii", value: "Apple" },
			{ tag: 0x0110, type: "ascii", value: "iPhone 15 Pro" },
			{ tag: 0x0131, type: "ascii", value: "17.4.1" },
			{ tag: 0x013b, type: "ascii", value: "Alice" },
			{ tag: 0x8298, type: "ascii", value: "Copyright Alice" },
			{ tag: 0x0132, type: "ascii", value: "2024:05:01 10:00:00" },
		],
		exif: [
			{ tag: 0x9003, type: "ascii", value: "2024:05:01 09:30:00" },
			{ tag: 0xa434, type: "ascii", value: "iPhone 15 Pro back camera" },
			{ tag: 0xa431, type: "ascii", value: "SN12345" },
			{ tag: 0xa430, type: "ascii", value: "Alice Owner" },
		],
		gps: [
			{ tag: 1, type: "ascii", value: "N" },
			{ tag: 2, type: "rationals", value: [[22, 1], [19, 1], [9, 1]] },
			{ tag: 3, type: "ascii", value: "E" },
			{ tag: 4, type: "rationals", value: [[114, 1], [10, 1], [8, 1]] },
		],
	});
}

const SAMPLE_XMP = `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/" xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/" xmp:CreatorTool="Adobe Photoshop 25.0" xmp:CreateDate="2024-05-01T12:30:00+08:00" photoshop:City="Hong Kong" Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia">
   <dc:creator><rdf:Seq><rdf:li>Bob Designer</rdf:li></rdf:Seq></dc:creator>
   <dc:title><rdf:Alt><rdf:li xml:lang="x-default">Draft Poster</rdf:li></rdf:Alt></dc:title>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;

function segment(marker: number, payload: Uint8Array): Uint8Array {
	const out = new Uint8Array(4 + payload.length);
	out[0] = 0xff;
	out[1] = marker;
	const length = payload.length + 2;
	out[2] = length >> 8;
	out[3] = length & 0xff;
	out.set(payload, 4);
	return out;
}

function iptcDataset(record: number, dataset: number, text: string): Uint8Array {
	const bytes = strToU8(text);
	const out = new Uint8Array(5 + bytes.length);
	out[0] = 0x1c;
	out[1] = record;
	out[2] = dataset;
	out[3] = bytes.length >> 8;
	out[4] = bytes.length & 0xff;
	out.set(bytes, 5);
	return out;
}

function photoshopApp13(blocks: Array<{ id: number; data: Uint8Array }>): Uint8Array {
	const parts: Uint8Array[] = [strToU8("Photoshop 3.0\0")];
	for (const block of blocks) {
		const header = new Uint8Array(12);
		header.set(strToU8("8BIM"), 0);
		header[4] = block.id >> 8;
		header[5] = block.id & 0xff;
		writeU32(header, 8, block.data.length, false);
		parts.push(header, block.data);
		if (block.data.length % 2 === 1) parts.push(new Uint8Array(1));
	}
	return concat(parts);
}

const JPEG_SCAN_TAIL = new Uint8Array([
	0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x12, 0x34, 0xff,
	0x00, 0x56, 0x78, 0xff, 0xd9,
]);

function sampleJpeg(options: { icc?: boolean; nonIccApp2?: boolean } = {}): Uint8Array {
	const icc = options.icc ?? true;
	const parts: Uint8Array[] = [new Uint8Array([0xff, 0xd8])];
	parts.push(segment(0xe0, strToU8("JFIF\0\u0001\u0001\0\0\u0001\0\u0001\0\0")));
	parts.push(segment(0xe1, concat([strToU8("Exif\0\0"), sampleExifTiff(true)])));
	parts.push(
		segment(
			0xe1,
			concat([strToU8("http://ns.adobe.com/xap/1.0/\0"), strToU8(SAMPLE_XMP)]),
		),
	);
	if (icc) {
		parts.push(segment(0xe2, concat([strToU8("ICC_PROFILE\0"), new Uint8Array([1, 1, 1, 2, 3])])));
	}
	if (options.nonIccApp2) {
		parts.push(segment(0xe2, strToU8("MPF\0dummy")));
	}
	parts.push(
		segment(
			0xed,
			photoshopApp13([
				{
					id: 0x0404,
					data: concat([
						iptcDataset(2, 80, "Bob Reporter"),
						iptcDataset(2, 90, "Hong Kong"),
					]),
				},
			]),
		),
	);
	parts.push(segment(0xeb, strToU8("JP\u0000\u0001\u0000\u0000\u0000\u0000c2pa manifest")));
	parts.push(segment(0xfe, strToU8("Secret comment")));
	parts.push(segment(0xee, strToU8("Adobe\u0000\u0064\u0000\u0000\u0000\u0000\u0000\u0000")));
	parts.push(segment(0xdb, new Uint8Array([0x00, 0x01, 0x02, 0x03])));
	parts.push(JPEG_SCAN_TAIL);
	return concat(parts);
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
	const out = new Uint8Array(12 + data.length);
	writeU32(out, 0, data.length, false);
	for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
	out.set(data, 8);
	// A fixed dummy CRC: the cleaner copies kept chunks verbatim and never
	// recomputes CRCs, so the parser does not verify them.
	writeU32(out, 8 + data.length, 0xdeadbeef, false);
	return out;
}

function samplePng(): Uint8Array {
	const ihdr = new Uint8Array(13);
	writeU32(ihdr, 0, 16, false);
	writeU32(ihdr, 4, 16, false);
	ihdr[8] = 8;
	ihdr[9] = 6;
	const idat = new Uint8Array([0x78, 0x9c, 0x01, 0x02, 0x03, 0x04]);
	const itxt = concat([
		strToU8("XML:com.adobe.xmp\0"),
		new Uint8Array([0, 0]),
		new Uint8Array([0]),
		new Uint8Array([0]),
		strToU8(SAMPLE_XMP),
	]);
	const time = new Uint8Array(7);
	time[0] = 0x07;
	time[1] = 0xe8;
	time[2] = 5;
	time[3] = 1;
	time[4] = 12;
	time[5] = 30;
	time[6] = 0;
	return concat([
		new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		pngChunk("IHDR", ihdr),
		pngChunk("iCCP", strToU8("sRGB\0\0fake-profile")),
		pngChunk("tEXt", strToU8("Author\0Alice")),
		pngChunk("zTXt", concat([strToU8("parameters\0"), new Uint8Array([0]), zlibSync(strToU8("prompt: a cat"))])),
		pngChunk("iTXt", itxt),
		pngChunk("eXIf", sampleExifTiff(false)),
		pngChunk("tIME", time),
		pngChunk("caBX", strToU8("c2pa manifest")),
		pngChunk("prVt", strToU8("vendor metadata")),
		pngChunk("IDAT", idat),
		pngChunk("IEND", new Uint8Array(0)),
	]);
}

function webpChunk(fourcc: string, data: Uint8Array): Uint8Array {
	const pad = data.length % 2;
	const out = new Uint8Array(8 + data.length + pad);
	out.set(strToU8(fourcc), 0);
	const view = new DataView(out.buffer);
	view.setUint32(4, data.length, true);
	out.set(data, 8);
	return out;
}

function sampleWebp(): Uint8Array {
	const vp8x = new Uint8Array(10);
	vp8x[0] = 0x20 | 0x08 | 0x04; // ICC + EXIF + XMP flags
	const vp8l = new Uint8Array([0x2f, 0x00, 0x00, 0x00, 0x01, 0x02, 0x03]);
	const chunks = concat([
		webpChunk("VP8X", vp8x),
		webpChunk("ICCP", strToU8("fake-icc-profile")),
		webpChunk("VP8L", vp8l),
		webpChunk("EXIF", sampleExifTiff(true)),
		webpChunk("XMP ", strToU8(SAMPLE_XMP)),
		webpChunk("C2PA", strToU8("c2pa manifest")),
	]);
	const header = new Uint8Array(12);
	header.set(strToU8("RIFF"), 0);
	new DataView(header.buffer).setUint32(4, 4 + chunks.length, true);
	header.set(strToU8("WEBP"), 8);
	return concat([header, chunks]);
}

function findingValue(
	findings: Array<{ label: string; value: string }>,
	label: string,
): string | undefined {
	return findings.find((finding) => finding.label === label)?.value;
}

describe("EXIF parsing", () => {
	it("extracts GPS, identity, device and date fields (little-endian)", () => {
		const summary = parseExifTiff(sampleExifTiff(true));
		expect(summary.hasGps).toBe(true);
		expect(findingValue(summary.findings, "GPS location")).toBe("22.31917, 114.16889");
		expect(findingValue(summary.findings, "Author")).toBe("Alice");
		expect(findingValue(summary.findings, "Copyright")).toBe("Copyright Alice");
		expect(findingValue(summary.findings, "Camera")).toBe("Apple iPhone 15 Pro");
		expect(findingValue(summary.findings, "Lens")).toBe("iPhone 15 Pro back camera");
		expect(findingValue(summary.findings, "Camera serial")).toBe("SN12345");
		expect(findingValue(summary.findings, "Camera owner")).toBe("Alice Owner");
		expect(findingValue(summary.findings, "Software")).toBe("17.4.1");
		expect(findingValue(summary.findings, "Date taken")).toBe("2024-05-01 09:30:00");
		expect(findingValue(summary.findings, "Date modified")).toBe("2024-05-01 10:00:00");
		expect(summary.findings.some((finding) => finding.label === "EXIF thumbnail")).toBe(false);
	});

	it("handles big-endian TIFF and southern/western coordinates", () => {
		const tiff = buildTiff({
			little: false,
			ifd0: [{ tag: 0x010f, type: "ascii", value: "Sony" }],
			gps: [
				{ tag: 1, type: "ascii", value: "S" },
				{ tag: 2, type: "rationals", value: [[33, 1], [51, 1], [54, 1]] },
				{ tag: 3, type: "ascii", value: "W" },
				{ tag: 4, type: "rationals", value: [[151, 1], [12, 1], [36, 1]] },
			],
		});
		const summary = parseExifTiff(tiff);
		expect(findingValue(summary.findings, "GPS location")).toBe("-33.86500, -151.21000");
		expect(findingValue(summary.findings, "Camera")).toBe("Sony");
	});

	it("flags an embedded thumbnail when a second IFD exists", () => {
		const tiff = buildTiff({
			little: true,
			ifd0: [{ tag: 0x013b, type: "ascii", value: "Alice" }],
			nextIfd: 1,
		});
		const summary = parseExifTiff(tiff);
		expect(summary.hasThumbnail).toBe(true);
		expect(findingValue(summary.findings, "EXIF thumbnail")).toBe("Embedded preview image");
	});

	it("never throws on malformed input", () => {
		expect(parseExifTiff(new Uint8Array(0)).findings).toEqual([]);
		expect(parseExifTiff(strToU8("not a tiff at all")).findings).toEqual([]);
		expect(parseExifTiff(strToU8("II*\0")).findings).toEqual([]);
		const truncated = sampleExifTiff(true).slice(0, 40);
		expect(() => parseExifTiff(truncated)).not.toThrow();
	});
});

describe("XMP extraction", () => {
	it("pulls creator, tool, city, date and AI source from a packet", () => {
		const findings = extractXmpFindings(SAMPLE_XMP);
		expect(findingValue(findings, "Creator")).toBe("Bob Designer");
		expect(findingValue(findings, "Title")).toBe("Draft Poster");
		expect(findingValue(findings, "Creator tool")).toBe("Adobe Photoshop 25.0");
		expect(findingValue(findings, "Created")).toBe("2024-05-01 12:30");
		expect(findingValue(findings, "City")).toBe("Hong Kong");
		expect(findings.find((finding) => finding.label === "AI source")?.kind).toBe("ai");
		expect(findingValue(findings, "AI source")).toBe("trainedAlgorithmicMedia");
	});

	it("returns nothing for empty or unrelated XML", () => {
		expect(extractXmpFindings("")).toEqual([]);
		expect(extractXmpFindings("<xmpmeta><nothing/></xmpmeta>")).toEqual([]);
	});
});

describe("JPEG", () => {
	it("reports EXIF, XMP, IPTC, C2PA and comment metadata while keeping ICC", () => {
		const scan = scanJpeg(sampleJpeg());
		expect(scan.present).toEqual(
			expect.arrayContaining(["EXIF", "XMP", "IPTC", "C2PA", "Comment"]),
		);
		expect(scan.kept).toEqual(["ICC colour profile"]);
		expect(findingValue(scan.findings, "GPS location")).toBe("22.31917, 114.16889");
		expect(findingValue(scan.findings, "Author")).toBe("Alice");
		expect(findingValue(scan.findings, "City")).toBe("Hong Kong");
		expect(findingValue(scan.findings, "Comment")).toBe("Secret comment");
		expect(findingValue(scan.findings, "Content credentials")).toBe("C2PA / JUMBF manifest");
		expect(scan.findings.some((finding) => finding.value === "Bob Reporter")).toBe(true);
	});

	it("strips metadata without touching the compressed image data", () => {
		const source = sampleJpeg();
		const { bytes, removed } = stripJpegMetadata(source);
		expect(removed).toEqual(expect.arrayContaining(["EXIF", "XMP", "IPTC", "C2PA", "Comment"]));

		// The scan tail (SOS marker + entropy data + EOI) is byte-identical.
		expect(Array.from(bytes.slice(-JPEG_SCAN_TAIL.length))).toEqual(Array.from(JPEG_SCAN_TAIL));
		// JFIF, ICC and Adobe colour transform survive.
		const text = Buffer.from(bytes).toString("latin1");
		expect(text).toContain("JFIF");
		expect(text).toContain("ICC_PROFILE");
		expect(text).toContain("Adobe");
		expect(text).not.toContain("Exif");
		expect(text).not.toContain("Alice");
		expect(text).not.toContain("Bob Reporter");
		expect(text).not.toContain("Secret comment");
		expect(text).not.toContain("c2pa");
		expect(text).not.toContain("xpacket");

		const rescan = scanJpeg(bytes);
		expect(rescan.present).toEqual([]);
		expect(rescan.findings).toEqual([]);
		expect(rescan.kept).toEqual(["ICC colour profile"]);
		expect(bytes.length).toBeLessThan(source.length);
	});

	it("strips non-ICC APP2 segments but keeps the Adobe APP14 marker", () => {
		const { bytes } = stripJpegMetadata(sampleJpeg({ nonIccApp2: true }));
		const text = Buffer.from(bytes).toString("latin1");
		expect(text).not.toContain("MPF");
		expect(text).toContain("Adobe");
	});

	it("is idempotent and rejects malformed data", () => {
		const once = stripJpegMetadata(sampleJpeg()).bytes;
		const twice = stripJpegMetadata(once);
		expect(twice.removed).toEqual([]);
		expect(Array.from(twice.bytes)).toEqual(Array.from(once));

		expect(() => scanJpeg(strToU8("not a jpeg"))).toThrow(MetadataError);
		expect(() => stripJpegMetadata(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0x00]))).toThrow(
			MetadataError,
		);
	});
});

describe("PNG", () => {
	it("finds text, EXIF, XMP, timestamp and C2PA chunks, keeping iCCP", () => {
		const scan = scanPng(samplePng());
		expect(scan.present).toEqual(
			expect.arrayContaining(["Text chunks", "XMP", "EXIF", "Timestamp", "C2PA", "prVt"]),
		);
		expect(scan.kept).toEqual(["ICC colour profile"]);
		expect(findingValue(scan.findings, "Author")).toBe("Alice");
		expect(findingValue(scan.findings, "AI generation data")).toBe("prompt: a cat");
		expect(findingValue(scan.findings, "Creator")).toBe("Bob Designer");
		expect(findingValue(scan.findings, "GPS location")).toBe("22.31917, 114.16889");
		expect(findingValue(scan.findings, "Last modified")).toBe("2024-05-01 12:30:00");
		expect(findingValue(scan.findings, "Content credentials")).toBe("C2PA manifest");
	});

	it("drops every metadata chunk and keeps IDAT byte-identical", () => {
		const source = samplePng();
		const { bytes, removed } = stripPngMetadata(source);
		expect(removed).toEqual(
			expect.arrayContaining(["Text chunks", "XMP", "EXIF", "Timestamp", "C2PA", "prVt"]),
		);

		const types: string[] = [];
		let offset = 8;
		while (offset + 12 <= bytes.length) {
			const length = new DataView(bytes.buffer, bytes.byteOffset + offset, 4).getUint32(0, false);
			const type = Buffer.from(bytes.subarray(offset + 4, offset + 8)).toString("latin1");
			types.push(type);
			offset += 12 + length;
		}
		expect(types).toEqual(["IHDR", "iCCP", "IDAT", "IEND"]);

		// Locate IDAT in both files and compare length + type + data + CRC.
		const chunkSlice = (file: Uint8Array) => {
			let position = 8;
			while (position + 12 <= file.length) {
				const length = new DataView(file.buffer, file.byteOffset + position, 4).getUint32(0, false);
				const type = Buffer.from(file.subarray(position + 4, position + 8)).toString("latin1");
				if (type === "IDAT") return Array.from(file.subarray(position, position + 12 + length));
				position += 12 + length;
			}
			return [];
		};
		expect(chunkSlice(bytes)).toEqual(chunkSlice(source));

		const rescan = scanPng(bytes);
		expect(rescan.present).toEqual([]);
		expect(rescan.findings).toEqual([]);
		expect(rescan.kept).toEqual(["ICC colour profile"]);
	});

	it("rejects files with a bad signature or truncated chunks", () => {
		expect(() => scanPng(strToU8("not a png"))).toThrow(MetadataError);
		expect(() => stripPngMetadata(samplePng().slice(0, 30))).toThrow(MetadataError);
	});
});

describe("WebP", () => {
	it("finds EXIF, XMP and C2PA chunks while keeping ICCP", () => {
		const scan = scanWebp(sampleWebp());
		expect(scan.present).toEqual(expect.arrayContaining(["EXIF", "XMP", "C2PA"]));
		expect(scan.kept).toEqual(["ICC colour profile"]);
		expect(findingValue(scan.findings, "GPS location")).toBe("22.31917, 114.16889");
		expect(findingValue(scan.findings, "Creator")).toBe("Bob Designer");
	});

	it("clears EXIF/XMP flags, rewrites RIFF size and preserves image chunks", () => {
		const source = sampleWebp();
		const { bytes, removed } = stripWebpMetadata(source);
		expect(removed).toEqual(expect.arrayContaining(["EXIF", "XMP", "C2PA"]));

		const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
		expect(Buffer.from(bytes.subarray(0, 4)).toString("latin1")).toBe("RIFF");
		expect(view.getUint32(4, true)).toBe(bytes.length - 8);
		expect(Buffer.from(bytes.subarray(8, 12)).toString("latin1")).toBe("WEBP");

		// VP8X is the first chunk; its flags byte keeps only the ICC bit.
		expect(Buffer.from(bytes.subarray(12, 16)).toString("latin1")).toBe("VP8X");
		expect(bytes[20]).toBe(0x20);

		const text = Buffer.from(bytes).toString("latin1");
		expect(text).toContain("VP8L");
		expect(text).toContain("ICCP");
		expect(text).not.toContain("EXIF");
		expect(text).not.toContain("XMP ");
		expect(text).not.toContain("C2PA");
		expect(text).not.toContain("xpacket");

		const rescan = scanWebp(bytes);
		expect(rescan.present).toEqual([]);
		expect(rescan.findings).toEqual([]);
	});

	it("rejects malformed RIFF files", () => {
		expect(() => scanWebp(strToU8("RIFFxxxxWEBP"))).not.toThrow();
		expect(() => scanWebp(strToU8("nope"))).toThrow(MetadataError);
		const broken = sampleWebp();
		new DataView(broken.buffer).setUint32(16, 0xffff, true);
		expect(() => stripWebpMetadata(broken)).toThrow(MetadataError);
	});
});

describe("file helpers", () => {
	it("detects formats by magic bytes, not by extension", () => {
		expect(detectFormat(sampleJpeg())).toBe("jpeg");
		expect(detectFormat(samplePng())).toBe("png");
		expect(detectFormat(sampleWebp())).toBe("webp");
		expect(detectFormat(strToU8("%PDF-1.7\n..."))).toBe("pdf");
		expect(detectFormat(strToU8("GIF89a"))).toBeNull();
	});

	it("builds cleaned file names and de-duplicates zip entries", () => {
		expect(getCleanedFileName("photo.JPG", "jpeg")).toBe("photo-clean.jpg");
		expect(getCleanedFileName("a.b.pdf", "pdf")).toBe("a.b-clean.pdf");
		expect(getCleanedFileName("   ", "png")).toBe("file-clean.png");
		expect(uniqueNames(["a.jpg", "a.jpg", "a (2).jpg", "b.pdf"])).toEqual([
			"a.jpg",
			"a (2).jpg",
			"a (2) (2).jpg",
			"b.pdf",
		]);
	});

	it("scans and cleans an uploaded JPEG file", async () => {
		const bytes = sampleJpeg();
		const file = new File([bytes as unknown as BlobPart], "holiday.jpg", { type: "image/jpeg" });
		const scan = await scanFile(file);
		expect(scan.format).toBe("jpeg");
		expect(scan.findings.length).toBeGreaterThan(0);

		const result = await cleanFile(file);
		expect(result.name).toBe("holiday-clean.jpg");
		expect(result.blob.type).toBe("image/jpeg");
		expect(result.bytesBefore).toBe(bytes.length);
		expect(result.bytesAfter).toBe(result.blob.size);
		expect(result.bytesAfter).toBeLessThan(result.bytesBefore);
		const cleaned = new Uint8Array(await result.blob.arrayBuffer());
		expect(scanJpeg(cleaned).findings).toEqual([]);
	});

	it("explains that HEIC/HEIF images are not supported yet", async () => {
		const heic = concat([
			new Uint8Array([0, 0, 0, 0x18]),
			strToU8("ftypheic"),
			new Uint8Array(16),
		]);
		const file = new File([heic as unknown as BlobPart], "IMG_0001.HEIC");
		await expect(scanFile(file)).rejects.toMatchObject({
			name: "MetadataError",
			code: "unsupported",
			message: expect.stringMatching(/HEIC/),
		});
		await expect(cleanFile(file)).rejects.toBeInstanceOf(MetadataError);
	});

	it("packs cleaned files into a zip archive", async () => {
		const first = strToU8("jpeg-bytes");
		const second = strToU8("pdf-bytes");
		const blob = await buildZip([
			{ name: "a-clean.jpg", data: first },
			{ name: "b-clean.pdf", data: second },
		]);
		expect(blob.type).toBe("application/zip");
		const entries = unzipSync(new Uint8Array(await blob.arrayBuffer()));
		expect(Buffer.from(entries["a-clean.jpg"]).toString()).toBe("jpeg-bytes");
		expect(Buffer.from(entries["b-clean.pdf"]).toString()).toBe("pdf-bytes");
	});
});
