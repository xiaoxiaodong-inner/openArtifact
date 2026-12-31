// @ts-check
export default {
  actions: {
    cancel: '取消',
    close: '关闭',
    undo: '撤销',
    view: '查看',
  },
  /** @param {string} text */
  quoted: text => `「${text}」`,
  blockKinds: {
    heading: '标题',
    table: '表格',
    figure: '图',
    image: '图片',
    video: '视频',
    code: '代码',
    quote: '引用',
    listItem: '列表项',
    paragraph: '段落',
    term: '术语',
    definition: '释义',
    block: '区块',
    selection: '选中的文字',
  },
  commentMode: {
    hintTouch: '点页面上的内容写评论',
    hintPointer: '点页面上任意内容写评论',
    coachTouch: '长按页面任何地方留言',
    /** @template T @param {T} key @returns {(string | T)[]} */
    coachKeys: key => ['按 ', key, '，在页面任何地方留言'],
  },
  comments: {
    /** @param {string} reason */
    loadFailed: reason => `评论没有加载出来：${reason}`,
    /** @param {number} number */
    sent: number => `评论 ${number} 已发送`,
    filters: { open: '待处理', agent: '修改建议', all: '全部' },
    filterLabel: '筛选评论',
    noneOpen: '没有待处理的评论',
    footTouch: '长按页面上的内容写评论。',
    /** @template T @param {T} c @param {T} j @param {T} k @returns {(string | T)[]} */
    footKeys: (c, j, k) => ['按 ', c, ' 再点页面写评论，', j, ' ', k, ' 切换评论。'],
    /** @param {number} count */
    arrived: count => `有 ${count} 条新评论`,
    noCommentsYet: '还没有评论。',
    writeFirstTouch: '还没有评论。长按页面上的内容写第一条。',
    writeFirstPointer: '还没有评论。按 C，点页面上的内容写第一条。',
    emptyOpen: '没有待处理的评论。',
    emptyAgent: '还没有修改建议。写评论时勾选「标为修改建议」，稍后可选择建议并提交。',
    /** @param {{ number: number, author: string, resolved: boolean }} p */
    threadLabel: ({ number, author, resolved }) => `评论 ${number}，${author}${resolved ? '，已解决' : ''}`,
    /** @param {number} number */
    showPin: number => `在页面上显示评论 ${number}`,
    forAgent: '修改建议',
    original: '查看原位置',
    relocate: '重新定位',
    locateHint: '点击新位置，仅在本次查看中移动标记',
    localPin: '已在本次查看中重新定位，原评论保持不变',
    lostSpot: '位置已失效',
    reply: '回复',
    /** @param {number} number */
    replyTo: number => `回复评论 ${number}`,
    replyPlaceholder: '回复…',
    /** @param {number} number */
    more: number => `评论 ${number} 的更多操作`,
    copyLink: '复制链接',
    linkCopied: '已复制评论链接',
    /** @param {number} number */
    reopenLabel: number => `重新打开评论 ${number}`,
    /** @param {number} number */
    resolveLabel: number => `解决评论 ${number}`,
    delete: '删除',
    /** @param {number} number */
    deleteLabel: number => `删除评论 ${number}`,
    /** @param {string} name */
    deleteReplyLabel: name => `删除 ${name} 的回复`,
    /** @param {number} number */
    deleteTitle: number => `删除评论 ${number}？`,
    /** @param {number} replyCount */
    deleteMessage: replyCount => `${replyCount > 0 ? `它的 ${replyCount} 条回复会一起删除。` : ''}删除后不能恢复。`,
    deleteReplyTitle: '删除这条回复？',
    deleteReplyMessage: '删除后不能恢复。',
    /** @param {number} number */
    deleted: number => `已删除评论 ${number}`,
    /** @param {number} number */
    replyDeletedFrom: number => `已删除评论 ${number} 的一条回复`,
    replyDeleted: '已删除回复',
    /** @param {number} number */
    resolved: number => `已解决评论 ${number}`,
    /** @param {number} number */
    reopened: number => `已重新打开评论 ${number}`,
    /** @param {number} number */
    replied: number => `已回复评论 ${number}`,
    /** @param {{ agent: string, person: string }} p */
    onBehalf: ({ agent, person }) => `${agent}（代 ${person}）`,
    /** @param {string} person */
    onBehalfBadge: person => `代 ${person}`,
    /** @param {string} name */
    resolvedBy: name => `${name} 标记已解决`,
    resolvedPlain: '已解决',
  },
  review: {
    manual: '手动复制指令',
    inReview: '已纳入批次',
    /** @param {number} version */
    viewVersion: version => `查看 v${version} 的修改`,
    /** @param {string} name */
    requester: name => `由 ${name} 发起，仅发起人的 Agent 可领取。`,
    tooMany: '每批最多选择 20 条建议。请取消勾选多出的建议。',
    cancelMessage: '取消后 Agent 无法再提交本轮修改。评论会保持未解决，可重新选择并提交。',
    deleteWarning: '删除这条建议会取消整个修订批次。',
    title: '批次修订 · 我来验收',
    /** @param {number} count */
    waiting: count => `${count} 条修改建议`,
    /** @param {number} count */
    later: count => `另有 ${count} 条建议留待下一轮`,
    /** @param {number} version */
    explain: version => `选择最多 20 条建议，基于 v${version} 合并为一次修改。提交后，将指令粘贴给已连接 MCP 的 Agent。`,
    /** @param {number} count */
    send: count => `提交 ${count} 条并复制指令`,
    /** @param {number} version */
    ready: version => `v${version} 待验收`,
    /** @param {{artifactId: string, batchId: string}} batch */
    prompt: ({ artifactId, batchId }) => `请用 Open Artifact MCP 的 claim_review_batch 领取 artifactId=${artifactId}、batchId=${batchId}。仅处理选中的建议，使用 inspect 和 read(paths) 按需读取。在 complete_review_batch 一次提交 patch 和逐条回复，留给我验收。遇到矛盾用 needs_input，发生 409 请停止。不要单独调用 patch、update 或 reply_comment。`,
    pick: '批次修订 · 我来验收', single: '单条修订 · 我来验收', instructions: '补充说明（可选）',
    queued: '已提交 · 等待 Agent 领取', running: 'Agent 修订中', needs_input: '需要补充说明', failed: '修订失败',
    stale: '已有新版本，请取消后重新提交', latest: '请切回最新版本再提交。',
    copy: '复制指令', copied: '指令已复制，请粘贴给你的 Agent', copyFailed: '已提交，复制失败。请重试复制，或手动选择下方指令。',
    hint: '把指令粘贴给你的 Agent 即可开始修订。',
    compare: '对比版本', accept: '全部验收', accepted: '已验收，相关评论已解决',
    cancel: '取消批次', revise: '继续修改', release: '结束本轮并保留已发布的版本。评论会保持未解决，可补充说明后重新提交。',
    confirm: '结束本轮', released: '已结束本轮，可重新选择建议',
  },
  handoff: {
    region: '交给 Agent',
    /** @param {number} count */
    waitingOpen: count => `${count} 条待处理的评论`,
    /** @param {number} count */
    waitingAgent: count => `${count} 条给 Agent 的评论`,
    copyAll: '复制 · Agent 解决评论',
    /** @param {number} count */
    copiedAll: count => `已复制 ${count} 条评论，粘贴给你的 Agent`,
    hint: '粘贴给任何 Agent 都能照着改。已接入的 Agent，直接说「处理 Open Artifact 上的评论」。',
    setUp: '接入 Agent',
    copyOne: '直接处理 · Agent 解决评论',
    /** @param {number} number */
    copiedOne: number => `已复制评论 ${number}，粘贴给你的 Agent`,
    copyFailed: '没有复制成功，请再试一次',
    copied: '已复制',
  },
  agentPrompt: {
    /** @param {{ count: number, title: string }} p */
    intro: ({ count, title }) => `请按 Open Artifact 上的 ${count} 条评论修改「${title}」。`,
    /** @param {string} url */
    page: url => `- 页面：${url}`,
    /** @param {string} artifactId */
    artifactId: artifactId => `- artifactId：${artifactId}`,
    /** @param {number} version */
    latestVersion: version => `- 最新版本：v${version}（发布新版本时 baseVersion 用你读到的版本）`,
    howTitle: '## 怎么完成',
    /** @param {string} artifactId */
    stepRead: artifactId => `1. 读最新版本：MCP 先用 \`inspect\`，再用 \`read\` 按 paths 读取（artifactId: ${artifactId}）。`,
    /** @param {boolean} isOne */
    stepUpdate: isOne => `2. 改完发布新版本：MCP 用 \`patch\`，带上 baseVersion，并在 note 里一句话写清改了什么、回应了${isOne ? '这条评论' : '哪几条评论'}。`,
    /** @param {boolean} isOne */
    stepReply: isOne => `3. ${isOne ? '回复这条评论' : '每条评论都回复一次'}：MCP 用 \`reply_comment\`（commentId 见上），说明在哪个版本改的，并设 \`resolve: true\` 关闭讨论。`,
    /** @param {string} guideUrl */
    stepHttp: guideUrl => `4. 没有 Open Artifact MCP 时，照 ${guideUrl} 用 HTTP API 做同样的三步。`,
    /** @param {number} number */
    commentTitle: number => `## 评论 ${number}`,
    /** @param {string} spot */
    spot: spot => `- 位置：${spot}`,
    /** @param {{ author: string, body: string }} p */
    said: ({ author, body }) => `- ${author}：${body}`,
    /** @param {string} commentId */
    commentId: commentId => `- commentId：${commentId}`,
    wholePage: '整个页面',
    somewhereOnPage: '页面上的一处',
    /** @param {string} words */
    words: words => `「${words}」`,
    /** @param {string} selector */
    element: selector => `元素 \`${selector}\``,
    /** @param {number} version */
    writtenOn: version => `写于 v${version}`,
    /** @param {{ where: string, details: string[] }} p */
    spotWithDetails: ({ where, details }) => `${where}（${details.join('，')}）`,
  },
  drawer: {
    titles: { comments: '评论', data: '数据' },
    closeLabels: { comments: '关闭评论', data: '关闭数据' },
  },
  topBar: {
    /** @param {number} count */
    openComments: count => `评论，${count} 条待处理`,
    data: '数据',
    /** @param {number} count */
    dataCount: count => `数据（${count} 条）`,
    newTitle: '新标题',
    renamed: '已重命名',
    linkCopied: '已复制链接',
    linkCopyFailed: '复制不了，浏览器没给剪贴板权限',
    starred: '已标星',
    unstarred: '已取消星标',
    /** @param {string} reason */
    starFailed: reason => `星标没有保存：${reason}`,
    /** @param {{ takesDown: boolean, reason: string }} p */
    removeFailed: ({ takesDown, reason }) => `${takesDown ? '下架' : '删除'}没有成功：${reason}`,
  },
  data: {
    loading: '正在加载数据…',
    /** @param {string} reason */
    loadFailed: reason => `数据没有加载出来：${reason}`,
    emptyTitle: '这个页面还没有收集到数据。',
    emptyText: '报名、投票这类页面收到的内容会显示在这里。',
    /** @param {number} count */
    documentCount: count => `${count} 条`,
    content: '内容',
    updated: '最后修改',
    anonymous: '匿名访客',
  },
  liveUpdates: {
    /** @param {string} agent */
    fixed: agent => `${agent} 按你的意见改好了`,
    seeChanges: '看改了什么',
    seeLatest: '看最新版本',
    /** @param {number} version */
    published: version => `v${version} 已发布`,
    seeNew: '看新版本',
  },
  versions: {
    /** @param {number} version */
    oldLabel: version => `v${version} · 旧版`,
    /** @param {{ version: number, isOld: boolean }} p */
    buttonLabel: ({ version, isOld }) => `版本 ${version}${isOld ? '，不是最新版本' : ''}，选择版本`,
    /** @param {{ author: string, version: number }} p */
    restoredBy: ({ author, version }) => `${author} 用 v${version} 覆盖`,
    /** @param {{ author: string, via: string }} p */
    publishedVia: ({ author, via }) => `${author} 用 ${via} 发布`,
    /** @param {string} author */
    publishedOnWeb: author => `${author} 在网页上发布`,
    /** @param {{ missing: number, latest: number }} p */
    missing: ({ missing, latest }) => `没有 v${missing}，显示的是最新的 v${latest}。`,
    /** @param {number} version */
    viewingOld: version => `你在看 v${version}，不是最新版本。`,
    /** @template T @param {{ version: number, time: T, author: string }} p @returns {(string | T)[]} */
    viewingOldPublished: ({ version, time, author }) => [`你在看 v${version}（`, time, `，${author} 发布），不是最新版本。`],
    showLatest: '看最新版本',
    /** @param {number} version */
    overwriteWith: version => `用 v${version} 发布新版本`,
    latest: '最新',
    compare: '和上一版对比',
    menuLabel: '版本',
    loading: '正在加载版本…',
    loadFailed: '版本没有加载出来，稍后再打开看看。',
    /** @param {{ from: number, to: number }} p */
    compareTitle: ({ from, to }) => `对比 v${from} → v${to}`,
    comparing: '正在对比…',
    /** @param {number} version */
    versionFailed: version => `v${version} 没有加载出来，稍后再试。`,
    /** @param {number} version */
    preview: version => `预览 v${version}`,
    sameText: '文字无变化。请切换预览，核对布局、图表和交互。',
    marks: { changed: '改', added: '新', removed: '删' },
    /** @param {number} count */
    changedCount: count => `改了 ${count} 处`,
    /** @param {number} count */
    addedCount: count => `新增 ${count} 处`,
    /** @param {number} count */
    removedCount: count => `删了 ${count} 处`,
    /** @param {number} version @param {number} next */
    overwriteTitle: (version, next) => `用 v${version} 的内容发布 v${next}？`,
    /** @param {{ next: number, older: number, latest: number }} p */
    overwriteMessage: ({ next, older, latest }) => `会发布 v${next}，内容和 v${older} 一样。v${latest} 和更早的版本都会保留，随时可以再换回来。`,
    /** @param {number} version */
    overwriteConfirm: version => `发布 v${version}`,
    /** @param {{ older: number, published: number }} p */
    overwritten: ({ older, published }) => `已用 v${older} 的内容发布 v${published}`,
  },
  share: {
    loading: '正在加载…',
    manage: '调整权限',
    /** @param {number} count */
    invitedCount: count => `指定名单 · ${count} 人`,
    unprotected: '无需密码',
    commentsOn: '显示评论及姓名', commentsOff: '不显示评论',
    writeOn: '匿名可写共享数据', writeOff: '禁止匿名写入',
    listedOn: '列入主页，可被搜索', listedOff: '不列入主页',
    whoCanSee: '谁能看到',
    publicLinksOff: '工作区管理员已关闭公开链接',
    visibilityDescriptions: {
      private: '只有你自己',
      specified: '只有你在下面添加的人',
      workspace: '默认。工作区所有成员都可以打开，可在下方调整成员权限',
      public_link: '访客无需登录。请核对下方的公开范围和访问限制。',
    },
    emailPlaceholder: '输入对方的邮箱',
    emailLabel: '对方的邮箱',
    emailInvalid: '请输入有效的邮箱，比如 name@example.com',
    add: '邀请并发送邮件',
    givePersonMore: '给某个人更多权限',
    peopleHintSpecified: '添加后对方会收到邮件。可查看：使用页面；可评论：再加评论；可编辑：还能发布新版本。',
    peopleHint: '可以单独添加外部人员，或为特定成员设置更高的权限。添加后对方会收到邮件。',
    /** @param {string} name */
    roleOf: name => `${name} 的权限`,
    invited: '已邀请',
    remove: '移除',
    role: '权限',
    anonymousWrite: '允许匿名访客写入共享数据',
    anonymousWriteHint: '适合对外的报名表。',
    showsComments: '对外显示评论',
    showsCommentsHint: '访客可以看到评论和评论人的名字，但不能发表评论。',
    publicLink: '公开链接',
    publicLinkHint: '访客打开最新版本。以下设置会立即生效。',
    expiry: '有效期',
    password: '访问密码',
    listed: '列在我的主页',
    personalPage: '看我的主页',
    listedHint: '陌生人能在你的主页上看到它，搜索引擎也能找到。',
    notListable: '设了访问密码的页面不能列出。',
    neverExpires: '永不过期',
    /** @param {number} days */
    expiresIn: days => `${days} 天后过期`,
    /** @param {string} date */
    keepsExpiry: date => `保持 ${date} 过期`,
    /** @param {string} date */
    expiredOn: date => `已于 ${date} 过期`,
    passwordSet: '已设置访问密码',
    changePassword: '更改',
    removePassword: '取消密码',
    newPassword: '输入新密码',
    noPassword: '不设置',
    keepOldPassword: '保留原密码',
    saving: '正在保存…',
    savedNow: '已保存，立即生效',
    undo: '撤销',
    /** @param {string} label */
    visibilityChanged: label => `可见范围已改为「${label}」`,
    /** @param {string} role */
    workspaceRoleChanged: role => `工作区成员权限已改为「${role}」`,
    /** @param {string} name */
    personRemoved: name => `已移除 ${name}`,
    /** @param {string} name */
    removePerson: name => `移除 ${name}`,
    confirmPublic: {
      title: '把这个页面设为公开？',
      message: '请确认访客权限和链接有效期。',
      confirm: '设为公开',
    },
    access: {
      title: '有权限的人',
      author: '作者',
      /** @param {number} count */
      workspaceEveryone: count => `工作区的 ${count} 位成员`,
      anyoneWithLink: '任何拿到链接的人',
      linkRole: '可查看',
    },
  },
  shareX: {
    readiness: {
      ready: '可以分享。公开、已列在主页、永不过期。',
      /** @param {string} date */
      expires: date => `链接会在 ${date} 过期，过期后推文里的链接就打不开了。`,
      not_listed: '公开了，但没有列在主页上，所以 X 上不会出现卡片图。',
      not_public: '只有能打开这个页面的人看得到，X 上的读者打不开。',
      has_password: '链接设了密码，X 上的读者打不开，也不会出现卡片图。',
      public_links_off: '工作区管理员关闭了公开链接，现在不能分享到 X。',
      removed: '这个页面已删除。',
    },
    fix: {
      expires: '改为永不过期',
      not_listed: '列在主页上',
      not_public: '公开并列在主页',
      has_password: '去掉密码并列在主页',
    },
    fixConfirm: {
      title: '公开这个页面？',
      message: '任何拿到链接的人都能打开它，它也会出现在你的主页上，链接永不过期。',
      confirm: '公开并列在主页',
    },
    fixed: '已公开并列在主页',
    styles: {
      label: '文案样式',
      title_summary: '标题 + 摘要',
      title_only: '只放标题',
      custom: '我自己写',
    },
    textLabel: '发帖文案',
    /** @param {{ used: number, max: number }} p */
    counter: ({ used, max }) => `${used} / ${max}`,
    counterHint: '中文按 2 计，链接固定按 23 计',
    /** @param {number} over */
    overLimit: over => `超出 ${over}，删短一些才能发`,
    saveCustom: '保存为默认文案',
    customSaved: '已保存。读者点「分享到 X」时也会用这段文案。',
    usesSaved: '读者点「分享到 X」时用的是你保存的文案。',
    useGenerated: '改回自动文案',
    generatedRestored: '已改回自动文案',
    previewLabel: '卡片预览',
    previewMissing: '列在主页上之后才会生成卡片图。',
  },
  report: {
    sent: '已提交举报，谢谢。',
    /** @param {string} message */
    failed: message => `没有提交成功：${message}`,
  },
}
