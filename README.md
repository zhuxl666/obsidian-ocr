# Obsidian LaTeX OCR 插件

自动识别粘贴的公式图片并转换为 LaTeX 代码。

## 功能特性

- 🖼️ **自动识别**：粘贴公式图片时自动识别为 LaTeX
- 🔧 **三引擎支持**：支持阿里云 OCR、百度云 PaddleOCR-VL、百度 AI Studio
- 🎯 **智能判断**：自动识别行内公式（`$...$`）和块级公式（`$$...$$`）
- ⌨️ **快捷键支持**：`Ctrl+Shift+L` 手动触发识别
- ⚙️ **灵活配置**：支持自定义识别模式和阈值

## 安装

### 手动安装

1. 下载最新版本的 `main.js`、`styles.css` 和 `manifest.json`
2. 将它们复制到你的 Obsidian 仓库的 `.obsidian/plugins/obsidian-latex-ocr/` 目录下
3. 在 Obsidian 设置中启用插件

### 通过 BRAT（推荐）

1. 安装 [BRAT](https://github.com/TfTHacker/obsidian42-brat) 插件
2. 运行命令：`BRAT: Add a beta plugin for testing`
3. 输入仓库地址：`https://github.com/yourusername/obsidian-latex-ocr`

## 配置

### 阿里云 OCR（推荐）

1. 登录 [阿里云控制台](https://www.aliyun.com)
2. 进入「AccessKey 管理」创建 AccessKey
3. 开通「教育场景识别」服务
4. 在插件设置中填入 AccessKey ID 和 AccessKey Secret

**计费**：每月 200 次免费调用，超出后按量付费

### 百度云 PaddleOCR-VL

1. 登录 [百度云控制台](https://cloud.baidu.com)
2. 进入「文字识别」→「创建应用」
3. 开通「文档解析」服务
4. 在插件设置中填入 API Key 和 Secret Key

**计费**：0.18元/页起，无免费额度

### 百度 AI Studio

1. 登录 [AI Studio](https://aistudio.baidu.com)
2. 进入已部署的应用详情页
3. 复制 API URL 和 Access Token
4. 在插件设置中选择「百度 AI Studio」并填入上述信息

**说明**：使用你自己的 AI Studio 部署服务，支持 Layout Parsing API

## 使用方法

### 自动识别

1. 复制公式图片到剪贴板
2. 在 Obsidian 编辑器中粘贴（`Ctrl+V`）
3. 插件自动识别并插入 LaTeX 代码

### 手动识别

1. 复制公式图片到剪贴板
2. 在编辑器中按 `Ctrl+Shift+L` 或运行命令「识别剪贴板公式」

### 智能判断规则

插件根据以下特征自动判断公式格式：

**块级公式 ($$...$$)**：
- 包含多行（`\`）
- 包含对齐符号（`&`）
- 使用矩阵、表格、分段函数等环境
- 包含求和、积分等复杂符号

**行内公式 ($...$)**：
- 单行简单公式
- 字符数少于阈值（默认50）

## 开发

### 环境要求

- Node.js 16+
- npm 或 yarn

### 构建

```bash
# 安装依赖
npm install

# 开发模式（热重载）
npm run dev

# 构建生产版本
npm run build
```

## 许可证

MIT License

## 致谢

- [PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR) - 开源 OCR 工具库
- [Obsidian API](https://docs.obsidian.md) - Obsidian 插件开发文档
