# 自托管与数据恢复

适用于需要自行配置 Supabase、Vercel 和备份的维护者。

## 建立正式环境

1. 在 Supabase 新加坡区域建项目，在 SQL Editor 按文件名顺序完整执行 `supabase/migrations/` 内所有迁移。初始迁移为 `20260928163502_initial.sql`，随后执行 `20260928164246_harden_policy_execution.sql`。这些 SQL 建立表、最小访问授权、行级策略、私有 Storage bucket 和邀请码检查。已经执行过的迁移不要再次执行。
2. 在 `invite_control` 插入首个邀请码的 SHA-256。示例 SQL：`insert into public.invite_control(id, code_hash) values (1, encode(digest('请换成长随机邀请码', 'sha256'), 'hex'));`。请自行生成至少 12 字符的随机码，仅私下保存明文。第一位用该码注册的用户自动成为管理员，其预设目标为 7.5 / 2027-02-28 / 每周 10 小时；首次登录仍会显示目标设置。后续成员默认不带分数和日期。
3. 在 Supabase Auth 启用 **Confirm email**，将 **Site URL** 和允许的 **Redirect URLs** 设置为实际站点地址（本机为 `http://localhost:3000`）。建议在 Auth Hooks 启用 **Before User Created**，指向 `public.jiawenlex_before_user_created`，以返回清楚的邀请码错误。数据库还在 `auth.users` 的 INSERT 事务内强制验证邀请码和活动账号上限，即使尚未打开 Hook 也无法绕过邀请限制。保持匿名登录关闭。
4. 打开项目 **Settings → API Keys**，将 Publishable key 填入 `.env.local` 的 `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`，将 Secret key 填入 `SUPABASE_SECRET_KEY`；项目 URL 填入 `NEXT_PUBLIC_SUPABASE_URL`。代码也兼容旧项目的 `SUPABASE_SERVICE_ROLE_KEY`。Secret key 仅用于服务端。为 Supabase Auth 配置外部 SMTP；同一 SMTP 可供每日提醒使用，并填写 `.env.local` 中的 SMTP 参数。填好密钥并执行迁移、初始化邀请码后，将 `NEXT_PUBLIC_DEMO_MODE=false`，重启开发服务器进入真实登录流程。
5. 配置独立的私有 S3 兼容存储和 `BACKUP_ENCRYPTION_SECRET`，并为部署环境填写相同变量。注销、删除、撤销分享以及一年清理在写入外部加密删除记录失败时会停止，避免恢复旧备份后复现已删数据。备份桶不能公开访问，也不能与 Supabase Storage 混用。
6. 生成长度至少 32 字符的独立 `AI_KEY_ENCRYPTION_SECRET`、`FILE_ACCESS_SECRET` 和 `CRON_SECRET`。用户的 AI 密钥在服务端以 AES-256-GCM 加密保存，浏览器只能读取服务商名称与是否已配置。
7. 在 Vercel 创建 Next.js 项目并填写环境变量，部署前确保 `NEXT_PUBLIC_DEMO_MODE=false`。免费试用地址可能在中国大陆访问不稳定；本项目没有为大陆访问作保证。Vercel Hobby 仅适用非商业个人用途。
8. 在 Supabase Vault 中保存 `jiawenlex_site_url`（正式网站根 URL）和 `jiawenlex_cron_secret`（与环境变量 `CRON_SECRET` 相同），启用 `pg_cron` 与 `pg_net`，再执行 `supabase/cron.sql`。提醒任务每 15 分钟检查时区与用户设定时间，且同一当地日期只发一次；清理任务每日处理一批超过一年的原始内容。邮件提醒默认关闭。
9. 将仓库放入 GitHub 后，在 Actions Secrets 中配置 `.github/workflows/backup.yml` 使用的数据库与备份变量。工作流每周生成数据库和文件的 AES-256-GCM 加密快照，并立即校验新快照；只保留最近 4 份完整快照。另需每月在独立恢复环境执行恢复演练。

首次正式上线前，管理员应检查所有共享资料的来源与使用许可。普通成员不能审批自己的共享资料；管理员界面只读取待审核共享资料与成员名，不展示他人私有练习或 AI 密钥。

### QQ 邮箱配置

先在 QQ 邮箱设置中开启 SMTP 并取得客户端授权码。授权码用于 SMTP，不能填写 QQ 登录密码。按 [腾讯的邮件连接说明](https://main.qcloudimg.com/raw/document/product/pdf/1270_46586_cn.pdf)，普通 QQ 邮箱可使用 `smtp.qq.com` 和 SSL 端口 `465`。

在被 Git 忽略的 `.env.local` 填写：

```dotenv
SMTP_HOST=smtp.qq.com
SMTP_PORT=465
SMTP_USER=你的完整QQ邮箱地址
SMTP_PASSWORD=QQ邮箱客户端授权码
SMTP_FROM=你的完整QQ邮箱地址
```

这些环境变量供网站发送提醒使用。注册验证和密码重设由 **Supabase Auth** 发送，还需要到项目 **Authentication → Emails → SMTP Settings** 打开 Custom SMTP，填写相同主机、端口、用户名、授权码和发件地址，发件人名称填 `JiawenLex`。只填本机文件不会改变 Supabase 邮件配置。项目的 Secret key 也不能修改 Auth 管理配置；该操作需要后台管理权限。保存后再验证收信和密码重设。参阅 [Supabase SMTP 说明](https://supabase.com/docs/guides/auth/auth-smtp)。

首次初始化生成的邀请码保存在 `.env.local` 的 `JIAWENLEX_INITIAL_INVITE_CODE`；数据库只保存其 SHA-256。该本机变量用于首次注册，管理员后续轮换邀请码时不会自动更新这份旧副本。请勿提交 `.env.local` 或把它放进公开附件。

### 数据隔离检查

`supabase/tests/access-control.sql` 可在全新、没有真实账号的测试项目执行。它在一个事务中检查邀请码、5 个活动账号上限、所有者隔离、管理员隔离、分享和评论、撤销及移除成员；最后回滚全部测试数据，不发送邮件。不要在已有真实账号的项目运行。

Supabase 顾问可能显示 `RLS Enabled No Policy`：邀请码、加密密钥、转写任务、提醒发送记录和删除记录这五张表刻意只允许服务端角色访问，成员没有访问授权或策略。这属于预期的拒绝访问配置。新数据库的索引也可能被标记为尚未使用，需积累实际工作负载后评估。

已有真实账号的项目可在 SQL Editor 完整执行 `supabase/tests/live-v1.sql`，验证会话、计划保存/回滚、附件路径和预算预留。脚本只创建事务内临时记录，最后全部回滚；不撤销真实会话，不发送邮件或调用 AI。需要管理员数据库权限和至少一个有效成员会话；预留的未来测试周必须为空。

## 备份、验证与恢复演练

备份工作机使用 PostgreSQL 17 客户端（pg_dump、pg_restore、psql）和 Node.js 22.18+。本机命令通过包装器加载被忽略的 .env.local 和代理设置：

```text
pnpm backup backup
pnpm backup verify
```

backup 上传 AES-256-GCM 加密的数据库 dump、私有文件和版本 2 清单，然后下载、解密、校验长度/SHA-256 和 pg_restore 可读性。最后写入 verified 标记，再清理至最近 4 份已验证快照。校验失败不会淘汰旧快照；旧版快照须指定 SNAPSHOT_PREFIX 执行 verify。备份排除平台 cron/net/Vault 和 Auth 会话数据。

每月在**不同的、可丢弃的恢复项目**中，按当前仓库全部迁移建立空表和权限，设置固定 SNAPSHOT_PREFIX、RECOVERY_DATABASE_URL、RECOVERY_SUPABASE_URL、RECOVERY_SUPABASE_SECRET_KEY 和 RESTORE_CONFIRM=fresh-recovery-project。执行 pnpm backup restore-database，只导入白名单中的应用表、Auth users/identities 数据，并自动重放独立删除记录；随后 pnpm backup restore-files 恢复仍被授权资料/有效录音引用的文件。目标数据库有成员或学习记录时拒绝导入；旧会话不恢复；已过期原文清除，摘要保留。迁移必须与备份表结构相容。导入或权限检查有错误时不能算演练通过。

需要单独下载时，设置私有目录中的新文件路径 RECOVERY_DUMP_PATH，运行 pnpm backup download。明文 dump 含私人数据，演练结束后清除。恢复项目不可公开，实际核对账号注销、分享撤销、附件归属和权限隔离后销毁。完整性验证和本机模拟都不能代替真实恢复，具体步骤见 [服务配置指南](service-setup.md)。

没有真实服务凭据时，无法在本机完成邮件、邀请钩子、AI 提供商账单和恢复演练。部署前必须实际演练一次，再把站点提供给朋友。免费 Supabase 项目可能因不活跃暂停，备份存储的免费额度也需在创建时核验。
