import type { Metadata } from "next";
import CombinePage from "@/components/combinepdf/CombinePage";

export const metadata: Metadata = {
	title: "CombinePDF",
};

export default function Page() {
	return <CombinePage />;
}
