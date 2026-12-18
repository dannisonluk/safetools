import type { Metadata } from "next";
import EditorPage from "@/components/instasquare/EditorPage";

export const metadata: Metadata = {
	title: "InstaSquare Editor",
};

export default function Page() {
	return <EditorPage />;
}
