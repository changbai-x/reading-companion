import ApiRouter from '../api-router';
import type FileManager from '../fileManager';
import { buildThoughtKey } from './tracker';
import type { CompanionThought, PublicPeerReview } from './types';

interface RawNotebookEntry {
	bookId?: string;
	sort?: number;
	noteCount?: number;
	reviewCount?: number;
	book?: {
		bookId?: string;
		title?: string;
		author?: string;
		cover?: string;
	};
}

interface RawReviewItem {
	reviewId?: string;
	review?: {
		reviewId?: string;
		content?: string;
		abstract?: string;
		range?: string;
		chapterUid?: number;
		chapterName?: string;
		chapterTitle?: string;
		createTime?: number;
		type?: number;
		author?: {
			name?: string;
		};
	};
	likesCount?: number;
}

export interface ScanResult {
	thoughts: CompanionThought[];
	scannedBookCount: number;
	failedBookTitles: string[];
}

export class CompanionThoughtScanner {
	constructor(
		private readonly apiRouter: ApiRouter,
		private readonly fileManager: FileManager
	) {}

	private async buildLocalBookPathMap(): Promise<Map<string, string>> {
		const map = new Map<string, string>();
		const files = await this.fileManager.getNotebookFiles();
		for (const f of files) {
			if (f.bookId) {
				map.set(String(f.bookId), f.file.path);
			}
		}
		return map;
	}

	async scanRecentThoughts(scanBookLimit = 12): Promise<ScanResult> {
		const notebooks = (await this.apiRouter.getNotebooks()) as RawNotebookEntry[];
		if (!Array.isArray(notebooks) || notebooks.length === 0) {
			return { thoughts: [], scannedBookCount: 0, failedBookTitles: [] };
		}

		const localPaths = await this.buildLocalBookPathMap();

		// 仅扫描有想法/笔记且最近更新的前 N 本书
		const candidates = notebooks
			.filter((n) => (n.reviewCount ?? 0) > 0 || (n.noteCount ?? 0) > 0)
			.sort((a, b) => Number(b.sort ?? 0) - Number(a.sort ?? 0))
			.slice(0, Math.max(1, scanBookLimit));

		const thoughts: CompanionThought[] = [];
		const failedBookTitles: string[] = [];

		for (const entry of candidates) {
			const bookId = String(entry.bookId ?? entry.book?.bookId ?? '').trim();
			const bookTitle = entry.book?.title?.trim() || bookId;
			if (!bookId) continue;

			try {
				const resp = (await this.apiRouter.getNotebookReviews(bookId)) as
					| { reviews?: RawReviewItem[] }
					| undefined;
				const items = Array.isArray(resp?.reviews) ? resp.reviews : [];

				for (const item of items) {
					const inner = item.review ?? {};
					const content = (inner.content ?? '').trim();
					if (!content) continue;
					const createTime = Number(inner.createTime ?? 0);
					const reviewId = String(inner.reviewId ?? item.reviewId ?? '').trim();
					const key = buildThoughtKey({
						bookId,
						reviewId: reviewId || undefined,
						createTime,
						thoughtText: content
					});

					thoughts.push({
						key,
						bookId,
						bookTitle,
						author: entry.book?.author,
						cover: entry.book?.cover,
						chapterUid:
							typeof inner.chapterUid === 'number' ? inner.chapterUid : undefined,
						chapterTitle: inner.chapterTitle || inner.chapterName || undefined,
						range: inner.range || undefined,
						highlightText: inner.abstract || undefined,
						thoughtText: content,
						createTime,
						reviewId: reviewId || undefined,
						localFilePath: localPaths.get(bookId)
					});
				}
			} catch (err) {
				console.warn(`[reading-companion] 扫描《${bookTitle}》想法失败`, err);
				failedBookTitles.push(bookTitle);
			}
		}

		thoughts.sort((a, b) => b.createTime - a.createTime);
		return {
			thoughts,
			scannedBookCount: candidates.length,
			failedBookTitles
		};
	}

	async fetchPeerReviewsForThought(
		thought: CompanionThought,
		limit = 3
	): Promise<PublicPeerReview[]> {
		if (!thought.bookId || !thought.chapterUid || !thought.range) {
			return [];
		}
		const resp = await this.apiRouter.getReadReviews(
			thought.bookId,
			thought.chapterUid,
			thought.range,
			Math.max(1, Math.min(10, limit))
		);
		const pageReviews = resp?.reviews?.[0]?.pageReviews;
		if (!Array.isArray(pageReviews)) {
			return [];
		}

		const peers: PublicPeerReview[] = [];
		for (const item of pageReviews) {
			const content = (item?.review?.content ?? '').trim();
			if (!content) continue;
			// 过滤掉用户自己写的同一条想法
			if (thought.reviewId && item.reviewId === thought.reviewId) continue;
			if (content === thought.thoughtText.trim()) continue;
			peers.push({
				reviewId: String(item.reviewId ?? ''),
				authorName: item?.review?.author?.name?.trim() || '微信读书读者',
				likesCount: Number(item?.likesCount ?? 0),
				content,
				createTime: Number(item?.review?.createTime ?? 0) || undefined
			});
		}
		return peers.slice(0, limit);
	}
}
