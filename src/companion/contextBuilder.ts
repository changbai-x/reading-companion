import type {
	CompanionChatMessage,
	CompanionThought,
	PublicPeerReview
} from './types';

function formatTimestamp(seconds: number): string {
	if (!seconds || !Number.isFinite(seconds)) return '未知时间';
	const d = new Date(seconds * 1000);
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function buildDiscussionContext(
	thought: CompanionThought,
	peerReviews: PublicPeerReview[] = []
): string {
	const lines: string[] = [];
	const meta: string[] = [`《${thought.bookTitle}》`];
	if (thought.author) meta.push(thought.author);
	if (thought.chapterTitle) meta.push(thought.chapterTitle);

	lines.push(`**书籍与位置**：${meta.join(' · ')}`);
	lines.push(`**记录时间**：${formatTimestamp(thought.createTime)}`);

	if (thought.highlightText && thought.highlightText.trim()) {
		lines.push('');
		lines.push('**原文划线**：');
		lines.push(`> ${thought.highlightText.trim().replace(/\n/g, '\n> ')}`);
	}

	lines.push('');
	lines.push('**我的想法**：');
	lines.push(thought.thoughtText.trim());

	if (peerReviews.length > 0) {
		lines.push('');
		lines.push('**同一划线下的其他读者想法**：');
		peerReviews.forEach((peer, index) => {
			const likes = peer.likesCount > 0 ? `（${peer.likesCount} 赞）` : '';
			lines.push(`${index + 1}. **${peer.authorName}**${likes}：${peer.content.trim()}`);
		});
	}

	return lines.join('\n');
}

export function buildInitialDiscussionPrompt(
	thought: CompanionThought,
	peerReviews: PublicPeerReview[] = []
): string {
	return [
		'我刚在微信读书里写下了一段想法，想趁热和你聊聊：',
		'',
		buildDiscussionContext(thought, peerReviews),
		'',
		'请结合上面这段话接住我的想法，聊聊你的看法，最后抛给我一个好接话的追问。'
	].join('\n');
}

export function buildChatMessages(
	thought: CompanionThought,
	peerReviews: PublicPeerReview[],
	history: CompanionChatMessage[],
	systemPrompt: string
): { role: 'system' | 'user' | 'assistant'; content: string }[] {
	const messages: { role: 'system' | 'user' | 'assistant'; content: string }[] = [
		{ role: 'system', content: systemPrompt.trim() },
		{
			role: 'user',
			content: buildInitialDiscussionPrompt(thought, peerReviews)
		}
	];

	for (const msg of history) {
		messages.push({ role: msg.role, content: msg.content });
	}
	return messages;
}

export function buildShareableMarkdown(
	thought: CompanionThought,
	peerReviews: PublicPeerReview[],
	history: CompanionChatMessage[]
): string {
	const lines: string[] = [buildDiscussionContext(thought, peerReviews)];
	if (history.length > 0) {
		lines.push('');
		lines.push('**对谈记录**：');
		for (const msg of history) {
			const label = msg.role === 'user' ? '我' : 'AI 伴读';
			lines.push(`- **${label}**：${msg.content.trim()}`);
		}
	}
	return lines.join('\n');
}
