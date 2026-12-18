import React from "react";
import Link from "next/link";
import Image from "next/image";

const toolLinks = [
	{ href: "/instasquare", label: "InstaSquare" },
	{ href: "/combinepdf", label: "CombinePDF" },
	{ href: "/everything2pdf", label: "Everything2PDF" },
	{ href: "/pdfslicer", label: "PDF Slicer" },
	{ href: "/pdfredactor", label: "PDF Redactor" },
	{ href: "/metadatacleaner", label: "Metadata Cleaner" },
	{ href: "/protectpdf", label: "PDF Protector" },
	{ href: "/watermark", label: "Watermark" },
];

const privacyLinks = [
	{ href: "/instasquare/privacy", label: "InstaSquare Privacy" },
	{ href: "/combinepdf/privacy", label: "CombinePDF Privacy" },
];

export default function Footer() {
	return (
		<footer className="border-t border-white/10 bg-black">
			<div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
				<div className="grid gap-8 md:grid-cols-3">
					<div>
						<Link
							href="/"
							className="inline-flex items-center gap-2"
						>
							<Image
								src="/logo.png"
								alt=""
								width={32}
								height={32}
								className="h-8 w-8 rounded-lg"
							/>
							<span className="text-lg font-bold text-white">
								Safetools
							</span>
						</Link>
						<p className="mt-3 max-w-xs text-sm text-gray-400">
							Privacy-first tools that run entirely in your
							browser. Your files never leave your device.
						</p>
					</div>

					<div>
						<h2 className="text-sm font-semibold text-white">
							Tools
						</h2>
						<ul className="mt-3 space-y-2 text-sm">
							{toolLinks.map((link) => (
								<li key={link.href}>
									<Link
										href={link.href}
										className="text-gray-400 hover:text-white transition-colors"
									>
										{link.label}
									</Link>
								</li>
							))}
						</ul>
					</div>

					<div>
						<h2 className="text-sm font-semibold text-white">
							Privacy
						</h2>
						<ul className="mt-3 space-y-2 text-sm">
							{privacyLinks.map((link) => (
								<li key={link.href}>
									<Link
										href={link.href}
										className="text-gray-400 hover:text-white transition-colors"
									>
										{link.label}
									</Link>
								</li>
							))}
							<li>
								<a
									href="https://github.com/dannisonluk/safetools"
									target="_blank"
									rel="noopener noreferrer"
									className="text-gray-400 hover:text-white transition-colors"
								>
									Source Code (GitHub)
								</a>
							</li>
						</ul>
					</div>
				</div>

				<p className="mt-8 border-t border-white/10 pt-6 text-xs text-gray-400">
					All processing happens locally in your browser • No uploads
					• No tracking
				</p>
			</div>
		</footer>
	);
}
