import { App, Notice, PluginSettingTab, Setting } from "obsidian";
import LatexOcrPlugin from "./main";

export enum OcrProvider {
	ALIYUN = "aliyun",
	BAIDU = "baidu",
	AISTUDIO = "aistudio",
}

export enum FormulaMode {
	AUTO = "auto",
	INLINE = "inline",
	BLOCK = "block",
}

export enum PasteMode {
	DIRECT_RAW = "direct_raw",
	CLEAN_THEN_PASTE = "clean_then_paste",
	PASTE_THEN_CLEAN = "paste_then_clean",
	FORMATTED = "formatted",
}

export interface LatexOcrSettings {
	ocrProvider: OcrProvider;
	// 阿里云设置
	aliyunAccessKeyId: string;
	aliyunAccessKeySecret: string;
	// 百度云设置
	baiduApiKey: string;
	baiduSecretKey: string;
	// AI Studio 设置
	aistudioApiUrl: string;
	aistudioToken: string;
	// 通用设置
	formulaMode: FormulaMode;
	autoRecognize: boolean;
	showNotification: boolean;
	// 粘贴模式设置
	pasteMode: PasteMode; // 粘贴模式
	cleanupDelay: number; // 延迟清理的延迟时间（毫秒）
	// 快捷键设置
	hotkeyModifier: string; // Ctrl, Alt, Cmd (macOS)
	hotkeyKey: string; // l, o, r 等
	// 高级设置
	inlineThreshold: number; // 判断为行内公式的字符数阈值
}

export const DEFAULT_SETTINGS: LatexOcrSettings = {
	ocrProvider: OcrProvider.ALIYUN,
	// 阿里云
	aliyunAccessKeyId: "",
	aliyunAccessKeySecret: "",
	// 百度云
	baiduApiKey: "",
	baiduSecretKey: "",
	// AI Studio
	aistudioApiUrl: "",
	aistudioToken: "",
	// 通用设置
	formulaMode: FormulaMode.AUTO,
	autoRecognize: true,
	showNotification: true,
	// 粘贴模式设置
	pasteMode: PasteMode.PASTE_THEN_CLEAN,
	cleanupDelay: 1000,
	// 快捷键设置
	hotkeyModifier: "Ctrl+Shift",
	hotkeyKey: "l",
	// 高级设置
	inlineThreshold: 50,
};

export class LatexOcrSettingTab extends PluginSettingTab {
	plugin: LatexOcrPlugin;

	constructor(app: App, plugin: LatexOcrPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;

		containerEl.empty();

		containerEl.createEl("h2", { text: "LaTeX OCR 设置" });

		// OCR 提供商选择
		new Setting(containerEl)
			.setName("OCR 服务提供商")
			.setDesc("选择要使用的 OCR 服务提供商")
			.addDropdown((dropdown) =>
				dropdown
					.addOption(OcrProvider.ALIYUN, "阿里云 OCR (免费额度: 200次/月)")
					.addOption(OcrProvider.BAIDU, "百度云 PaddleOCR-VL (付费)")
					.addOption(OcrProvider.AISTUDIO, "百度 AI Studio")
					.setValue(this.plugin.settings.ocrProvider)
					.onChange(async (value) => {
						this.plugin.settings.ocrProvider = value as OcrProvider;
						await this.plugin.saveSettings();
						this.display(); // 重新渲染以显示/隐藏相关设置
					})
			);

		// 阿里云设置
		if (this.plugin.settings.ocrProvider === OcrProvider.ALIYUN) {
			containerEl.createEl("h3", { text: "阿里云设置" });
			
			new Setting(containerEl)
				.setName("AccessKey ID")
				.setDesc("从阿里云控制台获取的 AccessKey ID")
				.addText((text) =>
					text
						.setPlaceholder("your-access-key-id")
						.setValue(this.plugin.settings.aliyunAccessKeyId)
						.onChange(async (value) => {
							this.plugin.settings.aliyunAccessKeyId = value;
							await this.plugin.saveSettings();
						})
				);

			new Setting(containerEl)
				.setName("AccessKey Secret")
				.setDesc("从阿里云控制台获取的 AccessKey Secret")
				.addText((text) => {
					text.inputEl.type = "password";
					text
						.setPlaceholder("your-access-key-secret")
						.setValue(this.plugin.settings.aliyunAccessKeySecret)
						.onChange(async (value) => {
							this.plugin.settings.aliyunAccessKeySecret = value;
							await this.plugin.saveSettings();
						});
				});

			const aliyunHelp = containerEl.createEl("div", {
				cls: "setting-item-description",
			});
			aliyunHelp.innerHTML = `
				<p style="margin-top: 8px; color: var(--text-muted);">
					💡 <strong>如何获取 AccessKey:</strong><br>
					1. 登录阿里云控制台 → 右上角头像 → AccessKey 管理<br>
					2. 创建 AccessKey 并记录 ID 和 Secret<br>
					3. 确保已开通「教育场景识别」服务<br>
					<br>
					⚠️ 每月提供 200 次免费调用额度
				</p>
			`;
		}

		// 百度云设置
		if (this.plugin.settings.ocrProvider === OcrProvider.BAIDU) {
			containerEl.createEl("h3", { text: "百度云设置" });
			
			new Setting(containerEl)
				.setName("API Key")
				.setDesc("从百度云控制台获取的 API Key")
				.addText((text) =>
					text
						.setPlaceholder("your-api-key")
						.setValue(this.plugin.settings.baiduApiKey)
						.onChange(async (value) => {
							this.plugin.settings.baiduApiKey = value;
							await this.plugin.saveSettings();
						})
				);

			new Setting(containerEl)
				.setName("Secret Key")
				.setDesc("从百度云控制台获取的 Secret Key")
				.addText((text) => {
					text.inputEl.type = "password";
					text
						.setPlaceholder("your-secret-key")
						.setValue(this.plugin.settings.baiduSecretKey)
						.onChange(async (value) => {
							this.plugin.settings.baiduSecretKey = value;
							await this.plugin.saveSettings();
						});
				});

			const baiduHelp = containerEl.createEl("div", {
				cls: "setting-item-description",
			});
			baiduHelp.innerHTML = `
				<p style="margin-top: 8px; color: var(--text-muted);">
					💡 <strong>如何获取 API Key:</strong><br>
					1. 登录百度云控制台 → 文字识别 → 创建应用<br>
					2. 在应用详情页获取 API Key 和 Secret Key<br>
					3. 确保已开通「文档解析」服务<br>
					<br>
					⚠️ 此为付费服务（0.18元/页起）
				</p>
			`;
		}

		// AI Studio 设置
		if (this.plugin.settings.ocrProvider === OcrProvider.AISTUDIO) {
			containerEl.createEl("h3", { text: "AI Studio 设置" });
			
			new Setting(containerEl)
				.setName("API URL")
				.setDesc("AI Studio 服务的 API 端点地址")
				.addText((text) =>
					text
						.setPlaceholder("https://your-app.aistudio-app.com/layout-parsing")
						.setValue(this.plugin.settings.aistudioApiUrl)
						.onChange(async (value) => {
							this.plugin.settings.aistudioApiUrl = value;
							await this.plugin.saveSettings();
						})
				);

			new Setting(containerEl)
				.setName("Access Token")
				.setDesc("从 AI Studio 获取的访问令牌")
				.addText((text) => {
					text.inputEl.type = "password";
					text
						.setPlaceholder("your-access-token")
						.setValue(this.plugin.settings.aistudioToken)
						.onChange(async (value) => {
							this.plugin.settings.aistudioToken = value;
							await this.plugin.saveSettings();
						});
				});

			const aistudioHelp = containerEl.createEl("div", {
				cls: "setting-item-description",
			});
			aistudioHelp.innerHTML = `
				<p style="margin-top: 8px; color: var(--text-muted);">
					💡 <strong>如何获取 Token:</strong><br>
					1. 登录 AI Studio 平台<br>
					2. 进入部署的应用详情页<br>
					3. 复制 API URL 和 Access Token<br>
					<br>
					📖 基于 PaddleOCR，支持 Layout Parsing API<br>
					✅ <strong>免费使用</strong>
				</p>
			`;
		}

		// 通用设置
		containerEl.createEl("h3", { text: "识别设置" });

		new Setting(containerEl)
			.setName("公式模式")
			.setDesc("选择公式插入的模式")
			.addDropdown((dropdown) =>
				dropdown
					.addOption(FormulaMode.AUTO, "自动判断（推荐）")
					.addOption(FormulaMode.INLINE, "总是行内公式 ($...$)")
					.addOption(FormulaMode.BLOCK, "总是块级公式 ($$...$$)")
					.setValue(this.plugin.settings.formulaMode)
					.onChange(async (value) => {
						this.plugin.settings.formulaMode = value as FormulaMode;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("自动识别")
			.setDesc("粘贴图片时自动识别为 LaTeX（禁用后需手动触发）")
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.autoRecognize)
					.onChange(async (value) => {
						this.plugin.settings.autoRecognize = value;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("显示通知")
			.setDesc("显示识别成功/失败的通知消息")
			.addToggle((toggle) =>
				toggle
					.setValue(this.plugin.settings.showNotification)
					.onChange(async (value) => {
						this.plugin.settings.showNotification = value;
						await this.plugin.saveSettings();
					})
			);

		// 输出设置
		containerEl.createEl("h3", { text: "输出设置" });

		new Setting(containerEl)
			.setName("粘贴模式")
			.setDesc("选择公式粘贴的处理方式")
			.addDropdown((dropdown) =>
				dropdown
					.addOption(PasteMode.DIRECT_RAW, "直接粘贴原文（保留所有格式）")
					.addOption(PasteMode.CLEAN_THEN_PASTE, "先清理后粘贴（清理空格）")
					.addOption(PasteMode.PASTE_THEN_CLEAN, "先粘贴后清理（推荐，延迟清理）")
					.addOption(PasteMode.FORMATTED, "格式化后粘贴（添加 $ 符号）")
					.setValue(this.plugin.settings.pasteMode)
					.onChange(async (value) => {
						this.plugin.settings.pasteMode = value as PasteMode;
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName("延迟清理时间")
			.setDesc("仅在「先粘贴后清理」模式下有效（1000 = 1秒）")
			.addSlider((slider) =>
				slider
					.setLimits(500, 3000, 100)
					.setValue(this.plugin.settings.cleanupDelay)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.cleanupDelay = value;
						await this.plugin.saveSettings();
					})
			);

		// 快捷键设置
		containerEl.createEl("h3", { text: "快捷键设置" });

		new Setting(containerEl)
			.setName("快捷键修饰键")
			.setDesc("选择快捷键的修饰键组合")
			.addDropdown((dropdown) =>
				dropdown
					.addOption("Ctrl+Shift", "Ctrl + Shift")
					.addOption("Ctrl+Alt", "Ctrl + Alt")
					.addOption("Alt+Shift", "Alt + Shift")
					.addOption("Ctrl", "Ctrl")
					.addOption("Alt", "Alt")
					.addOption("Cmd+Shift", "Cmd + Shift (macOS)")
					.addOption("Cmd+Alt", "Cmd + Alt (macOS)")
					.setValue(this.plugin.settings.hotkeyModifier)
					.onChange(async (value) => {
						this.plugin.settings.hotkeyModifier = value;
						await this.plugin.saveSettings();
						new Notice("快捷键已更新，请重启 Obsidian 生效", 3000);
					})
			);

		new Setting(containerEl)
			.setName("快捷键字母")
			.setDesc("选择快捷键的字母键")
			.addDropdown((dropdown) =>
				dropdown
					.addOption("l", "L")
					.addOption("o", "O")
					.addOption("r", "R")
					.addOption("f", "F")
					.addOption("m", "M")
					.addOption("t", "T")
					.addOption("i", "I")
					.setValue(this.plugin.settings.hotkeyKey)
					.onChange(async (value) => {
						this.plugin.settings.hotkeyKey = value;
						await this.plugin.saveSettings();
						new Notice("快捷键已更新，请重启 Obsidian 生效", 3000);
					})
			);

		// 高级设置
		containerEl.createEl("h3", { text: "高级设置" });

		new Setting(containerEl)
			.setName("行内公式阈值")
			.setDesc("公式字符数小于此值时自动判断为行内公式（仅在自动模式下有效）")
			.addSlider((slider) =>
				slider
					.setLimits(10, 100, 5)
					.setValue(this.plugin.settings.inlineThreshold)
					.setDynamicTooltip()
					.onChange(async (value) => {
						this.plugin.settings.inlineThreshold = value;
						await this.plugin.saveSettings();
					})
			);

		// 使用说明
		containerEl.createEl("h3", { text: "使用说明" });
		const usageHelp = containerEl.createEl("div");
		usageHelp.innerHTML = `
			<div style="background-color: var(--background-modifier-form-field); padding: 16px; border-radius: 8px; margin-top: 8px;">
				<p><strong>使用方法：</strong></p>
				<ol style="margin-left: 20px; line-height: 1.8;">
					<li>复制公式图片到剪贴板</li>
					<li>在 Obsidian 编辑器中粘贴</li>
					<li>插件会自动识别并插入 LaTeX 代码</li>
				</ol>
				<br>
				<p><strong>快捷键：</strong></p>
				<ul style="margin-left: 20px; line-height: 1.8;">
					<li><code>Ctrl+Shift+L</code> - 手动识别剪贴板中的公式</li>
				</ul>
				<br>
				<p><strong>自动判断规则：</strong></p>
				<ul style="margin-left: 20px; line-height: 1.8;">
					<li>包含多行、矩阵、对齐符号的公式 → 块级公式 ($$)</li>
					<li>简单单行公式 → 行内公式 ($)</li>
				</ul>
			</div>
		`;
	}
}
