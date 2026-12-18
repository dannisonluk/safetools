import type { Metadata } from "next";
import WatermarkPage from "@/components/watermark/WatermarkPage";

export const metadata: Metadata = {
	title: "Watermark",
	description:
		"Add a text or logo watermark to PDFs and images — tiled or centred, with adjustable opacity and rotation. Everything runs in your browser; nothing is uploaded.",
	keywords:
		"watermark pdf, add watermark to photo, watermark generator, text watermark, logo watermark, tiled watermark, private watermark tool",
};

export default function Page() {
	return <WatermarkPage />;
}
