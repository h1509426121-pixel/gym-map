# 小米健康真实数据接入 — 交付断点

分支：`dev/health-fix`（PR #80）｜基线：`02db2c8`

## 一、已核实的事实

**OpenCode 本地无未提交成果**：`/Users/mac/EasyPro-OpenCode` 工作区干净，位于 `main@f14af43`，无可复用代码。

**原桥接脚本不是真实接入**（`scripts/xiaomi_sync_bridge.py`，131 行）：

| 位置 | 问题 |
|---|---|
| L36 | `access_token = "mock_xiaomi_token_secured"` 硬编码模拟令牌 |
| L40 | `fetch_device_data(days=7)` 仅 7 天 |
| L50 | 注释自述为 "Desensitized sample payload" |
| L55 | 固定示例体重 `70.5` |
| L88 | 唯一网络调用是 POST 到 **只读** `health_read` |
| L126 | `fetch_device_data(days=7)` |

**关键结论：脚本不存在任何写入路径**，唯一请求是只读 RPC，因此不可能持久化数据。

## 二、本轮已完成

`scripts/xiaomi_sync_bridge.py` 改为 **fail-closed**：
- 移除硬编码模拟令牌（改为 `None`，必须来自真实 provider）
- 移除固定示例载荷；`fetch_device_data` 改为抛出 `NotImplementedError`，明确"不得使用模拟数据冒充采集成功"
- 移除把 `health_read` 当作写入路径的调用

验证：`python3 -c ast.parse` 通过；`mock_xiaomi_token` / `70.5` 匹配数为 **0**。

## 三、未通过的验收项

| # | 验收项 | 状态 |
|---|---|---|
| 1 | 真实小米账户/授权数据源可获取数据 | **未完成** |
| 2 | 获取真实体脂秤或手环记录（非示例） | **未完成** |
| 3 | 时间/字段/数值/单位与原始来源一致 | 未完成 |
| 4 | 重复同步不产生重复 | 未完成 |
| 5 | 增量同步不丢失不覆盖 | 未完成 |
| 6 | 隔离环境 Supabase 写入+读取闭环 | **未完成** |
| 7 | 何/玉健康数据权限隔离 | 未完成 |
| 8 | 网络故障/认证失效不污染数据 | 未完成 |
| 9 | 原有手动身体记录与训练正常 | 未验证 |
| 10 | 自动化方案可实际运行 | **未完成** |

## 三点五、数据来源核查结论（本轮，已核实）

### 推荐方案：`mifit`（PyPI 0.4.0，github.com/Jenwein/mifit，MIT）

**认证**：终端二维码 → 用小米运动健康 App 扫码授权。**密码不经过该工具**。
会话存 `~/.mifit/session.json`；401 时用 passToken 自动续期一次并重试。
passToken 是账户级凭证，等同密码，必须按密码保管。

**区域**：全部验证基于**一个中国区（UTC+8）真实账户**，与 App 显示值逐项比对。
其他区域已路由但未验证。

**已与 App 核验的字段**（可直接使用）：

| 需求 | 状态 |
|---|---|
| 体重 + 测量时间 | ✅ 已核验（`weight`） |
| BMI | ✅ 已核验 |
| 睡眠时长 + 分期（深睡/浅睡） | ✅ 已核验（`sleep`，含阶段时间线） |
| 静息心率 | ✅ 已核验（`heart_rate_daily`） |
| 每日步数 | ✅ 已核验（`steps`） |
| 血氧、压力、卡路里、运动记录 | ✅ 已核验 |

**关键缺口——未能核验，仅存在于 raw 层**：

| 需求 | 状态 |
|---|---|
| **体脂率** | ⚠️ 仅 raw，**未与 App 核对** |
| **骨骼肌量** | ⚠️ 仅 raw，**未与 App 核对** |
| **肌肉量** | ⚠️ 仅 raw，**未与 App 核对** |
| 睡眠评分 | ⚠️ 仅 raw（`sleep_score`），未核验 |
| REM 阶段 | ⚠️ 作者设备无 REM 数据 |

原文明确：*`weight` | weight entries: time, weight, BMI (**body composition in `raw` only**) | yes; **body composition could not be checked and is in `raw` only***

**这意味着体脂秤 S800 的体成分数据目前没有经过验证的读取路径**，
必须先用 `mifit raw` 导出原始行、人工比对 App 后才能确定字段名与口径，
且必须严格区分肌肉量 / 骨骼肌量 / 肌肉率，不得换算。

**运行条件**：Python 3.12+；只读；仅读 App 已同步到小米云端的数据
（云端同步关闭时缺数据，最新一天可能不完整）；约 1 请求/秒 + 抖动，
超过 92 天需 `--long`；缺失值为 `None`，不虚构为 0。

### 其他候选（未核实源码，暂不采用）

- `lyizhuo/mi-fitness-mcp-cn`：声称含体成分（体重/BMI/体脂/肌肉量），逆向 RC4+签名
- `shkyyy18/mi_fitness_data_bridge`：需 user_id + passToken，AGPL-3.0
- `Tyleraltight/mi-health-mcp`：Cloudflare Workers，聚合日报接口
- `aestilog/mi-health-mcp`：基于上述，MIT

### 排除项

- Android Health Connect：需确认小米运动健康是否写入 Health Connect，未核实
- MiFit-Hack-API：需 root + mitmproxy 抓包，维护成本高且需安装代理证书
- 官方公开 API：**不存在**（小米未向个人开放）

## 三点六、真实读取已验证（2026-12-10）

环境：`/Users/mac/EasyPro-mifit-venv`（Python 3.12.16，uv 用户级安装，未改系统 Python）
版本：`mifit==0.4.0`｜会话：`~/.mifit/session.json`（0600）｜导出目录：`/tmp/easypro-health.*`（0700，文件 0600）

**已获取真实数据（最近 7 天）**

| 指标 | 结果 |
|---|---|
| 体重 | 73.0 kg，BMI 22.5，测量时间 2026-12-06 11:22:23 |
| 体脂率 | `body_fat_rate` = 19.4 |
| 骨骼肌量 | `skeletal_muscle_mass` = 31.5 |
| 肌肉量 | `muscle_mass` = 55.7 |
| 肌肉率 | `muscle_rate` = 76.3 |
| 骨量 / 内脏脂肪 / 腰臀比 / 身体评分 / 基础代谢 | 3.1 / 6.0 / 0.8 / 79 / 1640 |
| 睡眠 | 8 条，含 `deep_min` `light_min` `rem_min` `awake_min` `asleep_min` `sessions` |
| 静息心率 | 8 条，含 `resting_bpm` |

**重要修正**：README 称体成分"仅在 raw、未能核验"，但实测 raw 层**确实包含**体脂率、
骨骼肌量、肌肉量、肌肉率等共 52 个字段。字段可用，缺的只是与 App 的逐项比对。
肌肉量 / 骨骼肌量 / 肌肉率三者字段独立存在，**不得互相换算**。

**桥接已接入**：`scripts/xiaomi_sync_bridge.py` 改用 mifit SDK，移除全部模拟令牌与示例载荷。
实跑结果：`body=1 sleep=7 heart_rate_daily=7`。
**未写入 Supabase**——`health_read` 是只读接口，尚无授权写入路径，脚本明确不伪造同步成功。

## 四、下一步（按顺序）

**第一：完成最小真实读取验证（阻塞 #1、#2，需本人一次扫码）**

```
pip install mifit
mifit login          # 终端二维码，用小米运动健康 App 扫码
mifit weight --from 2026-11-01 --to 2026-12-10 --json weight.json
mifit sleep  --from 2026-12-01 --to 2026-12-10 --json sleep.json
mifit raw weight --from 2026-12-01 --to 2026-12-10   # 检查体成分原始字段
```

验证点：数值与 App 一致、时间与单位一致、缺失为 null。

**第二（已完成的方案核查，见上）**

需要研究并**核查实际源码与维护状态**，不能只看 README 或星标：
1. 小米官方接口/数据授权能力
2. Android Health Connect 与小米运动健康的数据共享
3. 小米运动健康数据导出
4. GitHub 上仍维护、能真实获取数据的开源项目
5. 利用现有 Android 手机实现低维护自动采集

对比维度：真实可用性、自动化程度、数据覆盖、认证稳定性、隐私安全、额外费用、是否需 Mac 常开、长期维护成本。

**第二：实现真实采集**（体重、体脂率、骨骼肌量、肌肉量、BMI、测量时间；睡眠时长/阶段/评分、静息心率、步数、更新时间）
- 严格区分肌肉量 / 骨骼肌量 / 肌肉率，不得错误换算
- 缺失用 `null`，不填零、不造数据

**第三：隔离写入契约**
- `health_read` 是读取接口；写入必须走**独立授权写入路径**
- 先在隔离环境实现并测试；生产写入需本人授权
- 与 PR #77 账户隔离契约兼容：仅何可读，玉、未登录、失效会话不可读

**第四：增量同步**
- 稳定记录 ID + 数据来源 + 测量时间 + 唯一约束
- 首次导入最近 90 天可得真实历史，保留更早历史
- 幂等、可中断恢复、失败保留上次成功结果
- 不覆盖手动录入

## 五、必须由本人授权的操作

- 小米账户登录/授权（最少必要操作）
- 生产 Supabase 写入
- 生产数据库结构变更与权限修改
- 正式启用

## 六、协作边界

- 不修改 PR #77（TRAE 负责账户业务）
- 不修改 PR #78（TRAE 负责灾备）
- 不删除原有训练或健康数据
- 不公开任何凭据
