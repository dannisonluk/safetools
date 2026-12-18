export type FileFormat = "jpeg" | "png" | "webp" | "pdf";

export type FindingKind =
	| "location"
	| "identity"
	| "device"
	| "software"
	| "date"
	| "ai"
	| "other";

export interface MetadataFinding {
	kind: FindingKind;
	label: string;
	value: string;
}

export interface FileAttachmentInfo {
	name: string;
	size: number;
}

export interface ScanResult {
	format: FileFormat;
	/** Metadata blocks that were found and would be removed. */
	present: string[];
	/** Non-identifying blocks that are deliberately kept (e.g. ICC profile). */
	kept: string[];
	findings: MetadataFinding[];
	/** Embedded files (PDF only). Not removed unless the caller opts in. */
	attachments?: FileAttachmentInfo[];
	/** Extra context for the user, e.g. why a scan was limited. */
	notes?: string[];
}

export interface CleanResult {
	blob: Blob;
	name: string;
	removed: string[];
	bytesBefore: number;
	bytesAfter: number;
}

export type MetadataErrorCode = "unsupported" | "invalid" | "encrypted";

export class MetadataError extends Error {
	readonly code: MetadataErrorCode;

	constructor(code: MetadataErrorCode, message: string) {
		super(message);
		this.name = "MetadataError";
		this.code = code;
	}
}

export function addFinding(
	findings: MetadataFinding[],
	finding: MetadataFinding,
): void {
	if (!finding.value) return;
	const duplicate = findings.some(
		(item) =>
			item.label === finding.label && item.value === finding.value,
	);
	if (!duplicate) findings.push(finding);
}
