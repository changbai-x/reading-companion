import { App, normalizePath, TFile, TFolder } from 'obsidian';
import sanitize from 'sanitize-filename';
import type {
	CompanionChatMessage,
	CompanionSettings,
	CompanionThought,
	PublicPeerReview
} from './types';

function formatDate(seconds: number): string {
	const d = new Date((seconds || Date.now() / 1000) * 1000);
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toBlockquoteLines(text: string): string[] {
	return text
		.trim()
		.split('\n')
		.map((line) => `> ${line}`);
}

export function formatConversationCallout(
	thought: CompanionThought,
	peerReviews: PublicPeerReview[],
	history: CompanionChatMessage[]
): string {
	const titleParts: string[] = [`《${thought.bookTitle}》`];
	if (thought.chapterTitle) titleParts.push(thought.chapterTitle);
	const lines: string[] = [
		`> [!quote] 伴读对谈 · ${titleParts.join(' · ')}（${formatDate(thought.createTime)}）`
	];

	if (thought.highlightText && thought.highlightText.trim()) {
		lines.push('> **原文划线**');
		lines.push(...toBlockquoteLines(thought.highlightText).map((l) => `> ${l.slice(2)}`));
		lines.push('>');
	}

	lines.push('> **我的想法**');
	lines.push(...toBlockquoteLines(thought.thoughtText));

	if (peerReviews.length > 0) {
		lines.push('>');
		lines.push('> **其他读者想法**');
		for (const peer of peerReviews) {
			const likes = peer.likesCount > 0 ? `（${peer.likesCount} 赞）` : '';
			lines.push(`> - ${peer.authorName}${likes}：${peer.content.trim().replace(/\n+/g, ' ')}`);
		}
	}

	if (history.length > 0) {
		lines.push('>');
		lines.push('> **AI 伴读对谈**');
		for (const msg of history) {
			const label = msg.role === 'user' ? '我' : 'AI';
			const body = msg.content.trim().replace(/\n/g, '\n>   ');
			lines.push(`> - **${label}**：${body}`);
		}
	}

	return lines.join('\n');
}

export function appendConversationToContent(
	existingContent: string,
	sectionHeading: string,
	calloutBlock: string
): string {
	const heading = sectionHeading.trim() || '## 伴读对谈';
	const normalizedExisting = existingContent.replace(/\r\n/g, '\n');

	const headingRegex = new RegExp(`^${heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'm');
	const match = headingRegex.exec(normalizedExisting);

	if (!match) {
		const trimmedEnd = normalizedExisting.replace(/\s+$/, '');
		return `${trimmedEnd}\n\n${heading}\n\n${calloutBlock}\n`;
	}

	const insertStart = match.index + match[0].length;
	const afterHeading = normalizedExisting.slice(insertStart);
	const nextSectionMatch = /\n#{1,2}\s+/.exec(afterHeading);

	if (!nextSectionMatch) {
		const trimmedEnd = normalizedExisting.replace(/\s+$/, '');
		return `${trimmedEnd}\n\n${calloutBlock}\n`;
	}

	const splitPoint = insertStart + nextSectionMatch.index;
	const before = normalizedExisting.slice(0, splitPoint).replace(/\s+$/, '');
	const after = normalizedExisting.slice(splitPoint).replace(/^\n+/, '');
	return `${before}\n\n${calloutBlock}\n\n${after}`;
}

export function buildStandaloneFileName(thought: CompanionThought): string {
	const safeTitle = sanitize(thought.bookTitle || '未命名书籍').trim() || '未命名书籍';
	return `${safeTitle}-伴读对谈.md`;
}

async function ensureFolder(app: App, folderPath: string): Promise<void> {
	const normalized = normalizePath(folderPath);
	const existing = app.vault.getAbstractFileByPath(normalized);
	if (existing instanceof TFolder) return;
	if (existing) {
		throw new Error(`路径已被文件占用，无法创建文件夹：${normalized}`);
	}
	await app.vault.createFolder(normalized);
}

export async function writeConversationToVault(
	app: App,
	thought: CompanionThought,
	peerReviews: PublicPeerReview[],
	history: CompanionChatMessage[],
	settings: Pick<CompanionSettings, 'writeMode' | 'standaloneFolder' | 'sectionHeading'>
): Promise<{ path: string; fallbackToStandalone: boolean }> {
	const block = formatConversationCallout(thought, peerReviews, history);

	if (settings.writeMode === 'append' && thought.localFilePath) {
		const target = app.vault.getAbstractFileByPath(thought.localFilePath);
		if (target instanceof TFile) {
			const existing = await app.vault.read(target);
			const updated = appendConversationToContent(existing, settings.sectionHeading, block);
			await app.vault.modify(target, updated);
			return { path: target.path, fallbackToStandalone: false };
		}
	}

	const folder = settings.standaloneFolder.trim() || 'ReadingCompanion';
	await ensureFolder(app, folder);
	const filePath = normalizePath(`${folder}/${buildStandaloneFileName(thought)}`);
	const existingFile = app.vault.getAbstractFileByPath(filePath);

	if (existingFile instanceof TFile) {
		const existing = await app.vault.read(existingFile);
		const updated = appendConversationToContent(existing, settings.sectionHeading, block);
		await app.vault.modify(existingFile, updated);
		return { path: existingFile.path, fallbackToStandalone: settings.writeMode === 'append' };
	}

	const frontmatter = [
		'---',
		`book: "${(thought.bookTitle || '').replace(/"/g, '\\"')}"`,
		`bookId: "${thought.bookId}"`,
		`author: "${(thought.author || '').replace(/"/g, '\\"')}"`,
		`type: reading-companion`,
		'---',
		'',
		`# ${thought.bookTitle} · 伴读对谈`,
		'',
		settings.sectionHeading.trim() || '## 伴读对谈',
		'',
		block,
		''
	].join('\n');

	await app.vault.create(filePath, frontmatter);
	return { path: filePath, fallbackToStandalone: settings.writeMode === 'append' };
}
