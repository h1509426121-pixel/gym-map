# 生产数据库独立备份（部署前必做）

> 状态（2026-12-13）：**工具已就绪并自验证通过；生产备份还没有做**——做备份需要生产数据库的连接凭据，
> 本次执行的环境里没有（既没有 `SUPABASE_DB_URL`，也没有 Supabase 访问令牌）。所有者执行一次即可。

## 怎么跑

```bash
# 1. 直连地址（端口 5432，不是 6543 的连接池）；连接串只进环境变量，不会被打印
export SUPABASE_DB_URL='postgresql://postgres:<数据库密码>@db.<项目 ref>.supabase.co:5432/postgres'

# 2. 备份目录必须在仓库之外（脚本会拒绝仓库内的路径），默认 ~/easy-pro-backup-<时间>
node ops/prod-backup.mjs --out "$HOME/easy-pro-backup-$(date +%Y%m%d-%H%M)"

# 3. 屏幕上是 PASS/FAIL；机器可读的结果在 <目录>/verify.json
```

需要：`pg_dump` / `pg_restore` / `psql`（客户端版本**不能比服务器旧**，脚本第一步就检查），
以及仓库根目录的 `npm install`（恢复验证用 `embedded-postgres`，不依赖 Docker、不开通任何付费服务）。

## 它做了什么

| 步骤 | 产物 | 说明 |
|---|---|---|
| 角色与权限 | `roles.sql` | `pg_dumpall --globals-only --no-role-passwords`：角色、成员关系、默认权限；**不导出口令哈希** |
| 全库 | `full.dump` | `pg_dump -Fc`：结构 + 数据 + 权限（保留 owner 与 ACL） |
| 结构 / 数据分开 | `schema.dump` / `data.dump` | 评审与部分恢复用 |
| 清单 | `manifest.json` | 服务器版本、库名、`public` 与 `easy_private` 每张表的**行数与内容摘要**（不含任何记录内容） |
| 完整性 | `SHA256SUMS` | 每个文件的 SHA-256；另用 `pg_restore --list` 确认 `full.dump` 能读出对象清单 |
| 恢复能力 | `verify.json` | 把 `full.dump` 的 `public` / `easy_private` 恢复进一个**本地隔离** PostgreSQL，再逐表比对行数与摘要 |

脚本只读生产库（`pg_dump` / `pg_dumpall` / `select`），不写、不改、不删；不打印连接串，不打印记录内容。

## 自验证结果（2026-12-13，本地真实 PostgreSQL 16.16，仿生产结构）

用一台真实的 PostgreSQL 16.16 当「生产」跑的完整流程：

- `PASS  客户端 pg_dump 不比服务器旧`
- `PASS  四份备份文件都已写出且非空`
- `PASS  清单已写（5 张应用表，只有行数与摘要）`
- `PASS  SHA-256 清单已写；full.dump 能被 pg_restore 列出对象 :: objects=41`
- `PASS  恢复进隔离 PostgreSQL 后逐表行数与内容摘要一致 :: 5 张表全部一致（恢复时跳过了 1 条跨模式外键）`

三道护栏也都实测过：备份目录在仓库内 → 拒绝；连接池地址（6543 / pooler）→ 拒绝；没有连接串 → 拒绝。

## 已知的限制（不要当成已验证）

1. **整集群恢复没有验证过。** 第 7 步只恢复 `public` 与 `easy_private` 两个应用模式；`auth` / `storage` /
   `realtime` 模式与 `pg_graphql`、`pgsodium` 等扩展在普通 PostgreSQL 里建不出来，指向它们的外键会被跳过
   （自验证里就是那 1 条）。**真正的整集群恢复演练必须在 Supabase 的隔离项目上做**，那是需要所有者账号的另一件事。
2. **角色口令没有备份**（`--no-role-passwords`）。恢复到一个新项目时角色由 Supabase 重建；同一集群上的
   「原地恢复」需要所有者另外保存 `postgres` 角色的口令。
3. **备份文件含全量业务数据与 `auth` 模式（邮箱、加密后的口令）**：目录 700、文件 600，按敏感数据保管，
   不要放进仓库、不要上传到任何第三方网盘。
4. **补做备份之后**，还要复查一次 `manifest.json` 的行数与所有者预期一致（尤其是 `public.gym_items`
   339 行、`easy_private.accounts` 的账户数），再进入部署。
