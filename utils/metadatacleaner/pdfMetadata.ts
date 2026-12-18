import {
	PDFDict,
	PDFDocument,
	PDFHexString,
	PDFName,
	PDFRawStream,
	PDFRef,
	PDFString,
	decodePDFRawStream,
} from "@cantoo/pdf-lib";
import {
	isEncryptedPdfError,
	isInfoDictionary,
	removeDecryptionRemnants,
} from "@/utils/shared/pdfEncryption";
import { formatFileSize, truncateText } from "./format";
import {
	addFinding,
	MetadataError,
	type FileAttachmentInfo,
	type FindingKind,
	type MetadataFinding,
	type ScanResult,
} from "./types";
import { extractXmpFindings } from "./xmp";

export interface PdfScanResult extends ScanResult {
	attachments: FileAttachmentInfo[];
}

export interface PdfCleanOptions {
	/** Remove embedded files as well as metadata. Off by default. */
	removeAttachments?: boolean;
}

interface InfoField {
	key: string;
	kind: FindingKind;
	label: string;
}

const INFO_FIELDS: InfoField[] = [
	{ key: "Title", kind: "other", label: "Title" },
	{ key: "Author", kind: "identity", label: "Author" },
	{ key: "Subject", kind: "other", label: "Subject" },
	{ key: "Keywords", kind: "other", label: "Keywords" },
	{ key: "Creator", kind: "software", label: "Creator" },
	{ key: "Producer", kind: "software", label: "Producer" },
	{ key: "CreationDate", kind: "date", label: "Created" },
	{ key: "ModDate", kind: "date", label: "Modified" },
];

const KNOWN_INFO_KEYS = new Set(INFO_FIELDS.map((field) => field.key));

interface PdfInspection {
	present: string[];
	findings: MetadataFinding[];
	attachments: FileAttachmentInfo[];
}

interface LoadedPdf {
	pdfDoc: PDFDocument;
	/**
	 * True when the PDF only opened with the empty user password (owner
	 * restrictions). pdf-lib cannot reliably decode the Info strings in that
	 * case, so the scan reports presence without quoting the fields; cleaning
	 * still removes the whole dictionary.
	 */
	restricted: boolean;
}

async function loadPdf(bytes: Uint8Array): Promise<LoadedPdf> {
	try {
		return {
			pdfDoc: await PDFDocument.load(bytes, { updateMetadata: false }),
			restricted: false,
		};
	} catch (err) {
		if (!isEncryptedPdfError(err)) {
			throw new MetadataError(
				"invalid",
				"This file is not a valid PDF, or it is damaged.",
			);
		}
	}
	// PDFs that only carry an owner password (print/copy restrictions) open
	// with the empty user password and can be cleaned like any other file.
	try {
		return {
			pdfDoc: await PDFDocument.load(bytes, {
				updateMetadata: false,
				password: "",
			}),
			restricted: true,
		};
	} catch {
		throw new MetadataError(
			"encrypted",
			"This PDF needs a password to open. Remove the open password first, then clean its metadata.",
		);
	}
}

function pdfText(obj: unknown): string | null {
	if (obj instanceof PDFString || obj instanceof PDFHexString) {
		try {
			const value = obj.decodeText().replace(/\u0000/g, "").trim();
			return value || null;
		} catch {
			return null;
		}
	}
	return null;
}

function formatPdfDate(value: string): string {
	const match = value.match(
		/^(?:D:)?(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?/,
	);
	if (!match) return value;
	const [, year, month = "01", day = "01", hour, minute] = match;
	const date = `${year}-${month}-${day}`;
	return hour ? `${date} ${hour}:${minute ?? "00"}` : date;
}

function readXmpFromHolder(
	pdfDoc: PDFDocument,
	holder: PDFDict,
): string | null {
	const reference = holder.get(PDFName.of("Metadata"));
	if (!reference) return null;
	const obj = pdfDoc.context.lookup(reference);
	if (!(obj instanceof PDFRawStream)) return "";
	try {
		const decoded = decodePDFRawStream(obj).decode();
		return new TextDecoder("utf-8", { fatal: false }).decode(decoded);
	} catch {
		return "";
	}
}

function annotationSubtype(pdfDoc: PDFDocument, annot: PDFDict): string {
	const subtype = pdfDoc.context.lookup(annot.get(PDFName.of("Subtype")));
	return subtype instanceof PDFName ? subtype.decodeText() : "";
}

function findDetachedInfoDict(pdfDoc: PDFDocument): PDFDict | null {
	for (const [, obj] of pdfDoc.context.enumerateIndirectObjects()) {
		if (obj instanceof PDFDict && isInfoDictionary(obj)) return obj;
	}
	return null;
}

function inspectPdf(pdfDoc: PDFDocument, restricted = false): PdfInspection {
	const present: string[] = [];
	const findings: MetadataFinding[] = [];
	const { context } = pdfDoc;
	const addPresent = (name: string) => {
		if (!present.includes(name)) present.push(name);
	};

	// Document information dictionary (Title, Author, Creator, dates, ...).
	const trailerInfo = context.lookupMaybe(
		context.trailerInfo.Info,
		PDFDict,
	);
	const info =
		trailerInfo ?? (restricted ? findDetachedInfoDict(pdfDoc) : null);
	if (info) {
		let hasInfo = false;
		if (!restricted) {
			for (const field of INFO_FIELDS) {
				const text = pdfText(
					context.lookup(info.get(PDFName.of(field.key))),
				);
				if (!text) continue;
				hasInfo = true;
				addFinding(findings, {
					kind: field.kind,
					label: field.label,
					value: truncateText(
						field.kind === "date" ? formatPdfDate(text) : text,
						160,
					),
				});
			}
			for (const [key] of info.entries()) {
				const keyName = key.decodeText();
				if (KNOWN_INFO_KEYS.has(keyName)) continue;
				const text = pdfText(context.lookup(info.get(key)));
				if (!text) continue;
				hasInfo = true;
				addFinding(findings, {
					kind: "other",
					label: `Custom: ${keyName}`,
					value: truncateText(text, 160),
				});
			}
		} else {
			hasInfo = info.keys().length > 0;
		}
		if (hasInfo) addPresent("Info");
	}

	// Catalog-level XMP packet.
	const catalogXmp = readXmpFromHolder(pdfDoc, pdfDoc.catalog);
	if (catalogXmp !== null) {
		addPresent("XMP");
		for (const finding of extractXmpFindings(catalogXmp)) {
			addFinding(findings, finding);
		}
	}
	if (pdfDoc.catalog.get(PDFName.of("PieceInfo"))) addPresent("App data");

	// Page-level metadata, app data and annotation authors.
	for (const page of pdfDoc.getPages()) {
		if (page.node.get(PDFName.of("Metadata"))) {
			addPresent("Page XMP");
			const pageXmp = readXmpFromHolder(pdfDoc, page.node);
			if (pageXmp) {
				for (const finding of extractXmpFindings(pageXmp)) {
					addFinding(findings, finding);
				}
			}
		}
		if (page.node.get(PDFName.of("PieceInfo"))) addPresent("App data");

		const annots = page.node.Annots();
		if (!annots) continue;
		for (let i = 0; i < annots.size(); i++) {
			const annot = context.lookup(annots.get(i));
			if (!(annot instanceof PDFDict)) continue;
			// Widget annotations use /T as the form field name; leave forms alone.
			if (annotationSubtype(pdfDoc, annot) === "Widget") continue;
			const hasMeta =
				annot.get(PDFName.of("T")) !== undefined ||
				annot.get(PDFName.of("NM")) !== undefined ||
				annot.get(PDFName.of("M")) !== undefined;
			if (!hasMeta) continue;
			addPresent("Annotation info");
			const author = pdfText(context.lookup(annot.get(PDFName.of("T"))));
			if (author) {
				addFinding(findings, {
					kind: "identity",
					label: "Annotation author",
					value: truncateText(author, 160),
				});
			}
		}
	}

	// Embedded files. Reported here, only removed when the caller opts in.
	const attachments: FileAttachmentInfo[] = [];
	try {
		for (const attachment of pdfDoc.getAttachments()) {
			const size = attachment.data.length;
			attachments.push({ name: attachment.name, size });
			addFinding(findings, {
				kind: "other",
				label: "Attached file",
				value: `${attachment.name} (${formatFileSize(size)})`,
			});
		}
	} catch {
		// A damaged name tree is not a reason to fail the scan.
	}
	if (attachments.length > 0) addPresent("Attachments");

	if (context.trailerInfo.ID !== undefined) addPresent("File ID");

	return { present, findings, attachments };
}

export async function scanPdfMetadata(
	bytes: Uint8Array,
): Promise<PdfScanResult> {
	const { pdfDoc, restricted } = await loadPdf(bytes);
	const inspection = inspectPdf(pdfDoc, restricted);
	return {
		format: "pdf",
		present: inspection.present,
		kept: [],
		findings: inspection.findings,
		attachments: inspection.attachments,
		notes: restricted
			? [
					"This PDF is encrypted with owner restrictions (it opens without a password). Its document info can't be previewed, but cleaning still removes it.",
				]
			: undefined,
	};
}

/** Deletes a dictionary entry and the indirect object it points at, if any. */
function deleteEntry(
	pdfDoc: PDFDocument,
	dict: PDFDict,
	key: string,
): boolean {
	const name = PDFName.of(key);
	const value = dict.get(name);
	if (value === undefined) return false;
	dict.delete(name);
	if (value instanceof PDFRef) pdfDoc.context.delete(value);
	return true;
}

/**
 * Strips document metadata from a PDF and returns the rewritten bytes:
 * the Info dictionary, catalog/page XMP, PieceInfo app data, non-widget
 * annotation authors/dates/names, and the trailer file identifier. Embedded
 * files are removed only when `removeAttachments` is set.
 */
export async function stripPdfMetadata(
	bytes: Uint8Array,
	options: PdfCleanOptions = {},
): Promise<{ bytes: Uint8Array; removed: string[] }> {
	const { pdfDoc, restricted } = await loadPdf(bytes);
	const inspection = inspectPdf(pdfDoc, restricted);
	const removed: string[] = [];
	const addRemoved = (name: string) => {
		if (!removed.includes(name)) removed.push(name);
	};
	const { context } = pdfDoc;

	if (restricted) removeDecryptionRemnants(pdfDoc);

	// Info dictionary: remove the trailer entry AND its indirect object, or the
	// old Title/Author would survive as an orphan object in the output file.
	const infoRef = context.trailerInfo.Info;
	if (infoRef !== undefined) {
		delete context.trailerInfo.Info;
		if (infoRef instanceof PDFRef) context.delete(infoRef);
		addRemoved("Info");
	} else if (inspection.present.includes("Info")) {
		addRemoved("Info");
	}

	if (deleteEntry(pdfDoc, pdfDoc.catalog, "Metadata")) addRemoved("XMP");
	if (deleteEntry(pdfDoc, pdfDoc.catalog, "PieceInfo")) {
		addRemoved("App data");
	}

	for (const page of pdfDoc.getPages()) {
		if (deleteEntry(pdfDoc, page.node, "Metadata")) {
			addRemoved("Page XMP");
		}
		if (deleteEntry(pdfDoc, page.node, "PieceInfo")) {
			addRemoved("App data");
		}
		const annots = page.node.Annots();
		if (!annots) continue;
		for (let i = 0; i < annots.size(); i++) {
			const annot = context.lookup(annots.get(i));
			if (!(annot instanceof PDFDict)) continue;
			if (annotationSubtype(pdfDoc, annot) === "Widget") continue;
			let touched = false;
			for (const key of ["T", "NM", "M"]) {
				if (deleteEntry(pdfDoc, annot, key)) touched = true;
			}
			if (touched) addRemoved("Annotation info");
		}
	}

	if (options.removeAttachments && inspection.attachments.length > 0) {
		for (const attachment of pdfDoc.getAttachments()) {
			pdfDoc.detach(attachment.name);
		}
		addRemoved("Attachments");
	}

	// Give the rewritten file a fresh, random identifier so the output cannot
	// be tied back to the source document by its trailer /ID.
	if (context.trailerInfo.ID !== undefined) {
		const random = new Uint8Array(16);
		crypto.getRandomValues(random);
		const id = PDFHexString.fromBytes(random);
		context.trailerInfo.ID = context.obj([id, id]);
		addRemoved("File ID");
	}

	const output = await pdfDoc.save({ updateFieldAppearances: false });
	return { bytes: output, removed };
}
