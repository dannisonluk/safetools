import { describe, expect, it } from "vitest";

import { parsePageRanges } from "./pdfSlicer";

describe("parsePageRanges", () => {
	it("parses single pages, ranges, open-ended ranges, and sorts/dedupes", () => {
		const result = parsePageRanges("3, 1-2, 2, 5-", 6);
		expect(result.error).toBeNull();
		expect(result.indices).toEqual([0, 1, 2, 4, 5]);
	});

	it("accepts full-width and mixed separators", () => {
		const result = parsePageRanges("1，3、5；6", 6);
		expect(result.error).toBeNull();
		expect(result.indices).toEqual([0, 2, 4, 5]);
	});

	it("accepts en dash and tilde range separators", () => {
		const result = parsePageRanges("2–4, 6~7", 7);
		expect(result.error).toBeNull();
		expect(result.indices).toEqual([1, 2, 3, 5, 6]);
	});

	it("normalises reversed ranges", () => {
		const result = parsePageRanges("4-2", 6);
		expect(result.error).toBeNull();
		expect(result.indices).toEqual([1, 2, 3]);
	});

	it("rejects empty input", () => {
		const result = parsePageRanges("   ", 5);
		expect(result.indices).toEqual([]);
		expect(result.error).toMatch(/at least one page/i);
	});

	it("rejects malformed tokens and echoes them in the error", () => {
		const result = parsePageRanges("1-3, abc", 5);
		expect(result.indices).toEqual([]);
		expect(result.error).toContain("abc");
	});

	it("rejects page zero", () => {
		const result = parsePageRanges("0-2", 5);
		expect(result.indices).toEqual([]);
		expect(result.error).toMatch(/start at 1/i);
	});

	it("rejects single pages outside the document", () => {
		const result = parsePageRanges("7", 6);
		expect(result.indices).toEqual([]);
		expect(result.error).toMatch(/out of range/i);
	});

	it("rejects ranges that end outside the document", () => {
		const result = parsePageRanges("1-7", 6);
		expect(result.indices).toEqual([]);
		expect(result.error).toMatch(/out of range/i);
	});

	it("treats a trailing dash as the last page", () => {
		const result = parsePageRanges("4-", 6);
		expect(result.error).toBeNull();
		expect(result.indices).toEqual([3, 4, 5]);
	});

	it("handles a single-page document", () => {
		expect(parsePageRanges("1", 1)).toEqual({ indices: [0], error: null });
		expect(parsePageRanges("2", 1).error).toMatch(/out of range/i);
	});
});
