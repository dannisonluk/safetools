"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { ChevronDown, ExternalLink, Menu, X } from "lucide-react";
import {
	GITHUB_URL,
	getToolsByCategory,
	TOOL_CATEGORIES,
	type ToolCategory,
} from "@/config/tools";

export default function Navigation() {
	const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
	const [openCategory, setOpenCategory] = useState<ToolCategory | null>(null);
	const navRef = useRef<HTMLElement>(null);
	const pathname = usePathname();

	const isActive = (href: string) =>
		pathname === href || pathname.startsWith(`${href}/`);

	const isCategoryActive = (category: ToolCategory) =>
		getToolsByCategory(category).some((tool) => isActive(tool.href));

	// Close dropdown on outside click or Escape.
	useEffect(() => {
		if (!openCategory && !mobileMenuOpen) return;

		const handlePointerDown = (e: MouseEvent) => {
			if (navRef.current && !navRef.current.contains(e.target as Node)) {
				setOpenCategory(null);
			}
		};
		const handleKeyDown = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				setOpenCategory(null);
				setMobileMenuOpen(false);
			}
		};

		document.addEventListener("mousedown", handlePointerDown);
		document.addEventListener("keydown", handleKeyDown);
		return () => {
			document.removeEventListener("mousedown", handlePointerDown);
			document.removeEventListener("keydown", handleKeyDown);
		};
	}, [openCategory, mobileMenuOpen]);

	const closeAll = () => {
		setOpenCategory(null);
		setMobileMenuOpen(false);
	};

	return (
		<nav
			ref={navRef}
			aria-label="Main"
			className="fixed top-0 left-0 right-0 z-50 border-b border-neutral-800 bg-black/95"
		>
			<div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
				<div className="flex h-16 items-center justify-between gap-4">
					<Link
						href="/"
						onClick={closeAll}
						className="flex shrink-0 items-center gap-2.5"
					>
						<Image
							src="/logo.png"
							alt=""
							width={28}
							height={28}
							className="h-7 w-7 rounded-md"
						/>
						<span className="text-base font-semibold tracking-tight text-white">
							Safetools
						</span>
					</Link>

					{/* Desktop grouped navigation (visible from md up) */}
					<div className="hidden items-center gap-1 md:flex">
						{TOOL_CATEGORIES.map((category) => {
							const tools = getToolsByCategory(category.id);
							const isOpen = openCategory === category.id;
							const active = isCategoryActive(category.id);

							return (
								<div key={category.id} className="relative">
									<button
										type="button"
										aria-expanded={isOpen}
										aria-haspopup="menu"
										onClick={() =>
											setOpenCategory(
												isOpen ? null : category.id
											)
										}
										className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
											active || isOpen
												? "bg-neutral-900 text-white"
												: "text-neutral-400 hover:text-white"
										}`}
									>
										<span>{category.label}</span>
										<ChevronDown
											className={`h-3.5 w-3.5 text-neutral-500 transition-transform ${
												isOpen ? "rotate-180" : ""
											}`}
										/>
									</button>

									{isOpen && (
										<div
											role="menu"
											className="absolute right-0 top-full mt-2 w-72 rounded-lg border border-neutral-800 bg-[#0c0c0e] p-1.5"
										>
											{tools.map((tool) => {
												const toolActive = isActive(
													tool.href
												);
												return (
													<Link
														key={tool.id}
														href={tool.href}
														role="menuitem"
														aria-current={
															toolActive
																? "page"
																: undefined
														}
														onClick={closeAll}
														className={`block rounded-md px-3 py-2 transition-colors ${
															toolActive
																? "bg-neutral-800/80 text-white"
																: "text-neutral-200 hover:bg-neutral-900 hover:text-white"
														}`}
													>
														<div className="flex items-center justify-between text-sm font-medium">
															<span>
																{tool.navLabel}
															</span>
															{toolActive && (
																<span className="h-1.5 w-1.5 rounded-full bg-brand" />
															)}
														</div>
														<p className="mt-0.5 text-xs leading-snug text-neutral-400">
															{tool.description}
														</p>
													</Link>
												);
											})}
										</div>
									)}
								</div>
							);
						})}

						<div className="mx-2 h-4 w-px bg-neutral-800" />

						<a
							href={GITHUB_URL}
							target="_blank"
							rel="noopener noreferrer"
							className="inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-sm font-medium text-neutral-400 transition-colors hover:text-white"
						>
							<span>GitHub</span>
							<ExternalLink className="h-3 w-3 text-neutral-500" />
						</a>
					</div>

					<button
						type="button"
						onClick={() => setMobileMenuOpen((prev) => !prev)}
						aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
						aria-expanded={mobileMenuOpen}
						aria-controls="mobile-menu"
						className="rounded-md p-2 text-neutral-300 transition-colors hover:bg-neutral-900 hover:text-white md:hidden"
					>
						{mobileMenuOpen ? (
							<X className="h-5 w-5" />
						) : (
							<Menu className="h-5 w-5" />
						)}
					</button>
				</div>
			</div>

			{mobileMenuOpen && (
				<>
					<div
						aria-hidden="true"
						onClick={() => setMobileMenuOpen(false)}
						className="fixed inset-0 top-16 -z-10 bg-black/70 md:hidden"
					/>
					<div
						id="mobile-menu"
						className="max-h-[calc(100vh-4rem)] overflow-y-auto border-t border-b border-neutral-800 bg-black md:hidden"
					>
					<div className="space-y-4 px-4 py-4">
						{TOOL_CATEGORIES.map((category) => (
							<div key={category.id}>
								<p className="mb-1.5 px-2 text-xs font-medium uppercase tracking-wider text-neutral-500">
									{category.label}
								</p>
								<div className="space-y-0.5">
									{getToolsByCategory(category.id).map(
										(tool) => {
											const toolActive = isActive(
												tool.href
											);
											return (
												<Link
													key={tool.id}
													href={tool.href}
													onClick={closeAll}
													aria-current={
														toolActive
															? "page"
															: undefined
													}
													className={`flex items-center justify-between rounded-md px-2 py-2 text-sm transition-colors ${
														toolActive
															? "bg-neutral-900 font-medium text-white"
															: "text-neutral-300 hover:bg-neutral-900/60 hover:text-white"
													}`}
												>
													<span>{tool.navLabel}</span>
													{toolActive && (
														<span className="h-1.5 w-1.5 rounded-full bg-brand" />
													)}
												</Link>
											);
										}
									)}
								</div>
							</div>
						))}

						<div className="border-t border-neutral-800 pt-3">
							<a
								href={GITHUB_URL}
								target="_blank"
								rel="noopener noreferrer"
								onClick={closeAll}
								className="flex items-center justify-between rounded-md px-2 py-2 text-sm text-neutral-300 transition-colors hover:bg-neutral-900/60 hover:text-white"
							>
								<span>GitHub</span>
								<ExternalLink className="h-3.5 w-3.5 text-neutral-500" />
							</a>
						</div>
					</div>
				</div>
				</>
			)}
		</nav>
	);
}
