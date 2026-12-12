# VideoDSL 使用指南

建筑、车辆和植被见[模型资产库](props.zh-CN.md)。材质库、PBR 贴图、HDR 和后期见[材质与环境光](materials.zh-CN.md)。海浪、雨雾、船体漂浮和灯光信号见[海面与灯光特效](coast.zh-CN.md)。双人对白片可以从[故事稿](story.zh-CN.md)开始。需要按景别、运镜和表演节拍写分镜时，可先看[导演稿指南](director.zh-CN.md)。

一份 `.film` 文件同时描述场景与剪辑。先在 `scene` 里放置物体和灯光、安排动作，再用 `shot` 选择要拍摄的时间段和机位。多个镜头可以共享同一场景。所有输出在本地生成。

## 第一次运行

需要 Node.js 22.18 或以上（推荐 24 或 26），以及带有 libx264 的 FFmpeg 和 ffprobe。导出时使用 Playwright 的 Chromium，未安装时尝试本机 Chrome。命令均在仓库根目录执行。

```sh
npm ci
npx playwright install chromium
npm run studio
```

打开 [Studio](http://127.0.0.1:4173/)。在左侧修改脚本后点击 Apply 或按 ⌘/Ctrl + Enter。点击底部镜头跳转，拖动刻度条定位，左右按钮逐帧检查。PNG 下载当前帧，↓ .film 下载编辑后的文本。刷新会重新加载服务器启动时的脚本。点击 Export MP4 即可导出成片，默认静音。也可在命令行对下载的文件运行 render。

## 一个动作，两个机位

```text
film "相遇" 1280x720 24fps
scene hall {
  sky #191a2b
  mat red #eb562d
  sun main #fff0cd 3 at (4,6,2)
  mesh ball sphere red at (-2,0,0)
  key ball.position 4s (2,0,0) smooth
}
shot open hall 2s {
  camera (0,0,10) aim (0,0,0) lens 40
}
shot track hall 2s from 2s {
  camera (0,1,6) follow ball lens 45
  key camera.position 2s (1,2,5) smooth
  fade 0s 8f
}
```

第二个镜头的 `from 2s` 从场景第 48 帧开始拍。球已运动到中点，摄影机开始跟随。删除 `from 2s` 会让球的运动从头开始。摄影机、标题和淡入淡出始终使用镜头内部的时间。

- 每条命令单独占一行。块首行末尾写左花括号，右花括号独占一行。标识符用英文字母或下划线开头。片名和字幕支持中文与 JSON 转义。
- 使用右手坐标系，Y 轴向上。默认相机位于 (0,0,8) 并看向原点。位置为场景单位，旋转为 XYZ 欧拉角，单位是度。焦距按 36 毫米画幅宽度计算。
- `box` 边长为 1，`sphere` 与 `planet` 半径为 1，`cylinder` 和 `cone` 半径、高度均为 1，沿 Y 轴。平面和圆环 `torus` 位于 XY 平面。行星环 `rings` 位于 XZ 平面，外半径为 1。
- `key` 设定到达该帧的目标和缓动方式。不同轨道并行，最后一个关键帧后保持。镜头覆盖左闭右开区间，时长 2s 的 24fps 镜头输出本地帧 0–47。若需要精确拍到结束姿势，把最后一个关键帧设在 47f 或更早。
- 使用 `group` 组装多个物件，并给子物体写 `parent 组名`。子物体使用局部坐标。重复生成建筑、窗格可写 `repeat 8 step (2,0,0)`，共 8 个实例。
- 导入模型时将自包含的 GLB 放到脚本同级的 `assets/` 子目录。示例语句为 `model hero "actor.glb" clip "Walk" at (0,0,0)`。文件名只用英文字母、数字、下划线和连字符，扩展名为 .glb。动画名必须与模型中一致，省略 clip 则保留初始姿态。仅使用普通未压缩 GLB，不加载外部贴图。相机跟随的是模型根节点，建议将位移写在角色组上。新增模型文件或更换脚本后重启 Studio。

## 让 AI 写脚本

运行 `node video/cli.ts guide` 取得完整的[语法卡和生成说明](../skills/video-dsl/SKILL.md)，可与需求一起交给能读写工作区的 AI。无需向本项目配置模型密钥。一个示例任务如下。

> 使用 VideoDSL v1，写一段 12 秒的短片。两个发光球体穿过一排拱门，先远景，接着跟拍，最后拉远。只用内置几何体。三个镜头共用同一场景，保持运动连续。运行 check --json，修改直到通过。输出切点前后的静帧，检查构图后导出 MP4 和 .film 文件。

```sh
node video/cli.ts check examples/orbit.film --json
node video/cli.ts compile examples/orbit.film -o out/orbit.json
node video/cli.ts studio examples/first.film --port 4174
```

`check` 校验语法、引用、时间、资源文件存在性，返回总帧数和每个镜头的起点。出错时返回非零状态、错误信息和可用的行号。GLB 内容和动画名会在渲染时验证。JSON 中间表示用于审阅或开发其他后端，当前 CLI 以 .film 为输入。

## 导出

```sh
node video/cli.ts still examples/orbit.film --frame 96 -o out/cut.png
node video/cli.ts render examples/orbit.film -o out/orbit.mp4
node video/cli.ts render examples/orbit.film --audio mix.wav -o out/scored.mp4
```

输出路径须未被占用。最后一条命令需要另备音轨。默认静音，外部音轨从片头开始，长则截断，短则补静音。预览可能跳帧，导出会逐帧绘制，再通过 ffprobe 核对帧数、帧率和尺寸。字体和显卡驱动可能影响不同设备上的画面。

## 用原项目的 C++ 画面

```sh
python3 styles.py find "rain soaked neon reflections"
node video/cli.ts render examples/rain.film -o out/rain.mp4
node video/cli.ts plate 503 --cpp
```

需要 Python 3.9+。原仓库自带 #113 和 #503 的成片。其他编号可先运行 `plate 编号 --cpp`，它会提取所选研究项目，在临时目录运行该项目的构建脚本和 C++ 程序，再把 144 帧缓存到 `out/plates/`。这一步需要 Bash、clang++（C++20）和 FFmpeg。只对可信来源的代码运行。上面的第三条命令会用本机编译版本更新 #503 缓存。

在任意镜头内写 `plate 503 from 1s` 可以把该素材从第 1 秒开始铺在 3D 物体后方，最多再用 5 秒。画面按比例居中裁切。摄影机只控制上层 3D 场景。改变电车造型或路面反射需要修改相应的 C++ 示例。当前没有把 630 种风格自动转换为通用材质。

## 开发和验证

- [编译器](../video/compiler.ts) 同时供浏览器和 CLI 使用，构建带版本号的 JSON，按绝对帧采样，脚本不执行任意代码。
- [渲染器](../video/renderer.ts) 用 Three.js 构建场景图，按帧采样相机和模型动作，然后合成底片、几何体、标题和淡入淡出。
- [CLI](../video/cli.ts) 提供仅监听本机回环地址的预览服务，调用浏览器和 FFmpeg 编码。脚本、本地模型和导出视频不上传。
- `npm run check` 检查类型，`npm test` 运行编译器测试，`npm run test:render` 实际生成带动画的 GLB 和测试音轨，编码后读回音画验证跨镜头运动和补静音。上游测试使用 `python3 -m unittest discover -s tests`。
