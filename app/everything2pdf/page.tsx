import type { Metadata } from "next";
import Everything2PdfPage from "@/components/everything2pdf/Everything2PdfPage";

export const metadata: Metadata = {
	title: "Everything2PDF",
	description:
		"Merge images and PDFs into a single PDF document with complete privacy. All processing happens locally in your browser.",
	keywords: "everything2pdf, image to pdf, pdf combiner, privacy",
};

export default function Page() {
	return <Everything2PdfPage />;
}
