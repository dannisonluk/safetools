"use client";

import React, { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

const navItems = [
	{ href: "/instasquare", label: "InstaSquare" },
	{ href: "/combinepdf", label: "PDF Combiner" },
	{ href: "/pdfslicer", label: "PDF Slicer" },
	{ href: "/pdfredactor", label: "PDF Redactor" },
	{ href: "/everything2pdf", label: "Everything2PDF" },
	{ href: "/metadatacleaner", label: "Metadata Cleaner" },
	{ href: "/protectpdf", label: "PDF Protector" },
	{ href: "/watermark", label: "Watermark" },
];

const GITHUB_URL = "https://github.com/dannisonluk/safetools";

export default function Navigation() {
	const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
	const pathname = usePathname();

	const isActive = (href: string) =>
		pathname === href || pathname.startsWith(`${href}/`);

	return (
		<nav
			aria-label="Main"
			className="fixed top-0 left-0 right-0 z-50 bg-black/90 backdrop-blur-xl border-b border-white/10"
		>
			<div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
				<div className="flex items-center justify-between h-16">
					<Link
						href="/"
						className="flex items-center space-x-2"
					>
						<Image
							src="/logo.png"
							alt=""
							width={32}
							height={32}
							className="h-8 w-8 rounded-lg"
						/>
						<span className="text-xl font-bold text-white">
							Safetools
						</span>
					</Link>

					<div className="hidden xl:flex items-center space-x-7">
						{navItems.map((item) => (
							<Link
								key={item.href}
								href={item.href}
								aria-current={
									isActive(item.href) ? "page" : undefined
								}
								className={`text-sm font-medium transition-colors ${
									isActive(item.href)
										? "text-white"
										: "text-gray-400 hover:text-white"
								}`}
							>
								{item.label}
							</Link>
						))}
						<a
							href={GITHUB_URL}
							target="_blank"
							rel="noopener noreferrer"
							className="text-sm font-medium text-gray-400 hover:text-white transition-colors"
						>
							GitHub
						</a>
					</div>

					<button
						type="button"
						onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
						aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
						aria-expanded={mobileMenuOpen}
						aria-controls="mobile-menu"
						className="xl:hidden text-white p-2"
					>
						{mobileMenuOpen ? (
							<X className="w-6 h-6" />
						) : (
							<Menu className="w-6 h-6" />
						)}
					</button>
				</div>
			</div>

			<AnimatePresence>
				{mobileMenuOpen && (
					<motion.div
						id="mobile-menu"
						initial={{ opacity: 0, height: 0 }}
						animate={{ opacity: 1, height: "auto" }}
						exit={{ opacity: 0, height: 0 }}
						className="xl:hidden bg-black/95 backdrop-blur-xl border-t border-white/10"
					>
						<div className="px-4 py-4 space-y-2">
							{navItems.map((item) => (
								<Link
									key={item.href}
									href={item.href}
									onClick={() => setMobileMenuOpen(false)}
									aria-current={
										isActive(item.href) ? "page" : undefined
									}
									className="block px-4 py-2 text-sm text-gray-300 hover:text-white hover:bg-white/5 rounded-lg transition-colors"
								>
									{item.label}
								</Link>
							))}
							<a
								href={GITHUB_URL}
								target="_blank"
								rel="noopener noreferrer"
								onClick={() => setMobileMenuOpen(false)}
								className="block px-4 py-2 text-sm text-gray-300 hover:text-white hover:bg-white/5 rounded-lg transition-colors"
							>
								GitHub
							</a>
						</div>
					</motion.div>
				)}
			</AnimatePresence>
		</nav>
	);
}
