import React from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import ToolHeader from "@/components/shared/ToolHeader";
import { GITHUB_URL, TOOLS } from "@/config/tools";

const TOOL_NOTES: Record<string, string> = {
	combinepdf:
		"Parses and merges PDFs in memory with @cantoo/pdf-lib. No temporary server files.",
	pdfslicer:
		"Extracts full vector/text pages without re-encoding. Owner-only encrypted PDFs are decrypted locally.",
	everything2pdf:
		"Renders images through an offscreen canvas and embeds them alongside PDFs in memory.",
	protectpdf:
		"Encrypts with AES-256 (V5/R6). Passwords are checked against the 127-byte UTF-8 limit and never stored.",
	pdfredactor:
		"Rebuilds every page as flattened pixels with black boxes painted on canvas; source text and metadata are discarded. pdf.js runs with isEvalSupported: false.",
	metadatacleaner:
		"Strips JPEG segments, PNG chunks, and WebP RIFF chunks at the byte level without re-encoding. Rewrites PDFs to remove Info, XMP, and orphaned metadata objects.",
	instasquare:
		"Processes images on an in-browser canvas and exports PNG directly as a local download.",
	watermark:
		"Rasterises watermark text using local system fonts onto a transparent canvas. No external fonts are fetched.",
};

const GUARANTEES = [
	{
		label: "Network",
		detail: "No outbound HTTP requests, sockets, event streams, or background beacons are used in app code.",
	},
	{
		label: "Storage",
		detail: "No browser cookies, web storage, or client-side databases are used to persist your files or settings.",
	},
	{
		label: "CSP",
		detail: "Per-request nonce script-src with 'strict-dynamic', object-src 'none', frame-ancestors 'none', and connect-src 'self'.",
	},
	{
		label: "Input limits",
		detail: "100 MB per file, 50 files per batch, 500 pages per PDF, 1,000 total output pages, and 50 MP / 16,384 px image caps.",
	},
];

export default function PrivacyOverviewPage() {
	return (
		<div className="min-h-[calc(100vh-4rem)] bg-black">
			<div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
				<ToolHeader
					title="Privacy & Security"
					description="Every Safetools utility runs completely inside your browser. There is no backend, no upload endpoint, no analytics, and no database."
					privacyMessage="Verified by automated regression tests against network and storage APIs."
				/>

				<section aria-labelledby="guarantees-heading">
					<h2
						id="guarantees-heading"
						className="text-sm font-semibold text-white"
					>
						Core guarantees
					</h2>
					<dl className="mt-4 divide-y divide-neutral-800 rounded-lg border border-neutral-800 bg-[#0a0a0c]">
						{GUARANTEES.map((item) => (
							<div
								key={item.label}
								className="grid grid-cols-1 gap-1 px-4 py-3 sm:grid-cols-[9rem_1fr] sm:gap-4"
							>
								<dt className="font-mono text-xs text-neutral-400">
									{item.label}
								</dt>
								<dd className="text-sm text-neutral-200">
									{item.detail}
								</dd>
							</div>
						))}
					</dl>
				</section>

				<section
					aria-labelledby="tool-details-heading"
					className="mt-10"
				>
					<h2
						id="tool-details-heading"
						className="text-sm font-semibold text-white"
					>
						How each tool handles files
					</h2>
					<div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
						{TOOLS.map((tool) => (
							<div
								key={tool.id}
								className="rounded-lg border border-neutral-800 bg-[#0a0a0c] p-4"
							>
								<div className="flex items-center justify-between gap-2">
									<Link
										href={tool.href}
										className="text-sm font-medium text-white transition-colors hover:text-brand"
									>
										{tool.name}
									</Link>
									<span className="font-mono text-[11px] text-neutral-500">
										{tool.href}
									</span>
								</div>
								<p className="mt-2 text-xs leading-relaxed text-neutral-400">
									{TOOL_NOTES[tool.id]}
								</p>
							</div>
						))}
					</div>
				</section>

				<section
					aria-labelledby="verify-heading"
					className="mt-10 rounded-lg border border-neutral-800 bg-[#0a0a0c] p-4"
				>
					<h2
						id="verify-heading"
						className="text-sm font-semibold text-white"
					>
						Verify it yourself
					</h2>
					<p className="mt-1.5 text-xs leading-relaxed text-neutral-400">
						Open your browser DevTools Network tab while processing
						a file — you should see zero file uploads. The full
						source code and regression tests are public on GitHub.
					</p>
					<a
						href={GITHUB_URL}
						target="_blank"
						rel="noopener noreferrer"
						className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline"
					>
						<span>Inspect source code</span>
						<ArrowUpRight className="h-3.5 w-3.5" />
					</a>
				</section>
			</div>
		</div>
	);
}
