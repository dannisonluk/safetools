import type { Metadata } from "next";
import { connection } from "next/server";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import Navigation from "@/components/Navigation";
import Footer from "@/components/Footer";
import MotionProvider from "@/components/MotionProvider";
import { FileHandoffProvider } from "@/components/shared/FileHandoffProvider";
import "./globals.css";

export const metadata: Metadata = {
	title: {
		default: "Safetools",
		template: "%s - Safetools",
	},
	description:
		"Privacy-first online tools for image editing, PDF processing, and more. All processing happens locally in your browser - no uploads, no tracking, no AI training on your data.",
	keywords:
		"safe tools, instagram square, pdf combiner, image compress, qr code generator, color palette, json formatter, browser-based, offline tools, secure file processing",
};

export default async function RootLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	// proxy.ts generates a fresh CSP nonce per request; rendering must wait
	// for the request so Next.js can stamp that nonce onto its scripts.
	await connection();

	return (
		<html
			lang="en"
			className={`${GeistSans.variable} ${GeistMono.variable}`}
		>
			<body className="flex min-h-screen flex-col">
				<MotionProvider>
					<FileHandoffProvider>
						<Navigation />
						<main className="flex-1 pt-16">{children}</main>
						<Footer />
					</FileHandoffProvider>
				</MotionProvider>
			</body>
		</html>
	);
}
