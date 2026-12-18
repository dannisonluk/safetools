import type { Metadata } from "next";
import MetadataCleanerPage from "@/components/metadatacleaner/MetadataCleanerPage";

export const metadata: Metadata = {
	title: "Metadata Cleaner",
	description:
		"See and remove hidden metadata — EXIF, GPS, XMP, document info and more — from JPEG, PNG, WebP and PDF files. Everything runs in your browser; nothing is uploaded.",
	keywords:
		"metadata remover, remove exif, remove gps from photo, strip metadata, clean pdf metadata, xmp remover, photo privacy",
};

export default function Page() {
	return <MetadataCleanerPage />;
}
