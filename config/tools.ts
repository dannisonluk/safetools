export type ToolCategory = "pdf" | "privacy" | "ownership" | "image";

export interface ToolDefinition {
	id: string;
	name: string;
	navLabel: string;
	href: string;
	description: string;
	category: ToolCategory;
}

export const GITHUB_URL = "https://github.com/dannisonluk/safetools";

export const TOOL_CATEGORIES: ReadonlyArray<{
	id: ToolCategory;
	label: string;
	description: string;
}> = [
	{
		id: "pdf",
		label: "PDF",
		description: "Merge, split, convert, and lock documents locally.",
	},
	{
		id: "privacy",
		label: "Privacy",
		description: "Remove sensitive content and hidden metadata before sharing.",
	},
	{
		id: "ownership",
		label: "Ownership",
		description: "Mark authorship and attribution before sharing files.",
	},
	{
		id: "image",
		label: "Image",
		description: "Crop and stitch photos in your browser.",
	},
];

export const TOOLS: ReadonlyArray<ToolDefinition> = [
	{
		id: "combinepdf",
		name: "CombinePDF",
		navLabel: "CombinePDF",
		href: "/combinepdf",
		description: "Merge multiple PDFs into one document and reorder pages before export.",
		category: "pdf",
	},
	{
		id: "pdfslicer",
		name: "PDF Slicer",
		navLabel: "PDF Slicer",
		href: "/pdfslicer",
		description: "Extract selected pages or ranges into a new PDF at original quality.",
		category: "pdf",
	},
	{
		id: "everything2pdf",
		name: "Everything2PDF",
		navLabel: "Everything2PDF",
		href: "/everything2pdf",
		description: "Combine images and PDFs into a single document with page-size options.",
		category: "pdf",
	},
	{
		id: "protectpdf",
		name: "PDF Protector",
		navLabel: "PDF Protector",
		href: "/protectpdf",
		description: "Add or replace an AES-256 open password without restricting print or copy.",
		category: "pdf",
	},
	{
		id: "pdfredactor",
		name: "PDF Redactor",
		navLabel: "PDF Redactor",
		href: "/pdfredactor",
		description: "Black out confidential regions and export a flattened, text-free PDF.",
		category: "privacy",
	},
	{
		id: "metadatacleaner",
		name: "Metadata Cleaner",
		navLabel: "Metadata Cleaner",
		href: "/metadatacleaner",
		description: "Inspect and strip EXIF, GPS, XMP, and PDF document metadata locally.",
		category: "privacy",
	},
	{
		id: "instasquare",
		name: "InstaSquare",
		navLabel: "InstaSquare",
		href: "/instasquare",
		description: "Crop, fill, or stitch photos into square frames with PNG export.",
		category: "image",
	},
	{
		id: "watermark",
		name: "Watermark",
		navLabel: "Watermark",
		href: "/watermark",
		description: "Stamp text or a logo across PDFs and images — tiled or centred.",
		category: "ownership",
	},
];

export const PRIVACY_LINKS: ReadonlyArray<{ href: string; label: string }> = [
	{ href: "/privacy", label: "Privacy Overview" },
];

export function getToolsByCategory(category: ToolCategory): ToolDefinition[] {
	return TOOLS.filter((tool) => tool.category === category);
}
