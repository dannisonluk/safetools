"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
	ArrowUpRight,
	Camera,
	FileLock2,
	FilePlus2,
	FileSearch,
	FileText,
	Highlighter,
	Scissors,
	Search,
	Stamp,
	X,
	type LucideIcon,
} from "lucide-react";
import {
	getToolsByCategory,
	TOOL_CATEGORIES,
	TOOLS,
	type ToolDefinition,
} from "@/config/tools";

const TOOL_ICONS: Record<string, LucideIcon> = {
	instasquare: Camera,
	combinepdf: FileText,
	everything2pdf: FilePlus2,
	pdfslicer: Scissors,
	pdfredactor: Highlighter,
	metadatacleaner: FileSearch,
	protectpdf: FileLock2,
	watermark: Stamp,
};

function ToolCard({ tool }: { tool: ToolDefinition }) {
	const Icon = TOOL_ICONS[tool.id] ?? FileText;
	return (
		<Link
			href={tool.href}
			className="group flex flex-col justify-between rounded-lg border border-neutral-800 bg-[#0a0a0c] p-4 transition-colors hover:border-neutral-600 hover:bg-[#111114]"
		>
			<div>
				<div className="flex items-start justify-between gap-3">
					<div className="flex items-center gap-2.5">
						<Icon className="h-4 w-4 shrink-0 text-neutral-400 transition-colors group-hover:text-brand" />
						<h3 className="text-sm font-medium text-white">
							{tool.name}
						</h3>
					</div>
					<ArrowUpRight className="h-4 w-4 shrink-0 text-neutral-600 transition-colors group-hover:text-neutral-300" />
				</div>
				<p className="mt-2.5 text-xs leading-relaxed text-neutral-400">
					{tool.description}
				</p>
			</div>
			<div className="mt-4 font-mono text-[11px] text-neutral-500">
				{tool.href}
			</div>
		</Link>
	);
}

export default function HomePage() {
	const [query, setQuery] = useState("");
	const normalized = query.trim().toLowerCase();

	const filteredTools = useMemo(() => {
		if (!normalized) return null;
		return TOOLS.filter(
			(tool) =>
				tool.name.toLowerCase().includes(normalized) ||
				tool.description.toLowerCase().includes(normalized) ||
				tool.category.toLowerCase().includes(normalized)
		);
	}, [normalized]);

	return (
		<div className="min-h-[calc(100vh-4rem)] bg-black">
			<div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
				{/* Compact, direct intro */}
				<header className="border-b border-neutral-800 pb-8">
					<h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">
						Safetools
					</h1>
					<p className="mt-2 max-w-xl text-sm leading-relaxed text-neutral-400 sm:text-base">
						Browser utilities for PDFs and images. Every operation
						runs locally on your device — no server uploads, no
						accounts, no tracking.
					</p>

					<div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
						<div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs text-neutral-500">
							<span>{TOOLS.length} tools</span>
							<span aria-hidden="true">·</span>
							<span>100% client-side</span>
							<span aria-hidden="true">·</span>
							<span>Strict CSP</span>
						</div>

						<div className="relative w-full sm:w-64">
							<Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-500" />
							<input
								type="search"
								value={query}
								onChange={(e) => setQuery(e.target.value)}
								placeholder="Filter tools..."
								aria-label="Filter tools"
								className="w-full rounded-md border border-neutral-800 bg-[#0c0c0e] py-1.5 pl-8 pr-8 text-sm text-white placeholder:text-neutral-500 focus:border-brand focus:outline-none [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
							/>
							{query && (
								<button
									type="button"
									onClick={() => setQuery("")}
									aria-label="Clear filter"
									className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-neutral-500 hover:text-neutral-200"
								>
									<X className="h-3.5 w-3.5" />
								</button>
							)}
						</div>
					</div>
				</header>

				{/* Tool directory */}
				<div id="tools" className="scroll-mt-20 pt-10">
					{filteredTools ? (
						<section aria-label="Search results">
							<div className="mb-4 flex items-center justify-between">
								<h2 className="text-xs font-medium uppercase tracking-wider text-neutral-500">
									Matches ({filteredTools.length})
								</h2>
							</div>
							{filteredTools.length > 0 ? (
								<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
									{filteredTools.map((tool) => (
										<ToolCard key={tool.id} tool={tool} />
									))}
								</div>
							) : (
								<p className="rounded-lg border border-neutral-800 bg-[#0a0a0c] px-4 py-8 text-center text-sm text-neutral-400">
									No tools match &ldquo;{query.trim()}&rdquo;.
								</p>
							)}
						</section>
					) : (
						<div className="space-y-12">
							{TOOL_CATEGORIES.map((category) => {
								const items = getToolsByCategory(category.id);
								return (
									<section
										key={category.id}
										aria-labelledby={`cat-${category.id}`}
									>
										<div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
											<h2
												id={`cat-${category.id}`}
												className="text-sm font-semibold text-white"
											>
												{category.label}
											</h2>
											<p className="text-xs text-neutral-500">
												{category.description}
											</p>
										</div>
										<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
											{items.map((tool) => (
												<ToolCard
													key={tool.id}
													tool={tool}
												/>
											))}
										</div>
									</section>
								);
							})}
						</div>
					)}
				</div>
			</div>
		</div>
	);
}
