# 海面与灯光特效

[《回信》](../examples/reply.film) 是一部 20 秒的 3D 短片。灯塔的暖光扫过海面，渔船用两次蓝光回应。画面由脚本、几何体和着色器生成，声音来自[立体声合成脚本](../examples/reply-sound.ts)。另有一份 6 秒的[导演稿](../examples/fog.director)，可直接试改机位和灯光。

![《回信》两道光交会](coast.jpg)

## 预览和导出

按[安装说明](video-dsl.zh-CN.md)准备环境。在仓库根目录运行以下命令，输出使用新路径。

```sh
node examples/reply-sound.ts out/reply.wav
npm run coast -- --audio out/reply.wav
```

打开[本机导演台](http://127.0.0.1:4176/)，等到“音轨 ✓”出现后播放。片头从黑场淡入。链接末尾可加 [#frame=420](http://127.0.0.1:4176/#frame=420) 直接预览第 17.5 秒。点第 4 镜看渔船回光，点第 5 镜看两个光源交会。**Export MP4** 按当前音轨开关导出。编辑脚本会关闭音轨，需要时再次点击“音轨”。服务器只读取启动时指定的音频文件。声音从成片零点播放，短则补静音，长则截断。单独运行 `npm run coast` 可以静音预览。

也可以从另一个终端导出。

```sh
node video/cli.ts check examples/reply.film --json
node video/cli.ts board examples/reply.film -o out/reply.png
node video/cli.ts render examples/reply.film --audio out/reply.wav -o out/reply.mp4
```

《回信》的声音脚本读取影片时长及 radio 的闪光区间生成回答的船笛，另有按这版剪辑安排的风浪、雨滴、引擎和远处的低音。改变镜头顺序、场景偏移或音效节奏时，需要同步调整声音脚本，再生成 WAV。普通话配音和外部混音单独选用。

## 在自己的脚本里使用

指令写在 `.director` 或 `.film` 的 scene 中。也可以把 `.story` 展开成导演稿后编辑。长度按米理解，Y 轴向上。下面的片段可加到空场景里，将摄像机放在水面上方。

```text
sky #122039
horizon #395569
clouds 0.84 drift 1.8
ocean #0b2530 swell 0.96 speed 1
rain 0.77 wind -3
mat coat #2c5055
group ship
mesh boat trawler coat parent ship
float ship length 11
group lamp at (0.5,4.52,0) rotate (0,60,0) parent ship
beam lamp #b3edff 3 range 50 angle 5
flash lamp 1s 1.5s
flash lamp 2s 3s
```

| 指令 | 参数和作用 |
| --- | --- |
| `clouds COVER drift SPEED` | 云层覆盖参数 0–1，漂移速度 −10 至 10。用 sky 和 horizon 定色。天空包含远岸轮廓，会挡住背景底片。 |
| `ocean COLOR swell HEIGHT speed RATE` | 平均水位为 Y=0。起伏幅度 0–3，时间倍率 0–4。真实场景的镜像经过长波和碎波扰动形成倒影。 |
| `rain AMOUNT wind X` | 雨量 0–1，水平风速 −15 至 15。雨丝在相机周围的三维空间内下落。 |
| `float ID length L` | 先声明 ocean 和无父级的物体。沿局部 X 轴采样首尾，沿 Z 轴采样两舷。长度 0.2–200，原有 Y 坐标为吃水偏移。前四艘有水线泡沫。 |
| `beam GROUP COLOR POWER range R angle A` | 方向取组的局部 +Z，亮度 0–10，距离 1–2000，半角 1–40 度。每个场景最多四束。旋转或移动组即可改变方向或光源位置。 |
| `flash GROUP START END` | 省略时常亮。区间采用场景时钟，含起点不含终点，支持秒或帧。多段按先后排列，不重叠。 |
| `mesh ID SHAPE MAT` | 可用 lighthouse 灯塔、shoal 礁岛和 trawler 渔船。先声明材质，颜色控制主漆或岩石色。配件自带材质。每个模型单独声明。 |

## 参考与取舍

本实现借鉴 #569 的船体采样和光束积分思路，以及 #503 的镜像机位方法。可运行 `python3 styles.py show 569` 和 `python3 styles.py code 569` 查看配方与 C++ 入口。上游案例仍可用 plate 作背景。

海面使用周期不同的行进波和细节法线。漂浮通过多点取样拟合船身姿态，泡沫是程序纹理。体积光按摄像机深度截断，未计算完整的光源空间体积阴影。画面属于程序化 3D 渲染。复杂流体、涌浪碰撞、每滴雨溅起的水花都没有逐个模拟。预览较慢时可先去掉 shutter，定稿再恢复。
