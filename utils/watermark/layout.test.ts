import { describe, expect, it } from "vitest";

import {
	computeWatermarkLayout,
	displayedPageSize,
	mapPlacementToPdf,
	normalizePageRotation,
} from "./layout";

describe("computeWatermarkLayout", () => {
	it("centres a single watermark and caps its size to the page", () => {
		const wide = computeWatermarkLayout({
			layout: "single",
			rotation: -15,
			elementAspect: 5,
			pageAspect: 1.414,
		});
		expect(wide.placements).toEqual([{ x: 0.5, y: 0.5 }]);
		expect(wide.rotation).toBe(-15);
		expect(wide.elementWidth).toBeCloseTo(0.6);
		expect(wide.elementHeight).toBeCloseTo(0.12);

		const tall = computeWatermarkLayout({
			layout: "single",
			rotation: 0,
			elementAspect: 0.25,
			pageAspect: 1.414,
		});
		expect(tall.elementHeight).toBeCloseTo(0.35);
		expect(tall.elementWidth).toBeCloseTo(0.0875);
	});

	it("builds a symmetric, gap-respecting tile grid", () => {
		const result = computeWatermarkLayout({
			layout: "tiled",
			rotation: 0,
			elementAspect: 1,
			pageAspect: 1,
		});
		// Element capped to 0.16 x 0.16; step 0.2 -> 6 x 6 tiles from 0 to 1.
		expect(result.elementWidth).toBeCloseTo(0.16);
		expect(result.elementHeight).toBeCloseTo(0.16);
		expect(result.placements).toHaveLength(36);
		expect(result.placements[0].x).toBeCloseTo(0);
		expect(result.placements[0].y).toBeCloseTo(0);
		expect(result.placements[1].x).toBeCloseTo(0.2);
		expect(result.placements[35].x).toBeCloseTo(1);
		expect(result.placements[35].y).toBeCloseTo(1);
	});

	it("covers the whole page with rotated tiles and stays centred", () => {
		const pageAspect = 1.414;
		const rotation = -30;
		const result = computeWatermarkLayout({
			layout: "tiled",
			rotation,
			elementAspect: 5,
			pageAspect,
		});
		expect(result.placements.length).toBeGreaterThan(10);

		const radians = (rotation * Math.PI) / 180;
		const boxWidth =
			result.elementWidth * Math.abs(Math.cos(radians)) +
			result.elementHeight * Math.abs(Math.sin(radians));
		const boxHeight =
			result.elementWidth * Math.abs(Math.sin(radians)) +
			result.elementHeight * Math.abs(Math.cos(radians));

		const xs = result.placements.map((placement) => placement.x);
		// Back to page-width units for the vertical axis.
		const ys = result.placements.map(
			(placement) => placement.y * pageAspect,
		);
		expect(Math.min(...xs) - boxWidth / 2).toBeLessThanOrEqual(1e-6);
		expect(Math.max(...xs) + boxWidth / 2).toBeGreaterThanOrEqual(
			1 - 1e-6,
		);
		expect(Math.min(...ys) - boxHeight / 2).toBeLessThanOrEqual(1e-6);
		expect(Math.max(...ys) + boxHeight / 2).toBeGreaterThanOrEqual(
			pageAspect - 1e-6,
		);

		const mean = (values: number[]) =>
			values.reduce((sum, value) => sum + value, 0) / values.length;
		expect(mean(xs)).toBeCloseTo(0.5, 6);
		expect(mean(ys)).toBeCloseTo(pageAspect / 2, 6);

		// Adjacent tiles in a row keep at least the rotated bbox * 1.25 gap.
		const columns = [...new Set(xs.map((x) => Math.round(x * 1e6)))]
			.sort((a, b) => a - b)
			.map((value) => value / 1e6);
		for (let i = 1; i < columns.length; i++) {
			expect(columns[i] - columns[i - 1]).toBeGreaterThanOrEqual(
				boxWidth * 1.25 - 1e-5,
			);
		}
	});

	it("falls back safely for degenerate inputs", () => {
		const result = computeWatermarkLayout({
			layout: "tiled",
			rotation: 0,
			elementAspect: 0,
			pageAspect: 0,
		});
		expect(result.placements.length).toBeGreaterThan(0);
		expect(Number.isFinite(result.elementWidth)).toBe(true);
		expect(Number.isFinite(result.elementHeight)).toBe(true);
	});
});

describe("PDF page rotation mapping", () => {
	it("normalises rotations", () => {
		expect(normalizePageRotation(0)).toBe(0);
		expect(normalizePageRotation(90)).toBe(90);
		expect(normalizePageRotation(180)).toBe(180);
		expect(normalizePageRotation(270)).toBe(270);
		expect(normalizePageRotation(-90)).toBe(270);
		expect(normalizePageRotation(450)).toBe(90);
		expect(normalizePageRotation(Number.NaN)).toBe(0);
	});

	it("swaps width and height for 90/270 degree pages", () => {
		expect(displayedPageSize(600, 800, 0)).toEqual({
			width: 600,
			height: 800,
		});
		expect(displayedPageSize(600, 800, 90)).toEqual({
			width: 800,
			height: 600,
		});
		expect(displayedPageSize(600, 800, 180)).toEqual({
			width: 600,
			height: 800,
		});
		expect(displayedPageSize(600, 800, 270)).toEqual({
			width: 800,
			height: 600,
		});
	});

	it("maps the page centre to the user-space centre for every rotation", () => {
		for (const rotation of [0, 90, 180, 270]) {
			const mapped = mapPlacementToPdf(
				{ x: 0.5, y: 0.5 },
				600,
				800,
				rotation,
				0,
			);
			expect(mapped.x).toBeCloseTo(300);
			expect(mapped.y).toBeCloseTo(400);
		}
	});

	it("maps the display top-left corner into the right user-space corner", () => {
		expect(mapPlacementToPdf({ x: 0, y: 0 }, 600, 800, 0, 0)).toEqual({
			x: 0,
			y: 800,
			rotate: 0,
		});
		expect(mapPlacementToPdf({ x: 0, y: 0 }, 600, 800, 90, 0)).toEqual({
			x: 0,
			y: 0,
			rotate: 90,
		});
		expect(mapPlacementToPdf({ x: 0, y: 0 }, 600, 800, 180, 0)).toEqual({
			x: 600,
			y: 0,
			rotate: 180,
		});
		expect(mapPlacementToPdf({ x: 0, y: 0 }, 600, 800, 270, 0)).toEqual({
			x: 600,
			y: 800,
			rotate: 270,
		});
	});

	it("converts canvas-clockwise rotation into PDF rotation adjusted for /Rotate", () => {
		expect(
			mapPlacementToPdf({ x: 0.5, y: 0.5 }, 600, 800, 0, 30).rotate,
		).toBe(-30);
		expect(
			mapPlacementToPdf({ x: 0.5, y: 0.5 }, 600, 800, 90, 30).rotate,
		).toBe(60);
		expect(
			mapPlacementToPdf({ x: 0.5, y: 0.5 }, 600, 800, 180, -30).rotate,
		).toBe(210);
		expect(
			mapPlacementToPdf({ x: 0.5, y: 0.5 }, 600, 800, 270, 30).rotate,
		).toBe(240);
	});
});
