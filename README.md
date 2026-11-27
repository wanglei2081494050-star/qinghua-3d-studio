# 青花小设计师 · 3D 立体创作工坊

基于原生 **Three.js + WebGL + Canvas 2D 动态贴图** 构建的中国传统青花瓷 3D 互动文创创作与课堂作品接收平台，零前端构建工具即可在纯静态环境（GitHub Pages / 阿里云 OSS / Netlify / Cloudflare）直接运行。

---

## 🌐 在线体验

- **学生创作端（纯净模式，隐藏教师入口）**：[点击打开学生端](https://qinghua-3d-studio.netlify.app/?s=QH2026)
- **教师收作品与 3D 展评台**：[点击打开教师端](https://qinghua-3d-studio.netlify.app/teacher.html?room=QH2026)

---

## ✨ 核心功能亮点

1. **6 款程序化高精度 3D 素坯器物**（[models-3d.js](js/models-3d.js)）
   - **玉壶春瓶**（`vase`）：光滑撇口、细颈、垂腹、圈足，支持 360° 环绕贴绘。
   - **敞口宫碗**（`bowl`）：碗外壁 360° 与碗内壁/碗心独立绘制，支持一键切换「看碗心」视角。
   - **青花圆盘**（`plate`）：浅折沿圆盘，盘心正面与盘背独立创作。
   - **竹柄流苏团扇**（`fan`）：正反双面丝绢扇面独立绘纹，配有竹框绑线、木柄与白玉珠蓝丝流苏。
   - **方正抱枕**（`pillow`）：饱满四角微收棉麻抱枕与立体滚边，正反两面独立绘制。
   - **木珠帆布包**（`bag`）：软体折角包身、复古黄铜搭扣、双侧木环与深浅渐变木珠提手，正反包面独立绘制。

2. **16 款水墨青花纹样与 3D 表面贴图交互**（[surface-painter.js](js/surface-painter.js)）
   - 包含 **边饰（5）**、**团花（4）**、**鱼藻（7）** 三大类透明水墨 PNG 素材。
   - 支持点击贴上或直接拖入 3D 表面任意位置；选中后支持 **放大缩小、左右旋转、复制、删除**，旋转体器物上的长条边饰带支持 **`🔄 环绕一圈`** 无缝包覆。
   - 自带旋转体周长等比补偿与跨接缝（`u=0/1`）连续绘制，细颈与宽腹上的团花不畸变、不断裂。

3. **青花分水画笔 + 橡皮擦 + 360° 旋转正反面绘制**
   - 内置传统青花三档浓淡蓝笔（**深青 `#123a6d`**、**正青 `#1d4e8f`**、**淡青 `#6b95cf`**）与 **🧽 橡皮擦**（仅擦除手绘笔触，不伤底釉与贴纸）。
   - 支持按住空白处 360° 自由旋转、底部快捷键（左转90° / 右转90° / 转到背面 / 正面复位），并配备 50 步 **撤销 / 重做** 历史栈与多器物会话记忆。

4. **生活场景合影、高清导出与跨设备教师收作业**
   - **`🏠 放进生活里`**：将实时 3D 作品置入国风案几、餐席、屏风、沙发等生活场景中拖拽缩放合影（[scene-preview.js](js/scene-preview.js)）。
   - **`💾 保存作品`**：一键生成含青花双线画框与「正面视图 + 背面视图」并列的高清作品卡（[export-card.js](js/export-card.js)）。
   - **三层跨设备同步（学生端提交 → 教师端接收）**（[cloud-sync.js](js/cloud-sync.js)）：
     1. 本地 `IndexedDB` + `BroadcastChannel` 持久化；
     2. 免配置跨设备 **EMQX MQTT WSS** 实时课堂通道；
     3. 可选永久云端持久化（内置 Netlify Blobs 函数 [api.mts](netlify/functions/api.mts)、Cloudflare Worker + D1 [worker.js](worker.js)，以及教师端可视化配置的 LeanCloud / Supabase / MemFire Cloud 适配器）。
   - 教师端可切换班级码、一键复制纯学生链接或生成 **📱 课堂扫码二维码**，点击任意学生卡片可弹出 **3D 立体旋转检阅窗口** 360° 查看正反面细节。

---

## 📁 目录结构

```text
├── index.html                  # 学生创作主界面（封面 + 3D 创作台 + 生活场景 + 交作业弹窗）
├── teacher.html                # 教师管理端（班级链接/二维码、作品墙、3D 检阅弹窗、云数据库配置）
├── css/style.css               # 青花瓷宣纸美学界面样式
├── js/
│   ├── models-3d.js            # 6 款程序化 3D 器物建模与 UV/法线定义
│   ├── surface-painter.js      # 2D->3D 贴图合成、周长补偿、跨接缝绘制与撤销重做引擎
│   ├── studio-viewport.js      # Three.js 灯光、OrbitControls、球面视角过渡与截图封装
│   ├── scene-preview.js        # 「放进生活里」国风生活场景合成交互
│   ├── export-card.js          # 正反双面高清作品卡生成与 3D 作品重建
│   ├── patterns-data.js        # 16 款青花纹样元数据
│   ├── cloud-config.js         # 班级房间与云数据库配置解析
│   ├── cloud-sync.js           # 三层同步引擎（IndexedDB + MQTT + Cloud DB / API）
│   ├── student-app.js          # 学生端主控制器
│   └── teacher-app.js          # 教师端主控制器
├── assets/                     # 封面双青花瓷瓶插画与 16 张透明水墨青花纹样 PNG
├── vendor/                     # 本地化前端库（Three.js、OrbitControls、MQTT.js、QRCode）
├── netlify/functions/api.mts   # Netlify Functions + Netlify Blobs 云端作品接口（可选）
├── worker.js                   # Cloudflare Workers + D1 云端作品接口（可选）
├── scripts/
│   ├── dev-server.mjs          # 本地零依赖 HTTP 测试服务
│   ├── build-public.mjs        # 静态发布目录构建脚本
│   └── build-assets.mjs        # 纹样去水印/去白底处理脚本
└── 部署与云同步指南.md           # 详细多平台部署与免费云数据库接入说明
```

---

## 🚀 本地运行

无需任何打包构建，只需安装 **Node.js (v18+)** 即可在本地启动：

```bash
npm start
```

启动后在浏览器访问：
- 学生端：`http://localhost:8123/index.html`
- 教师端：`http://localhost:8123/teacher.html`

> 注意：因网页采用原生 ES Module（`<script type="module">`），请通过本地 HTTP 服务或 HTTPS 站点打开，勿直接双击 HTML 文件（`file://` 协议）。

---

## ☁️ 部署指南

本项目支持一键部署到任意静态或 Serverless 平台：
- **GitHub Pages**：在仓库 **Settings → Pages** 中选择 `main` 分支根目录 `/` 保存即可访问。
- **Netlify**：关联仓库后自动读取 [netlify.toml](netlify.toml) 执行 `npm run build` 并发布 `public/` 与 `netlify/functions/api.mts`。
- **阿里云 OSS / 腾讯云 COS / Nginx**：执行 `npm run build` 后将生成的 `public/` 目录下所有文件上传至静态空间即可。

更多云数据库接入步骤详见 [部署与云同步指南.md](部署与云同步指南.md)。

---

## 📄 开源协议

本项目基于 [MIT License](LICENSE) 开源，欢迎教育教学、文创体验及二次开发使用。
