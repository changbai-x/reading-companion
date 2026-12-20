// Run: node --test tests/readingCompanion.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { transformSync } from 'esbuild';

function load(path, mocks = {}) {
	const module = { exports: {} };
	const code = transformSync(readFileSync(path, 'utf8'), {
		loader: 'ts',
		format: 'cjs',
		target: 'es2020'
	}).code;
	new Function('require', 'module', 'exports', code)(
		(name) => {
			if (!(name in mocks)) throw new Error(`Unexpected dependency: ${name}`);
			return mocks[name];
		},
		module,
		module.exports
	);
	return module.exports;
}

const tracker = load('src/companion/tracker.ts');
const contextBuilder = load('src/companion/contextBuilder.ts');
const aiClient = load('src/companion/aiClient.ts', {
	obsidian: { requestUrl: async () => { throw new Error('unused'); } }
});
const noteWriter = load('src/companion/noteWriter.ts', {
	obsidian: {
		App: class {},
		TFile: class {},
		TFolder: class {},
		normalizePath: (p) => p
	},
	'sanitize-filename': (name) => String(name).replace(/[\\/:*?"<>|]/g, '')
});

test('buildThoughtKey 优先使用 reviewId，缺少时回退到稳定哈希', () => {
	assert.equal(
		tracker.buildThoughtKey({ bookId: 'b1', reviewId: 'r9', createTime: 100, thoughtText: 'hi' }),
		'b1:r9'
	);
	const k1 = tracker.buildThoughtKey({ bookId: 'b1', createTime: 100, thoughtText: '同一段想法' });
	const k2 = tracker.buildThoughtKey({ bookId: 'b1', createTime: 100, thoughtText: '同一段想法' });
	const k3 = tracker.buildThoughtKey({ bookId: 'b1', createTime: 100, thoughtText: '另一段想法' });
	assert.equal(k1, k2);
	assert.notEqual(k1, k3);
});

test('filterFreshThoughts 正确执行时间窗口过滤、未处理过滤与倒序排列', () => {
	const now = 1_700_000_000;
	const thoughts = [
		{ key: 'old', bookId: '1', bookTitle: 'A', thoughtText: '旧想法', createTime: now - 10 * 86400 },
		{ key: 'done', bookId: '1', bookTitle: 'A', thoughtText: '已聊', createTime: now - 3600 },
		{ key: 'fresh1', bookId: '1', bookTitle: 'A', thoughtText: '最新', createTime: now - 60 },
		{ key: 'fresh2', bookId: '2', bookTitle: 'B', thoughtText: '较新', createTime: now - 7200 },
		{ key: 'empty', bookId: '2', bookTitle: 'B', thoughtText: '   ', createTime: now - 10 }
	];

	const unread = tracker.filterFreshThoughts(thoughts, {
		windowDays: 7,
		onlyUnprocessed: true,
		processedKeys: ['done'],
		nowSeconds: now
	});
	assert.deepEqual(unread.map((i) => i.key), ['fresh1', 'fresh2']);

	const allInWindow = tracker.filterFreshThoughts(thoughts, {
		windowDays: 7,
		onlyUnprocessed: false,
		processedKeys: ['done'],
		nowSeconds: now
	});
	assert.deepEqual(allInWindow.map((i) => i.key), ['fresh1', 'done', 'fresh2']);
	assert.equal(allInWindow[1].isProcessed, true);
});

test('markThoughtProcessed 支持去重与上限裁剪', () => {
	let keys = tracker.markThoughtProcessed(['a', 'b'], 'a', 3);
	assert.deepEqual(keys, ['b', 'a']);
	keys = tracker.markThoughtProcessed(keys, 'c', 3);
	keys = tracker.markThoughtProcessed(keys, 'd', 3);
	assert.deepEqual(keys, ['a', 'c', 'd']);
	assert.deepEqual(tracker.unmarkThoughtProcessed(keys, 'c'), ['a', 'd']);
});

test('contextBuilder 正确拼装原文划线、我的想法、公众想法与对话历史', () => {
	const thought = {
		key: 'b1:r1',
		bookId: 'b1',
		bookTitle: '三体',
		author: '刘慈欣',
		chapterTitle: '1 科学边界',
		highlightText: '给岁月以文明，而不是给文明以岁月。',
		thoughtText: '读到这句很有共鸣',
		createTime: 1_700_000_000
	};
	const peers = [
		{ reviewId: 'p1', authorName: '读者甲', likesCount: 42, content: '秩序与生命力的对照' }
	];
	const history = [
		{ role: 'assistant', content: '你觉得这句话放到前面剧情里怎么理解？', timestamp: 1_700_000_010 },
		{ role: 'user', content: '像是在提醒人类别只顾效率。', timestamp: 1_700_000_020 }
	];

	const messages = contextBuilder.buildChatMessages(thought, peers, history, '你是伴读朋友');
	assert.equal(messages[0].role, 'system');
	assert.match(messages[1].content, /《三体》 · 刘慈欣 · 1 科学边界/);
	assert.match(messages[1].content, /给岁月以文明/);
	assert.match(messages[1].content, /读到这句很有共鸣/);
	assert.match(messages[1].content, /\*\*读者甲\*\*（42 赞）/);
	assert.equal(messages.length, 4);

	const shared = contextBuilder.buildShareableMarkdown(thought, peers, history);
	assert.match(shared, /AI 伴读/);
	assert.match(shared, /别只顾效率/);
});

test('resolveChatCompletionsUrl 兼容不同 Base URL 格式并在空值时抛错', () => {
	assert.equal(
		aiClient.resolveChatCompletionsUrl('https://api.openai.com/v1'),
		'https://api.openai.com/v1/chat/completions'
	);
	assert.equal(
		aiClient.resolveChatCompletionsUrl('https://example.com/v1/'),
		'https://example.com/v1/chat/completions'
	);
	assert.equal(
		aiClient.resolveChatCompletionsUrl('https://example.com/v1/chat/completions'),
		'https://example.com/v1/chat/completions'
	);
	assert.throws(() => aiClient.resolveChatCompletionsUrl('   '), /Base URL/);
});

test('appendConversationToContent 支持新建小节与插入已有小节', () => {
	const block = '> [!quote] 伴读对谈 · 测试';

	const created = noteWriter.appendConversationToContent('# 书名\n\n正文', '## 伴读对谈', block);
	assert.match(created, /## 伴读对谈\n\n> \[!quote\] 伴读对谈 · 测试\n$/);

	const inserted = noteWriter.appendConversationToContent(
		'# 书名\n\n## 伴读对谈\n\n旧内容\n\n## 后续小节\n\n尾巴',
		'## 伴读对谈',
		block
	);
	assert.equal(
		inserted,
		'# 书名\n\n## 伴读对谈\n\n旧内容\n\n> [!quote] 伴读对谈 · 测试\n\n## 后续小节\n\n尾巴'
	);
});
