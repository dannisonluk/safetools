"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, Lock, Shield, Layers, Zap } from "lucide-react";

const specs = [
	{
		title: "Local processing",
		description:
			"PDFs are parsed and merged directly in browser memory. Nothing is uploaded.",
		icon: Lock,
	},
	{
		title: "No server wait",
		description:
			"Files merge at local CPU speed without upload or queue delays.",
		icon: Zap,
	},
	{
		title: "Order control",
		description:
			"Drag or use arrow controls to reorder documents before exporting a single PDF.",
		icon: Layers,
	},
];

export default function HomePage() {
	return (
		<div className="min-h-[calc(100vh-4rem)] bg-black">
			<div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
				<header className="border-b border-neutral-800 pb-10">
					<p className="font-mono text-xs text-neutral-500">
						/combinepdf
					</p>
					<h1 className="mt-2 text-3xl font-semibold tracking-tight text-white sm:text-5xl">
						CombinePDF
					</h1>
					<p className="mt-3 max-w-xl text-sm leading-relaxed text-neutral-400 sm:text-base">
						Merge multiple PDF documents into one file directly in
						your browser. Original page order, dimensions, and
						content are preserved without leaving your device.
					</p>

					<div className="mt-7 flex flex-wrap items-center gap-3">
						<Link
							href="/combinepdf/combine"
							className="inline-flex items-center gap-2 rounded-md bg-brand px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand/90"
						>
							<span>Open Combiner</span>
							<ArrowRight className="h-4 w-4" />
						</Link>
						<Link
							href="/privacy"
							className="inline-flex items-center gap-2 rounded-md border border-neutral-800 bg-[#0c0c0e] px-5 py-2.5 text-sm font-medium text-neutral-200 transition-colors hover:border-neutral-600 hover:text-white"
						>
							<Shield className="h-4 w-4 text-neutral-400" />
							<span>Privacy details</span>
						</Link>
					</div>
				</header>

				<div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-3">
					{specs.map((item) => {
						const Icon = item.icon;
						return (
							<div
								key={item.title}
								className="rounded-lg border border-neutral-800 bg-[#0a0a0c] p-5"
							>
								<Icon className="h-4 w-4 text-neutral-400" />
								<h2 className="mt-3 text-sm font-medium text-white">
									{item.title}
								</h2>
								<p className="mt-1.5 text-xs leading-relaxed text-neutral-400">
									{item.description}
								</p>
							</div>
						);
					})}
				</div>
			</div>
		</div>
	);
}
