"use client";

import React, {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
	type ChangeEvent,
	type DragEvent,
	type FormEvent,
} from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
	AlertCircle,
	Download,
	Eye,
	EyeOff,
	FileLock2,
	KeyRound,
	Loader2,
	Lock,
	Shield,
	ShieldCheck,
	X,
} from "lucide-react";

import {
	formatFileSize,
	getProtectedFileName,
	inspectPdfSource,
	ProtectPdfError,
	protectPdf,
	validateNewPassword,
	type PdfSourceInfo,
	type ProtectPdfResult,
} from "@/utils/protectpdf/protectPdf";
import { downloadBlob } from "@/utils/shared/download";
import { isPdfFile } from "@/utils/shared/fileTypes";
import {
	assertFileSize,
	formatLimitBytes,
	InputLimitError,
	MAX_FILE_SIZE_BYTES,
} from "@/utils/shared/limits";

function describeError(err: unknown, fallback: string): string {
	if (err instanceof ProtectPdfError || err instanceof InputLimitError) {
		return err.message;
	}
	return fallback;
}

function getPasswordStrength(
	password: string,
): { level: 1 | 2 | 3; label: string } | null {
	if (password.length === 0) return null;
	const bytes = new TextEncoder().encode(password).length;
	if (bytes < 8) return { level: 1, label: "Weak — use at least 12 characters" };
	if (bytes < 12) return { level: 2, label: "Fair — 12+ characters is stronger" };
	return { level: 3, label: "Strong" };
}

export default function ProtectPdfPage() {
	const [file, setFile] = useState<File | null>(null);
	const [info, setInfo] = useState<PdfSourceInfo | null>(null);
	const [loading, setLoading] = useState(false);
	const [protecting, setProtecting] = useState(false);
	const [unlocking, setUnlocking] = useState(false);
	const [dragActive, setDragActive] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const [currentPassword, setCurrentPassword] = useState("");
	const [currentPasswordError, setCurrentPasswordError] = useState<
		string | null
	>(null);
	const [password, setPassword] = useState("");
	const [confirmPassword, setConfirmPassword] = useState("");
	const [showPassword, setShowPassword] = useState(false);
	const [result, setResult] = useState<ProtectPdfResult | null>(null);

	const fileInputRef = useRef<HTMLInputElement>(null);
	const loadTokenRef = useRef(0);

	useEffect(() => {
		return () => {
			loadTokenRef.current += 1;
		};
	}, []);

	const clearForm = useCallback(() => {
		setCurrentPassword("");
		setCurrentPasswordError(null);
		setPassword("");
		setConfirmPassword("");
		setShowPassword(false);
	}, []);

	const loadFile = useCallback(
		async (candidate: File) => {
			if (!isPdfFile(candidate)) {
				setError("That file is not a PDF. Please choose a .pdf file.");
				return;
			}
			try {
				assertFileSize(candidate);
			} catch (err) {
				setError(
					err instanceof Error
						? err.message
						: "This file is too large to process.",
				);
				return;
			}

			const token = ++loadTokenRef.current;
			setError(null);
			setResult(null);
			setInfo(null);
			setFile(candidate);
			setLoading(true);
			clearForm();

			try {
				const sourceInfo = await inspectPdfSource(candidate);
				if (token !== loadTokenRef.current) return;
				setInfo(sourceInfo);
			} catch (err) {
				if (token !== loadTokenRef.current) return;
				setFile(null);
				setInfo(null);
				setError(
					describeError(
						err,
						"Could not read this PDF. Make sure it is not corrupted and try again.",
					),
				);
			} finally {
				if (token === loadTokenRef.current) setLoading(false);
			}
		},
		[clearForm],
	);

	const handleFileSelect = useCallback(
		(e: ChangeEvent<HTMLInputElement>) => {
			const picked = e.target.files?.[0];
			e.target.value = "";
			if (picked) void loadFile(picked);
		},
		[loadFile],
	);

	const handleDragEnter = useCallback((e: DragEvent<HTMLDivElement>) => {
		if (!e.dataTransfer?.types?.includes("Files")) return;
		e.preventDefault();
		e.stopPropagation();
		setDragActive(true);
	}, []);

	const handleDragOver = useCallback((e: DragEvent<HTMLDivElement>) => {
		if (!e.dataTransfer?.types?.includes("Files")) return;
		e.preventDefault();
		e.stopPropagation();
		setDragActive(true);
	}, []);

	const handleDragLeave = useCallback((e: DragEvent<HTMLDivElement>) => {
		e.preventDefault();
		e.stopPropagation();
		if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
		setDragActive(false);
	}, []);

	const handleDrop = useCallback(
		(e: DragEvent<HTMLDivElement>) => {
			e.preventDefault();
			e.stopPropagation();
			setDragActive(false);
			const dropped = e.dataTransfer.files?.[0];
			if (dropped) void loadFile(dropped);
		},
		[loadFile],
	);

	const handleRemoveFile = useCallback(() => {
		loadTokenRef.current += 1;
		setFile(null);
		setInfo(null);
		setResult(null);
		setError(null);
		setLoading(false);
		setProtecting(false);
		setUnlocking(false);
		clearForm();
	}, [clearForm]);

	const handleUnlock = useCallback(
		async (e: FormEvent<HTMLFormElement>) => {
			e.preventDefault();
			if (!file || unlocking) return;
			if (currentPassword.length === 0) {
				setCurrentPasswordError("Enter the current password.");
				return;
			}
			setUnlocking(true);
			setCurrentPasswordError(null);
			try {
				const sourceInfo = await inspectPdfSource(file, currentPassword);
				if (sourceInfo.passwordRequired) {
					setCurrentPasswordError(
						"That password doesn't open this PDF. Check it and try again.",
					);
				} else {
					setInfo(sourceInfo);
				}
			} catch (err) {
				setCurrentPasswordError(
					describeError(err, "Could not open this PDF."),
				);
			} finally {
				setUnlocking(false);
			}
		},
		[currentPassword, file, unlocking],
	);

	const handleProtect = useCallback(
		async (e: FormEvent<HTMLFormElement>) => {
			e.preventDefault();
			if (!file || !info || info.passwordRequired || protecting) return;
			const validationError = validateNewPassword(password);
			if (validationError) {
				setError(validationError);
				return;
			}
			if (password !== confirmPassword) return;

			setProtecting(true);
			setError(null);
			try {
				const protectedResult = await protectPdf(file, {
					password,
					currentPassword: info.wasEncrypted
						? currentPassword
						: undefined,
				});
				setResult(protectedResult);
				clearForm();
			} catch (err) {
				setError(
					describeError(
						err,
						"Could not protect this PDF. Please try again.",
					),
				);
			} finally {
				setProtecting(false);
			}
		},
		[clearForm, confirmPassword, currentPassword, file, info, password, protecting],
	);

	const passwordError = useMemo(
		() => validateNewPassword(password),
		[password],
	);
	const strength = useMemo(() => getPasswordStrength(password), [password]);
	const mismatch = confirmPassword.length > 0 && confirmPassword !== password;
	const canProtect =
		file !== null &&
		info !== null &&
		!info.passwordRequired &&
		password.length > 0 &&
		passwordError === null &&
		confirmPassword === password &&
		!protecting;

	const busy = loading || protecting || unlocking;

	return (
		<div
			className="relative min-h-[calc(100vh-64px)] bg-black"
			onDragEnter={handleDragEnter}
			onDragOver={handleDragOver}
			onDragLeave={handleDragLeave}
			onDrop={handleDrop}
		>
			{dragActive && (
				<div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center border-4 border-brand/60 bg-brand/10">
					<div className="rounded-xl border border-brand/40 bg-black/80 px-6 py-4 text-center">
						<FileLock2 className="mx-auto mb-2 h-8 w-8 text-brand" />
						<p className="font-medium text-white">
							{file
								? "Drop to replace the current PDF"
								: "Drop your PDF here"}
						</p>
					</div>
				</div>
			)}

			<input
				ref={fileInputRef}
				type="file"
				accept="application/pdf,.pdf"
				onChange={handleFileSelect}
				className="hidden"
			/>

			<div className="relative mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
				<motion.div
					initial={{ opacity: 0, y: 20 }}
					animate={{ opacity: 1, y: 0 }}
					className="mb-8"
				>
					<h1 className="mb-2 text-4xl font-bold text-white">
						PDF Protector
					</h1>
					<p className="text-gray-400">
						Add an open password to a PDF with AES-256 encryption.
						Everything happens in your browser — the file and the
						password never leave your device.
					</p>
				</motion.div>

				<motion.div
					initial={{ opacity: 0, scale: 0.9 }}
					animate={{ opacity: 1, scale: 1 }}
					className="mb-6 inline-flex items-center rounded-xl border border-brand/20 bg-brand/10 px-4 py-2"
				>
					<Shield className="mr-2 h-4 w-4 text-brand" />
					<span className="text-sm text-gray-200">
						Processing locally • No uploads • No AI training
					</span>
				</motion.div>

				{error && (
					<div
						role="alert"
						className="mb-4 flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300"
					>
						<span className="flex-1">{error}</span>
						<button
							type="button"
							onClick={() => setError(null)}
							aria-label="Dismiss error"
							className="text-red-300/70 transition-colors hover:text-red-200"
						>
							<X className="h-4 w-4" />
						</button>
					</div>
				)}

				{!file && (
					<div
						className={`rounded-xl border-2 border-dashed p-8 text-center transition-all ${
							dragActive
								? "border-brand bg-brand/10"
								: "border-white/20 hover:border-brand/50"
						}`}
					>
						{loading ? (
							<>
								<Loader2 className="mx-auto mb-4 h-12 w-12 animate-spin text-brand" />
								<p className="text-white">Reading PDF…</p>
								<p className="mt-1 text-sm text-gray-400">
									The file is opened right in your browser
								</p>
							</>
						) : (
							<>
								<FileLock2 className="mx-auto mb-4 h-12 w-12 text-gray-400" />
								<p className="mb-2 text-white">
									Drag &amp; drop a PDF file here
								</p>
								<p className="mb-4 text-sm text-gray-400">
									or
								</p>
								<button
									type="button"
									onClick={() =>
										fileInputRef.current?.click()
									}
									className="rounded-lg bg-brand px-6 py-2 font-medium text-white transition-colors hover:bg-brand/90"
								>
									Browse Files
								</button>
								<p className="mt-4 text-xs text-gray-400">
									Up to {formatLimitBytes(MAX_FILE_SIZE_BYTES)}{" "}
									per file · AES-256 encryption
								</p>
							</>
						)}
					</div>
				)}

				{file && (
					<>
						<motion.div
							initial={{ opacity: 0, y: 10 }}
							animate={{ opacity: 1, y: 0 }}
							className="flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-4"
						>
							<div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-brand">
								<FileLock2 className="h-5 w-5 text-white" />
							</div>
							<div className="min-w-0 flex-1">
								<p className="truncate text-sm font-medium text-white">
									{file.name}
								</p>
								<p className="text-xs text-gray-400">
									{formatFileSize(file.size)}
									{info && !info.passwordRequired
										? ` • ${info.pageCount} page${
												info.pageCount === 1 ? "" : "s"
											}`
										: ""}
									{info?.wasEncrypted && !info.passwordRequired
										? " • already encrypted"
										: ""}
								</p>
							</div>
							{!result && (
								<div className="flex items-center gap-2">
									<button
										type="button"
										onClick={() =>
											fileInputRef.current?.click()
										}
										disabled={busy}
										className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-gray-300 transition-colors hover:border-brand/50 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
									>
										Change PDF
									</button>
									<button
										type="button"
										onClick={handleRemoveFile}
										disabled={busy}
										aria-label="Remove PDF"
										className="rounded-lg border border-white/15 p-1.5 text-gray-400 transition-colors hover:border-red-500/50 hover:text-red-400 disabled:cursor-not-allowed disabled:opacity-40"
									>
										<X className="h-4 w-4" />
									</button>
								</div>
							)}
						</motion.div>

						{loading && (
							<p className="mt-4 flex items-center gap-2 text-sm text-gray-400">
								<Loader2 className="h-4 w-4 animate-spin text-brand" />
								Reading PDF…
							</p>
						)}

						{info?.passwordRequired && !result && (
							<form
								onSubmit={handleUnlock}
								className="mt-4 rounded-xl border border-white/10 bg-white/5 p-4"
							>
								<div className="flex items-start gap-3">
									<KeyRound className="mt-0.5 h-5 w-5 flex-shrink-0 text-brand" />
									<div className="min-w-0 flex-1">
										<h2 className="text-sm font-medium text-white">
											This PDF is already protected
										</h2>
										<p className="mt-1 text-xs text-gray-400">
											Enter its current password to
											replace it with a new one. The
											password is checked in your
											browser and never sent anywhere.
										</p>
										<div className="mt-3 flex flex-col gap-2 sm:flex-row">
											<input
												type={
													showPassword
														? "text"
														: "password"
												}
												value={currentPassword}
												onChange={(e) => {
													setCurrentPassword(
														e.target.value,
													);
													if (currentPasswordError) {
														setCurrentPasswordError(
															null,
														);
													}
												}}
												placeholder="Current password"
												autoComplete="current-password"
												aria-label="Current password"
												className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black/50 px-3 py-2 text-sm text-white placeholder-gray-500 transition-colors focus:border-brand"
											/>
											<button
												type="submit"
												disabled={
													unlocking ||
													currentPassword.length === 0
												}
												className="flex items-center justify-center rounded-lg bg-brand px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-50"
											>
												{unlocking ? (
													<>
														<Loader2 className="mr-2 h-4 w-4 animate-spin" />
														Checking…
													</>
												) : (
													"Unlock"
												)}
											</button>
										</div>
										{currentPasswordError && (
											<p
												role="alert"
												className="mt-2 text-xs text-red-300"
											>
												{currentPasswordError}
											</p>
										)}
									</div>
								</div>
							</form>
						)}

						{info && !info.passwordRequired && !result && (
							<form
								onSubmit={handleProtect}
								className="mt-4 rounded-xl border border-white/10 bg-white/5 p-4"
							>
								<div className="grid gap-4 sm:grid-cols-2">
									<div>
										<label
											htmlFor="new-password"
											className="text-sm font-medium text-white"
										>
											New password
										</label>
										<div className="relative mt-2">
											<input
												id="new-password"
												type={
													showPassword
														? "text"
														: "password"
												}
												value={password}
												onChange={(e) =>
													setPassword(e.target.value)
												}
												autoComplete="new-password"
												placeholder="At least 12 characters recommended"
												className="w-full rounded-lg border border-white/15 bg-black/50 px-3 py-2 pr-10 text-sm text-white placeholder-gray-500 transition-colors focus:border-brand"
											/>
											<button
												type="button"
												onClick={() =>
													setShowPassword((v) => !v)
												}
												aria-label={
													showPassword
														? "Hide password"
														: "Show password"
												}
												className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-gray-400 transition-colors hover:text-white"
											>
												{showPassword ? (
													<EyeOff className="h-4 w-4" />
												) : (
													<Eye className="h-4 w-4" />
												)}
											</button>
										</div>
										{strength && !passwordError && (
											<div className="mt-2 flex items-center gap-2">
												<div className="flex h-1 flex-1 gap-1">
													{[1, 2, 3].map((level) => (
														<span
															key={level}
															className={`h-1 flex-1 rounded-full ${
																level <=
																strength.level
																	? "bg-brand"
																	: "bg-white/10"
															}`}
														/>
													))}
												</div>
												<span
													className={`text-xs ${
														strength.level === 1
															? "text-red-300"
															: "text-gray-400"
													}`}
												>
													{strength.label}
												</span>
											</div>
										)}
										{password.length > 0 && passwordError && (
											<p className="mt-2 text-xs text-red-300">
												{passwordError}
											</p>
										)}
									</div>
									<div>
										<label
											htmlFor="confirm-password"
											className="text-sm font-medium text-white"
										>
											Confirm password
										</label>
										<input
											id="confirm-password"
											type={
												showPassword
													? "text"
													: "password"
											}
											value={confirmPassword}
											onChange={(e) =>
												setConfirmPassword(e.target.value)
											}
											autoComplete="new-password"
											placeholder="Type it again"
											className="mt-2 w-full rounded-lg border border-white/15 bg-black/50 px-3 py-2 text-sm text-white placeholder-gray-500 transition-colors focus:border-brand"
										/>
										{mismatch && (
											<p className="mt-2 text-xs text-red-300">
												Passwords don&apos;t match.
											</p>
										)}
									</div>
								</div>

								<div className="mt-4 rounded-lg border border-white/10 bg-black/40 p-3 text-xs text-gray-400">
									<p className="flex items-start gap-2">
										<AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0 text-brand" />
										<span>
											<span className="font-medium text-gray-200">
												There is no password
												recovery.
											</span>{" "}
											If you forget this password, the
											file cannot be opened. Safetools
											never sees or stores it.
										</span>
									</p>
									<p className="mt-2">
										Encrypting rewrites the PDF, so
										existing digital signatures will no
										longer validate. It doesn&apos;t remove
										hidden metadata —{" "}
										<Link
											href="/metadatacleaner"
											className="text-brand underline-offset-2 hover:underline"
										>
											clean metadata first
										</Link>{" "}
										if you need that.
									</p>
								</div>

								<div className="mt-4 flex justify-end">
									<button
										type="submit"
										disabled={!canProtect}
										className="flex items-center justify-center rounded-xl bg-brand px-6 py-3 font-medium text-white transition-colors hover:bg-brand/90 disabled:cursor-not-allowed disabled:opacity-50"
									>
										{protecting ? (
											<>
												<Loader2 className="mr-2 h-5 w-5 animate-spin" />
												Encrypting…
											</>
										) : (
											<>
												<Lock className="mr-2 h-5 w-5" />
												Protect PDF
											</>
										)}
									</button>
								</div>
							</form>
						)}

						{result && (
							<motion.div
								initial={{ opacity: 0, y: 10 }}
								animate={{ opacity: 1, y: 0 }}
								className="mt-4 rounded-xl border border-brand/30 bg-brand/10 p-6"
							>
								<div className="flex items-start gap-3">
									<ShieldCheck className="mt-0.5 h-6 w-6 flex-shrink-0 text-brand" />
									<div className="min-w-0 flex-1">
										<h2 className="text-lg font-semibold text-white">
											Your PDF is protected
										</h2>
										<p className="mt-1 text-sm text-gray-200">
											“{getProtectedFileName(file.name)}”
											now requires your password to open.
											It is encrypted with AES-256.
										</p>
										<p className="mt-2 text-xs text-gray-400">
											Keep the password safe — there is no
											recovery if you forget it.{" "}
											{formatFileSize(result.bytesBefore)}{" "}
											→ {formatFileSize(result.bytesAfter)}{" "}
											· {result.pageCount} page
											{result.pageCount === 1 ? "" : "s"}
										</p>
										<div className="mt-4 flex flex-wrap gap-3">
											<button
												type="button"
												onClick={() =>
													downloadBlob(
														result.blob,
														getProtectedFileName(
															file.name,
														),
													)
												}
												className="flex items-center justify-center rounded-xl bg-brand px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand/90"
											>
												<Download className="mr-2 h-4 w-4" />
												Download protected PDF
											</button>
											<button
												type="button"
												onClick={handleRemoveFile}
												className="rounded-xl border border-white/15 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:border-brand/60"
											>
												Protect another file
											</button>
										</div>
									</div>
								</div>
							</motion.div>
						)}
					</>
				)}

				<section className="mt-12 rounded-xl border border-white/10 bg-white/5 p-5">
					<h2 className="text-sm font-semibold text-white">
						How it works
					</h2>
					<ul className="mt-3 space-y-2 text-xs text-gray-400">
						<li>
							<span className="text-gray-200">
								AES-256 encryption.
							</span>{" "}
							Protected files use AES-256 (revision 6), the cipher
							ISO 32000-2 recommends. Modern viewers — Chrome,
							Edge, Firefox, Safari, Preview and Acrobat — ask for
							the password before opening.
						</li>
						<li>
							<span className="text-gray-200">
								All permissions stay open.
							</span>{" "}
							Once unlocked, the document can be printed, copied
							and edited. This tool adds an open password, not
							print/copy restrictions.
						</li>
						<li>
							<span className="text-gray-200">
								No recovery.
							</span>{" "}
							The password is never sent or stored anywhere, so a
							forgotten password cannot be recovered.
						</li>
						<li>
							<span className="text-gray-200">
								Metadata is kept.
							</span>{" "}
							Encrypting hides the content but doesn&apos;t remove
							hidden metadata —{" "}
							<Link
								href="/metadatacleaner"
								className="text-brand underline-offset-2 hover:underline"
							>
								clean metadata first
							</Link>{" "}
							if you need that. Rewriting the PDF also invalidates
							existing digital signatures.
						</li>
					</ul>
				</section>

				<motion.div
					initial={{ opacity: 0 }}
					animate={{ opacity: 1 }}
					transition={{ delay: 0.5 }}
					className="mt-12 text-center"
				>
					<div className="inline-flex items-center text-sm text-gray-400">
						<Shield className="mr-2 h-4 w-4" />
						All processing happens locally • Your documents never
						leave your device
					</div>
				</motion.div>
			</div>
		</div>
	);
}
