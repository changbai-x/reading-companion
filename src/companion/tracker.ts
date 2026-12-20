import type { CompanionThought } from './types';

function hashText(input: string): string {
	let hash = 2166136261;
	for (let i = 0; i < input.length; i++) {
		hash ^= input.charCodeAt(i);
		hash = Math.imul(hash, 16777619);
	}
	return (hash >>> 0).toString(16);
}

export function buildThoughtKey(input: {
	bookId: string;
	reviewId?: string;
	createTime: number;
	thoughtText: string;
}): string {
	if (input.reviewId && input.reviewId.trim()) {
		return `${input.bookId}:${input.reviewId.trim()}`;
	}
	return `${input.bookId}:${input.createTime}:${hashText(input.thoughtText.trim())}`;
}

export interface FilterThoughtsOptions {
	windowDays: number;
	onlyUnprocessed: boolean;
	processedKeys: string[];
	nowSeconds?: number;
}

export function filterFreshThoughts(
	thoughts: CompanionThought[],
	options: FilterThoughtsOptions
): CompanionThought[] {
	const nowSeconds = options.nowSeconds ?? Math.floor(Date.now() / 1000);
	const cutoffSeconds =
		options.windowDays > 0 ? nowSeconds - options.windowDays * 86400 : 0;
	const processedSet = new Set(options.processedKeys);

	const deduped = new Map<string, CompanionThought>();
	for (const item of thoughts) {
		if (!item.thoughtText || !item.thoughtText.trim()) continue;
		const existing = deduped.get(item.key);
		if (!existing || item.createTime > existing.createTime) {
			deduped.set(item.key, {
				...item,
				isProcessed: processedSet.has(item.key)
			});
		}
	}

	return Array.from(deduped.values())
		.filter((item) => {
			if (cutoffSeconds > 0 && item.createTime < cutoffSeconds) return false;
			if (options.onlyUnprocessed && item.isProcessed) return false;
			return true;
		})
		.sort((a, b) => b.createTime - a.createTime);
}

export function markThoughtProcessed(
	processedKeys: string[],
	thoughtKey: string,
	maxKeep = 2000
): string[] {
	if (!thoughtKey.trim()) return processedKeys;
	const filtered = processedKeys.filter((k) => k !== thoughtKey);
	filtered.push(thoughtKey);
	if (filtered.length > maxKeep) {
		return filtered.slice(filtered.length - maxKeep);
	}
	return filtered;
}

export function unmarkThoughtProcessed(
	processedKeys: string[],
	thoughtKey: string
): string[] {
	return processedKeys.filter((k) => k !== thoughtKey);
}
