export function readAscii(
	bytes: Uint8Array,
	offset: number,
	length: number,
): string {
	let out = "";
	const start = Math.max(0, offset);
	const end = Math.min(bytes.length, offset + length);
	for (let i = start; i < end; i++) {
		out += String.fromCharCode(bytes[i]);
	}
	return out;
}

export function startsWithText(
	bytes: Uint8Array,
	offset: number,
	text: string,
): boolean {
	if (offset < 0 || offset + text.length > bytes.length) return false;
	for (let i = 0; i < text.length; i++) {
		if (bytes[offset + i] !== text.charCodeAt(i)) return false;
	}
	return true;
}

export function readU16BE(bytes: Uint8Array, offset: number): number | null {
	if (offset < 0 || offset + 2 > bytes.length) return null;
	return (bytes[offset] << 8) | bytes[offset + 1];
}

export function readU32BE(bytes: Uint8Array, offset: number): number | null {
	if (offset < 0 || offset + 4 > bytes.length) return null;
	return (
		((bytes[offset] << 24) |
			(bytes[offset + 1] << 16) |
			(bytes[offset + 2] << 8) |
			bytes[offset + 3]) >>>
		0
	);
}

export function readU32LE(bytes: Uint8Array, offset: number): number | null {
	if (offset < 0 || offset + 4 > bytes.length) return null;
	return (
		(bytes[offset] |
			(bytes[offset + 1] << 8) |
			(bytes[offset + 2] << 16) |
			(bytes[offset + 3] << 24)) >>>
		0
	);
}

export function writeU32LE(
	bytes: Uint8Array,
	offset: number,
	value: number,
): void {
	bytes[offset] = value & 0xff;
	bytes[offset + 1] = (value >>> 8) & 0xff;
	bytes[offset + 2] = (value >>> 16) & 0xff;
	bytes[offset + 3] = (value >>> 24) & 0xff;
}

export function concatBytes(parts: Uint8Array[]): Uint8Array {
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

export function decodeUtf8(bytes: Uint8Array): string {
	return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
}

export function decodeLatin1(bytes: Uint8Array): string {
	let out = "";
	for (let i = 0; i < bytes.length; i++) {
		out += String.fromCharCode(bytes[i]);
	}
	return out;
}
