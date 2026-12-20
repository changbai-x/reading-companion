export type CompanionWriteMode = 'append' | 'standalone';

export interface CompanionThought {
	key: string;
	bookId: string;
	bookTitle: string;
	author?: string;
	cover?: string;
	chapterUid?: number;
	chapterTitle?: string;
	range?: string;
	highlightText?: string;
	thoughtText: string;
	createTime: number; // 秒级 Unix 时间戳
	reviewId?: string;
	localFilePath?: string;
	isProcessed?: boolean;
}

export interface PublicPeerReview {
	reviewId: string;
	authorName: string;
	likesCount: number;
	content: string;
	createTime?: number;
}

export interface CompanionChatMessage {
	role: 'user' | 'assistant';
	content: string;
	timestamp: number;
}

export interface CompanionSettings {
	windowDays: number; // 0 表示不限制天数
	onlyUnprocessed: boolean;
	scanBookLimit: number; // 每次最多扫描最近更新的书籍数量
	fetchPeerReviews: boolean;
	peerReviewLimit: number;
	aiBaseUrl: string;
	aiApiKey: string;
	aiModel: string;
	aiSystemPrompt: string;
	writeMode: CompanionWriteMode;
	standaloneFolder: string;
	sectionHeading: string;
	processedThoughtKeys: string[];
}

export const DEFAULT_COMPANION_SYSTEM_PROMPT = [
	'你是一位读过同一本书的朋友，正在陪用户趁热聊他刚在微信读书里写下的想法。',
	'规则：',
	'1. 直接接住用户的感受和观点，像平等的朋友聊天，禁止说教、总结腔和模板化表扬。',
	'2. 可以结合原文划线和（如有）其他读者的想法提出不同视角、剧情关联或延伸联想。',
	'3. 每次回复末尾自然抛出 1 个具体、好接话的追问，帮用户把刚冒出来的念头想深一层。',
	'4. 使用简洁自然的简体中文，篇幅控制在 120 到 260 字左右。'
].join('\n');

export const DEFAULT_COMPANION_SETTINGS: CompanionSettings = {
	windowDays: 7,
	onlyUnprocessed: true,
	scanBookLimit: 12,
	fetchPeerReviews: true,
	peerReviewLimit: 3,
	aiBaseUrl: 'https://api.openai.com/v1',
	aiApiKey: '',
	aiModel: 'gpt-4o-mini',
	aiSystemPrompt: DEFAULT_COMPANION_SYSTEM_PROMPT,
	writeMode: 'append',
	standaloneFolder: 'ReadingCompanion',
	sectionHeading: '## 伴读对谈',
	processedThoughtKeys: []
};

export function normalizeCompanionSettings(raw: unknown): CompanionSettings {
	const src = (raw && typeof raw === 'object' ? raw : {}) as Partial<CompanionSettings>;
	const windowDays =
		typeof src.windowDays === 'number' && Number.isFinite(src.windowDays) && src.windowDays >= 0
			? Math.floor(src.windowDays)
			: DEFAULT_COMPANION_SETTINGS.windowDays;
	const scanBookLimit =
		typeof src.scanBookLimit === 'number' &&
		Number.isFinite(src.scanBookLimit) &&
		src.scanBookLimit >= 1
			? Math.min(50, Math.floor(src.scanBookLimit))
			: DEFAULT_COMPANION_SETTINGS.scanBookLimit;
	const peerReviewLimit =
		typeof src.peerReviewLimit === 'number' &&
		Number.isFinite(src.peerReviewLimit) &&
		src.peerReviewLimit >= 1
			? Math.min(10, Math.floor(src.peerReviewLimit))
			: DEFAULT_COMPANION_SETTINGS.peerReviewLimit;
	const writeMode: CompanionWriteMode =
		src.writeMode === 'standalone' ? 'standalone' : 'append';
	const processedThoughtKeys = Array.isArray(src.processedThoughtKeys)
		? [...new Set(src.processedThoughtKeys.filter((k): k is string => typeof k === 'string' && k.length > 0))]
		: [];

	return {
		windowDays,
		onlyUnprocessed:
			typeof src.onlyUnprocessed === 'boolean'
				? src.onlyUnprocessed
				: DEFAULT_COMPANION_SETTINGS.onlyUnprocessed,
		scanBookLimit,
		fetchPeerReviews:
			typeof src.fetchPeerReviews === 'boolean'
				? src.fetchPeerReviews
				: DEFAULT_COMPANION_SETTINGS.fetchPeerReviews,
		peerReviewLimit,
		aiBaseUrl:
			typeof src.aiBaseUrl === 'string' && src.aiBaseUrl.trim()
				? src.aiBaseUrl.trim()
				: DEFAULT_COMPANION_SETTINGS.aiBaseUrl,
		aiApiKey: typeof src.aiApiKey === 'string' ? src.aiApiKey.trim() : '',
		aiModel:
			typeof src.aiModel === 'string' && src.aiModel.trim()
				? src.aiModel.trim()
				: DEFAULT_COMPANION_SETTINGS.aiModel,
		aiSystemPrompt:
			typeof src.aiSystemPrompt === 'string' && src.aiSystemPrompt.trim()
				? src.aiSystemPrompt.trim()
				: DEFAULT_COMPANION_SYSTEM_PROMPT,
		writeMode,
		standaloneFolder:
			typeof src.standaloneFolder === 'string' && src.standaloneFolder.trim()
				? src.standaloneFolder.trim()
				: DEFAULT_COMPANION_SETTINGS.standaloneFolder,
		sectionHeading:
			typeof src.sectionHeading === 'string' && src.sectionHeading.trim()
				? src.sectionHeading.trim()
				: DEFAULT_COMPANION_SETTINGS.sectionHeading,
		processedThoughtKeys
	};
}
