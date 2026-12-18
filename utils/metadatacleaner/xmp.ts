import { cleanText, truncateText } from "./format";
import { addFinding, type MetadataFinding } from "./types";

function decodeCodePoint(value: number): string {
	try {
		if (!Number.isFinite(value) || value < 0 || value > 0x10ffff) return "";
		return String.fromCodePoint(value);
	} catch {
		return "";
	}
}

function decodeXmlEntities(value: string): string {
	return value
		.replace(/&#x([0-9a-f]+);/gi, (_, hex: string) =>
			decodeCodePoint(Number.parseInt(hex, 16)),
		)
		.replace(/&#(\d+);/g, (_, dec: string) =>
			decodeCodePoint(Number.parseInt(dec, 10)),
		)
		.replace(/&quot;/g, '"')
		.replace(/&apos;/g, "'")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&amp;/g, "&");
}

function cleanValue(raw: string): string {
	const text = cleanText(decodeXmlEntities(raw).replace(/<[^>]*>/g, " "));
	return truncateText(text, 160);
}

function readAttributeOrElement(
	xml: string,
	name: string,
): string | null {
	const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const attr = new RegExp(`\\b${escaped}\\s*=\\s*"([^"]{1,600})"`, "i").exec(
		xml,
	);
	if (attr) return cleanValue(attr[1]) || null;
	const attrSingle = new RegExp(
		`\\b${escaped}\\s*=\\s*'([^']{1,600})'`,
		"i",
	).exec(xml);
	if (attrSingle) return cleanValue(attrSingle[1]) || null;
	const element = new RegExp(
		`<${escaped}[^>]*>([^<]{1,600})<\\/${escaped}>`,
		"i",
	).exec(xml);
	return element ? cleanValue(element[1]) || null : null;
}

function readRdfListItem(xml: string, name: string): string | null {
	const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const match = new RegExp(
		`<${escaped}[^>]*>[\\s\\S]{0,400}?<rdf:li[^>]*>([\\s\\S]{1,600}?)<\\/rdf:li>`,
		"i",
	).exec(xml);
	if (match) return cleanValue(match[1]) || null;
	return readAttributeOrElement(xml, name);
}

function formatXmpDate(value: string): string {
	const match = value.match(/^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?/);
	return match ? `${match[1]}${match[2] ? ` ${match[2]}` : ""}` : value;
}

/**
 * Pulls the handful of human-readable fields out of an XMP packet. XMP is
 * RDF/XML with many equivalent serialisations, so this is a deliberately
 * forgiving pattern match rather than a full XML parse: findings are hints
 * for the user, while the whole packet is removed regardless.
 */
export function extractXmpFindings(xml: string): MetadataFinding[] {
	const findings: MetadataFinding[] = [];
	if (!xml) return findings;

	const creator = readRdfListItem(xml, "dc:creator");
	if (creator) {
		addFinding(findings, { kind: "identity", label: "Creator", value: creator });
	}
	const title = readRdfListItem(xml, "dc:title");
	if (title) {
		addFinding(findings, { kind: "other", label: "Title", value: title });
	}
	const description = readRdfListItem(xml, "dc:description");
	if (description) {
		addFinding(findings, {
			kind: "other",
			label: "Description",
			value: description,
		});
	}
	const creatorTool = readAttributeOrElement(xml, "xmp:CreatorTool");
	if (creatorTool) {
		addFinding(findings, {
			kind: "software",
			label: "Creator tool",
			value: creatorTool,
		});
	}
	const createDate = readAttributeOrElement(xml, "xmp:CreateDate");
	if (createDate) {
		addFinding(findings, {
			kind: "date",
			label: "Created",
			value: formatXmpDate(createDate),
		});
	}
	const modifyDate = readAttributeOrElement(xml, "xmp:ModifyDate");
	if (modifyDate) {
		addFinding(findings, {
			kind: "date",
			label: "Modified",
			value: formatXmpDate(modifyDate),
		});
	}
	const credit = readAttributeOrElement(xml, "photoshop:Credit");
	if (credit) {
		addFinding(findings, { kind: "identity", label: "Credit", value: credit });
	}
	const city = readAttributeOrElement(xml, "photoshop:City");
	if (city) {
		addFinding(findings, { kind: "location", label: "City", value: city });
	}
	const sourceType = readAttributeOrElement(
		xml,
		"Iptc4xmpExt:DigitalSourceType",
	);
	if (sourceType && /algorithmic|synthetic|trained/i.test(sourceType)) {
		const tail = sourceType.split("/").filter(Boolean).pop() ?? sourceType;
		addFinding(findings, {
			kind: "ai",
			label: "AI source",
			value: truncateText(tail, 80),
		});
	}
	return findings;
}
