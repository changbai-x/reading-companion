import { App, Modal, Notice } from 'obsidian';
import { get } from 'svelte/store';
import { settingsStore } from '../settings';
import { requestCompanionReply } from './aiClient';
import {
	buildChatMessages,
	buildShareableMarkdown
} from './contextBuilder';
import { writeConversationToVault } from './noteWriter';
import { CompanionThoughtScanner } from './thoughtScanner';
import {
	filterFreshThoughts,
	markThoughtProcessed,
	unmarkThoughtProcessed
} from './tracker';
import type {
	CompanionChatMessage,
	CompanionSettings,
	CompanionThought,
	PublicPeerReview
} from './types';
import './companion.css';

function formatShortTime(seconds: number): string {
	if (!seconds) return '';
	const diff = Math.floor(Date.now() / 1000) - seconds;
	if (diff < 60) return '刚刚';
	if (diff < 3600) return `${Math.floor(diff / 60)} 分钟前`;
	if (diff < 86400) return `${Math.floor(diff / 3600)} 小时前`;
	const d = new Date(seconds * 1000);
	return `${d.getMonth() + 1}/${d.getDate()}`;
}

export class ReadingCompanionModal extends Modal {
	private allThoughts: CompanionThought[] = [];
	private filteredThoughts: CompanionThought[] = [];
	private selectedThought: CompanionThought | null = null;
	private peerReviewsByKey = new Map<string, PublicPeerReview[]>();
	private chatsByKey = new Map<string, CompanionChatMessage[]>();
	private loading = false;
	private loadingPeers = false;
	private replying = false;
	private statusMessage = '';

	private listPaneEl!: HTMLElement;
	private detailPaneEl!: HTMLElement;
	private statusEl!: HTMLElement;

	constructor(
		app: App,
		private readonly scanner: CompanionThoughtScanner
	) {
		super(app);
	}

	private getSettings(): CompanionSettings {
		return get(settingsStore).companion;
	}

	onOpen() {
		this.modalEl.addClass('rc-modal');
		const { contentEl } = this;
		contentEl.empty();

		const settings = this.getSettings();

		// 顶栏
		const header = contentEl.createDiv({ cls: 'rc-header' });
		header.createEl('h3', { cls: 'rc-header-title', text: '微信读书伴读 · 新鲜想法' });

		const actions = header.createDiv({ cls: 'rc-header-actions' });
		const onlyUnreadLabel = actions.createEl('label', { cls: 'rc-toggle-label' });
		const onlyUnreadCheckbox = onlyUnreadLabel.createEl('input', { type: 'checkbox' });
		onlyUnreadCheckbox.checked = settings.onlyUnprocessed;
		onlyUnreadLabel.appendText('仅看未对谈');
		onlyUnreadCheckbox.addEventListener('change', () => {
			settingsStore.actions.updateCompanionSettings({
				onlyUnprocessed: onlyUnreadCheckbox.checked
			});
			this.applyFilter();
			this.renderList();
			this.renderDetail();
		});

		const refreshBtn = actions.createEl('button', { text: '刷新想法' });
		refreshBtn.addEventListener('click', () => {
			void this.refreshThoughts();
		});

		// 主体双栏
		const body = contentEl.createDiv({ cls: 'rc-body' });
		this.listPaneEl = body.createDiv({ cls: 'rc-list-pane' });
		this.detailPaneEl = body.createDiv({ cls: 'rc-detail-pane' });

		// 底栏状态
		this.statusEl = contentEl.createDiv({ cls: 'rc-status-bar' });

		void this.refreshThoughts();
	}

	onClose() {
		this.contentEl.empty();
	}

	private setStatus(text: string) {
		this.statusMessage = text;
		if (this.statusEl) {
			this.statusEl.setText(text);
		}
	}

	private applyFilter() {
		const settings = this.getSettings();
		this.filteredThoughts = filterFreshThoughts(this.allThoughts, {
			windowDays: settings.windowDays,
			onlyUnprocessed: settings.onlyUnprocessed,
			processedKeys: settings.processedThoughtKeys
		});

		if (
			this.selectedThought &&
			!this.filteredThoughts.some((item) => item.key === this.selectedThought?.key)
		) {
			this.selectedThought = this.filteredThoughts[0] ?? null;
		} else if (!this.selectedThought && this.filteredThoughts.length > 0) {
			this.selectedThought = this.filteredThoughts[0];
		} else if (this.selectedThought) {
			const updated = this.filteredThoughts.find((i) => i.key === this.selectedThought?.key);
			if (updated) this.selectedThought = updated;
		}
	}

	private async refreshThoughts() {
		if (this.loading) return;
		this.loading = true;
		const settings = this.getSettings();
		this.setStatus('正在从微信读书拉取最近更新的想法...');
		this.renderList();

		try {
			const result = await this.scanner.scanRecentThoughts(settings.scanBookLimit);
			this.allThoughts = result.thoughts;
			this.applyFilter();
			const windowLabel =
				settings.windowDays > 0 ? `最近 ${settings.windowDays} 天` : '全部时间';
			const failTip =
				result.failedBookTitles.length > 0
					? `（${result.failedBookTitles.length} 本书拉取失败）`
					: '';
			this.setStatus(
				`已扫描 ${result.scannedBookCount} 本书，${windowLabel}筛选出 ${this.filteredThoughts.length} 条想法${failTip}`
			);

			if (this.selectedThought && settings.fetchPeerReviews) {
				void this.loadPeerReviews(this.selectedThought);
			}
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			this.setStatus(`拉取失败：${msg}`);
			new Notice(`伴读刷新失败：${msg}`);
		} finally {
			this.loading = false;
			this.renderList();
			this.renderDetail();
		}
	}

	private async loadPeerReviews(thought: CompanionThought, force = false) {
		if (this.loadingPeers) return;
		if (!force && this.peerReviewsByKey.has(thought.key)) return;
		if (!thought.chapterUid || !thought.range) return;

		this.loadingPeers = true;
		try {
			const limit = this.getSettings().peerReviewLimit;
			const peers = await this.scanner.fetchPeerReviewsForThought(thought, limit);
			this.peerReviewsByKey.set(thought.key, peers);
			if (this.selectedThought?.key === thought.key) {
				this.renderDetail();
			}
		} catch (err) {
			console.warn('[reading-companion] 拉取公众想法失败', err);
		} finally {
			this.loadingPeers = false;
		}
	}

	private renderList() {
		this.listPaneEl.empty();

		if (this.loading) {
			this.listPaneEl.createDiv({
				cls: 'rc-list-empty',
				text: '正在拉取新鲜想法...'
			});
			return;
		}

		if (this.filteredThoughts.length === 0) {
			this.listPaneEl.createDiv({
				cls: 'rc-list-empty',
				text: '当前筛选条件下没有新的想法。可以取消勾选「仅看未对谈」，或在设置中调大时间窗口。'
			});
			return;
		}

		for (const item of this.filteredThoughts) {
			const card = this.listPaneEl.createDiv({ cls: 'rc-thought-card' });
			if (this.selectedThought?.key === item.key) {
				card.addClass('is-selected');
			}

			const top = card.createDiv({ cls: 'rc-thought-card-top' });
			top.createSpan({ cls: 'rc-thought-book', text: item.bookTitle });

			const rightMeta = top.createSpan();
			if (item.isProcessed) {
				rightMeta.createSpan({ cls: 'rc-badge-done', text: '已对谈' });
				rightMeta.appendText(' ');
			}
			rightMeta.appendText(formatShortTime(item.createTime));

			card.createDiv({ cls: 'rc-thought-snippet', text: item.thoughtText });

			card.addEventListener('click', () => {
				this.selectedThought = item;
				this.renderList();
				this.renderDetail();
				if (this.getSettings().fetchPeerReviews) {
					void this.loadPeerReviews(item);
				}
			});
		}
	}

	private renderDetail() {
		this.detailPaneEl.empty();
		const thought = this.selectedThought;
		if (!thought) {
			this.detailPaneEl.createDiv({
				cls: 'rc-list-empty',
				text: '请在左侧选择一条想法开始伴读对谈。'
			});
			return;
		}

		const scroll = this.detailPaneEl.createDiv({ cls: 'rc-detail-scroll' });
		const contextBox = scroll.createDiv({ cls: 'rc-context-box' });

		const metaParts = [`《${thought.bookTitle}》`];
		if (thought.author) metaParts.push(thought.author);
		if (thought.chapterTitle) metaParts.push(thought.chapterTitle);
		contextBox.createDiv({ cls: 'rc-context-meta', text: metaParts.join(' · ') });

		if (thought.highlightText && thought.highlightText.trim()) {
			contextBox.createDiv({
				cls: 'rc-highlight-quote',
				text: thought.highlightText.trim()
			});
		}

		const myThoughtEl = contextBox.createDiv();
		myThoughtEl.createEl('strong', { text: '我的想法：' });
		myThoughtEl.appendText(thought.thoughtText);

		const peers = this.peerReviewsByKey.get(thought.key) ?? [];
		if (peers.length > 0) {
			const peerBox = contextBox.createDiv({ cls: 'rc-peer-list' });
			peerBox.createEl('strong', { text: '同一划线下的其他读者想法：' });
			for (const peer of peers) {
				const likes = peer.likesCount > 0 ? `（${peer.likesCount} 赞）` : '';
				peerBox.createDiv({
					cls: 'rc-peer-item',
					text: `${peer.authorName}${likes}：${peer.content}`
				});
			}
		} else if (thought.chapterUid && thought.range) {
			const peerActions = contextBox.createDiv({ cls: 'rc-peer-list' });
			const loadPeerBtn = peerActions.createEl('button', {
				text: this.loadingPeers ? '加载中...' : '拉取同划线公众想法'
			});
			loadPeerBtn.disabled = this.loadingPeers;
			loadPeerBtn.addEventListener('click', () => {
				void this.loadPeerReviews(thought, true);
			});
		}

		// 对话历史
		const history = this.chatsByKey.get(thought.key) ?? [];
		const chatList = scroll.createDiv({ cls: 'rc-chat-list' });
		for (const msg of history) {
			const bubble = chatList.createDiv({
				cls: `rc-chat-msg ${msg.role === 'user' ? 'is-user' : 'is-assistant'}`
			});
			bubble.setText(msg.content);
		}

		// 输入与操作区
		const composer = this.detailPaneEl.createDiv({ cls: 'rc-composer' });
		const inputEl = composer.createEl('textarea', {
			attr: {
				placeholder:
					history.length === 0
						? '直接点「开始 AI 对谈」让 AI 接住你的想法，或先补充一句你想聊的问题...'
						: '继续追问或回应 AI...'
			}
		});

		const actionRow = composer.createDiv({ cls: 'rc-action-row' });
		const leftGroup = actionRow.createDiv({ cls: 'rc-action-group' });
		const rightGroup = actionRow.createDiv({ cls: 'rc-action-group' });

		const sendBtn = leftGroup.createEl('button', {
			cls: 'mod-cta',
			text: this.replying
				? '思考中...'
				: history.length === 0
					? '开始 AI 对谈'
					: '继续发送'
		});
		sendBtn.disabled = this.replying;
		sendBtn.addEventListener('click', () => {
			void this.handleSend(thought, inputEl.value);
		});

		const copyBtn = leftGroup.createEl('button', { text: '复制上下文' });
		copyBtn.addEventListener('click', () => {
			const md = buildShareableMarkdown(thought, peers, history);
			void navigator.clipboard.writeText(md).then(
				() => new Notice('已复制上下文与对谈记录到剪贴板'),
				() => new Notice('复制失败，请检查剪贴板权限')
			);
		});

		const writeBtn = rightGroup.createEl('button', { text: '写入笔记' });
		writeBtn.addEventListener('click', () => {
			void this.handleWriteNote(thought, peers, history);
		});

		const markBtn = rightGroup.createEl('button', {
			text: thought.isProcessed ? '取消已对谈' : '标记已对谈'
		});
		markBtn.addEventListener('click', () => {
			const currentKeys = this.getSettings().processedThoughtKeys;
			const nextKeys = thought.isProcessed
				? unmarkThoughtProcessed(currentKeys, thought.key)
				: markThoughtProcessed(currentKeys, thought.key);
			settingsStore.actions.updateCompanionSettings({ processedThoughtKeys: nextKeys });
			this.applyFilter();
			this.renderList();
			this.renderDetail();
		});
	}

	private async handleSend(thought: CompanionThought, userExtra: string) {
		if (this.replying) return;
		const settings = this.getSettings();
		const history = [...(this.chatsByKey.get(thought.key) ?? [])];
		const trimmed = userExtra.trim();
		const peers = this.peerReviewsByKey.get(thought.key) ?? [];

		if (trimmed) {
			history.push({ role: 'user', content: trimmed, timestamp: Math.floor(Date.now() / 1000) });
			this.chatsByKey.set(thought.key, history);
		}

		this.replying = true;
		this.setStatus('正在请求 AI 回复...');
		this.renderDetail();

		try {
			const messages = buildChatMessages(thought, peers, history, settings.aiSystemPrompt);
			const reply = await requestCompanionReply(settings, messages);
			history.push({
				role: 'assistant',
				content: reply,
				timestamp: Math.floor(Date.now() / 1000)
			});
			this.chatsByKey.set(thought.key, history);
			this.setStatus('AI 已回复，可继续追问或写入读书笔记');
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			this.setStatus(`对话失败：${msg}`);
			new Notice(msg, 6000);
		} finally {
			this.replying = false;
			this.renderDetail();
		}
	}

	private async handleWriteNote(
		thought: CompanionThought,
		peers: PublicPeerReview[],
		history: CompanionChatMessage[]
	) {
		const settings = this.getSettings();
		try {
			const result = await writeConversationToVault(
				this.app,
				thought,
				peers,
				history,
				settings
			);
			const nextKeys = markThoughtProcessed(settings.processedThoughtKeys, thought.key);
			settingsStore.actions.updateCompanionSettings({ processedThoughtKeys: nextKeys });
			this.applyFilter();
			this.renderList();
			this.renderDetail();

			const suffix = result.fallbackToStandalone ? '（未找到原书籍笔记，已新建独立对谈笔记）' : '';
			new Notice(`已写入：${result.path}${suffix}`);
			this.setStatus(`已写入 ${result.path} 并标记为已对谈`);
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			new Notice(`写入笔记失败：${msg}`);
			this.setStatus(`写入失败：${msg}`);
		}
	}
}
