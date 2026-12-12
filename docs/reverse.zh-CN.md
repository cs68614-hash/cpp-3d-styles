# 从本机视频生成可编辑的 .film

完成[基础安装](video-dsl.zh-CN.md)后，在仓库根目录执行下面的命令。需要 uv、FFmpeg 和 ffprobe。已有 Python 3.12 环境也可以安装 video/inverse/requirements.txt。

~~~sh
npm run setup:reverse
npm run reverse
~~~

打开 http://127.0.0.1:4182/ ，点 Open · 视频 选择文件，生成后下载 .film。浏览器只把视频发到本机服务，分析完成后清除临时文件。Studio 使用第一轮结果。需要逐帧比对时使用 CLI，指定一个新目录。

~~~sh
node video/cli.ts reverse clip.mp4 -o output/attempt --verify --json
node video/cli.ts check output/attempt/scene.film --json
npm run test:reverse
~~~

支持 MP4、MOV、MKV、WebM。每边 64–4096 像素，长宽比至多 6，输出长边最多 1280，按最接近的整数帧率重采样到 1–60 fps，最多 720 帧、32 镜头。网页单文件最多 64 MiB。忽略音轨，长视频请先截取片段。

- 默认 auto 先检查单镜头 16:9 五球牛顿摆。可用 --mode cradle 强制检查，不匹配会报错。横梁铜钉、棋盘角点与球体轮廓决定相机和摆动曲线。布景尺寸、材质、光源及快门采用 551 标定模板。机位先验为摆架正面附近，遮挡、短于一个周期或不同摆架会降低可靠性。
- --mode layout 从颜色直方图和帧差寻找硬切，以光流估计屏幕位移。macOS 有 Swift 时调用本机 Apple Vision，按显著区域与标签选择有限的内置道具。--no-vision 或没有可用识别器时改用色块几何体。标签和资产对应关系是猜测，深度、遮挡、焦距、反射率、复杂运镜和跨镜头身份需要人工复核。没有人物建模或声音克隆。
- scene.film 可独立使用，分析参数与假设写入 analysis.json，帧号从零开始。keyframes.jpg 供人工或 AI 对照。--verify 输出 render.mp4、左原右新的 compare.mp4 和 scores.json。统一到 BT.709 后用 FFmpeg SSIM 比较。仅 cradle 会根据两版画面的光流尝试第二次机位拟合，仅在总分增加时替换第一轮。
- 可按[原片重建步骤](cradle.zh-CN.md)获取 551 素材。一次完整实测得到碰撞相位 23 帧、间隔 33 帧，144 帧 SSIM 从 0.982093 提高到 0.988688。裁掉前 11 帧后相位变成 12 帧。编辑 [自动生成的样例](../examples/solve-551.film) 可直接修改摆幅和镜头。此结果仅针对已标定的片段。
