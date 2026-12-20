import { requestUrl } from 'obsidian';
import type { CompanionSettings } from './types';

export interface ChatCompletionMessage {
	role: 'system' | 'user' | 'assistant';
	content: string;
}

export function resolveChatCompletionsUrl(baseUrl: string): string {
	const normalized = baseUrl.trim().replace(/\/+$/, '');
	if (!normalized) {
		throw new Error('请先在设置中填写 AI 接口 Base URL');
	}
	if (normalized.endsWith('/chat/completions')) {
		return normalized;
	}
	return `${normalized}/chat/completions`;
}

export async function requestCompanionReply(
	settings: Pick<CompanionSettings, 'aiBaseUrl' | 'aiApiKey' | 'aiModel'>,
	messages: ChatCompletionMessage[]
): Promise<string> {
	if (!settings.aiApiKey.trim()) {
		throw new Error('尚未配置 AI API Key，请先在「Reading Companion」设置页填写后重试');
	}
	if (!settings.aiModel.trim()) {
		throw new Error('尚未配置 AI 模型名称，请先在设置页填写');
	}

	const endpoint = resolveChatCompletionsUrl(settings.aiBaseUrl);
	const resp = await requestUrl({
		url: endpoint,
		method: 'POST',
		throw: false,
		headers: {
			'Content-Type': 'application/json',
			Authorization: `Bearer ${settings.aiApiKey.trim()}`
		},
		body: JSON.stringify({
			model: settings.aiModel.trim(),
			messages,
			temperature: 0.7
		})
	});

	if (resp.status < 200 || resp.status >= 300) {
		const errText = resp.json?.error?.message || resp.text || `HTTP ${resp.status}`;
		throw new Error(`AI 接口请求失败（${resp.status}）：${errText}`);
	}

	const content = resp.json?.choices?.[0]?.message?.content;
	if (typeof content !== 'string' || !content.trim()) {
		throw new Error('AI 接口返回为空，请检查模型名称与接口兼容性');
	}

	return content.trim();
}
