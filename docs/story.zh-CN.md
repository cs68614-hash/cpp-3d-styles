# 从双人对白到 3D 短片

按[安装说明](video-dsl.zh-CN.md)准备好环境，运行 `npm run story`，打开[故事编辑器](http://127.0.0.1:4175/)。默认项目是[《最后一盏灯》](../examples/last-light.story)。点击左侧对白跳到镜头中间，点击下方时间线里的镜头跳到首帧。修改后按 **Apply**，用 **Board** 导出分镜表，用 **Export MP4** 导出视频。刷新前请下载脚本。

![最后一盏灯的五个镜头](last-light.png)

## 给 AI 的写作示例

可以把下面的提示交给能访问本仓库的 AI。

> 先运行 node video/cli.ts guide，按 .story 格式写一段双人短片。写五到七个镜头，让角色在回答之前有一个无台词的反应镜头，用一次闪回揭示原因。运行 check --json，看分镜和切点。若要改机位，先用 plan 展开，再修改导演稿并重新检查。交付实际渲染的脚本和 MP4。

[《借来的光》](../examples/echo.story)用三个段落表达现在、回忆和回到现在。可以用 **Open** 加载。

```text
story "借来的光" rooftop

小橘：还记得那年的灯会吗？
阿蓝（歪头） 30f

cut festival
阿蓝（指向）：那时，这里有一千盏灯。
小橘（惊讶）：哪一盏是我的？
阿蓝（亮灯） 36f

cut rooftop
小橘（点头）：原来你一直带着它。
阿蓝（亮灯）：给你留的。
```

- 剧名用英文双引号。场地可选天台 `rooftop`、灯会 `festival`、摄影棚 `studio`，省略时为天台。`cut` 放在两个镜头之间，切到不同场地。回到旧场地时接着之前的场景时间播放。
- 全片恰好两位角色，先出场的是左侧橙色机器人，另一位是右侧蓝绿机器人。姓名可以使用 1 至 16 个字母、汉字、数字、下划线或连字符。全片保持写法一致。
- 一行对白或动作生成一镜，最多 64 镜。冒号后的整段文字都会显示为字幕，每句最多 68 个字符。中英文括号和冒号都可以使用。空行和以 `//` 开头的整行忽略。
- 省略动作时，根据问号、感叹号、否定词和默认点头规则选动作。写成 `阿蓝（歪头） 30f` 就只表演，留出 1.25 秒的安静时间。无台词镜头可以是 1 至 10 秒，时长要落在整数帧上。
- 本地规则按字数估算时长，安排双人全景、正反打、推拉和移焦，输出 1280 × 720、24 fps。编辑器不请求大模型。要定制角色、场景、镜头时长或分辨率，可继续编辑展开后的导演稿。

| 动作 | 点头 | 摇头 | 挥手 | 指向 | 亮灯 | 歪头 | 低头 | 惊讶 | 眨眼 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 英文 | nod | shake | wave | point | light | tilt | bow | surprise | blink |

## 从故事稿深入到单镜头

下载按钮分别保存对白稿 `.story`、[导演稿](director.zh-CN.md) `.director` 和[执行脚本](video-dsl.zh-CN.md) `.film`。三份文件独立，重新展开会从上层脚本生成新稿。编辑哪一份就渲染哪一份。

```sh
node video/cli.ts check examples/echo.story --json
node video/cli.ts plan examples/echo.story -o out/echo.director
node video/cli.ts lower out/echo.director -o out/echo.film
node video/cli.ts board out/echo.director -o out/echo.png
node video/cli.ts still out/echo.director --frame 96 -o out/echo-96.png
node video/cli.ts render out/echo.director --voices -o out/echo.mp4
```

命令行只写入新路径。最后一条用 macOS 的普通话系统音色。其他系统可去掉 `--voices` 导出静音视频，或换成 `--audio mix.wav` 使用已有混音。两者互斥。macOS 的编辑器中点击 **配音**，出现勾号后预览和导出均带对白。编辑文本会清除旧配音，需要重新生成。音色取决于已安装的系统语音。若提示说话时间太短，可以拆句或延长镜头。

下面是一份可独立运行的导演稿。

```text
director "回头" 1280x720 24fps
scene room {
  mood studio
  cast a robot #ff8330 at (-1,0,0.6)
  cast b robot #36acbc at (1,0,-0.6)
}
take answer room 3s {
  frame full (0,1.2,0) span 5.5 pitch 5
  look a right during 0% 25%
  act b wave during 10% 85%
  say b "我在这里。" during 30% 90%
  focus a_eyes to b_eyes during 10% 48% blur 1.4
  grade warm
  shutter 150 samples 2
}
```

- 机器人使用分层关节。导演稿中 `act` 使用英文动作名。`look` 支持 left、right、up、down、front，转向后保持。`say` 添加字幕与配音时间窗，嘴部按字数和时长开合，没有做音素级口型匹配。其他角色可用 `speech hero "台词" 6f 48f`。同镜对白按时间排列，不可重叠。
- 对有初始动画的 GLB 模型，在镜头中写 `play hero "Walk" at 25% blend 12f`，用 12 帧过渡到模型内名为 Walk 的动画。`blend 0f` 直接切换。展开到 .film 后，play 位于 scene 内，使用场景时间。
- 固定焦点用 `focus b_eyes blur 0.8`。blur 范围为 0 到 2。调色可选 warm、cool、noir。快门角度为 1 至 360 度，每帧采样 2 至 8 次，采样越多渲染越慢。移焦在 .film 中用秒或帧指定时间。
- `check --json` 的 `framing.warnings` 会标出镜头、主体和帧号。检查只采样对白角色、对焦和跟随目标的锚点，提示靠近边缘、出画或位于相机后方。它无法判断整个人物是否被裁切、遮挡或背对相机。用分镜和逐帧预览复核，需要时调整 frame 的目标、span 或 yaw。
