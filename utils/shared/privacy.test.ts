import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Regression tripwires for the "files never leave your device" promise.
 *
 * The whole product is client-side processing, so app code must never gain a
 * network call, persistent storage, or an HTML/script injection sink. If a
 * future change introduces one of these APIs, this test fails loudly.
 */
const ROOT = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"../.."
);

const FORBIDDEN: Array<{ name: string; pattern: RegExp }> = [
	{ name: "fetch()", pattern: /\bfetch\s*\(\s*[^)\s]/ },
	{ name: "XMLHttpRequest", pattern: /\bXMLHttpRequest\b/ },
	{ name: "new WebSocket", pattern: /\bnew\s+WebSocket\b/ },
	{ name: "EventSource", pattern: /\bEventSource\b/ },
	{ name: "sendBeacon", pattern: /\bsendBeacon\b/ },
	{ name: "localStorage", pattern: /\blocalStorage\b/ },
	{ name: "sessionStorage", pattern: /\bsessionStorage\b/ },
	{ name: "indexedDB", pattern: /\bindexedDB\b/ },
	{ name: "document.cookie", pattern: /\bdocument\.cookie\b/ },
	{
		name: "dangerouslySetInnerHTML",
		pattern: /\bdangerouslySetInnerHTML\b/,
	},
	{ name: ".innerHTML", pattern: /\.innerHTML\b/ },
	{ name: "document.write", pattern: /\bdocument\.write\b/ },
	{ name: "eval()", pattern: /\beval\s*\(/ },
	{ name: "new Function", pattern: /\bnew\s+Function\b/ },
];

function collectSourceFiles(entry: string): string[] {
	const abs = path.join(ROOT, entry);
	if (!fs.existsSync(abs)) return [];
	const stat = fs.statSync(abs);
	if (stat.isFile()) {
		return /\.(ts|tsx)$/.test(entry) && !/\.test\.ts$/.test(entry)
			? [abs]
			: [];
	}
	const out: string[] = [];
	for (const dirent of fs.readdirSync(abs, { withFileTypes: true })) {
		out.push(...collectSourceFiles(path.join(entry, dirent.name)));
	}
	return out;
}

const sourceFiles = ["app", "components", "config", "utils", "proxy.ts"].flatMap(
	collectSourceFiles
);

describe("privacy guarantees", () => {
	it("scans a non-trivial number of source files", () => {
		expect(sourceFiles.length).toBeGreaterThan(20);
	});

	for (const { name, pattern } of FORBIDDEN) {
		it(`does not use ${name} anywhere in app code`, () => {
			const hits: string[] = [];
			for (const file of sourceFiles) {
				const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
				lines.forEach((line, index) => {
					if (pattern.test(line)) {
						hits.push(
							`${path.relative(ROOT, file)}:${index + 1}: ${line.trim()}`
						);
					}
				});
			}
			expect(hits).toEqual([]);
		});
	}
});

describe("CSP configuration", () => {
	const proxySource = fs.readFileSync(path.join(ROOT, "proxy.ts"), "utf8");

	it("uses per-request nonces with strict-dynamic for scripts", () => {
		expect(proxySource).toMatch(
			/script-src 'self' 'nonce-\$\{nonce\}' 'strict-dynamic'/
		);
		expect(proxySource).not.toMatch(/script-src[^`\n]*'unsafe-inline'/);
	});

	it("blocks plugins, framing and cross-origin connections", () => {
		expect(proxySource).toContain("object-src 'none'");
		expect(proxySource).toContain("frame-ancestors 'none'");
		expect(proxySource).toMatch(/connect-src 'self'/);
	});
});
