# 跑步看板

统一命名与开发规则见[开发规范](../README.md)。产品需求、验证和接手点见[独立产品项目页](../../wsj-second-brain/02-Projects/独立产品.md)。

COROS 跑步日志，支持跑量趋势、热力图、单次详情、轨迹墙、周期汇总和 CSV 导出。在线站点位于 [GitHub Pages](https://wangsiji.github.io/running-dashboard/)。本地改动需要发布后才会出现在站点上。

```bash
pnpm install --frozen-lockfile
pnpm dev

# GitHub Pages 子路径构建
PATH_PREFIX=/running-dashboard pnpm build
pnpm preview

# 单文件离线版，浏览器直接打开 snapshot/running.html
pnpm snapshot
```

使用 Node.js 22。配置入口是 `config.yml`。里程目标沿用已有配置，周 70、月 300、年 2000 公里，仅用于展示进度。看板没有根据心率或里程自动生成训练处方。首页默认显示近 28 天。记录支持起止日期筛选，包含首尾两天，按记录的当地日期判断。日期范围可与搜索、年份、距离和省份叠加，筛选会同步影响路线地图，CSV 导出使用当前筛选结果，空结果时清空地图。

| 数据与界面 | 约定 |
| --- | --- |
| 次数与天数 | 同一天的多条记录分别计次，跑步天数去重 |
| 平均配速 | 总有效里程除以总运动时间，不平均各次配速 |
| 平均心率 | 对有心率和用时的记录按时间加权，缺测不补零 |
| 同期比较 | 按记录的当地日期比较，周从周一开始 |
| 连续周数 | 每周至少有一次记录，跨年按同一个周一起点去重 |
| 个人最佳 | 保留已有 FIT 最快分段计算，不等同于比赛净成绩 |
| 地图与轨迹墙 | 只展示公开轨迹的一部分，里程仍来自原始活动 |
| 离线版 | 嵌入生成时的数据、地图轮廓和代码，路线用 SVG 展示，无在线底图 |
| 导出 | CSV 使用当前记录筛选，热力图导出当前年份或全部年份 |

数据从 `sync/coros.py` 拉取到本机 `data/fit/`，经解析进入工作数据库，再生成前端读取的 `data/activities.json`。`data/imported.json` 保存成功导入的文件名，用于临时 Actions 运行环境的增量同步。新文件按活动 ID 合并，已发布活动在工作数据库为空时仍保留。

```bash
python3 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt

# 密码通过环境变量提供，避免进入命令参数和历史
# GitHub Actions 使用 COROS_ACCOUNT、COROS_PASSWORD 两项 Secret
.venv/bin/python sync/coros.py --only-run

pnpm test
pnpm check
pnpm lint
pnpm build
for test_file in sync/test_*.py; do .venv/bin/python "$test_file"; done
.venv/bin/black . --check
.venv/bin/ruff check .
```

每天北京时间 09:00 的工作流先同步和检查活动是否缺失，再仅提交 `activities.json` 和 `imported.json`，随后部署 Pages。并发同步排队执行。修改前端源码会触发部署，CI 检查代码、统计边界和离线构建。

公开导出默认保护起终点周围 200 米，移除详细街道地址，并以约 12 米的点间距减小轨迹体积。路径经过隐藏区域时只保留最长的一段连续可见轨迹。室内跑不生成虚构路线，也不继承前一次室外跑地点。导出不修改数据库中的轨迹。`IGNORE_START_END_RANGE` 和 `IGNORE_RANGE` 以米为单位，`IGNORE_POLYLINE` 指定额外隐藏点。环境变量非法时导出失败。

**公开仓库中已经存在的原始 FIT、数据库、地点缓存和 Git 历史仍含详细位置。** 新的忽略规则和同步提交白名单只限制后续新增原件，不能移除已经提交的资料。改变仓库可见性、移除现存原件或清理历史，需要单独决定并备份。200 米裁剪也不能保证无法推断居住地点。

离线版、截图和 CSV 含个人运动数据，分享时按自己的公开范围取舍。`snapshot/` 不进入 Git，也不进入 Pages 部署包。

| 目录 | 内容 |
| --- | --- |
| `src/components/` | 趋势、详情、记录、地图与导出组件 |
| `src/utils/` | 日期、用时和聚合计算 |
| `src/themes/dashboard/` | 页面编排和响应式样式 |
| `sync/` | COROS 下载、FIT/GPX 解析和公开投影 |
| `tests/` | 统计与公开归档检查 |
| `scripts/snapshot.mjs` | 单文件离线构建 |

项目基于 [running_page](https://github.com/yihong0618/running_page)，保留上游 MIT 许可。原始文件与既有个人最佳数据保留，已经发生过的轨迹裁剪无法单靠 JSON 还原。完整重算应使用原始 FIT 和临时数据库核验，再替换公开摘要，避免直接清空历史归档。
