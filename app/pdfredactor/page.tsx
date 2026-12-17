import type { Metadata } from "next";
import PdfRedactorPage from "@/components/pdfredactor/PdfRedactorPage";

export const metadata: Metadata = {
	title: "PDF Redactor",
	description:
		"Permanently black out confidential information in a PDF. Draw black boxes and download a clean, flattened PDF — entirely in your browser.",
	keywords:
		"pdf redactor, redact pdf, black out pdf, censor pdf, hide pdf text, privacy",
};

export default function Page() {
	return <PdfRedactorPage />;
}
