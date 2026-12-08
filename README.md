# will-they-ping

一款面向职场人与好友小圈子的开源下班打扰概率统计与反焦虑 Web 应用。

通过记录每日作息与下班后被打扰的客观数据，以透明可解释的加权时间衰减 + 贝叶斯平滑模型预测「今晚有人找我的概率」，并将客观风险与主观焦虑解耦。

## 核心特性

- **极简每日打卡**：预设枚举按钮（准点下班 / 主动加班 / 被迫加班 × 无人找 / 留言通话 / 直拨手机），无任何自由文本备注输入框，杜绝敏感工作信息外泄；支持次日 3 秒一键确认上个工作日准点且平安。
- **周末与法定节假日智能识别**：内置 2026–2027 年中国大陆法定节假日与调休补班日历，自动跳过周末与假期，周一或节后首日仅回溯确认上个实际工作日，休息日直接展示安心休息状态。
- **双层概率预测**：
  - 主指标：**今晚有人找我的概率**（1% ~ 99%），严格基于客观打卡数据计算。
  - 副指标：**真正急事概率** = 今晚有人找的概率 × 历史急事率（由次日「虚惊一场 / 真·十万火急」复盘标签推导，不污染主概率口径）。
- **固定准点下班日自定义**：默认关闭，按需配置每周固定不加班日，自动调整当日与历史异常权重。
- **反焦虑数据看板**：独立统计准点平安连胜、准点平安胜率、空等加班次数以及周一至周五风险热力图。
- **双模式加密存储**：一套统一后端同时支持「普通防丢模式」与「浏览器端零知识端到端加密模式（PBKDF2-SHA256 + AES-GCM-256 + 恢复密钥）」，支持登录后一键迁移与本地 JSON 备份恢复。
- **好友安稳排行榜**：默认关闭，仅主动勾选参与后向独立榜单表上报 `{nickname, tonight_probability}` 脱敏字段。
- **克制极简界面**：基于 Ceramic Studio UI（克制版）14 令牌设计系统，内置 13 套主题配色与移动端浮岛导航。

## 快速自部署（Docker Compose）

```bash
cp .env.example .env
# 按需在 .env 中设置 WTP_INVITE_CODES（留空则开放注册）与 WTP_JWT_SECRET
docker compose up -d --build
```

启动后访问 `http://localhost:8000`（生产环境建议配合 Caddy / Nginx 配置 HTTPS）。

## 本地开发

### 后端（Python FastAPI + SQLite WAL）

```bash
cd backend
pip install -r requirements.txt pytest httpx
PYTHONPATH=. pytest -v
uvicorn app.main:app --reload --port 8000
```

### 前端（React + TypeScript + Vite）

```bash
cd frontend
npm install
npm test
npm run dev
```

## 开源协议

[MIT License](./LICENSE)
