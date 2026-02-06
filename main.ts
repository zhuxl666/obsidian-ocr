import {
	Plugin,
	Notice,
	Editor,
	MarkdownView,
	requestUrl,
} from "obsidian";
import {
	LatexOcrSettings,
	LatexOcrSettingTab,
	DEFAULT_SETTINGS,
	OcrProvider,
	FormulaMode,
} from "./settings";

interface OcrResult {
	latex: string;
	confidence?: number;
}

interface PendingCleanup {
	originalText: string;
	position: { line: number; ch: number };
	timeoutId: number;
}

export default class LatexOcrPlugin extends Plugin {
	settings: LatexOcrSettings;
	private isProcessing = false;
	private pendingCleanups = new Map<number, PendingCleanup>();

	async onload() {
		await this.loadSettings();

		this.addSettingTab(new LatexOcrSettingTab(this.app, this));

		this.registerDomEvent(document, "paste", this.handlePaste.bind(this));

		// 构建快捷键配置
		const modifierMap: { [key: string]: 'Ctrl' | 'Shift' | 'Alt' | 'Mod' } = {
			'Ctrl': 'Ctrl',
			'Shift': 'Shift', 
			'Alt': 'Alt',
			'Cmd': 'Mod',
			'Mod': 'Mod'
		};
		
		const modifierStrs = this.settings.hotkeyModifier.split('+');
		const modifiers = modifierStrs.map(m => modifierMap[m.trim()] || 'Ctrl').filter((m): m is ('Ctrl' | 'Shift' | 'Alt' | 'Mod') => 
			['Ctrl', 'Shift', 'Alt', 'Mod'].includes(m)
		);
		
		this.addCommand({
			id: "recognize-clipboard-latex",
			name: "识别剪贴板公式",
			hotkeys: [{ modifiers: modifiers, key: this.settings.hotkeyKey }],
			editorCallback: async (editor: Editor) => {
				await this.recognizeFromClipboard(editor);
			},
		});

		this.addCommand({
			id: "toggle-auto-recognition",
			name: "切换自动识别",
			callback: async () => {
				this.settings.autoRecognize = !this.settings.autoRecognize;
				await this.saveSettings();
				new Notice(
					`自动识别已${this.settings.autoRecognize ? "开启" : "关闭"}`
				);
			},
		});

		console.log("LaTeX OCR 插件已加载");
	}

	onunload() {
		console.log("LaTeX OCR 插件已卸载");
	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}

	private async handlePaste(evt: ClipboardEvent) {
		if (!this.settings.autoRecognize || this.isProcessing) {
			return;
		}

		const items = evt.clipboardData?.items;
		if (!items) return;

		let imageItem: DataTransferItem | null = null;
		for (let i = 0; i < items.length; i++) {
			if (items[i].type.indexOf("image") !== -1) {
				imageItem = items[i];
				break;
			}
		}

		if (!imageItem) return;

		const activeView = this.app.workspace.getActiveViewOfType(MarkdownView);
		if (!activeView) return;

		const editor = activeView.editor;
		if (!editor) return;

		evt.preventDefault();
		evt.stopPropagation();

		this.isProcessing = true;
		const loadingNotice = this.settings.showNotification
			? new Notice("正在识别公式...", 0)
			: null;

		try {
			const blob = imageItem.getAsFile();
			if (!blob) throw new Error("无法获取图片文件");

			const base64 = await this.blobToBase64(blob);
			const result = await this.recognizeFormula(base64);

			if (result) {
				const textToPaste = this.settings.pasteRawResult ? result.latex : this.formatLatex(result.latex);
				
				// 粘贴内容
				editor.replaceSelection(textToPaste);
				
				// 获取粘贴后的光标位置
				const cursorAfter = editor.getCursor();
				
				// 如果启用了延迟清理，设置定时任务
				console.log(`[LaTeX OCR] delayCleanup=${this.settings.delayCleanup}, pasteRawResult=${this.settings.pasteRawResult}`);
				if (this.settings.delayCleanup && !this.settings.pasteRawResult) {
					const cleanupId = Date.now();
					console.log(`[LaTeX OCR] 设置延迟清理任务 #${cleanupId}，${this.settings.cleanupDelay}ms 后执行`);
					
					const timeoutId = window.setTimeout(() => {
						console.log(`[LaTeX OCR] 执行延迟清理任务 #${cleanupId}`);
						this.performDelayedCleanup(editor, cleanupId, cursorAfter, textToPaste);
					}, this.settings.cleanupDelay);
					
					this.pendingCleanups.set(cleanupId, {
						originalText: textToPaste,
						position: cursorAfter,
						timeoutId: timeoutId
					});
				}

				if (this.settings.showNotification) {
					loadingNotice?.hide();
					new Notice("公式识别成功！", 3000);
				}
			}
		} catch (error) {
			console.error("识别失败:", error);
			if (this.settings.showNotification) {
				loadingNotice?.hide();
				new Notice(`识别失败: ${error.message}`, 5000);
			}
		} finally {
			this.isProcessing = false;
		}
	}

	private async recognizeFromClipboard(editor: Editor) {
		if (this.isProcessing) {
			new Notice("正在处理中，请稍候...", 3000);
			return;
		}

		console.log("[LaTeX OCR] 开始读取剪贴板...");
		
		// 方法1: 尝试使用 navigator.clipboard.read()
		try {
			if (navigator.clipboard && navigator.clipboard.read) {
				console.log("[LaTeX OCR] 尝试使用 Clipboard API...");
				const clipboardItems = await navigator.clipboard.read();
				console.log("[LaTeX OCR] 剪贴板项目数:", clipboardItems.length);
				
				for (let i = 0; i < clipboardItems.length; i++) {
					const item = clipboardItems[i];
					console.log(`[LaTeX OCR] 项目 ${i} 类型:`, item.types);
					
					for (const type of item.types) {
						console.log(`[LaTeX OCR] 检查类型: ${type}`);
						if (type.startsWith("image/")) {
							console.log("[LaTeX OCR] 找到图片类型:", type);
							await this.processImageItem(item, type, editor);
							return;
						}
					}
				}
			}
		} catch (error) {
			console.log("[LaTeX OCR] Clipboard API 失败:", error.message);
		}

		// 方法2: 尝试使用 Electron 的 clipboard API (如果在 Obsidian 桌面版)
		try {
			// @ts-ignore
			if (window.require) {
				// @ts-ignore
				const { clipboard } = window.require('electron');
				if (clipboard) {
					console.log("[LaTeX OCR] 尝试使用 Electron clipboard...");
					const image = clipboard.readImage();
					if (!image.isEmpty()) {
						console.log("[LaTeX OCR] Electron 找到图片");
						const dataUrl = image.toDataURL();
						await this.processBase64Image(dataUrl, editor);
						return;
					}
				}
			}
		} catch (error) {
			console.log("[LaTeX OCR] Electron clipboard 失败:", error.message);
		}

		// 方法3: 提示用户手动粘贴图片
		console.log("[LaTeX OCR] 所有方法都失败");
		new Notice("无法读取剪贴板图片。请尝试：1. 使用 Ctrl+V 直接粘贴 2. 确保复制的是图片文件", 5000);
	}

	private async processImageItem(item: ClipboardItem, type: string, editor: Editor) {
		this.isProcessing = true;
		const loadingNotice = this.settings.showNotification
			? new Notice("正在识别公式...", 0)
			: null;

		try {
			const blob = await item.getType(type);
			console.log("[LaTeX OCR] 获取到 blob:", blob.size, "bytes");
			const base64 = await this.blobToBase64(blob);
			console.log("[LaTeX OCR] 转换为 base64, 长度:", base64.length);
			const result = await this.recognizeFormula(base64);

			if (result) {
				const textToPaste = this.settings.pasteRawResult ? result.latex : this.formatLatex(result.latex);
				const cursorBefore = editor.getCursor();
				
				// 粘贴内容
				editor.replaceSelection(textToPaste);
				
				// 获取粘贴后的光标位置
				const cursorAfter = editor.getCursor();
				
				// 如果启用了延迟清理，设置定时任务
				console.log(`[LaTeX OCR] processImageItem: delayCleanup=${this.settings.delayCleanup}, pasteRawResult=${this.settings.pasteRawResult}`);
				if (this.settings.delayCleanup && !this.settings.pasteRawResult) {
					const cleanupId = Date.now();
					console.log(`[LaTeX OCR] 设置延迟清理任务 #${cleanupId}，${this.settings.cleanupDelay}ms 后执行`);
					
					const timeoutId = window.setTimeout(() => {
						console.log(`[LaTeX OCR] 执行延迟清理任务 #${cleanupId}`);
						this.performDelayedCleanup(editor, cleanupId, cursorAfter, textToPaste);
					}, this.settings.cleanupDelay);
					
					this.pendingCleanups.set(cleanupId, {
						originalText: textToPaste,
						position: cursorAfter,
						timeoutId: timeoutId
					});
				}

				if (this.settings.showNotification) {
					loadingNotice?.hide();
					new Notice("公式识别成功！", 3000);
				}
			}
		} catch (error) {
			console.error("[LaTeX OCR] 处理图片失败:", error);
			if (this.settings.showNotification) {
				loadingNotice?.hide();
				new Notice(`识别失败: ${error.message}`, 5000);
			}
		} finally {
			this.isProcessing = false;
		}
	}

	private async processBase64Image(base64Image: string, editor: Editor) {
		this.isProcessing = true;
		const loadingNotice = this.settings.showNotification
			? new Notice("正在识别公式...", 0)
			: null;

		try {
			const result = await this.recognizeFormula(base64Image);

			if (result) {
				const textToPaste = this.settings.pasteRawResult ? result.latex : this.formatLatex(result.latex);
				const cursorAfter = editor.getCursor();
				
				editor.replaceSelection(textToPaste);
				
				// 添加延迟清理
				console.log(`[LaTeX OCR] processBase64Image: delayCleanup=${this.settings.delayCleanup}, pasteRawResult=${this.settings.pasteRawResult}`);
				if (this.settings.delayCleanup && !this.settings.pasteRawResult) {
					const cleanupId = Date.now();
					const timeoutId = window.setTimeout(() => {
						this.performDelayedCleanup(editor, cleanupId, cursorAfter, textToPaste);
					}, this.settings.cleanupDelay);
					
					this.pendingCleanups.set(cleanupId, {
						originalText: textToPaste,
						position: cursorAfter,
						timeoutId: timeoutId
					});
				}

				if (this.settings.showNotification) {
					loadingNotice?.hide();
					new Notice("公式识别成功！", 3000);
				}
			}
		} catch (error) {
			console.error("[LaTeX OCR] 处理图片失败:", error);
			if (this.settings.showNotification) {
				loadingNotice?.hide();
				new Notice(`识别失败: ${error.message}`, 5000);
			}
		} finally {
			this.isProcessing = false;
		}
	}

	private async recognizeFormula(base64Image: string): Promise<OcrResult | null> {
		switch (this.settings.ocrProvider) {
			case OcrProvider.ALIYUN:
				return await this.recognizeWithAliyun(base64Image);
			case OcrProvider.BAIDU:
				return await this.recognizeWithBaidu(base64Image);
			case OcrProvider.AISTUDIO:
				return await this.recognizeWithAiStudio(base64Image);
			default:
				throw new Error("未知的 OCR 提供商");
		}
	}

	private async recognizeWithAliyun(base64Image: string): Promise<OcrResult> {
		const { aliyunAccessKeyId, aliyunAccessKeySecret } = this.settings;

		if (!aliyunAccessKeyId || !aliyunAccessKeySecret) {
			throw new Error("请先配置阿里云的 AccessKey");
		}

		const endpoint = "https://ocr-api.cn-hangzhou.aliyuncs.com";
		const apiVersion = "2021-07-07";
		const action = "RecognizeEduFormula";

		const base64Data = base64Image.replace(/^data:image\/\w+;base64,/, "");

		const body = {
			body: base64Data,
		};

		const response = await fetch(`${endpoint}/?Action=${action}&Version=${apiVersion}`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"x-acs-action": action,
				"x-acs-version": apiVersion,
				"Authorization": `acs ${aliyunAccessKeyId}`,
			},
			body: JSON.stringify(body),
		});

		if (!response.ok) {
			const error = await response.text();
			throw new Error(`阿里云 API 错误: ${error}`);
		}

		const data = await response.json();
		
		if (data.Data && data.Data.content) {
			return {
				latex: data.Data.content,
				confidence: data.Data.probability,
			};
		}

		throw new Error("无法解析识别结果");
	}

	private async recognizeWithBaidu(base64Image: string): Promise<OcrResult> {
		const { baiduApiKey, baiduSecretKey } = this.settings;

		if (!baiduApiKey || !baiduSecretKey) {
			throw new Error("请先配置百度云的 API Key 和 Secret Key");
		}

		const tokenResponse = await fetch(
			`https://aip.baidubce.com/oauth/2.0/token?grant_type=client_credentials&client_id=${baiduApiKey}&client_secret=${baiduSecretKey}`,
			{
				method: "POST",
				headers: {
					"Content-Type": "application/json",
				},
			}
		);

		if (!tokenResponse.ok) {
			throw new Error("获取百度云 access token 失败");
		}

		const tokenData = await tokenResponse.json();
		const accessToken = tokenData.access_token;

		const base64Data = base64Image.replace(/^data:image\/\w+;base64,/, "");

		const submitResponse = await fetch(
			`https://aip.baidubce.com/rest/2.0/brain/online/v2/paddle-vl-parser/task/submit?access_token=${accessToken}`,
			{
				method: "POST",
				headers: {
					"Content-Type": "application/x-www-form-urlencoded",
				},
				body: new URLSearchParams({
					image: base64Data,
					pdf_file_num: "1",
					ret_markdown: "true",
				}),
			}
		);

		if (!submitResponse.ok) {
			throw new Error("提交百度云识别任务失败");
		}

		const submitData = await submitResponse.json();
		
		if (submitData.error_code !== 0) {
			throw new Error(`百度云 API 错误: ${submitData.error_msg}`);
		}

		const taskId = submitData.result.task_id;

		return await this.pollBaiduResult(accessToken, taskId);
	}

	private async recognizeWithAiStudio(base64Image: string): Promise<OcrResult> {
		const { aistudioApiUrl, aistudioToken } = this.settings;

		if (!aistudioApiUrl || !aistudioToken) {
			throw new Error("请先配置 AI Studio 的 API URL 和 Access Token");
		}

		// 移除 base64 前缀
		const base64Data = base64Image.replace(/^data:image\/\w+;base64,/, "");

		// 构建请求体
		const payload = {
			file: base64Data,
			fileType: 1, // 1 表示图片
			useDocOrientationClassify: false,
			useDocUnwarping: false,
			useChartRecognition: false,
		};

		console.log("[LaTeX OCR] 发送请求到 AI Studio...");

		try {
			// 使用 Obsidian 的 requestUrl API 绕过 CORS 限制
			const response = await requestUrl({
				url: aistudioApiUrl,
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"Authorization": `token ${aistudioToken}`,
				},
				body: JSON.stringify(payload),
				throw: false, // 不要自动抛出错误，我们自己处理
			});

			console.log("[LaTeX OCR] 响应状态:", response.status);

			if (response.status !== 200) {
				const errorText = typeof response.text === 'string' ? response.text : JSON.stringify(response.json);
				throw new Error(`AI Studio API 错误 (${response.status}): ${errorText}`);
			}

			const data = response.json;
			console.log("[LaTeX OCR] 响应数据:", data);

			if (!data.result || !data.result.layoutParsingResults || data.result.layoutParsingResults.length === 0) {
				throw new Error("无法解析识别结果");
			}

			// 提取第一个结果的 markdown 文本
			const firstResult = data.result.layoutParsingResults[0];
			const markdownText = firstResult.markdown?.text || "";
			console.log("[LaTeX OCR] Markdown 文本:", markdownText.substring(0, 200));

			// 返回完整的 markdown 文本
			// 用户可以通过 "直接粘贴原文" 设置决定是否保留完整 markdown
			return {
				latex: markdownText,
			};
		} catch (error) {
			console.error("[LaTeX OCR] 请求失败:", error);
			throw error;
		}
	}

	private async pollBaiduResult(accessToken: string, taskId: string, maxAttempts = 30): Promise<OcrResult> {
		const pollInterval = 2000;

		for (let attempt = 0; attempt < maxAttempts; attempt++) {
			await new Promise((resolve) => setTimeout(resolve, pollInterval));

			const response = await fetch(
				`https://aip.baidubce.com/rest/2.0/brain/online/v2/paddle-vl-parser/task/query?access_token=${accessToken}`,
				{
					method: "POST",
					headers: {
						"Content-Type": "application/x-www-form-urlencoded",
					},
					body: new URLSearchParams({
						task_id: taskId,
					}),
				}
			);

			if (!response.ok) {
				continue;
			}

			const data = await response.json();

			if (data.error_code !== 0) {
				throw new Error(`查询任务失败: ${data.error_msg}`);
			}

			const result = data.result;

			if (result.status === "success") {
				if (result.markdown_url) {
					const markdownResponse = await fetch(result.markdown_url);
					const markdown = await markdownResponse.text();
					const latex = this.extractLatexFromMarkdown(markdown);
					return { latex };
				}
				
				throw new Error("识别成功但无法获取结果");
			} else if (result.status === "failed") {
				throw new Error(`识别任务失败: ${result.task_error || "未知错误"}`);
			}
		}

		throw new Error("识别超时，请稍后重试");
	}

	private extractLatexFromMarkdown(markdown: string): string {
		// 首先尝试提取被 $$...$$ 包裹的块级公式
		const blockMatch = markdown.match(/\$\$([\s\S]*?)\$\$/);
		if (blockMatch) {
			return blockMatch[1].trim();
		}

		// 尝试提取被 $...$ 包裹的行内公式
		const inlineMatch = markdown.match(/\$([^\$]+)\$/);
		if (inlineMatch) {
			return inlineMatch[1].trim();
		}

		// 如果没有找到 $ 包裹，尝试识别纯 LaTeX 代码（以 \ 开头）
		const lines = markdown.split('\n');
		const latexLines: string[] = [];
		let inLatexBlock = false;
		
		for (const line of lines) {
			const trimmedLine = line.trim();
			
			// 跳过 markdown 标题和标记
			if (trimmedLine.startsWith('#') || trimmedLine.startsWith('*') || 
			    trimmedLine.startsWith('-') || trimmedLine === '') {
				continue;
			}
			
			// 检查是否是 LaTeX 代码（包含 \ 命令）
			if (trimmedLine.includes('\\') || 
			    /^[a-zA-Z0-9\s\+\-\*\/\=\_\^\{\}\(\)\[\]]+$/.test(trimmedLine)) {
				latexLines.push(trimmedLine);
			}
		}
		
		if (latexLines.length > 0) {
			return latexLines.join(' \\ ').trim();
		}

		// 最后尝试：返回清理后的全部文本
		return markdown
			.replace(/```[\s\S]*?```/g, "")
			.replace(/`([^`]+)`/g, "$1")
			.replace(/^[\s\S]*?\n={3,}\n/g, "")  // 移除 frontmatter
			.replace(/[#\*\-_\[\]\(\)\|]/g, "")
			.trim();
	}

	private formatLatex(latex: string): string {
		let cleaned = latex.trim();
		
		cleaned = cleaned.replace(/^```[\\s\\S]*?\\n/, "").replace(/\\n```$/, "");
		cleaned = cleaned.replace(/^`/, "").replace(/`$/, "");
		
		// 检查是否已经有 $ 或 $$ 包裹
		const hasBlockWrapper = cleaned.startsWith("$$") && cleaned.endsWith("$$");
		const hasInlineWrapper = !hasBlockWrapper && cleaned.startsWith("$") && cleaned.endsWith("$");
		
		switch (this.settings.formulaMode) {
			case FormulaMode.INLINE:
				if (hasBlockWrapper) {
					// 如果是 $$...$$，转换为 $...$
					return `$${cleaned.slice(2, -2)}$`;
				}
				if (hasInlineWrapper) {
					return cleaned; // 已经有 $...$
				}
				return `$${cleaned}$`;
				
			case FormulaMode.BLOCK:
				if (hasBlockWrapper) {
					return cleaned; // 已经有 $$...$$
				}
				if (hasInlineWrapper) {
					// 如果是 $...$，转换为 $$...$$
					return `$$${cleaned.slice(1, -1)}$$`;
				}
				return `$$${cleaned}$$`;
				
			case FormulaMode.AUTO:
			default:
				if (hasBlockWrapper || hasInlineWrapper) {
					return cleaned; // 已经有包裹，直接返回
				}
				return this.autoFormatLatex(cleaned);
		}
	}

	private autoFormatLatex(latex: string): string {
		// 检查是否已经有包裹
		if ((latex.startsWith("$$") && latex.endsWith("$$")) ||
		    (latex.startsWith("$") && latex.endsWith("$"))) {
			return latex;
		}
		
		const blockIndicators = [
			/\\\\\\s*$/m,
			/&/m,
			/\\begin\\{/,
			/\\end\\{/,
			/\\(frac|sum|int|prod|lim|matrix|pmatrix|bmatrix|cases)/,
			/[_^]\\{[^}]*\\}/,
			/\\(left|right)/,
			/\\\\/,
		];

		const isBlock = blockIndicators.some((pattern) => pattern.test(latex));
		
		if (isBlock || latex.length > this.settings.inlineThreshold) {
			return `$$${latex}$$`;
		}

		return `$${latex}$`;
	}

	private blobToBase64(blob: Blob): Promise<string> {
		return new Promise((resolve, reject) => {
			const reader = new FileReader();
			reader.onloadend = () => {
				if (typeof reader.result === "string") {
					resolve(reader.result);
				} else {
					reject(new Error("无法读取图片"));
				}
			};
			reader.onerror = reject;
			reader.readAsDataURL(blob);
		});
	}

	/**
	 * 执行延迟清理
	 */
	private performDelayedCleanup(
		editor: Editor,
		cleanupId: number,
		originalPosition: { line: number; ch: number },
		originalText: string
	): void {
		console.log(`[LaTeX OCR] 开始执行清理 #${cleanupId}`);
		console.log(`[LaTeX OCR] 原始文本长度: ${originalText.length}`);
		console.log(`[LaTeX OCR] 原始文本前100字符: ${originalText.substring(0, 100)}`);
		
		const pending = this.pendingCleanups.get(cleanupId);
		if (!pending) {
			console.log(`[LaTeX OCR] 找不到 pending 任务 #${cleanupId}`);
			return;
		}

		// 查找编辑器中的原始文本
		const docContent = editor.getValue();
		const searchText = originalText;
		const startOffset = editor.posToOffset(originalPosition);
		
		console.log(`[LaTeX OCR] 光标位置: line=${originalPosition.line}, ch=${originalPosition.ch}`);
		console.log(`[LaTeX OCR] startOffset: ${startOffset}`);
		console.log(`[LaTeX OCR] docContent.length: ${docContent.length}`);
		
		// 在光标位置附近查找文本（前后各扩展一些范围）
		const searchStart = Math.max(0, startOffset - originalText.length);
		const searchEnd = Math.min(docContent.length, startOffset + originalText.length * 2);
		const searchRange = docContent.substring(searchStart, searchEnd);
		
		console.log(`[LaTeX OCR] searchStart: ${searchStart}, searchEnd: ${searchEnd}`);
		console.log(`[LaTeX OCR] searchRange.length: ${searchRange.length}`);
		
		const indexInRange = searchRange.indexOf(searchText);
		console.log(`[LaTeX OCR] indexInRange: ${indexInRange}`);
		
		if (indexInRange === -1) {
			console.log("[LaTeX OCR] 找不到原始文本，可能已被用户编辑，取消清理");
			console.log(`[LaTeX OCR] searchRange 前200字符: ${searchRange.substring(0, 200)}`);
			this.pendingCleanups.delete(cleanupId);
			return;
		}
		
		const index = searchStart + indexInRange;
		console.log(`[LaTeX OCR] 找到文本位置: ${index}`);

		// 清理公式中的空格
		const cleanedText = this.cleanupFormulaSpaces(originalText);
		console.log(`[LaTeX OCR] 清理后文本长度: ${cleanedText.length}`);
		
		if (cleanedText === originalText) {
			console.log("[LaTeX OCR] 没有需要清理的内容");
			this.pendingCleanups.delete(cleanupId);
			return;
		}

		// 替换文本
		const from = editor.offsetToPos(index);
		const to = editor.offsetToPos(index + searchText.length);
		
		console.log(`[LaTeX OCR] 替换范围: from(${from.line},${from.ch}) to(${to.line},${to.ch})`);
		
		editor.replaceRange(cleanedText, from, to);
		this.pendingCleanups.delete(cleanupId);
		
		if (this.settings.showNotification) {
			new Notice("✅ 已自动优化公式格式", 2000);
		}
		
		console.log("[LaTeX OCR] 延迟清理完成");
	}

	/**
	 * 清理公式中的空格（O(n) 算法）
	 * $ a $ -> $a$
	 */
	private cleanupFormulaSpaces(text: string): string {
		console.log(`[LaTeX OCR] cleanupFormulaSpaces 输入: "${text.substring(0, 50)}..."`);
		
		let result = '';
		let inInlineFormula = false;
		let formulaContent = '';
		let lastDollarIndex = -1;
		
		for (let i = 0; i < text.length; i++) {
			if (text[i] === '$') {
				// 检查是否是块级公式 $$
				if (i + 1 < text.length && text[i + 1] === '$') {
					// 跳过块级公式，原样保留
					if (inInlineFormula) {
						// 结束当前行内公式
						result += '$' + formulaContent.trim() + '$';
						formulaContent = '';
						inInlineFormula = false;
					}
					
					// 找到块级公式的结束
					const endIndex = text.indexOf('$$', i + 2);
					if (endIndex !== -1) {
						result += text.substring(i, endIndex + 2);
						i = endIndex + 1;
						continue;
					}
				}
				
				if (!inInlineFormula) {
					// 进入行内公式
					inInlineFormula = true;
					formulaContent = '';
					lastDollarIndex = i;
				} else {
					// 退出行内公式，添加清理后的内容
					result += '$' + formulaContent.trim() + '$';
					formulaContent = '';
					inInlineFormula = false;
				}
			} else if (inInlineFormula) {
				// 在行内公式中，跳过空格，保留其他字符
				formulaContent += text[i];
			} else {
				// 不在公式中，直接保留
				result += text[i];
			}
		}
		
		// 处理未闭合的行内公式
		if (inInlineFormula && formulaContent) {
			result += '$' + formulaContent.trim() + '$';
		}
		
		return result;
	}
}
