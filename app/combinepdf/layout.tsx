import type { Metadata } from "next";

export const metadata: Metadata = {
	title: {
		default: "CombinePDF",
		template: "%s - Safetools",
	},
	description:
		"Combine your PDFs with complete privacy. All processing happens locally in your browser.",
	keywords: "pdf, combine, privacy",
};

export default function CombinepdfLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	return children;
}
