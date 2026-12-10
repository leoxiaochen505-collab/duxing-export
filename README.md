# Du Xing Trading 国际站 — 静态站 + 询盘表单

纯静态（HTML/CSS/JS，无构建步骤），表单走 Cloudflare Pages Functions。
不需要服务器、不需要数据库、不需要备案。总成本：域名年费，其余 0。

**线上地址**：https://duxing-export.pages.dev/
**表单邮件**：已配置 Resend（发件 onboarding@resend.dev → 收件 leoxiaochen505@gmail.com），
环境变量在 Cloudflare Pages → Settings → Environment variables。若未配置，前端自动降级为 mailto 一键发信。

**公司定位**：Du Xing Trading（独行贸易）—— 中国工业设备国际贸易公司，
主营三大产品线：工业除尘设备、辊压成型机、油泵设备。

## 一、目录结构

```
export-site/
├── index.html            首页（定位 / 三条产品线 / 下单流程 / CTA）
├── products.html         产品页（三条线明细：除尘设备 / 辊压成型机 / 油泵）
├── about.html            公司页（做什么 / 客户类型 / 售后技术优势）
├── contact.html          询盘页（表单 + 直接联系方式 + 后续流程）
├── assets/
│   ├── style.css         全站样式（改顶部 :root 变量即可换配色）
│   ├── main.js           导航 / 表单提交 / 当前页高亮
│   └── favicon.svg       DX 图标
├── functions/api/inquiry.js   ← 表单后端（Pages Function）
├── _headers              安全响应头 + 静态资源长缓存
├── robots.txt / sitemap.xml
├── dev.js                本地预览服务器（不部署，仅供本机看效果）
└── package.json
```

## 二、本地预览

```bash
cd export-site
node dev.js          # → http://localhost:8787
```

dev.js 会把 `POST /api/inquiry` 交给真正的 `functions/api/inquiry.js` 处理，
没配 `RESEND_API_KEY` 时把线索打印到终端并返回成功，方便验证表单逻辑。

## 三、上线（两条路，二选一）

**路线 A：GitHub 自动部署（推荐，改一次代码推一次）**

1. 把 `export-site/` 推到一个 GitHub 仓库
2. Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git
3. 构建设置：Framework preset = `None`，Build command 留空，Build output directory = `/`
4. Save and Deploy → 拿到 `xxx.pages.dev`
5. Custom domains → 绑定自己的域名（子域名用 CNAME，根域名需 NS 在 Cloudflare）

**路线 B：命令行直传（不想用 GitHub）**

```bash
npm i -g wrangler
wrangler login
cd export-site && npx wrangler pages deploy . --project-name duxing-export
```

## 四、表单链路（这是关键部分）

```
访客填表 → /api/inquiry → 蜜罐+限流+Turnstile → KV 留存备份 → Resend 发信 → 你的邮箱
```

- **为什么不用 PHP/自己服务器**：Pages Functions 免费额度 10 万次/天，零运维；邮件不经过你那台服务器（25 端口被封也不影响）
- **线索不会丢**：邮件失败返回 502 并在页面提示直接发邮件；配了 KV 的话线索已先落盘，可随时导出
- **反垃圾三层**：蜜罐字段（机器人必填）、同 IP 每小时 5 次限流、Turnstile 人机验证（可选，配了 secret 才强制）

### 必填环境变量（Pages 项目 → Settings → Environment variables）

| 变量 | 说明 |
|---|---|
| `RESEND_API_KEY` | Resend 后台创建。**不配线上会直接报错**，不会假装成功丢单 |
| `MAIL_FROM` | `Du Xing Website <inquiry@你的域名>`，域名必须在 Resend 验证过 |
| `MAIL_TO` | 收信邮箱，多个用逗号分隔。已预填 `duxingmaoyi@foxmail.com` |
| `TURNSTILE_SECRET` | 可选。Turnstile 私钥，配了就必须通过人机验证 |

### 可选 KV 绑定（存线索备份 + 限流计数）

Pages 项目 → Settings → Functions → KV namespace bindings → 变量名填 `INQUIRIES`。

### Resend 侧要做的三件事

1. 注册 resend.com（免费 3000 封/月，100 封/天，够用）
2. Add Domain → 按提示在 Cloudflare DNS 加 3 条记录（SPF 的 TXT、DKIM 的 TXT、可选 DMARC）
3. 验证通过后，`MAIL_FROM` 才能用 `@你的域名` 发信

> 为什么不是直接 SMTP：服务器 25 端口常被封，465/587 可用但容易进垃圾箱；
> Resend 走 API + 域名 DKIM，送达率明显更好，且不占服务器资源。

## 五、已完成 vs 上线前待办

**已完成（根据《独行贸易版.pptx》填好）：**

- [x] 品牌名 Du Xing Trading / DX（4 个 HTML + favicon）
- [x] 询盘邮箱 `duxingmaoyi@foxmail.com`（每个页脚 + 联系页 + 首页 panel）
- [x] WhatsApp `+86 150 0123 7599`（页脚 + 联系页）
- [x] 三条产品线文案（除尘设备 / 辊压成型机 / 油泵）与首页三个数据
- [x] 公司页售后技术优势（远程支持 / 安装指导 / 自主研发 / 专利 / 1–2 年保修）
- [x] JSON-LD Organization 联系方式

**上线前必须替换（未提供，现为占位符）：**

- [ ] **域名** `www.your-domain.com` —— 出现在 4 个 HTML 的 canonical / og:url、
      sitemap.xml、robots.txt、JSON-LD。上线前全局替换成你的正式域名
- [ ] **地址** —— 联系页 aside 目前写的是 "Based in: China"。若有具体城市/工厂地址，
      可补进去（PPT 未提供）
- [ ] **RESEND_API_KEY / MAIL_FROM** —— 不配表单线上会报错，见第四节

## 六、SEO 基础已就位，还差三件

已做：语义化标签、每页独立 title/description、canonical、OG、JSON-LD Organization、robots、sitemap、无外部请求。

还差：
- 正式域名上线后，把 sitemap 提交到 Google Search Console + Bing Webmaster
- 每条产品线做详情页（现在是一页多卡，长尾词吃不到）——建议先跑流量再扩
- `*.pages.dev` 副本加 301（Cloudflare Transform Rules：host equals `xxx.pages.dev` → 301 到正式域名），避免重复收录

## 七、内容怎么更新（两种模式，成本差别大）

| 模式 | 做法 | 适合 |
|---|---|---|
| 改代码 | 内容写在 HTML 里，每次改一轮 → 推 GitHub 自动部署 | 产品线稳定，一年改几次 |
| 上 CMS | 接 Decap CMS / Pages CMS（Git 作为数据库，免费），或换 Astro + Markdown | 每月都要加新品、发案例 |

先按"改代码"跑，等确认需要经常更新，再花半天接 Pages CMS——数据仍存 Git，不引入数据库，也不产生月费。
