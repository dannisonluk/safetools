import type { Metadata } from "next";
import PrivacyOverviewPage from "@/components/PrivacyOverviewPage";

export const metadata: Metadata = {
	title: "Privacy & Security",
	description:
		"How Safetools processes PDFs and images locally in your browser with zero uploads, storage, or tracking.",
};

export default function Page() {
	return <PrivacyOverviewPage />;
}
