import type { Metadata } from "next";
import HowToUsePage from "@/components/instasquare/HowToUse";

export const metadata: Metadata = {
	title: "How to Use InstaSquare",
};

export default function Page() {
	return <HowToUsePage />;
}
