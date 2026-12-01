# JiawenLex

JiawenLex 是一个雅思备考工作台，集日常练习、Academic 听读写模考、独立口语模拟、词汇复习、学习计划和错题复盘于一体。General Training 用户也可使用词汇、计划和资料库等通用功能。

**[游客在线体验](https://jiawen-lex.vercel.app/demo)** · [邀请账号登录](https://jiawen-lex.vercel.app/) · [自托管指南](docs/self-hosting.md)

游客无需报名或注册。演示使用原创题目与合成听力音频，作答、草稿和模考进度保存在当前浏览器。

## 可以体验什么

| 场景 | 操作 |
| --- | --- |
| 今日与计划 | 查看待办和最近练习，从原任务恢复作答，提交后确认完成。 |
| 听力与阅读 | 切换自由练习和计时模式，查看已答、漏答与标记。听力支持倍速、循环和精听。 |
| 写作与口语 | 保存写作草稿、查看字数。独立口语模拟包含 Part 1–3、Part 2 准备时间和文字演练。 |
| Academic 模考 | 连续完成听读写，刷新后继续计时，两篇作文分别保存。 |
| 错题与词汇 | 对照原文和参考答案，记录错因与备注，回忆词义并安排下一次复习。 |

## 演示截图

当前图库收录 20 张截图，覆盖备考档案、阅读与复盘、听力、口语、词汇和移动端。截图使用演示题目与模拟学习记录。

| 备考档案 | 计时阅读 |
| --- | --- |
| ![备考档案封面及今日阅读任务](docs/demo/v1.6.3/13-同次演示-档案闭合.png) | ![计时阅读中的原文、题目和作答进度](docs/demo/v1.6.3/17-同次演示-计时阅读.png) |
| **听力区间循环** | **口语计时练习** |
| ![听力播放器中的 A/B 区间和题目](docs/demo/v1.6.3/28-听力-AB区间.png) | ![口语 Part 2 示例题的计时、录音和转写界面](docs/demo/v1.6.3/29-桌面端-口语计时练习.png) |

[查看全部 20 张产品展示截图](docs/demo/v1.6.3/)

## 本地运行

需要 Node.js 22.18 或更新版本，推荐 Node.js 24，以及 pnpm 11。在仓库根目录运行：

```sh
pnpm install
pnpm dev
```

访问 [本地游客演示](http://localhost:3000/demo)。若希望工作台首页也直接进入本机演示，可以将 `.env.example` 复制为 `.env.local`，设置 `NEXT_PUBLIC_DEMO_MODE=true` 后重启开发服务器。

```sh
pnpm test
pnpm typecheck
pnpm build
```

数据库回归使用 PGlite。正式服务配置与网络代理设置见 [服务配置指南](docs/service-setup.md)。

## 技术与数据

- Next.js 16、React 19 和 Supabase Auth、PostgreSQL、Storage。正式账号按权限访问个人数据和共享资料。
- 正式写作草稿支持云端保存和加密本机暂存。游客使用独立的浏览器存储。
- 正式录音默认不保留。用户可主动选择保存录音，清理行为遵循站点保留策略。AI 反馈可选，配置方式见 [AI 设置](docs/ai-setup.md)。
- 正式模考套卷由管理员用已核验且具备使用权限的材料组配。自托管实例初始没有官方题库。

## 项目文档

| 内容 | 入口 |
| --- | --- |
| 部署、邮件、备份与恢复 | [自托管与数据恢复](docs/self-hosting.md) |
| 学习流程、模考与续做 | [实现与验收](docs/local-changes/learning-and-mock-exams-20261128.md) |
| 分阶段实现 | [第一阶段](docs/phase-one-implementation.md) · [第二阶段](docs/phase-two-implementation.md) · [第三阶段](docs/phase-three-implementation.md) |
| 历史修复与审计 | [v1 实施核对](docs/v1-implementation-audit-2026-09-29.md) · [v1 检查记录](docs/v1-review-2026-09-29.md) |
