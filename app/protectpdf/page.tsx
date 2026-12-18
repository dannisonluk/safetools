import type { Metadata } from "next";
import ProtectPdfPage from "@/components/protectpdf/ProtectPdfPage";

export const metadata: Metadata = {
	title: "PDF Protector",
	description:
		"Add an open password to a PDF with AES-256 encryption. Everything happens in your browser — the file and the password never leave your device.",
	keywords:
		"password protect pdf, encrypt pdf, pdf password, lock pdf, secure pdf, aes-256 pdf, private pdf",
};

export default function Page() {
	return <ProtectPdfPage />;
}
