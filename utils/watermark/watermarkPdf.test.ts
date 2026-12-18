import {
	PDFDict,
	PDFDocument,
	PDFName,
	PDFRawStream,
	StandardFonts,
	degrees,
} from "@cantoo/pdf-lib";
import * as realPdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { describe, expect, it } from "vitest";

import { InputLimitError, MAX_PDF_PAGES_PER_FILE } from "@/utils/shared/limits";
import {
	detectImageFormat,
	getWatermarkedImageName,
	getWatermarkedPdfName,
} from "./files";
import {
	inspectPdfForWatermark,
	watermarkPdf,
	type WatermarkPdfOptions,
} from "./watermarkPdf";

/** Valid 1x1 transparent PNG so pdf-lib can embed a real image in tests. */
const TINY_PNG = new Uint8Array(
	Buffer.from(
		"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
		"base64",
	),
);

async function makePdf(
	options: {
		pages?: number;
		title?: string;
		rotateFirst?: boolean;
		password?: string;
		ownerPassword?: string;
	} = {},
): Promise<Uint8Array> {
	const pdf = await PDFDocument.create();
	const font = await pdf.embedFont(StandardFonts.Helvetica);
	const pages = options.pages ?? 1;
	for (let i = 0; i < pages; i++) {
		const page = pdf.addPage([600, 800]);
		page.drawText(`Page ${i + 1} body text`, {
			x: 40,
			y: 700,
			size: 14,
			font,
		});
		if (i === 0 && options.rotateFirst) page.setRotation(degrees(90));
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

function toFile(bytes: Uint8Array, name = "doc.pdf"): File {
	return new File([bytes as unknown as BlobPart], name, {
		type: "application/pdf",
	});
}

/**
 * pdf-lib creates one XObject resource entry per drawImage call, so counting
 * image XObjects on a reloaded page counts watermark stamps on that page.
 */
function imageDrawCount(pdfDoc: PDFDocument, pageIndex: number): number {
	const page = pdfDoc.getPage(pageIndex);
	const resources = page.node.Resources();
	const xobjects = resources?.lookupMaybe(PDFName.of("XObject"), PDFDict);
	if (!xobjects) return 0;
	let count = 0;
	for (const [, value] of xobjects.entries()) {
		const obj = pdfDoc.context.lookup(value);
		if (!(obj instanceof PDFRawStream)) continue;
		const subtype = obj.dict.get(PDFName.of("Subtype"));
		if (subtype instanceof PDFName && subtype.decodeText() === "Image") {
			count++;
		}
	}
	return count;
}

async function readWithPdfJs(bytes: Uint8Array, password?: string) {
	const doc = await realPdfjs.getDocument({
		data: bytes.slice(),
		password,
		isEvalSupported: false,
		verbosity: 0,
	}).promise;
	try {
		const page = await doc.getPage(1);
		const content = await page.getTextContent();
		const text = content.items
			.map((item) => ("str" in item ? item.str : ""))
			.join("");
		const metadata = await doc.getMetadata();
		const info = metadata.info as Record<string, unknown>;
		return {
			pages: doc.numPages,
			text,
			title: info.Title as string | undefined,
		};
	} finally {
		await doc.destroy();
	}
}

const BASE_OPTIONS: WatermarkPdfOptions = {
	elementPng: TINY_PNG,
	elementAspect: 5,
	layout: "tiled",
	rotation: -30,
	opacity: 0.3,
	pages: "all",
};

describe("watermark file helpers", () => {
	it("detects image formats and builds output names", () => {
		expect(detectImageFormat({ name: "a.jpg", type: "image/jpeg" })).toBe(
			"jpeg",
		);
		expect(detectImageFormat({ name: "a.PNG", type: "" })).toBe("png");
		expect(
			detectImageFormat({ name: "a.webp", type: "image/webp" }),
		).toBe("webp");
		expect(
			detectImageFormat({ name: "a.heic", type: "image/heic" }),
		).toBeNull();
		expect(
			detectImageFormat({ name: "a.gif", type: "image/gif" }),
		).toBeNull();

		expect(getWatermarkedPdfName("Report.PDF")).toBe(
			"Report-watermarked.pdf",
		);
		expect(getWatermarkedPdfName("   ")).toBe("document-watermarked.pdf");
		expect(getWatermarkedImageName("photo.jpeg", "jpg")).toBe(
			"photo-watermarked.jpg",
		);
		expect(getWatermarkedImageName("a.b.webp", "png")).toBe(
			"a.b-watermarked.png",
		);
	});
});

describe("inspectPdfForWatermark", () => {
	it("reports page count and encryption state", async () => {
		expect(
			await inspectPdfForWatermark(toFile(await makePdf({ pages: 3 }))),
		).toEqual({ pageCount: 3, encrypted: false });
		expect(
			await inspectPdfForWatermark(
				toFile(await makePdf({ ownerPassword: "owner-pass" })),
			),
		).toEqual({ pageCount: 1, encrypted: true });
	});

	it("rejects password-protected PDFs with a clear error", async () => {
		const locked = await makePdf({ password: "open-pass" });
		await expect(
			inspectPdfForWatermark(toFile(locked)),
		).rejects.toMatchObject({ name: "WatermarkError", code: "encrypted" });
	});

	it("rejects invalid PDFs and files above the page limit", async () => {
		await expect(
			inspectPdfForWatermark(
				toFile(new TextEncoder().encode("nope")),
			),
		).rejects.toMatchObject({ code: "invalid" });

		const huge = await makePdf({ pages: MAX_PDF_PAGES_PER_FILE + 1 });
		await expect(
			inspectPdfForWatermark(toFile(huge)),
		).rejects.toBeInstanceOf(InputLimitError);
	});
});

describe("watermarkPdf", () => {
	it("stamps every page, keeps page text and metadata", async () => {
		const source = await makePdf({ pages: 2, title: "Original Title" });
		const result = await watermarkPdf(toFile(source), BASE_OPTIONS);
		expect(result.pageCount).toBe(2);
		expect(result.pagesWatermarked).toBe(2);
		expect(result.blob.type).toBe("application/pdf");

		const out = new Uint8Array(await result.blob.arrayBuffer());
		const loaded = await PDFDocument.load(out, { updateMetadata: false });
		expect(loaded.getPageCount()).toBe(2);
		const firstPage = imageDrawCount(loaded, 0);
		expect(firstPage).toBeGreaterThan(1); // tiled: several stamps per page
		expect(imageDrawCount(loaded, 1)).toBe(firstPage);
		expect(loaded.getTitle()).toBe("Original Title");

		const read = await readWithPdfJs(out);
		expect(read.pages).toBe(2);
		expect(read.text).toContain("Page 1 body text");
	});

	it("supports single-centre and first-page-only modes", async () => {
		const source = await makePdf({ pages: 2 });

		const single = await watermarkPdf(toFile(source), {
			...BASE_OPTIONS,
			layout: "single",
			rotation: 0,
			opacity: 1,
		});
		const singleLoaded = await PDFDocument.load(
			new Uint8Array(await single.blob.arrayBuffer()),
			{ updateMetadata: false },
		);
		expect(imageDrawCount(singleLoaded, 0)).toBe(1);
		expect(imageDrawCount(singleLoaded, 1)).toBe(1);

		const firstOnly = await watermarkPdf(toFile(source), {
			...BASE_OPTIONS,
			pages: "first",
		});
		expect(firstOnly.pagesWatermarked).toBe(1);
		const firstLoaded = await PDFDocument.load(
			new Uint8Array(await firstOnly.blob.arrayBuffer()),
			{ updateMetadata: false },
		);
		expect(imageDrawCount(firstLoaded, 0)).toBeGreaterThan(1);
		expect(imageDrawCount(firstLoaded, 1)).toBe(0);
	});

	it("handles rotated pages and keeps the page rotation", async () => {
		const source = await makePdf({ pages: 1, rotateFirst: true });
		const result = await watermarkPdf(toFile(source), {
			...BASE_OPTIONS,
			layout: "single",
		});
		const out = new Uint8Array(await result.blob.arrayBuffer());
		const loaded = await PDFDocument.load(out, { updateMetadata: false });
		expect(loaded.getPage(0).getRotation().angle).toBe(90);
		expect(imageDrawCount(loaded, 0)).toBe(1);
		const read = await readWithPdfJs(out);
		expect(read.text).toContain("Page 1 body text");
	});

	it("watermarks owner-password-only PDFs and removes the old encryption", async () => {
		const source = await makePdf({ ownerPassword: "owner-pass" });
		const result = await watermarkPdf(toFile(source), BASE_OPTIONS);
		const out = new Uint8Array(await result.blob.arrayBuffer());
		const loaded = await PDFDocument.load(out, { updateMetadata: false });
		expect(loaded.isEncrypted).toBe(false);
		expect(imageDrawCount(loaded, 0)).toBeGreaterThan(1);
		expect(Buffer.from(out).toString("latin1")).not.toContain("/Encrypt");
		const read = await readWithPdfJs(out);
		expect(read.text).toContain("Page 1 body text");
	});

	it("refuses open-password PDFs", async () => {
		const source = await makePdf({ password: "open-pass" });
		await expect(
			watermarkPdf(toFile(source), BASE_OPTIONS),
		).rejects.toMatchObject({ name: "WatermarkError", code: "encrypted" });
	});

	it("validates options and inputs", async () => {
		const source = await makePdf({});
		await expect(
			watermarkPdf(toFile(source), { ...BASE_OPTIONS, opacity: 0 }),
		).rejects.toMatchObject({ code: "invalid" });
		await expect(
			watermarkPdf(toFile(source), { ...BASE_OPTIONS, opacity: 1.5 }),
		).rejects.toMatchObject({ code: "invalid" });
		await expect(
			watermarkPdf(toFile(source), { ...BASE_OPTIONS, elementAspect: 0 }),
		).rejects.toMatchObject({ code: "invalid" });
		await expect(
			watermarkPdf(
				toFile(new TextEncoder().encode("nope")),
				BASE_OPTIONS,
			),
		).rejects.toMatchObject({ code: "invalid" });
		await expect(
			watermarkPdf(toFile(source), {
				...BASE_OPTIONS,
				elementPng: new Uint8Array([1, 2, 3]),
			}),
		).rejects.toMatchObject({ code: "invalid" });
	});
});
