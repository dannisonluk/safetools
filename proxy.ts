import { NextRequest, NextResponse } from "next/server";

/**
 * Strict, per-request nonce-based Content Security Policy.
 *
 * Next.js reads the nonce from the request's Content-Security-Policy header
 * and stamps it onto every framework/page script it renders, so `script-src`
 * no longer needs `'unsafe-inline'`. Rendering is dynamic so every request
 * gets a fresh nonce (see `connection()` in app/layout.tsx).
 *
 * `style-src` still allows `'unsafe-inline'` because React style attributes
 * (framer-motion, dynamic widths) cannot carry a nonce.
 */
export function proxy(request: NextRequest) {
	const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
	const isDev = process.env.NODE_ENV === "development";

	const contentSecurityPolicy = [
		"default-src 'self'",
		`script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${
			isDev ? " 'unsafe-eval'" : ""
		}`,
		"style-src 'self' 'unsafe-inline'",
		"img-src 'self' blob: data:",
		"font-src 'self' data:",
		"worker-src 'self' blob:",
		`connect-src 'self'${isDev ? " ws: wss:" : ""}`,
		"media-src 'none'",
		"object-src 'none'",
		"frame-src 'none'",
		"base-uri 'self'",
		"form-action 'self'",
		"frame-ancestors 'none'",
		"manifest-src 'self'",
	].join("; ");

	const requestHeaders = new Headers(request.headers);
	requestHeaders.set("x-nonce", nonce);
	requestHeaders.set("Content-Security-Policy", contentSecurityPolicy);

	const response = NextResponse.next({
		request: { headers: requestHeaders },
	});
	response.headers.set("Content-Security-Policy", contentSecurityPolicy);
	return response;
}

export const config = {
	matcher: [
		{
			// Skip static assets and prefetches that do not render HTML.
			source: "/((?!api|_next/static|_next/image|favicon.ico).*)",
			missing: [
				{ type: "header", key: "next-router-prefetch" },
				{ type: "header", key: "purpose", value: "prefetch" },
			],
		},
	],
};
