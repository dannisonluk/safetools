import { describe, expect, it } from "vitest";

import {
	assertFileCount,
	assertFileSize,
	assertImageDimensions,
	assertPdfPageCount,
	assertTotalPageCount,
	InputLimitError,
	MAX_FILE_SIZE_BYTES,
	MAX_FILES_PER_TOOL,
	MAX_IMAGE_DIMENSION,
	MAX_IMAGE_PIXELS,
	MAX_PDF_PAGES_PER_FILE,
	MAX_TOTAL_PDF_PAGES,
} from "./limits";

describe("assertFileSize", () => {
	it("accepts a file exactly at the limit", () => {
		expect(() =>
			assertFileSize({ name: "ok.pdf", size: MAX_FILE_SIZE_BYTES })
		).not.toThrow();
	});

	it("rejects a file above the limit and names it", () => {
		expect(() =>
			assertFileSize({
				name: "huge.pdf",
				size: MAX_FILE_SIZE_BYTES + 1,
			})
		).toThrow(InputLimitError);
		expect(() =>
			assertFileSize({
				name: "huge.pdf",
				size: MAX_FILE_SIZE_BYTES + 1,
			})
		).toThrow(/huge\.pdf/);
	});
});

describe("assertFileCount", () => {
	it("accepts up to the limit and rejects one more", () => {
		expect(() => assertFileCount(MAX_FILES_PER_TOOL)).not.toThrow();
		expect(() => assertFileCount(MAX_FILES_PER_TOOL + 1)).toThrow(
			InputLimitError
		);
	});
});

describe("assertPdfPageCount", () => {
	it("accepts up to the limit", () => {
		expect(() =>
			assertPdfPageCount(MAX_PDF_PAGES_PER_FILE, "doc.pdf")
		).not.toThrow();
	});

	it("rejects a PDF over the page limit", () => {
		expect(() =>
			assertPdfPageCount(MAX_PDF_PAGES_PER_FILE + 1, "big.pdf")
		).toThrow(InputLimitError);
		expect(() =>
			assertPdfPageCount(MAX_PDF_PAGES_PER_FILE + 1, "big.pdf")
		).toThrow(/big\.pdf/);
	});
});

describe("assertTotalPageCount", () => {
	it("accepts up to the total limit and rejects above it", () => {
		expect(() =>
			assertTotalPageCount(MAX_TOTAL_PDF_PAGES)
		).not.toThrow();
		expect(() =>
			assertTotalPageCount(MAX_TOTAL_PDF_PAGES + 1)
		).toThrow(InputLimitError);
	});
});

describe("assertImageDimensions", () => {
	it("accepts an image within both limits", () => {
		expect(() => assertImageDimensions(4000, 3000, "photo.jpg")).not.toThrow();
	});

	it("rejects zero or negative dimensions", () => {
		expect(() => assertImageDimensions(0, 100)).toThrow(InputLimitError);
		expect(() => assertImageDimensions(100, -1)).toThrow(InputLimitError);
	});

	it("rejects a single side above the dimension limit", () => {
		expect(() =>
			assertImageDimensions(MAX_IMAGE_DIMENSION + 1, 10, "wide.png")
		).toThrow(InputLimitError);
	});

	it("rejects total pixels above the limit", () => {
		const side = Math.floor(Math.sqrt(MAX_IMAGE_PIXELS)) + 1;
		expect(() => assertImageDimensions(side, side, "dense.png")).toThrow(
			InputLimitError
		);
		expect(() => assertImageDimensions(side, side, "dense.png")).toThrow(
			/dense\.png/
		);
	});
});
