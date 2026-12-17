import type { Metadata } from "next";
import PdfSlicerPage from "@/components/pdfslicer/PdfSlicerPage";

export const metadata: Metadata = {
	title: "PDF Slicer",
	description:
		"Split a PDF and keep only the complete pages you choose. Pages are extracted at their original size and quality, entirely in your browser.",
	keywords:
		"pdf slicer, split pdf, extract pdf pages, delete pdf pages, privacy",
};

export default function Page() {
	return <PdfSlicerPage />;
}
