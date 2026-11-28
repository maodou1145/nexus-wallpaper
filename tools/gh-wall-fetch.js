#!/usr/bin/env node
/**
 * GitHub Actions · 每日壁纸抓取与切片（零依赖，Node 内置模块）
 *
 * 流程：Bing 每日图 → images.weserv.nl 裁 480×480 PNG(af+l9)
 *       → base64 → 按 53280 字符切片 → 写 site/wall/<date>/meta.json + part-N.json
 *
 * 为什么按日期分目录：jsDelivr 缓存 24h，URL 带当天日期就永远是新路径，
 * 不用手动 purge，手表端按 dateKey() 拼 URL 即可。
 *
 * 用法：node tools/gh-wall-fetch.js [siteRoot]
 *   siteRoot 默认 tools/site（工作流把它提交后由 GitHub Pages 发布）
 */

const fs = require('fs');
const path = require('path');
const https = require('https');

const BING_API = 'https://www.bing.com/HPImageArchive.aspx?format=js&idx=0&n=1&mkt=zh-CN';
const PART = 53280; // 与 common/wallpaper.js 的期望一致（4 的倍数，可独立解码）

// 用北京时间（UTC+8）算日期，与手表端 dateKey() 本地日期对齐，避免跨日错开
function dateKey(d) {
  const bj = new Date(d.getTime() + 8 * 3600 * 1000);
  return '' + bj.getUTCFullYear() +
    ('0' + (bj.getUTCMonth() + 1)).slice(-2) +
    ('0' + bj.getUTCDate()).slice(-2);
}

function get(url, redirects) {
  return new Promise(function (resolve, reject) {
    const n = redirects || 0;
    if (n > 5) { reject(new Error('too many redirects')); return; }
    https.get(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; NexusCheckin/1.1)' },
      timeout: 30000
    }, function (res) {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        const next = res.headers.location.indexOf('http') === 0
          ? res.headers.location
          : new URL(res.headers.location, url).toString();
        resolve(get(next, n + 1));
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error('HTTP ' + res.statusCode + ' ' + url));
        return;
      }
      const chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () { resolve(Buffer.concat(chunks)); });
    }).on('error', reject).on('timeout', function () {
      reject(new Error('timeout ' + url));
    });
  });
}

function isPng(buf) {
  return buf.length >= 8 && buf[0] === 137 && buf[1] === 80 &&
    buf[2] === 78 && buf[3] === 71 && buf[4] === 13 && buf[5] === 10 &&
    buf[6] === 26 && buf[7] === 10;
}

async function main() {
  const siteRoot = path.resolve(process.argv[2] || path.join(__dirname, 'site'));

  const bingBuf = await get(BING_API);
  const bing = JSON.parse(bingBuf.toString('utf8'));
  const img = bing.images && bing.images[0];
  if (!img || !img.url) throw new Error('Bing 返回无图片');
  const m = /[?&]id=([^&]+)/.exec(img.url);
  if (!m) throw new Error('Bing URL 无 id');
  const id = decodeURIComponent(m[1]).replace(/_\d+x\d+\.(jpg|png)$/i, '');
  const origin = 'www.bing.com/th?id=' + id + '_480x800.jpg';
  const weserv = 'https://images.weserv.nl/?url=' + encodeURIComponent(origin) +
    '&w=480&h=480&fit=cover&output=png&af&l=9';

  const png = await get(weserv);
  if (!isPng(png)) throw new Error('代理返回的不是 PNG（' + png.length + ' B）');

  const b64 = png.toString('base64');
  const parts = Math.ceil(b64.length / PART);
  // 目录名取「抓取时刻的北京日期」=手表端当天日期（两端都按 UTC+8）。
  // Bing startdate 是美西发布日，通常比国内看到它的日期早一天，不能用。
  // 前提：Actions 必须在 Bing 更新后跑（见 gh-wall.yml 的 cron），
  // 这样「今天抓到的」就是「今天该显示的」。
  const day = dateKey(new Date());
  const dir = path.join(siteRoot, 'wall', day);
  fs.mkdirSync(dir, { recursive: true });

  const meta = {
    date: day,
    title: img.title || img.copyright || '',
    bytes: png.length,
    parts: parts,
    partSize: PART
  };
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify(meta), 'utf8');
  for (let i = 0; i < parts; i++) {
    const seg = b64.slice(i * PART, (i + 1) * PART);
    fs.writeFileSync(path.join(dir, 'part-' + i + '.json'),
      JSON.stringify({ i: i, b64: seg }), 'utf8');
  }

  // 写 latest 指针：手表端可选「先读 latest 再拼 URL」，不强制
  fs.writeFileSync(path.join(siteRoot, 'latest.json'), JSON.stringify({ date: day }), 'utf8');

  console.log('OK date=' + day + ' png=' + png.length + 'B b64=' + b64.length +
    ' parts=' + parts + ' dir=' + dir);
}

main().catch(function (e) {
  console.error('FAIL ' + (e && e.stack ? e.stack : e));
  process.exit(1);
});
