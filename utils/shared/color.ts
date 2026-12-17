const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** True for #rgb or #rrggbb strings; anything else is rejected. */
export function isHexColor(value: string): boolean {
	return HEX_COLOR.test(value.trim());
}

/**
 * Returns the colour when it is a valid hex value, otherwise the fallback.
 * Used before assigning user input to canvas `fillStyle`.
 */
export function safeHexColor(value: string, fallback: string): string {
	const trimmed = value.trim();
	return HEX_COLOR.test(trimmed) ? trimmed : fallback;
}
