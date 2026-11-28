# nexus-wallpaper

NexusCheckin 每日壁纸图源：GitHub Actions 每天抓取 Bing 当日图，裁成 480×480 PNG，
切成 9 片 base64 JSON 提交到本仓库，手表端通过 jsDelivr 按日期取片拼接显示。

- 图源目录：`tools/site/wall/<YYYYMMDD>/meta.json` + `part-0..8.json`
- CDN 路径：`https://cdn.jsdelivr.net/gh/maodou1145/nexus-wallpaper@main/tools/site/wall/<YYYYMMDD>/meta.json`
- 工作流：`.github/workflows/daily-wall.yml`（每天北京时间 17:00 / UTC 09:00）

本仓库只存公开壁纸数据，无密钥、无个人信息。
