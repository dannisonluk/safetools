import {
	PDFDict,
	PDFDocument,
	PDFName,
	PDFNumber,
	StandardFonts,
} from "@cantoo/pdf-lib";
import * as realPdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { describe, expect, it } from "vitest";

import { InputLimitError, MAX_PDF_PAGES_PER_FILE } from "@/utils/shared/limits";
import {
	getProtectedFileName,
	inspectPdfSource,
	protectPdf,
	validateNewPassword,
} from "./protectPdf";

async function makePdf(
	options: {
		pages?: number;
		title?: string;
		password?: string;
		ownerPassword?: string;
	} = {},
): Promise<Uint8Array> {
	const pdf = await PDFDocument.create();
	const font = await pdf.embedFont(StandardFonts.Helvetica);
	const pages = options.pages ?? 1;
	for (let i = 0; i < pages; i++) {
		const page = pdf.addPage([300, 200]);
		page.drawText(`Page ${i + 1} body text`, {
			x: 20,
			y: 100,
			size: 12,
			font,
		});
	}
	if (options.title) pdf.setTitle(options.title);
	if (options.password || options.ownerPassword) {
		pdf.encrypt({
			userPassword: options.password,
			ownerPassword: options.ownerPassword,
			algorithm: "AES-256",
		});
	}
	return pdf.save();
}

function toFile(bytes: Uint8Array, name = "report.pdf"): File {
	return new File([bytes as unknown as BlobPart], name, {
		type: "application/pdf",
	});
}

async function openWithPdfJs(bytes: Uint8Array, password?: string) {
	const loadingTask = realPdfjs.getDocument({
		data: bytes.slice(),
		password,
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
			pages: doc.numPages,
			text,
			info: metadata.info as Record<string, unknown>,
		};
	} finally {
		await doc.destroy();
	}
}

async function pdfJsError(
	bytes: Uint8Array,
	password?: string,
): Promise<string> {
	try {
		const doc = await realPdfjs.getDocument({
			data: bytes.slice(),
			password,
			isEvalSupported: false,
			verbosity: 0,
		}).promise;
		await doc.destroy();
		return "opened";
	} catch (err) {
		const code = (err as { code?: number }).code ?? "";
		return `${(err as Error).name}:${code}`;
	}
}

async function readEncryptDict(bytes: Uint8Array) {
	const pdf = await PDFDocument.load(bytes, {
		ignoreEncryption: true,
		updateMetadata: false,
	});
	const enc = pdf.context.lookup(pdf.context.trailerInfo.Encrypt);
	expect(enc).toBeInstanceOf(PDFDict);
	const dict = enc as PDFDict;
	const name = (key: string) => {
		const value = dict.get(PDFName.of(key));
		return value instanceof PDFName ? value.decodeText() : null;
	};
	const num = (key: string) => {
		const value = dict.get(PDFName.of(key));
		return value instanceof PDFNumber ? value.asNumber() : null;
	};
	return {
		filter: name("Filter"),
		v: num("V"),
		r: num("R"),
		length: num("Length"),
		p: num("P"),
	};
}

describe("password and file-name helpers", () => {
	it("validates new passwords by length in bytes", () => {
		expect(validateNewPassword("")).toMatch(/Enter a password/);
		expect(validateNewPassword("   ")).toMatch(/only spaces/);
		expect(validateNewPassword("a".repeat(127))).toBeNull();
		expect(validateNewPassword("a".repeat(128))).toMatch(/too long/);
		expect(validateNewPassword("密".repeat(42))).toBeNull();
		expect(validateNewPassword("密".repeat(43))).toMatch(/too long/);
	});

	it("builds protected file names safely", () => {
		expect(getProtectedFileName("report.PDF")).toBe("report-protected.pdf");
		expect(getProtectedFileName("a.b.pdf")).toBe("a.b-protected.pdf");
		expect(getProtectedFileName("   ")).toBe("document-protected.pdf");
	});
});

describe("inspectPdfSource", () => {
	it("reports page count for a plain PDF", async () => {
		const info = await inspectPdfSource(
			toFile(await makePdf({ pages: 3 })),
		);
		expect(info).toEqual({
			pageCount: 3,
			passwordRequired: false,
			wrongPassword: false,
			wasEncrypted: false,
		});
	});

	it("detects an existing open password and verifies the current one", async () => {
		const file = toFile(await makePdf({ password: "old-pass-123" }));
		expect(await inspectPdfSource(file)).toMatchObject({
			passwordRequired: true,
			wrongPassword: false,
		});
		expect(await inspectPdfSource(file, "nope")).toMatchObject({
			passwordRequired: true,
			wrongPassword: true,
		});
		expect(await inspectPdfSource(file, "old-pass-123")).toMatchObject({
			passwordRequired: false,
			wrongPassword: false,
			wasEncrypted: true,
			pageCount: 1,
		});
	});

	it("treats owner-password-only PDFs as openable", async () => {
		const info = await inspectPdfSource(
			toFile(await makePdf({ ownerPassword: "owner-secret" })),
		);
		expect(info).toEqual({
			pageCount: 1,
			passwordRequired: false,
			wrongPassword: false,
			wasEncrypted: true,
		});
	});

	it("rejects non-PDF data and PDFs above the page limit", async () => {
		await expect(
			inspectPdfSource(toFile(new TextEncoder().encode("nope"))),
		).rejects.toMatchObject({ name: "ProtectPdfError", code: "invalid" });

		const huge = await makePdf({ pages: MAX_PDF_PAGES_PER_FILE + 1 });
		await expect(inspectPdfSource(toFile(huge))).rejects.toBeInstanceOf(
			InputLimitError,
		);
	});
});

describe("protectPdf", () => {
	it("encrypts with AES-256 (V5/R6), grants all permissions and preserves content", async () => {
		const source = await makePdf({ pages: 2, title: "Quarterly Report" });
		const result = await protectPdf(toFile(source), {
			password: "open-sesame-123",
		});

		expect(result.pageCount).toBe(2);
		expect(result.reencrypted).toBe(false);
		expect(result.blob.type).toBe("application/pdf");
		expect(result.bytesBefore).toBe(source.length);
		expect(result.bytesAfter).toBe(result.blob.size);

		const out = new Uint8Array(await result.blob.arrayBuffer());
		// The password itself is never stored in the file.
		expect(Buffer.from(out).toString("latin1")).not.toContain(
			"open-sesame-123",
		);

		expect(await readEncryptDict(out)).toEqual({
			filter: "Standard",
			v: 5,
			r: 6,
			length: 256,
			p: -4,
		});

		// pdf-lib: refuses without or with the wrong password, opens with it.
		await expect(
			PDFDocument.load(out, { updateMetadata: false }),
		).rejects.toThrow();
		await expect(
			PDFDocument.load(out, {
				updateMetadata: false,
				password: "wrong-password",
			}),
		).rejects.toThrow();
		const loaded = await PDFDocument.load(out, {
			updateMetadata: false,
			password: "open-sesame-123",
		});
		expect(loaded.getPageCount()).toBe(2);

		// pdf.js agrees and can still read the page text and title.
		expect(await pdfJsError(out)).toBe("PasswordException:1");
		expect(await pdfJsError(out, "wrong-password")).toBe(
			"PasswordException:2",
		);
		const opened = await openWithPdfJs(out, "open-sesame-123");
		expect(opened.pages).toBe(2);
		expect(opened.text).toContain("Page 1 body text");
		expect(opened.info.Title).toBe("Quarterly Report");
	});

	it("handles non-ASCII passwords (UTF-8)", async () => {
		const result = await protectPdf(toFile(await makePdf()), {
			password: "機密文件-2026",
		});
		const out = new Uint8Array(await result.blob.arrayBuffer());
		const opened = await openWithPdfJs(out, "機密文件-2026");
		expect(opened.text).toContain("Page 1 body text");
		expect(await pdfJsError(out, "機密文件-2025")).toBe(
			"PasswordException:2",
		);
	});

	it("rejects invalid passwords before touching the file", async () => {
		const bogus = toFile(new Uint8Array([1, 2, 3]));
		await expect(
			protectPdf(bogus, { password: "" }),
		).rejects.toMatchObject({ name: "ProtectPdfError", code: "password" });
		await expect(
			protectPdf(bogus, { password: "a".repeat(128) }),
		).rejects.toMatchObject({ code: "password" });
	});

	it("rejects non-PDF data and PDFs above the page limit", async () => {
		await expect(
			protectPdf(toFile(new TextEncoder().encode("not a pdf")), {
				password: "long-enough-123",
			}),
		).rejects.toMatchObject({ name: "ProtectPdfError", code: "invalid" });

		const huge = await makePdf({ pages: MAX_PDF_PAGES_PER_FILE + 1 });
		await expect(
			protectPdf(toFile(huge), { password: "long-enough-123" }),
		).rejects.toBeInstanceOf(InputLimitError);
	});

	it("re-encrypts a password-protected PDF when the current password is supplied", async () => {
		const file = toFile(await makePdf({ password: "old-pass-123" }));

		await expect(
			protectPdf(file, { password: "new-pass-456" }),
		).rejects.toMatchObject({ code: "password-required" });

		const result = await protectPdf(file, {
			password: "new-pass-456",
			currentPassword: "old-pass-123",
		});
		expect(result.reencrypted).toBe(true);

		const out = new Uint8Array(await result.blob.arrayBuffer());
		expect(await pdfJsError(out)).toBe("PasswordException:1");
		expect(await pdfJsError(out, "old-pass-123")).toBe(
			"PasswordException:2",
		);
		const opened = await openWithPdfJs(out, "new-pass-456");
		expect(opened.text).toContain("Page 1 body text");
		// The old encryption dictionary and stale xref stream are gone.
		expect(
			(Buffer.from(out).toString("latin1").match(/\/Encrypt/g) ?? [])
				.length,
		).toBe(1);
		expect(await readEncryptDict(out)).toMatchObject({ v: 5, r: 6 });
	});

	it("re-encrypts owner-password-only PDFs without prompting", async () => {
		const file = toFile(await makePdf({ ownerPassword: "owner-secret" }));
		const result = await protectPdf(file, { password: "new-pass-456" });
		expect(result.reencrypted).toBe(true);

		const out = new Uint8Array(await result.blob.arrayBuffer());
		expect(await pdfJsError(out)).toBe("PasswordException:1");
		const opened = await openWithPdfJs(out, "new-pass-456");
		expect(opened.text).toContain("Page 1 body text");
		expect(
			(Buffer.from(out).toString("latin1").match(/\/Encrypt/g) ?? [])
				.length,
		).toBe(1);
	});
});
