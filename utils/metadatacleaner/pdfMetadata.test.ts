import {
	PDFArray,
	PDFDict,
	PDFDocument,
	PDFHexString,
	PDFName,
	PDFRawStream,
	PDFString,
	StandardFonts,
	decodePDFRawStream,
} from "@cantoo/pdf-lib";
import * as realPdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { describe, expect, it } from "vitest";

import { cleanFile } from "./index";
import { scanPdfMetadata, stripPdfMetadata } from "./pdfMetadata";
import { MetadataError } from "./types";

interface PdfFixtureOptions {
	attachments?: boolean;
	form?: boolean;
	pageXmp?: boolean;
	pieceInfo?: boolean;
	fileId?: boolean;
}

const XMP_PACKET = `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmp:CreatorTool="Word 2024">
   <dc:creator><rdf:Seq><rdf:li>Alice Example</rdf:li></rdf:Seq></dc:creator>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;

async function makePdf(options: PdfFixtureOptions = {}): Promise<Uint8Array> {
	const pdf = await PDFDocument.create();
	const font = await pdf.embedFont(StandardFonts.Helvetica);
	const page = pdf.addPage([400, 300]);
	page.drawText("Hello PDF", { x: 30, y: 200, size: 14, font });

	pdf.setTitle("Confidential Plan");
	pdf.setAuthor("Alice Example");
	pdf.setSubject("Secret subject");
	pdf.setKeywords(["secret", "internal"]);
	pdf.setCreator("Word 2024");
	pdf.setProducer("Microsoft Word");
	pdf.setCreationDate(new Date("2024-01-02T03:04:05Z"));
	pdf.setModificationDate(new Date("2024-02-03T04:05:06Z"));

	const info = pdf.context.lookup(pdf.context.trailerInfo.Info, PDFDict);
	info.set(PDFName.of("Company"), PDFString.of("Acme Corp"));

	pdf.catalog.set(
		PDFName.of("Metadata"),
		pdf.context.register(
			pdf.context.flateStream(XMP_PACKET, {
				Type: "Metadata",
				Subtype: "XML",
			}),
		),
	);

	if (options.pageXmp) {
		page.node.set(
			PDFName.of("Metadata"),
			pdf.context.register(
				pdf.context.stream(
					"<x:xmpmeta><dc:title>Page Secret</dc:title></x:xmpmeta>",
					{ Type: "Metadata", Subtype: "XML" },
				),
			),
		);
	}
	if (options.pieceInfo) {
		pdf.catalog.set(PDFName.of("PieceInfo"), pdf.context.obj({}));
		page.node.set(PDFName.of("PieceInfo"), pdf.context.obj({}));
	}

	const annot = pdf.context.obj({
		Type: "Annot",
		Subtype: "Text",
		Rect: [10, 10, 40, 40],
		Contents: PDFString.of("Review note"),
		T: PDFString.of("Reviewer Bob"),
		NM: PDFString.of("annot-1"),
		M: PDFString.of("D:20240103000000Z"),
	});
	page.node.set(
		PDFName.of("Annots"),
		pdf.context.obj([pdf.context.register(annot)]),
	);

	if (options.form) {
		pdf.getForm().createTextField("fullName");
	}
	if (options.attachments) {
		await pdf.attach(
			new TextEncoder().encode("secret attachment body"),
			"notes.txt",
			{
				mimeType: "text/plain",
				description: "Internal notes",
				creationDate: new Date("2024-01-01T00:00:00Z"),
				modificationDate: new Date("2024-01-01T00:00:00Z"),
			},
		);
	}
	if (options.fileId !== false) {
		const id = PDFHexString.of("00112233445566778899aabbccddeeff");
		pdf.context.trailerInfo.ID = pdf.context.obj([id, id]);
	}

	return pdf.save({ updateFieldAppearances: false });
}

async function readWithPdfJs(bytes: Uint8Array) {
	// pdf.js takes ownership of (detaches) the buffer it is given, so pass a copy.
	const loadingTask = realPdfjs.getDocument({
		data: bytes.slice(),
		isEvalSupported: false,
		verbosity: 0,
	});
	const doc = await loadingTask.promise;
	try {
		const page = await doc.getPage(1);
		const content = await page.getTextContent();
		const text = content.items
			.map((item) => ("str" in item ? item.str : ""))
			.join("");
		const metadata = await doc.getMetadata();
		return {
			text,
			info: metadata.info as Record<string, unknown>,
			pages: doc.numPages,
		};
	} finally {
		await doc.destroy();
	}
}

function findingValue(
	findings: Array<{ label: string; value: string }>,
	label: string,
): string | undefined {
	return findings.find((finding) => finding.label === label)?.value;
}

/**
 * Collects every string reachable in the PDF object table, including the
 * contents of compressed object streams. This catches "orphaned" metadata
 * objects that are no longer referenced by the trailer but are still
 * serialised into the file.
 */
function collectAllObjectText(pdfDoc: PDFDocument): string {
	const parts: string[] = [];
	for (const [, obj] of pdfDoc.context.enumerateIndirectObjects()) {
		if (obj instanceof PDFDict) {
			for (const [, value] of obj.entries()) {
				const resolved = pdfDoc.context.lookup(value);
				if (
					resolved instanceof PDFString ||
					resolved instanceof PDFHexString
				) {
					try {
						parts.push(resolved.decodeText());
					} catch {
						// Undecodable strings cannot leak readable text.
					}
				}
			}
		}
		if (obj instanceof PDFRawStream) {
			try {
				const decoded = decodePDFRawStream(obj).decode();
				parts.push(Buffer.from(decoded).toString("latin1"));
			} catch {
				// Streams that cannot be decoded are skipped.
			}
		}
	}
	return parts.join("\n");
}

describe("scanPdfMetadata", () => {
	it("reports Info, XMP, page XMP, annotations, attachments and file ID", async () => {
		const bytes = await makePdf({
			attachments: true,
			pageXmp: true,
			pieceInfo: true,
		});
		const scan = await scanPdfMetadata(bytes);

		expect(scan.format).toBe("pdf");
		expect(scan.present).toEqual(
			expect.arrayContaining([
				"Info",
				"XMP",
				"Page XMP",
				"Annotation info",
				"Attachments",
				"File ID",
				"App data",
			]),
		);
		expect(findingValue(scan.findings, "Title")).toBe("Confidential Plan");
		expect(findingValue(scan.findings, "Author")).toBe("Alice Example");
		expect(findingValue(scan.findings, "Subject")).toBe("Secret subject");
		expect(findingValue(scan.findings, "Keywords")).toBe("secret internal");
		expect(findingValue(scan.findings, "Creator")).toBe("Word 2024");
		expect(findingValue(scan.findings, "Producer")).toBe("Microsoft Word");
		expect(findingValue(scan.findings, "Created")).toBe("2024-01-02 03:04");
		expect(findingValue(scan.findings, "Modified")).toBe("2024-02-03 04:05");
		expect(findingValue(scan.findings, "Custom: Company")).toBe("Acme Corp");
		expect(findingValue(scan.findings, "Creator tool")).toBe("Word 2024");
		expect(findingValue(scan.findings, "Annotation author")).toBe("Reviewer Bob");
		expect(findingValue(scan.findings, "Attached file")).toBe("notes.txt (22 B)");
		expect(scan.attachments).toEqual([{ name: "notes.txt", size: 22 }]);
	});

	it("reports nothing for a clean PDF", async () => {
		const pdf = await PDFDocument.create({ updateMetadata: false });
		pdf.addPage([200, 200]);
		const bytes = await pdf.save({ updateFieldAppearances: false });
		const scan = await scanPdfMetadata(bytes);
		expect(scan.findings).toEqual([]);
		expect(scan.attachments).toEqual([]);
	});

	it("rejects non-PDF data with an invalid error", async () => {
		await expect(
			scanPdfMetadata(new TextEncoder().encode("not a pdf")),
		).rejects.toMatchObject({ name: "MetadataError", code: "invalid" });
	});
});

describe("stripPdfMetadata", () => {
	it("removes document metadata while keeping page content, annotations and attachments", async () => {
		const bytes = await makePdf({
			attachments: true,
			pageXmp: true,
			pieceInfo: true,
		});
		const { bytes: cleaned, removed } = await stripPdfMetadata(bytes);

		expect(removed).toEqual(
			expect.arrayContaining([
				"Info",
				"XMP",
				"Page XMP",
				"Annotation info",
				"File ID",
				"App data",
			]),
		);
		expect(removed).not.toContain("Attachments");

		// Check the trailer before any getter runs: pdf-lib's getters lazily
		// create a fresh Info dictionary when the trailer has none.
		const loaded = await PDFDocument.load(cleaned, { updateMetadata: false });
		expect(loaded.context.trailerInfo.Info).toBeUndefined();
		expect(loaded.getTitle()).toBeUndefined();
		expect(loaded.getAuthor()).toBeUndefined();
		expect(loaded.getSubject()).toBeUndefined();
		expect(loaded.getKeywords()).toBeUndefined();
		expect(loaded.getCreator()).toBeUndefined();
		expect(loaded.getProducer()).toBeUndefined();
		expect(loaded.getCreationDate()).toBeUndefined();
		expect(loaded.getModificationDate()).toBeUndefined();
		expect(loaded.catalog.get(PDFName.of("Metadata"))).toBeUndefined();
		expect(loaded.catalog.get(PDFName.of("PieceInfo"))).toBeUndefined();

		const page = loaded.getPage(0);
		expect(page.node.get(PDFName.of("Metadata"))).toBeUndefined();
		expect(page.node.get(PDFName.of("PieceInfo"))).toBeUndefined();

		// The annotation itself survives; only its author/name/date are gone.
		const annots = page.node.Annots();
		expect(annots?.size()).toBe(1);
		const annot = loaded.context.lookup(annots!.get(0));
		expect(annot).toBeInstanceOf(PDFDict);
		const dict = annot as PDFDict;
		expect(dict.get(PDFName.of("Contents"))).toBeInstanceOf(PDFString);
		expect(dict.get(PDFName.of("T"))).toBeUndefined();
		expect(dict.get(PDFName.of("NM"))).toBeUndefined();
		expect(dict.get(PDFName.of("M"))).toBeUndefined();

		// Attachments are content, so they stay unless the caller opts in.
		expect(loaded.getAttachments().map((item) => item.name)).toEqual([
			"notes.txt",
		]);

		// The trailer /ID is regenerated with fresh random bytes.
		const idArray = loaded.context.lookup(loaded.context.trailerInfo.ID);
		expect(idArray).toBeInstanceOf(PDFArray);
		const idHex = (idArray as PDFArray).lookup(0, PDFHexString).toString();
		expect(idHex).not.toBe("<00112233445566778899aabbccddeeff>");
		expect(idHex).toMatch(/^<[0-9a-f]{32}>$/);

		// No identifying string survives anywhere in the object table, including
		// orphaned Info/XMP objects and compressed object streams.
		const raw = Buffer.from(cleaned).toString("latin1");
		const allText = collectAllObjectText(loaded);
		for (const needle of [
			"Alice Example",
			"Confidential Plan",
			"Acme Corp",
			"Reviewer Bob",
			"Secret subject",
			"Microsoft Word",
			"xpacket",
		]) {
			expect(raw).not.toContain(needle);
			expect(allText).not.toContain(needle);
		}

		// The page still renders its text and carries no document info.
		const rendered = await readWithPdfJs(cleaned);
		expect(rendered.pages).toBe(1);
		expect(rendered.text).toContain("Hello PDF");
		expect(rendered.info.Title).toBeUndefined();
		expect(rendered.info.Author).toBeUndefined();
	});

	it("removes embedded files only when asked", async () => {
		const bytes = await makePdf({ attachments: true });
		const { bytes: cleaned, removed } = await stripPdfMetadata(bytes, {
			removeAttachments: true,
		});
		expect(removed).toContain("Attachments");
		const loaded = await PDFDocument.load(cleaned, { updateMetadata: false });
		expect(loaded.getAttachments()).toEqual([]);
		const raw = Buffer.from(cleaned).toString("latin1");
		expect(raw).not.toContain("secret attachment body");
		expect(raw).not.toContain("notes.txt");
	});

	it("leaves form field names intact (widget /T is not annotation metadata)", async () => {
		const bytes = await makePdf({ form: true });
		const before = await PDFDocument.load(bytes, { updateMetadata: false });
		expect(
			before
				.getForm()
				.getFields()
				.map((field) => field.getName()),
		).toEqual(["fullName"]);

		const { bytes: cleaned } = await stripPdfMetadata(bytes);
		const after = await PDFDocument.load(cleaned, { updateMetadata: false });
		expect(
			after
				.getForm()
				.getFields()
				.map((field) => field.getName()),
		).toEqual(["fullName"]);
	});

	it("is idempotent: a second pass finds no document metadata left", async () => {
		const bytes = await makePdf({});
		const first = await stripPdfMetadata(bytes);
		const second = await stripPdfMetadata(first.bytes);
		// Only the freshly generated random file ID is replaced again.
		expect(second.removed).toEqual(["File ID"]);
		const scan = await scanPdfMetadata(second.bytes);
		expect(scan.findings).toEqual([]);
		expect(scan.present).toEqual(["File ID"]);
	});

	it("refuses password-protected PDFs with a clear error", async () => {
		const pdf = await PDFDocument.create();
		pdf.addPage([200, 200]);
		pdf.setTitle("Locked");
		pdf.encrypt({
			userPassword: "open-me",
			ownerPassword: "owner-secret",
			algorithm: "AES-256",
		});
		const bytes = await pdf.save();

		await expect(scanPdfMetadata(bytes)).rejects.toMatchObject({
			name: "MetadataError",
			code: "encrypted",
		});
		await expect(stripPdfMetadata(bytes)).rejects.toBeInstanceOf(
			MetadataError,
		);
	});

	it("cleans PDFs that only carry owner-password restrictions", async () => {
		// Default save (xref stream): pdf-lib's decrypting parser drops the Info
		// reference, so the scan can only warn and the rewrite is already clean.
		const streamPdf = await PDFDocument.create();
		streamPdf.addPage([200, 200]);
		streamPdf.setAuthor("Restricted Author");
		streamPdf.encrypt({ ownerPassword: "owner-secret", algorithm: "AES-256" });
		const streamBytes = await streamPdf.save();

		const streamScan = await scanPdfMetadata(streamBytes);
		expect(streamScan.notes?.[0]).toMatch(/owner restrictions/i);
		expect(streamScan.present).toContain("Info");
		expect(streamScan.findings).toEqual([]);

		const streamClean = await stripPdfMetadata(streamBytes);
		expect(streamClean.removed).toContain("Info");
		const streamLoaded = await PDFDocument.load(streamClean.bytes, {
			updateMetadata: false,
		});
		expect(streamLoaded.isEncrypted).toBe(false);
		expect(streamLoaded.context.trailerInfo.Info).toBeUndefined();
		const streamRaw = Buffer.from(streamClean.bytes).toString("latin1");
		expect(streamRaw).not.toContain("Restricted Author");
		expect(streamRaw).not.toContain("/Encrypt");
		expect(collectAllObjectText(streamLoaded)).not.toContain(
			"Restricted Author",
		);

		// Classic xref trailer: Info survives parsing (with undecodable strings),
		// so it must be reported as present, skipped in findings, and removed.
		const classicPdf = await PDFDocument.create();
		classicPdf.addPage([200, 200]);
		classicPdf.setAuthor("Restricted Author");
		classicPdf.setTitle("Restricted Title");
		classicPdf.encrypt({
			ownerPassword: "owner-secret",
			algorithm: "AES-256",
		});
		const classicBytes = await classicPdf.save({ useObjectStreams: false });

		const classicScan = await scanPdfMetadata(classicBytes);
		expect(classicScan.present).toContain("Info");
		expect(classicScan.findings).toEqual([]);

		const classicClean = await stripPdfMetadata(classicBytes);
		expect(classicClean.removed).toContain("Info");
		const classicLoaded = await PDFDocument.load(classicClean.bytes, {
			updateMetadata: false,
		});
		expect(classicLoaded.isEncrypted).toBe(false);
		expect(classicLoaded.context.trailerInfo.Info).toBeUndefined();
		expect(Buffer.from(classicClean.bytes).toString("latin1")).not.toContain(
			"Restricted Author",
		);
	});
});

describe("cleanFile with PDFs", () => {
	it("returns a cleaned PDF blob and name", async () => {
		const bytes = await makePdf({});
		const file = new File([bytes as unknown as BlobPart], "report.pdf", {
			type: "application/pdf",
		});
		const result = await cleanFile(file);
		expect(result.name).toBe("report-clean.pdf");
		expect(result.blob.type).toBe("application/pdf");
		expect(result.bytesAfter).toBe(result.blob.size);
		expect(result.removed).toEqual(
			expect.arrayContaining(["Info", "XMP", "Annotation info", "File ID"]),
		);

		const output = new Uint8Array(await result.blob.arrayBuffer());
		const rescan = await scanPdfMetadata(output);
		expect(rescan.findings).toEqual([]);
	});
});
