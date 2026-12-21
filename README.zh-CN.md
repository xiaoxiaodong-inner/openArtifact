# Open Artifact

[English](README.md)

任何 AI agent 都能把 HTML 页面（artifact）发布上来，整个团队打开、评论、使用，不需要 Claude 账户。所有服务都跑在你自己的 Cloudflare 账户里。

- **任何 agent 都能发布。** Claude Code、Codex、Cursor 或其他 agent，通过 MCP 或普通的 HTTP API。
- **直接在页面上评论。** 评论可以钉在页面的某个位置或选中的一段文字上，未处理的评论一键复制给 agent；每条评论都能复制链接，打开就定位到那一条。
- **版本、分享和公开链接。** 私有、指定的人、整个工作区，或者带有效期和可选密码的公开链接。
- **个人主页。** 作者可以把公开的 artifact 列在 `/@名字` 上；只有这些页面带分享卡片、允许搜索引擎收录。
- **工作区。** 每个人都有自己的个人工作区；可以再建工作区、邀请别人，一个人可以同时在好几个工作区。见[工作区](#工作区)。

界面支持中文和英文，见下面的[语言](#语言)。

> **许可证。** Open Artifact 以 [PolyForm Noncommercial License 1.0.0](LICENSE) 公开源码，非商业用途免费。商业用途需要另外取得授权，包括公司部署给自己的员工使用：https://ui.xiaoxiaodong.ai/license

## 在本地运行

需要 Node 22 和 pnpm 9。

```sh
pnpm install
pnpm dev:setup   # 把本地密钥写进 .dev.vars，并执行 D1 数据库迁移
pnpm dev         # usercontent :8789，app :8787，MCP :8788
```

打开 http://localhost:8787 ，用 `@example.com` 结尾的邮箱登录（本地配置允许这个域名，可以在 `apps/app/.dev.vars` 里改 `ALLOWED_EMAIL_DOMAINS`）。本地不发真实邮件，登录验证码打印在运行 `pnpm dev` 的终端里（找 `[mail]`）。每个登录的人都会得到一个个人工作区，并且是它的管理员；要和别人协作，在 设置 › 成员 里邀请，或者在首页左上角的工作区菜单里新建一个工作区。

按 Ctrl-C 停止。如果之后端口仍被占用，运行 `pkill -f workerd`。

## 工作区

artifact 都放在工作区里。一个工作区可以只有一个人，也可以有很多人；一个人可以同时在好几个工作区，用工作区菜单切换。分享、token 和管理记录都按工作区来；agent 的 token 发布到创建它的那个工作区。

- **个人工作区。** 第一次登录时建好，以这个人命名，他是管理员。可以改名、可以邀请别人进来，但不能离开或删除，所以每个人永远有地方落脚。
- **加入。** 只有邀请能让人进一个工作区：邮件邀请（7 天有效），或者邀请链接（7 天、30 天或永不过期）。通过邀请注册的人同时有个人工作区和邀请的工作区，并直接进入邀请的那个。不会按邮箱域名自动加入。
- **离开和删除。** 成员，以及不是最后一位的管理员，都可以离开；之后任何邀请都能把他们带回来。被管理员移出的人，只有管理员发给他本人的邮件邀请才能带回来。管理员可以删除工作区：所有成员、页面、公开链接和 token 立即失效（token 会收到 `workspace_deleted`），30 天内管理员可以在工作区菜单的「最近删除」里恢复，之后每天的清理任务把它连同 artifact 和文件彻底删除。
- **「分享给我的」** 列出别人单独分享给你的全部 artifact，不论在哪个工作区，并标出来自哪个工作区。

**自部署升级说明。** 以前的版本会把每个新账号自动放进部署里的第一个工作区，现在不会了：新同事注册后先进自己的个人工作区。升级后，请管理员在 设置 › 成员 里生成一个永不过期的邀请链接，贴在团队群或入职文档里。已有成员保留原来的工作区，下次访问时会多一个个人工作区。

## 接入 agent

1. 在应用里打开 设置 › Agent 接入，创建一个个人 API token。
2. 按页面上的提示添加 MCP 服务器，例如 Claude Code：

   ```sh
   claude mcp add --transport http open-artifact http://localhost:8788/mcp --header "Authorization: Bearer oa_pat_…"
   ```

3. 让 agent 发布点什么。不支持 MCP 的 agent 可以用 http://localhost:8787/llms.txt 里说明的 HTTP API。

## 本地发布与增量编辑

**接入 MCP 一次即可。** 告诉 agent “发布本地 report.html” 或 “用 dist 目录更新这个页面”。能访问本地文件和终端的 agent 会调用 `prepare_upload`，使用 `curl` 上传，再通过同一个 MCP 连接调用 `finish_upload`。不需要额外安装 CLI 或配置 token。已接入的客户端如果没有显示新工具，请重新连接 MCP。

单文件按 `index.html` 发布，最大 10 MiB。目录上传需要 POSIX shell 和支持 ustar 的 `tar`，只选择包含 `index.html` 的构建输出目录。最多 500 个文件，单文件最大 10 MiB，未压缩的归档最大 25 MiB。命令排除隐藏项和 `node_modules`，不支持符号链接。上传凭证只能用一次，10 分钟内完成上传和发布。更新会替换全部文件。仅修改局部内容时使用 `patch`，无法运行终端命令时仍可使用 `publish` 或 `update`。

自部署升级时先应用 D1 migration `0027_direct_uploads.sql`，再依次部署 app 和 MCP。日常清理任务会清除过期的临时文件。

### 可选的独立 CLI

如果要在脚本或 CI 中独立发布，可在仓库根目录用 Node.js 22+ 安装 `oa`。将个人 API token 通过环境变量 `OA_TOKEN` 提供给 CLI，`OA_ORIGIN` 指向 app。

```sh
npm install -g ./cli
export OA_ORIGIN=http://localhost:8787
oa publish ./report.html --title "季度报告" --slug quarterly-sales-report --json
oa publish ./dist --title "销售看板" --dry-run
oa update ./dist --id "$ARTIFACT_ID" --base-version 3 --note "更新图表" --timing
```

单文件会命名为 `index.html`。目录必须包含 `index.html`，会递归上传所有普通文件，跳过隐藏项和 `node_modules`，拒绝符号链接。请只选择准备发布的目录。`--dry-run` 仅在本机列出文件与请求大小，无需 token。`update` 会替换整套文件，使用实际读到的版本号。默认只输出 URL，`--json` 输出完整结果，`--timing` 将耗时写入 stderr。

远程 MCP 可用 `list({q, limit, offset})` 搜索，每页默认 20 条。已有链接时，从 `inspect` 获取文件清单，用 `read` 指定 `paths` 或单个文本文件的行范围，再用 `patch` 提交修改。每次成功的 patch 仍保存完整版本并计入配额。详见实例的 `/llms.txt`。

`pnpm bench:publish` 在本地 Workers、D1 和 R2 中对比约 40 KB 页面的 POST、PUT 与 PATCH，输出请求字节数和分阶段 P50、P95。结果不含外网、LLM 生成与 Viewer 渲染时间。

## 检查

```sh
pnpm run check   # 存储边界检查、类型检查、全部测试（Workers 运行时，本地 D1 和 R2）
```

## 目录

| 路径 | 内容 |
|---|---|
| `packages/core` | 领域类型、仓储接口、访问规则（`ArtifactAccess`）、token 和签名 |
| `packages/storage-cloudflare` | D1 和 R2 的仓储实现与数据库迁移；只有这里的代码能碰 D1 和 R2 |
| `apps/app` | 网页、HTTP API、登录（Better Auth）、查看页的 postMessage 代理 |
| `apps/usercontent` | 在独立的域名上用签名网址提供 artifact 文件，并注入页面 SDK；通过 app 的 `ArtifactFileReader` RPC 入口读文件，自身没有存储绑定 |
| `apps/mcp` | 远程 MCP 服务器；每个工具都是用 agent 的 token 调用一次 app 的 HTTP API |

## 配置

| 变量 | Worker | 用途 |
|---|---|---|
| `BETTER_AUTH_SECRET` | app | 登录会话签名 |
| `ALLOWED_EMAIL_DOMAINS` | app | 谁能注册：`*` 表示任何邮箱，或者用逗号分隔的域名，例如 `example.com, example.cn`。不设置时只有第一个人（创建者）能注册。有邀请的人总能注册。每个新账号都有个人工作区，只有通过邀请才会加入别的工作区。从 GitHub 部署时，设置同名的仓库变量（见 [docs/deploy.zh-CN.md](docs/deploy.zh-CN.md#从-github-部署)） |
| `MAILER` | app | `console`：把邮件打印到日志，用于本地开发。`cloudflare`：通过 `EMAIL` 绑定用 Cloudflare Email Service 发信。不设置时，登录邮件会直接报错，而不是把验证码泄露到日志里。其他值，或设成 `cloudflare` 却缺少 `EMAIL` 或 `MAIL_FROM`，每个请求都会报配置错误 |
| `MAIL_FROM` | app | `MAILER=cloudflare` 时的发件人，比如 `Open Artifact <noreply@example.com>`。域名必须已在 Cloudflare Email Service 接入并验证。给任意收件人发信需要 Workers 付费计划，该服务目前是公测 |
| `USERCONTENT_SIGNING_KEY` | app、usercontent | 两边必须相同；用来签名 artifact 文件的网址 |
| `USERCONTENT_ORIGIN`、`MCP_ORIGIN` | app | 另外两个 Worker 的公网地址 |
| `APP_ORIGIN` | usercontent、mcp | app 的公网地址 |
| `GITHUB_CLIENT_ID` / `_SECRET`、`GOOGLE_CLIENT_ID` / `_SECRET` | app | 可选的登录方式；同一个平台的两个值都设置后，登录页才出现对应按钮。见[用 GitHub 或 Google 登录](#用-github-或-google-登录) |
| `OIDC_DISCOVERY_URL`、`OIDC_CLIENT_ID`、`OIDC_CLIENT_SECRET`、`OIDC_DISPLAY_NAME` | app | 可选的公司单点登录 |
| `DEFAULT_LOCALE` | app | 用户和浏览器都没指定语言时的界面语言：`zh-CN`（默认）或 `en` |
| `ABUSE_REPORT_EMAIL` | app | 可选。公开页面被举报时发信到这个地址，信里有页面链接和 `pnpm takedown` 命令（见 [docs/deploy.zh-CN.md](docs/deploy.zh-CN.md#滥用)）。不设置，或没设置 `MAILER` 时，举报只存进 D1，并在日志里记一条警告。从 GitHub 部署时，设置同名的仓库变量 |

除了变量，还需要这些绑定：app 需要 `DB`（D1）、`FILES`（R2）、`UNLOCK_RATE_LIMITER`（公开链接密码的频率限制）、`SIGN_IN_EMAIL_RATE_LIMITER` 和 `SIGN_IN_ADDRESS_RATE_LIMITER`（每个收件地址、每个发起方请求登录验证码的频率限制）、`REPORT_RATE_LIMITER`（每个发起方举报的频率限制）、`SHARED_DATA_WRITE_RATE_LIMITER`（每个发起方未登录写共享数据的频率限制）、`SHARED_DATA_PERSON_RATE_LIMITER`（每个登录用户写共享数据的频率限制），`MAILER=cloudflare` 时还需要 `EMAIL`（`send_email`，Cloudflare Email Service）；usercontent 需要指向 app 的 `ARTIFACT_FILES` 服务绑定；MCP 需要指向 app 的 `APP` 服务绑定。

### 上限

每个工作区最多 1,000 个未删除的 artifact、1 GiB 文件（每个版本的文件都算）和 50 MB 共享数据；删除的 artifact 立即不占数量，它的文件和数据要到 30 天后彻底清除、或在「最近删除」里永久删除后才不算。每个页面最多 2,000 条共享数据、5 MB，整个部署最多 5 GB。每个人 24 小时内最多发布 300 次（新 artifact 和新版本都算，所有工作区和 token 合计），除个人工作区外最多创建 10 个工作区。超过上限时，API 返回 `workspace_quota_reached`（403 或 413）、`shared_data_full`（413，整个部署满了时是 507）、`publish_limit_reached`（429）或 `workspace_limit_reached`（403），什么都不写入。数字定义在 `apps/app/src/api/publish-limits.ts` 和 `apps/app/src/api/workspace-api.ts`；设置 › 工作区设置 里能看到工作区的用量。

### 用 GitHub 或 Google 登录

每个平台建一个 OAuth 应用，回调地址填 app 自己的地址：

| 平台 | 在哪建 | 回调地址 |
|---|---|---|
| GitHub | Settings › Developer settings › OAuth Apps › New OAuth App | `https://<app>/api/auth/callback/github` |
| Google | Google Cloud Console › APIs & Services › Credentials › Create OAuth client ID（类型选 Web application） | `https://<app>/api/auth/callback/google` |

然后在 `apps/app` 下用 `wrangler secret put GITHUB_CLIENT_ID` 设置密钥，`GITHUB_CLIENT_SECRET`、`GOOGLE_CLIENT_ID`、`GOOGLE_CLIENT_SECRET` 同理，不用重新部署。本地开发另建一组应用，回调地址是 `http://localhost:8787/api/auth/callback/<平台>`，把值写进 `apps/app/.dev.vars`。Google 应用处于“测试”状态时，只有测试名单里的账号能登录，正式开放前要在 OAuth consent screen 里发布。先用验证码登录过的人，之后用邮箱相同且已验证的 GitHub 或 Google 账号登录，会进入同一个账号。

usercontent Worker 必须和 app 放在不同的站点上（生产环境要用另一个域名，只换端口不够），这样 artifact 页面永远读不到 app 的 cookie。

## 语言

界面支持中文和英文。用户在语言切换里的选择优先，并且跟着账户走，换浏览器、收邮件都一样；没选过时按浏览器的 `Accept-Language`，再按 `DEFAULT_LOCALE`。artifact、评论和人名按原样显示。

文案在 `apps/app/public/static/i18n`，每个区域、每种语言一个文件，Worker 和页面脚本共用。`zh-CN` 是基准：其他语言少 key、多 key 或参数不一致时 `pnpm typecheck` 会失败。词典之外的代码里写了中文，`pnpm check` 也会失败（`scripts/check-no-hardcoded-cjk.mjs`）。新增一种语言：在 `packages/core/src/locale.ts` 的 `LOCALES` 里加上它，按它的代码复制 `en.js` 和 `en/` 目录并翻译，再在 `apps/app/src/i18n/messages.ts` 和 `apps/usercontent/src/i18n` 的 SDK 词典里登记。

## 部署

部署到你自己 Cloudflare 账户的完整步骤：[docs/deploy.zh-CN.md](docs/deploy.zh-CN.md)。

## 安全

发现漏洞请按 [SECURITY.md](SECURITY.md) 私下报告。

## 参与

欢迎提 issue 和建议。目前不接受代码贡献，见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 许可证

[PolyForm Noncommercial License 1.0.0](LICENSE)。`apps/app/public/static/vendor/xxd` 里内置的 UI Kit 使用同一许可证。商业授权：https://ui.xiaoxiaodong.ai/license
