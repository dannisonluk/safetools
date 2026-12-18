import { PDFDocument } from "@cantoo/pdf-lib";
import {
	isEncryptedPdfError,
	removeDecryptionRemnants,
} from "@/utils/shared/pdfEncryption";
import { assertFileSize, assertPdfPageCount } from "@/utils/shared/limits";

/** ISO 32000-2 §7.6.4.3.3: revision 6 passwords are UTF-8, truncated to 127 bytes. */
export const MAX_PASSWORD_BYTES = 127;

export type ProtectPdfErrorCode =
	| "invalid"
	| "password-required"
	| "wrong-password"
	| "password"
	| "unsupported";

export class ProtectPdfError extends Error {
	readonly code: ProtectPdfErrorCode;

	constructor(code: ProtectPdfErrorCode, message: string) {
		super(message);
		this.name = "ProtectPdfError";
		this.code = code;
	}
}

export interface PdfSourceInfo {
	pageCount: number;
	/** The file needs its current password before it can be re-protected. */
	passwordRequired: boolean;
	/** A supplied current password was rejected. */
	wrongPassword: boolean;
	/** The file was encrypted (owner-password-only, or opened with currentPassword). */
	wasEncrypted: boolean;
}

export interface ProtectPdfOptions {
	password: string;
	/** Required when the source PDF already has an open password. */
	currentPassword?: string;
}

export interface ProtectPdfResult {
	blob: Blob;
	pageCount: number;
	bytesBefore: number;
	bytesAfter: number;
	/** True when an already-encrypted PDF was decrypted and re-encrypted. */
	reencrypted: boolean;
}

/**
 * All permissions stay granted: the user asked for an open password, not for
 * print/copy restrictions. (pdf-lib's default permission flags actually deny
 * printing and copying, so they must be set explicitly.)
 */
const ALLOW_ALL_PERMISSIONS = {
	printing: "highResolution",
	modifying: true,
	copying: true,
	annotating: true,
	fillingForms: true,
	contentAccessibility: true,
	documentAssembly: true,
} as const;

export function formatFileSize(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function getProtectedFileName(originalName: string): string {
	const base = originalName.replace(/\.pdf$/i, "").trim() || "document";
	return `${base}-protected.pdf`;
}

export function validateNewPassword(password: string): string | null {
	if (password.length === 0) return "Enter a password.";
	if (password.trim().length === 0) {
		return "The password cannot be only spaces.";
	}
	const byteLength = new TextEncoder().encode(password).length;
	if (byteLength > MAX_PASSWORD_BYTES) {
		return `Password is too long. PDF encryption supports at most ${MAX_PASSWORD_BYTES} bytes — non-ASCII characters use more than one byte each.`;
	}
	return null;
}

function isPasswordError(err: unknown): boolean {
	return err instanceof Error && /password/i.test(err.message);
}

interface LoadedSource {
	pdfDoc: PDFDocument;
	wasEncrypted: boolean;
}

async function loadSource(
	bytes: Uint8Array,
	currentPassword?: string,
): Promise<LoadedSource> {
	// 1. Plain, unencrypted PDF.
	try {
		return {
			pdfDoc: await PDFDocument.load(bytes, { updateMetadata: false }),
			wasEncrypted: false,
		};
	} catch (err) {
		if (!isEncryptedPdfError(err)) {
			throw new ProtectPdfError(
				"invalid",
				"This file is not a valid PDF, or it is damaged.",
			);
		}
	}

	// 2. Encrypted, but opens with an empty user password (owner restrictions only).
	try {
		return {
			pdfDoc: await PDFDocument.load(bytes, {
				updateMetadata: false,
				password: "",
			}),
			wasEncrypted: true,
		};
	} catch {
		// It really needs the user password; fall through.
	}

	// 3. Open-password protected: try the password supplied by the caller.
	if (currentPassword) {
		try {
			return {
				pdfDoc: await PDFDocument.load(bytes, {
					updateMetadata: false,
					password: currentPassword,
				}),
				wasEncrypted: true,
			};
		} catch (err) {
			if (isPasswordError(err)) {
				throw new ProtectPdfError(
					"wrong-password",
					"That password doesn't open this PDF. Check it and try again.",
				);
			}
			throw new ProtectPdfError(
				"invalid",
				"This file is not a valid PDF, or it is damaged.",
			);
		}
	}

	throw new ProtectPdfError(
		"password-required",
		"This PDF is already protected. Enter its current password first.",
	);
}

/**
 * Inspects a PDF before protecting it: page count, and whether it already
 * has an open password that must be supplied via `currentPassword`.
 */
export async function inspectPdfSource(
	source: Blob,
	currentPassword?: string,
): Promise<PdfSourceInfo> {
	assertFileSize({ name: "This PDF", size: source.size });
	const bytes = new Uint8Array(await source.arrayBuffer());
	try {
		const { pdfDoc, wasEncrypted } = await loadSource(bytes, currentPassword);
		const pageCount = pdfDoc.getPageCount();
		assertPdfPageCount(pageCount);
		return {
			pageCount,
			passwordRequired: false,
			wrongPassword: false,
			wasEncrypted,
		};
	} catch (err) {
		if (err instanceof ProtectPdfError && err.code === "password-required") {
			return {
				pageCount: 0,
				passwordRequired: true,
				wrongPassword: false,
				wasEncrypted: true,
			};
		}
		if (err instanceof ProtectPdfError && err.code === "wrong-password") {
			return {
				pageCount: 0,
				passwordRequired: true,
				wrongPassword: true,
				wasEncrypted: true,
			};
		}
		throw err;
	}
}

/**
 * Confirms the produced file refuses to open without the password and opens
 * with it. Any failure means no protected file is handed to the user.
 */
async function verifyProtected(
	bytes: Uint8Array,
	password: string,
): Promise<void> {
	let refusedWithoutPassword = false;
	try {
		await PDFDocument.load(bytes, { updateMetadata: false });
	} catch (err) {
		refusedWithoutPassword = isEncryptedPdfError(err);
	}

	let opensWithPassword = false;
	if (refusedWithoutPassword) {
		try {
			await PDFDocument.load(bytes, {
				updateMetadata: false,
				password,
			});
			opensWithPassword = true;
		} catch {
			opensWithPassword = false;
		}
	}

	if (!refusedWithoutPassword || !opensWithPassword) {
		throw new ProtectPdfError(
			"invalid",
			"Encryption could not be verified, so the protected file was not produced.",
		);
	}
}

/**
 * Encrypts a PDF with an open password using AES-256 (revision 6, the only
 * cipher ISO 32000-2 still recommends). Everything happens in memory; the
 * password never leaves the device.
 */
export async function protectPdf(
	source: Blob,
	options: ProtectPdfOptions,
): Promise<ProtectPdfResult> {
	const passwordError = validateNewPassword(options.password);
	if (passwordError) throw new ProtectPdfError("password", passwordError);
	assertFileSize({ name: "This PDF", size: source.size });

	const bytes = new Uint8Array(await source.arrayBuffer());
	const { pdfDoc, wasEncrypted } = await loadSource(
		bytes,
		options.currentPassword,
	);
	const pageCount = pdfDoc.getPageCount();
	assertPdfPageCount(pageCount);

	// Re-encrypting a file opened through the decrypting parser: drop the old
	// encryption dictionary, Info dictionary and xref stream first so they
	// are not carried into the new file as orphaned objects.
	if (wasEncrypted) removeDecryptionRemnants(pdfDoc);

	try {
		pdfDoc.encrypt({
			userPassword: options.password,
			algorithm: "AES-256",
			permissions: { ...ALLOW_ALL_PERMISSIONS },
		});
	} catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		if (/PDF\/A/i.test(message)) {
			throw new ProtectPdfError(
				"unsupported",
				"PDF/A documents cannot be encrypted. Remove the PDF/A conformance first, then protect the file.",
			);
		}
		throw new ProtectPdfError(
			"invalid",
			"This PDF could not be encrypted. It may use an unsupported structure.",
		);
	}

	const output = await pdfDoc.save({ updateFieldAppearances: false });
	await verifyProtected(output, options.password);

	return {
		blob: new Blob([output as unknown as BlobPart], {
			type: "application/pdf",
		}),
		pageCount,
		bytesBefore: bytes.length,
		bytesAfter: output.length,
		reencrypted: wasEncrypted,
	};
}
