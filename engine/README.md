# VAULT · 本地媒体采集引擎

## 四个接入模块

| 来源 | 接入方式 | 当前范围 |
|---|---|---|
| [Insta Downloader](https://github.com/jknash/insta-downloader) / Instaloader | 导出目录中的 JSON / JSON.XZ 和同名媒体 | 收藏；Instagram 全部点赞历史未验证 |
| [DouK-Downloader](https://github.com/JoeanAmier/TikTokDownloader) | JSON、CSV 及同名媒体目录 | 收藏、点赞分别配置；需确认导出字段和文件命名 |
| [XHS Sync](https://github.com/ytf606/xhs2obsidian) | Obsidian Vault 下 Bookmarks、Likes 的 Markdown 和附件 | 收藏、点赞；暂不启用，待用户准备好 |
| [Karakeep](https://github.com/karakeep-app/karakeep) | 官方 REST API 分页；或本地 JSON | 已归档的链接和元数据，不是社交平台实时读取接口 |

这是独立适配层，没有重新分发四个项目，也不会自动安装或执行未经审查的第三方代码。媒体仅归档用户已有权保存的本地文件；不下载保护音乐、不绕过访问限制。登录、第三方软件配置、平台授权仍须完成。上游项目的实际账号连接和不同版本输出未实测。

## Mac 安装

1. 在 GitHub 下载本仓库 ZIP 并解压。进入解压后的 `engine` 文件夹，在终端运行 `bash install-mac.command`。
2. 安装脚本创建 `~/VAULT-engine/config.json`，并安装用户级 LaunchAgent；输出网站连接码。网站「自动同步」填入连接码即可。浏览器可能需要允许访问本地网络。
3. 将对应工具的导出目录填到配置的 `directory`，选择 `enabled: true`。不要指向整个用户目录。可选的 `command` 是经过审查、已授权的上游程序参数数组（必须提供绝对可执行文件路径），每天最多启动一次；默认空，不会自动执行未配置的采集器。使用 XHS Sync 时应通过该插件自身的自动同步功能更新 Obsidian 目录。
4. Karakeep：设置自己的实例地址和 API Key 文件位置；把密钥存于本机且权限为 600，切勿提交到 GitHub。可选 list_id 指定专用列表。
5. 配置后后台每五分钟读取最新的本地数据；网页开启并连接时自动接收，不需继续批量上传。电脑关机或睡眠不能运行；登录失效时按上游要求重新授权。

首次启动默认全部未配置。安装后可直接修改配置文件，后台下一轮读取。停止：`launchctl bootout gui/$(id -u)/com.vault.media-engine`。

## 数据

本地私有目录存放规范化记录、影像文件、状态和连接码；只对 127.0.0.1 提供带密钥的只读接口，不把个人数据放进 GitHub。导出目录中的文件不会被修改。通过元数据及同名文件/显式 Markdown 附件关系匹配内容；不能安全匹配的视频不会自动关联。已有档案保留：普通下载目录缺少文件不代表取消收藏；只有 Karakeep 完整 API 列表可以比较移除数，三个平台真实收藏取消需要上游完整授权快照。文件较大时浏览器分批归档；超过 1 GB 的单个文件不自动导入。
