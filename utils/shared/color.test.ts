import { describe, expect, it } from "vitest";

import { isHexColor, safeHexColor } from "./color";

describe("isHexColor", () => {
	it("accepts 3-digit and 6-digit hex colours", () => {
		expect(isHexColor("#fff")).toBe(true);
		expect(isHexColor("#1a1a1a")).toBe(true);
		expect(isHexColor("  #AABBCC  ")).toBe(true);
	});

	it("rejects named colours, CSS functions and script URLs", () => {
		for (const value of [
			"red",
			"rgb(0,0,0)",
			"#12",
			"#gggggg",
			"javascript:alert(1)",
			"url(https://example.com/x.png)",
		]) {
			expect(isHexColor(value)).toBe(false);
		}
	});
});

describe("safeHexColor", () => {
	it("returns the trimmed colour when valid", () => {
		expect(safeHexColor("  #0a0a0a ", "#000000")).toBe("#0a0a0a");
	});

	it("falls back for anything that is not a hex colour", () => {
		expect(safeHexColor("javascript:alert(1)", "#000000")).toBe("#000000");
		expect(safeHexColor("", "#0a0a0a")).toBe("#0a0a0a");
	});
});
