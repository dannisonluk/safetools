import type { NextConfig } from "next";

/**
 * The Content-Security-Policy itself is set per request in proxy.ts so it can
 * carry a fresh nonce. The headers below are static and safe to cache.
 */
const securityHeaders = [
	{ key: "X-Content-Type-Options", value: "nosniff" },
	{ key: "X-Frame-Options", value: "DENY" },
	{ key: "Referrer-Policy", value: "no-referrer" },
	{
		key: "Permissions-Policy",
		value:
			"camera=(), microphone=(), geolocation=(), payment=(), usb=(), fullscreen=(), clipboard-read=(), clipboard-write=()",
	},
	{ key: "Cross-Origin-Opener-Policy", value: "same-origin" },
	{ key: "Cross-Origin-Resource-Policy", value: "same-origin" },
	{ key: "X-Permitted-Cross-Domain-Policies", value: "none" },
	{ key: "X-DNS-Prefetch-Control", value: "off" },
	// HSTS is ignored over plain HTTP (e.g. local `next start`), so it is safe
	// to always send; browsers only honour it on HTTPS origins.
	{
		key: "Strict-Transport-Security",
		value: "max-age=63072000; includeSubDomains",
	},
];

const nextConfig: NextConfig = {
	poweredByHeader: false,
	async headers() {
		return [
			{
				source: "/:path*",
				headers: securityHeaders,
			},
		];
	},
};

export default nextConfig;
