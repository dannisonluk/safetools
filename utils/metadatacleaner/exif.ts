import { addFinding, type MetadataFinding } from "./types";

const MAX_TEXT_LENGTH = 200;

/** TIFF/EXIF field type → byte size of a single value. */
const TYPE_SIZES: Record<number, number> = {
	1: 1,
	2: 1,
	3: 2,
	4: 4,
	5: 8,
	6: 1,
	7: 1,
	8: 2,
	9: 4,
	10: 8,
	11: 4,
	12: 8,
	13: 4,
};

const TAG_MAKE = 0x010f;
const TAG_MODEL = 0x0110;
const TAG_DESCRIPTION = 0x010e;
const TAG_SOFTWARE = 0x0131;
const TAG_DATE_TIME = 0x0132;
const TAG_ARTIST = 0x013b;
const TAG_HOST_COMPUTER = 0x013c;
const TAG_COPYRIGHT = 0x8298;
const TAG_EXIF_IFD = 0x8769;
const TAG_GPS_IFD = 0x8825;
const TAG_DATE_TIME_ORIGINAL = 0x9003;
const TAG_CAMERA_OWNER = 0xa430;
const TAG_BODY_SERIAL = 0xa431;
const TAG_LENS_MODEL = 0xa434;
const TAG_IMAGE_UNIQUE_ID = 0xa420;

const GPS_LAT_REF = 1;
const GPS_LAT = 2;
const GPS_LON_REF = 3;
const GPS_LON = 4;

interface IfdEntry {
	type: number;
	count: number;
	valueOffset: number;
	byteLength: number;
}

interface Ifd {
	entries: Map<number, IfdEntry>;
	nextOffset: number;
}

interface TiffReader {
	length: number;
	u16(offset: number): number | null;
	u32(offset: number): number | null;
	readIfd(offset: number): Ifd | null;
	ascii(entry: IfdEntry | undefined): string | null;
	rationals(entry: IfdEntry | undefined, max: number): number[] | null;
	pointer(entry: IfdEntry | undefined): number | null;
}

function createReader(bytes: Uint8Array): TiffReader | null {
	if (bytes.length < 8) return null;
	const order = String.fromCharCode(bytes[0], bytes[1]);
	if (order !== "II" && order !== "MM") return null;
	const little = order === "II";
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const length = bytes.length;

	const u16 = (offset: number) =>
		offset >= 0 && offset + 2 <= length
			? view.getUint16(offset, little)
			: null;
	const u32 = (offset: number) =>
		offset >= 0 && offset + 4 <= length
			? view.getUint32(offset, little)
			: null;

	if (u16(2) !== 42) return null;

	const readIfd = (offset: number): Ifd | null => {
		if (offset < 0 || offset + 2 > length) return null;
		const count = u16(offset);
		if (count === null || count > 512) return null;
		const entries = new Map<number, IfdEntry>();
		for (let i = 0; i < count; i++) {
			const entryOffset = offset + 2 + i * 12;
			const tag = u16(entryOffset);
			const type = u16(entryOffset + 2);
			const valueCount = u32(entryOffset + 4);
			if (tag === null || type === null || valueCount === null) return null;
			const typeSize = TYPE_SIZES[type];
			if (!typeSize) continue;
			const byteLength = typeSize * valueCount;
			if (
				byteLength <= 0 ||
				byteLength > 4_000_000 ||
				byteLength > length
			) {
				continue;
			}
			let valueOffset: number;
			if (byteLength <= 4) {
				valueOffset = entryOffset + 8;
			} else {
				const pointer = u32(entryOffset + 8);
				if (pointer === null) continue;
				valueOffset = pointer;
			}
			if (valueOffset < 0 || valueOffset + byteLength > length) continue;
			entries.set(tag, { type, count: valueCount, valueOffset, byteLength });
		}
		const nextOffset = u32(offset + 2 + count * 12) ?? 0;
		return { entries, nextOffset };
	};

	const ascii = (entry: IfdEntry | undefined): string | null => {
		if (!entry || entry.type !== 2) return null;
		const raw = bytes.subarray(
			entry.valueOffset,
			entry.valueOffset + entry.byteLength,
		);
		let end = raw.indexOf(0);
		if (end === -1) end = raw.length;
		const text = new TextDecoder("utf-8", { fatal: false })
			.decode(raw.subarray(0, end))
			.replace(/[\u0000-\u001f]+/g, " ")
			.replace(/\s+/g, " ")
			.trim();
		if (!text) return null;
		return text.length > MAX_TEXT_LENGTH
			? `${text.slice(0, MAX_TEXT_LENGTH - 1)}…`
			: text;
	};

	const rationals = (
		entry: IfdEntry | undefined,
		max: number,
	): number[] | null => {
		if (!entry || entry.type !== 5) return null;
		const out: number[] = [];
		const count = Math.min(entry.count, max);
		for (let i = 0; i < count; i++) {
			const offset = entry.valueOffset + i * 8;
			const numerator = u32(offset);
			const denominator = u32(offset + 4);
			if (numerator === null || denominator === null || denominator === 0)
				return null;
			out.push(numerator / denominator);
		}
		return out;
	};

	const pointer = (entry: IfdEntry | undefined): number | null => {
		if (!entry) return null;
		if (entry.type === 4 || entry.type === 13) return u32(entry.valueOffset);
		if (entry.type === 3) return u16(entry.valueOffset);
		return null;
	};

	return { length, u16, u32, readIfd, ascii, rationals, pointer };
}

export function formatExifDate(value: string): string {
	const match = value.match(
		/^(\d{4})[:\-](\d{2})[:\-](\d{2})[ T](\d{2}:\d{2}:\d{2})/,
	);
	return match ? `${match[1]}-${match[2]}-${match[3]} ${match[4]}` : value;
}

export interface ExifSummary {
	findings: MetadataFinding[];
	hasThumbnail: boolean;
	hasGps: boolean;
}

/**
 * Extracts the identifying fields from a TIFF/EXIF block. Never throws:
 * truncated or malformed blocks simply yield whatever could be read safely.
 */
export function parseExifTiff(bytes: Uint8Array): ExifSummary {
	const result: ExifSummary = {
		findings: [],
		hasThumbnail: false,
		hasGps: false,
	};
	const reader = createReader(bytes);
	if (!reader) return result;
	const ifd0Offset = reader.u32(4);
	if (ifd0Offset === null) return result;
	const ifd0 = reader.readIfd(ifd0Offset);
	if (!ifd0) return result;
	const findings = result.findings;
	const tags0 = ifd0.entries;
	result.hasThumbnail = ifd0.nextOffset !== 0;

	// GPS coordinates first — the most sensitive item in a photo.
	const gpsPointer = reader.pointer(tags0.get(TAG_GPS_IFD));
	if (gpsPointer !== null) {
		const gpsIfd = reader.readIfd(gpsPointer);
		if (gpsIfd) {
			const latRef = reader.ascii(gpsIfd.entries.get(GPS_LAT_REF));
			const lat = reader.rationals(gpsIfd.entries.get(GPS_LAT), 3);
			const lonRef = reader.ascii(gpsIfd.entries.get(GPS_LON_REF));
			const lon = reader.rationals(gpsIfd.entries.get(GPS_LON), 3);
			if (lat && lon && lat.length >= 2 && lon.length >= 2) {
				let latitude = lat[0] + lat[1] / 60 + (lat[2] ?? 0) / 3600;
				let longitude = lon[0] + lon[1] / 60 + (lon[2] ?? 0) / 3600;
				if (latRef?.toUpperCase().startsWith("S")) latitude = -latitude;
				if (lonRef?.toUpperCase().startsWith("W")) longitude = -longitude;
				if (Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) {
					result.hasGps = true;
					addFinding(findings, {
						kind: "location",
						label: "GPS location",
						value: `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`,
					});
				}
			}
		}
	}

	// Identity
	const artist = reader.ascii(tags0.get(TAG_ARTIST));
	if (artist) {
		addFinding(findings, { kind: "identity", label: "Author", value: artist });
	}
	const copyright = reader.ascii(tags0.get(TAG_COPYRIGHT));
	if (copyright) {
		addFinding(findings, {
			kind: "identity",
			label: "Copyright",
			value: copyright,
		});
	}

	// Device
	const make = reader.ascii(tags0.get(TAG_MAKE));
	const model = reader.ascii(tags0.get(TAG_MODEL));
	const camera = [make, model].filter(Boolean).join(" ").trim();
	if (camera) {
		addFinding(findings, { kind: "device", label: "Camera", value: camera });
	}
	const host = reader.ascii(tags0.get(TAG_HOST_COMPUTER));
	if (host) {
		addFinding(findings, { kind: "device", label: "Computer", value: host });
	}

	// Exif sub-IFD
	const exifPointer = reader.pointer(tags0.get(TAG_EXIF_IFD));
	const exifTags =
		exifPointer !== null
			? reader.readIfd(exifPointer)?.entries
			: undefined;
	if (exifTags) {
		const owner = reader.ascii(exifTags.get(TAG_CAMERA_OWNER));
		if (owner) {
			addFinding(findings, {
				kind: "identity",
				label: "Camera owner",
				value: owner,
			});
		}
		const lens = reader.ascii(exifTags.get(TAG_LENS_MODEL));
		if (lens) {
			addFinding(findings, { kind: "device", label: "Lens", value: lens });
		}
		const serial = reader.ascii(exifTags.get(TAG_BODY_SERIAL));
		if (serial) {
			addFinding(findings, {
				kind: "device",
				label: "Camera serial",
				value: serial,
			});
		}
		const uniqueId = reader.ascii(exifTags.get(TAG_IMAGE_UNIQUE_ID));
		if (uniqueId) {
			addFinding(findings, {
				kind: "other",
				label: "Image ID",
				value: uniqueId,
			});
		}
	}

	// Software
	const software = reader.ascii(tags0.get(TAG_SOFTWARE));
	if (software) {
		addFinding(findings, {
			kind: "software",
			label: "Software",
			value: software,
		});
	}

	// Dates
	const originalDate = exifTags
		? reader.ascii(exifTags.get(TAG_DATE_TIME_ORIGINAL))
		: null;
	if (originalDate) {
		addFinding(findings, {
			kind: "date",
			label: "Date taken",
			value: formatExifDate(originalDate),
		});
	}
	const modifiedDate = reader.ascii(tags0.get(TAG_DATE_TIME));
	if (modifiedDate) {
		addFinding(findings, {
			kind: "date",
			label: "Date modified",
			value: formatExifDate(modifiedDate),
		});
	}

	// Description & thumbnail
	const description = reader.ascii(tags0.get(TAG_DESCRIPTION));
	if (description) {
		addFinding(findings, {
			kind: "other",
			label: "Description",
			value: description,
		});
	}
	if (result.hasThumbnail) {
		addFinding(findings, {
			kind: "other",
			label: "EXIF thumbnail",
			value: "Embedded preview image",
		});
	}

	return result;
}
