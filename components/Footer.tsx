import React from "react";
import Link from "next/link";
import Image from "next/image";
import { GITHUB_URL, PRIVACY_LINKS, TOOLS } from "@/config/tools";

export default function Footer() {
	return (
		<footer className="border-t border-neutral-800 bg-black">
			<div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
				<div className="grid gap-8 md:grid-cols-3">
					<div>
						<Link
							href="/"
							className="inline-flex items-center gap-2"
						>
							<Image
								src="/logo.png"
								alt=""
								width={24}
								height={24}
								className="h-6 w-6 rounded-md"
							/>
							<span className="text-sm font-semibold tracking-tight text-white">
								Safetools
							</span>
						</Link>
						<p className="mt-3 max-w-xs text-xs leading-relaxed text-neutral-400">
							Client-side utilities for PDFs and images. All
							processing stays in your browser; nothing is
							uploaded or stored.
						</p>
					</div>

					<div>
						<h2 className="text-xs font-medium uppercase tracking-wider text-neutral-500">
							Tools
						</h2>
						<ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
							{TOOLS.map((tool) => (
								<li key={tool.id}>
									<Link
										href={tool.href}
										className="text-neutral-400 transition-colors hover:text-white"
									>
										{tool.name}
									</Link>
								</li>
							))}
						</ul>
					</div>

					<div>
						<h2 className="text-xs font-medium uppercase tracking-wider text-neutral-500">
							Details
						</h2>
						<ul className="mt-3 space-y-2 text-sm">
							{PRIVACY_LINKS.map((link) => (
								<li key={link.href}>
									<Link
										href={link.href}
										className="text-neutral-400 transition-colors hover:text-white"
									>
										{link.label}
									</Link>
								</li>
							))}
							<li>
								<a
									href={GITHUB_URL}
									target="_blank"
									rel="noopener noreferrer"
									className="text-neutral-400 transition-colors hover:text-white"
								>
									Source Code (GitHub)
								</a>
							</li>
						</ul>
					</div>
				</div>

				<div className="mt-8 flex flex-col gap-2 border-t border-neutral-800/80 pt-6 font-mono text-xs text-neutral-500 sm:flex-row sm:items-center sm:justify-between">
					<span>Local-only processing · No telemetry</span>
					<span>No uploads · No cookies · No storage</span>
				</div>
			</div>
		</footer>
	);
}
