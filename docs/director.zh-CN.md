# Director DSL · 导演稿

用 `.director` 文件编排镜头。场景负责声明素材，镜头负责表达“拍谁、拍多近、怎么移动、演员做什么”。编译器会把这些指令展开成普通的 `.film`，其中包括可独立编辑的灯光、几何体、机位与关键帧。旧的 `.film` 仍然能直接使用。

首次运行请按[安装说明](video-dsl.zh-CN.md)准备 Node、浏览器与 FFmpeg。运行 `npm run director` 后打开 [本地导演台](http://127.0.0.1:4174/)，默认载入[《纸月》导演稿](../examples/paper-moon.director)。

![《纸月》四镜头分镜表](paper-moon.png)

## 从一句话开始

可以把下面这段需求交给有仓库访问权的 AI。

> 请先运行 node video/cli.ts guide。生成一个 6 秒的 .director 文件。黄昏时，纸鹤掠过灯笼。先用全景交代环境，随后切到侧面跟拍，镜头绕行 30 度。运行 check --json，生成分镜表，检查关键动作与镜头切点，交付导演稿和 MP4。

对应的最小示例如下。

```text
director "归途" 960x540 24fps
scene dusk {
  mood twilight
  cast bird crane #fff1cf at (-3,0,0)
  cast light lantern #ff9933 at (0,-1,-2)
}
take establish dusk 3s {
  beat "纸鹤从左边进入画面"
  frame full (0,0,0)
  push 15%
  move bird (0,0,0) linear
  flap bird 2
}
take pass dusk 3s {
  beat "跟随纸鹤，灯笼从身后掠过"
  frame medium bird yaw -15 pitch 8
  orbit 30
  move bird (3,0.5,0) linear
  turn bird (-12,10,5) during 20% 80%
  flap bird 2
  fade 0s 10f
}
```

## 编辑与导出

- **Open** 在浏览器内打开本地 .story、.director 或 .film。**Apply** 重新编译，快捷键为 ⌘/Ctrl + Enter。编译错误显示在编辑区下方，行号对应原始文件。
- **.director** 下载原稿。**.film** 下载展开后的执行脚本。两者独立，后续修改执行脚本不会回写导演稿。浏览器刷新会重新读取服务器启动时的内容，刷新前请先保存。
- **Board** 导出分镜表，包含每个镜头的中间帧、时间范围与 beat 文本，单张最多 64 个镜头。它方便筛查构图，无法反映完整动作。使用时间线和逐帧按钮检查切点附近。
- **Export MP4** 会应用当前文本并在本机导出视频，默认静音。带对白的脚本可在 macOS 上开启[普通话配音](story.zh-CN.md)。点击 Cancel 可中止。导出过程中可以编辑下一版，当前任务使用点击时的快照。浏览器每次只处理一份不超过 4 MiB 的脚本。
- 带外部音轨时使用命令行 `render ... --audio mix.wav`。使用 GLB 时请用包含模型声明的原稿启动服务器，Open 无法授权访问新模型。C++ 底片须预先准备好，具体见[原版说明](video-dsl.zh-CN.md)。

```sh
node video/cli.ts check examples/paper-moon.director --json
node video/cli.ts lower examples/paper-moon.director -o out/paper-moon.film
node video/cli.ts board examples/paper-moon.director -o out/board.png
node video/cli.ts still examples/paper-moon.director --frame 144 -o out/cut.png
node video/cli.ts render examples/paper-moon.director -o out/paper-moon.mp4
```

## 关于时间

每个场景维护独立的播放进度。三个镜头依次拍摄 A 场景 3 秒、B 场景 2 秒、A 场景 4 秒，最后一镜从 A 场景第 3 秒开始，全片共 9 秒。改动第一镜时长会自动调整下一次回到 A 的起点。

`move`、`turn`、`resize` 分别修改局部位置、XYZ 角度和缩放，都是绝对目标值。默认覆盖整个镜头，采用 smooth。可指定 `during 12f 2s` 或 `during 20% 80%`。百分比按镜头时长取最近的整数帧。动作之间自动保持上一姿态。同一通道的动作按时间顺序书写，不能重叠，也不能与 scene 中的同通道 key 混用。不同物体和不同通道可以同步运行。

每个镜头使用左闭右开的时间区间。刚好在镜尾完成的动作会在下一镜首帧达到目标。若要在切镜前停留，建议留出约 10% 的时间。

## 镜头与场景

| 指令 | 用途 |
| --- | --- |
| `beat "红鹤追上来"` | 给剪辑师和 AI 的备注，出现在分镜表和时间线上。画面内字幕使用 title。 |
| `frame wide (0,1,0)` | 对准固定点，默认取景宽度 16。另有 full 8、medium 4.6、close 2.4 和 detail 1。 |
| `frame full bird span 6 lens 50 yaw -20 pitch 8` | 跟随主体世界坐标。span 指目标平面宽度，lens 为毫米数，yaw 和 pitch 单位为度。正 pitch 表示机位升高。 |
| `push 20%`、`pull 30%`、`orbit -45` | 分别为推近、拉远、水平环绕。每镜最多选一项。省略时相对目标的机位保持固定。 |
| `mood twilight` | 预设天空、地平线、环境光和方向光。另有 moonlight、daylight、studio。 |
| `cast bird crane #ff4433` | 添加可动折纸鹤，朝 +X。还可用 lantern 和 [robot](story.zh-CN.md)。均可使用 at、rotate、scale、parent。 |
| `flap bird 3` | 在当前镜头里完成三次对称扇翼。 |
| `scatter sparks glow gold 50 in (-8,0,-4) (8,4,1) size 0.1 0.6 seed 9` | 在两个角点之间生成可整体运动的物体组。gold 必须是已声明的材质。保持种子与参数即可复现场景。 |

景别使用预设宽度，不会自动测量资产包围盒或避开遮挡。导入模型后可用 span 校准取景。beat 是文字备注，动作需要写成结构化指令。脚本生成由你选用的 AI 完成，编辑器本身不调用模型。
