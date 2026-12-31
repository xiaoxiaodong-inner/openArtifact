// @ts-check
export default {
  resetScope: '此视图会清除不适用的筛选条件',
  across: '跨工作区',
  expandSearch: '在当前工作区搜索',
  pending: '待处理',
  filter: '筛选',
  /** @param {number} n */
  pages: n => `${n.toLocaleString('zh-CN')} 个页面`,
  /** @param {number} n */
  filterPages: n => `筛选这 ${n.toLocaleString('zh-CN')} 个页面`,
  filters: {
    all: '全部',
    starred: '星标',
    mine: '我发布的',
    shared: '分享给我的',
    removed: '最近删除',
    waiting_for_me: '等我处理',
    waiting_for_my_agent: '等我的 Agent 处理',
  },
  filterDescriptions: {
    all: '这个工作区里的人和他们的 Agent 发布的页面。',
    starred: '你标为重要的页面，跨工作区汇总，仅自己可见。',
    mine: '你发布的，和你的 Agent 代你发布的。',
    shared: '作者把你加进分享名单的页面，不论它在哪个工作区。',
    removed: '删除后所有人都看不到。30 天内可以恢复，之后彻底删除；也可以现在就永久删除，立即释放存储空间。',
    waiting_for_me: '有评论在等你回复。',
    waiting_for_my_agent: '这里汇总未解决的修改建议。打开页面可查看批次进度。',
  },
  connectAgents: 'Agent 接入',
  letAgentPublish: '让 Agent 发布',
  templates: {
    button: '模板',
    dialogTitle: '官方模板',
    dialogDesc: '供你的 Agent 一键套用的页面骨架。首次创建时自动注入，创建后完全归属页面本身，可随时用 patch 改写任意文件。',
    docsGuideName: '多章节规范与指南',
    docsGuideSummary: '三栏手册布局、Markdown 驱动、内置自检清单与 ⌘K 全文检索，适合团队规范、Playbook 与知识指南。',
    lightPreview: '浅色',
    darkPreview: '深色',
    themeToggleLabel: '预览主题',
    previewFrameTitle: 'docs-guide@v1 模板实时预览',
    promptLabel: '发给你的 Agent',
    promptText: '请使用 Open Artifact 官方模板 docs-guide@v1 为我发布一份多章节指南：先调用 get_template(id="docs-guide@v1") 获取契约，再只提交 guide.json 与 chapters/*.md，并设置 template="docs-guide@v1"。',
    copyPrompt: '复制给 Agent 使用',
    copiedPrompt: '已复制',
    openFullPreview: '打开完整预览',
    backToHome: '返回主页',
    previewPageTitle: 'docs-guide@v1 模板预览',
    copyOnCreateBadge: 'Copy-on-Create',
  },
  nameNudge: {
    title: '设置你的名字',
    /** @param {string} name */
    text: name => `现在团队成员在评论和通知里看到的是「${name}」。设一个大家认得出的名字。`,
    action: '去设置',
  },
  headingSearch: '搜索结果',
  headingAll: '全部',
  /** @param {number} count */
  resultCount: count => `${count} 个页面`,
  /** @param {{ search: string, count: number }} p */
  searchResultCount: ({ search, count }) => `搜索「${search}」· ${count} 个页面`,
  removedTable: {
    title: '标题',
    removed: '删除',
    size: '占用空间',
    kept: '保留',
    actions: '操作',
    restore: '恢复',
    purge: '永久删除',
    searchPlaceholder: '搜索已删除页面的标题或删除人…',
    clearSearch: '清除搜索',
    selectAll: '全选本页',
    /** @param {string} title */
    selectRow: title => `选择「${title}」`,
    batchRestore: '批量恢复',
    batchPurge: '批量永久删除',
    clearSelection: '取消选择',
    /** @param {{ page: number, totalPages: number, total: number }} p */
    pagination: ({ page, totalPages, total }) => `第 ${page} / ${totalPages} 页 · 共 ${total.toLocaleString('zh-CN')} 个页面`,
    prevPage: '上一页',
    nextPage: '下一页',
  },
  cardActions: {
    /** @param {string} title */
    star: title => `标为星标：「${title}」`,
    /** @param {string} title */
    unstar: title => `取消星标：「${title}」`,
    copyLink: '复制链接',
    rename: '重命名',
    /** @param {string} title */
    more: title => `「${title}」的更多操作`,
    renameTitle: '重命名页面',
    renameLabel: '页面标题',
    renameRequired: '标题不能为空',
    renameSave: '保存',
  },
  toolbar: {
    label: '筛选和排序',
    searchPlaceholder: '在当前列表筛选…',
    clearSearch: '清除筛选词',
    author: '作者',
    allAuthors: '全部作者',
    source: '来源',
    allSources: '全部来源',
    visibility: '可见范围',
    allVisibilities: '全部可见范围',
    /** @param {{ label: string, value: string }} p */
    selected: ({ label, value }) => `${label}: ${value}`,
    resetAll: '清除筛选',
    sort: '排序',
    sorts: { starred: '最近标星', updated: '最近更新', title: '按标题', comments: '待处理评论最多' },
    /** @param {{ label: string, count: number }} p */
    withCount: ({ label, count }) => `${label}（${count}）`,
    /** @param {string} label */
    clear: label => `清除筛选：${label}`,
    viewLabel: '视图模式',
    views: { grid: '网格', list: '列表' },
  },
  listTable: {
    title: '页面',
    author: '作者 / 来源',
    visibility: '可见范围',
    comments: '评论',
    updated: '更新',
    actions: '操作',
  },
  /** @param {number} count */
  loadMore: count => `加载更多（还有 ${count} 个）`,
  backToFirst: '回到开头',
  sidebar: {
    filter: '视图',
    waiting: '待处理',
    /** @param {number} count */
    countTitle: count => `${count} 个页面`,
  },
  /** @param {string} workspace */
  fromWorkspace: workspace => `来自工作区「${workspace}」`,
  /** @param {{ count: number, forAgent: number }} p */
  unresolvedComments: ({ count, forAgent }) => `${count} 条未解决评论${forAgent > 0 ? ` · 其中 ${forAgent} 条修改建议` : ''}`,
  empty: {
    firstSteps: ['在「Agent 接入」里给你的 Agent 一个 token', '让 Agent 把设计稿、报告或看板发布到这里', '在页面上直接评论，选「标为修改建议」后提交批次'],
    /** @param {string} search */
    searchTitle: search => `没有找到「${search}」`,
    searchText: '搜索会查标题、作者的名字和发布它的 Agent。',
    clearSearch: '清除搜索',
    narrowedTitle: '没有符合这些筛选条件的页面',
    viewAll: '查看全部',
    connectAgent: '连接 Agent',
    inviteMembers: '邀请成员',
    filters: {
      all: { title: '还没有页面', text: '在「Agent 接入」里连接你的 Agent，然后让它把设计稿、报告或看板发布到这里。' },
      starred: { title: '还没有星标页面', text: '在页面卡片、列表行或阅读页顶栏点一下星标，就能把重要页面固定在这里，随时快速找回。' },
      mine: { title: '你还没有发布页面', text: '连接你的 Agent，让它把页面发布到这里。' },
      shared: { title: '还没有人把页面分享给你', text: '作者在分享设置里加上你之后，会出现在这里。' },
      removed: { title: '没有可以恢复的页面', text: '你删除的页面会在这里留 30 天。' },
      waiting_for_me: { title: '没有等你回复的评论', text: '有人评论你的页面，或回复你的评论时，会出现在这里。' },
      waiting_for_my_agent: { title: '没有给 Agent 的评论', text: '标为修改建议的评论会出现在这里，提交后可交给 Agent。' },
    },
  },
}
