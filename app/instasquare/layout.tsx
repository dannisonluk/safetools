import type { Metadata } from "next";

export const metadata: Metadata = {
	title: {
		default: "InstaSquare",
		template: "%s - Safetools",
	},
	description:
		"Edit and optimize your Instagram photos with complete privacy. All processing happens locally in your browser.",
	keywords:
		"instagram, photo editor, privacy, square photos, image processing",
};

export default function InstasquareLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	return children;
}
