// The app was called Nectar, and before that Bloom; settings saved by those
// versions use their prefixes. This renames them to `nook-` once, before any
// other module reads localStorage, so it must be the first import of every
// window entry point. The Rust side does the same for settings.json
// (utils::migrate_legacy_keys) using the same rules.

/** Oldest first: a newer legacy value overwrites an older one. */
const LEGACY_PREFIXES = ["bloom-", "nectar-"] as const;

export function currentKey(key: string): string | null {
	for (const prefix of LEGACY_PREFIXES) {
		if (key.startsWith(prefix)) return `nook-${key.slice(prefix.length)}`;
	}
	return null;
}

export function migrateLegacyStorageKeys(storage: Storage = localStorage): number {
	const legacy: string[] = [];
	for (let i = 0; i < storage.length; i++) {
		const key = storage.key(i);
		if (key && currentKey(key)) legacy.push(key);
	}
	if (legacy.length === 0) return 0;

	const rank = (k: string) => LEGACY_PREFIXES.findIndex((p) => k.startsWith(p));
	legacy.sort((a, b) => rank(a) - rank(b));

	// A value already saved under the current name always wins.
	const alreadyCurrent = new Set(
		legacy.map((k) => currentKey(k)!).filter((k) => storage.getItem(k) !== null)
	);
	for (const old of legacy) {
		const next = currentKey(old)!;
		const value = storage.getItem(old);
		storage.removeItem(old);
		if (value !== null && !alreadyCurrent.has(next)) storage.setItem(next, value);
	}
	return legacy.length;
}

try {
	migrateLegacyStorageKeys();
} catch {
	// Storage unavailable (private mode / quota); nothing to migrate.
}
