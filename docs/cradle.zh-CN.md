# 把第 551 号 C++ 案例重建为 VideoDSL

![第 40 帧，左为原版，右为 DSL](cradle.jpg)

[完整版](../examples/cradle.film)按原片的 1024 × 576、24 fps、144 帧制作。[精简导演稿](../examples/cradle.director)用一个匀速环绕代替复合机位和视线跟拍。[七球版本](../examples/cradle-jade.director)换了球数、玻璃色、节奏和背景。

这是对本项目第 551 号 Early ray-traced CGI 案例的手工移植。先从提取的 src/138/main.cpp 和 ray.hpp 读出运动、相机与光学参数，再用 [WebGL 着色器](../video/cradle-shader.ts)和[摆架几何](../video/cradle.ts)实现。播放时不读原片、贴图或 C++ 帧，也不需要编译器。旧版本需要升级才能识别这些指令。

## 试改

按[安装说明](video-dsl.zh-CN.md)准备环境后运行 `npm run cradle`。在[第 23 帧](http://127.0.0.1:4181/#frame=23)五球接触，向右一帧看到玻璃球摆出。再次碰撞发生在第 56、89、122 帧。帧号从零开始。

- 在 scene 中使用一条 `cradle count 5 radius 0.644 length 3.096 height 0.984`。球数 2–9，半径 0.05–10。摆长从悬点量到球心，至少为半径的 1.1 倍。height 指静止时的球心高度，至少为半径。摆架中心位于 X=Z=0，地面为 Y=0。
- `swing angle 55.87 contact 23f interval 33f decay 0.133 during 20f 143f` 的 angle 是最大角度，范围 0–85 度。contact 是金球向玻璃球传递运动的相位基准。之后每隔 interval 帧交替，至少间隔两帧。decay 是指定区间内平滑衰减的比例，范围 0–1。省略 swing 则静止。两端角度按场景时间求值，中间球保持静止，属于规定运动的近似。
- `optics left #ff9931 middle #edf3ff glass #e10d26 ior 1.52` 设置两种金属的反射色、玻璃单位长度透射色和折射率。ior 范围 1–2.5。试把红色改成 #0ad084。
- `checker #0c0a1c #f6f7f5 size 1.185 reflect 0.134` 设置两种格色、边长和反射系数。size 在 0.01–100 之间，reflect 在 0–1 之间。
- `pyramid #aa15c4 at (-11.65,0,-13.3) radius 3.6 height 5.43 yaw 9.74` 中 radius 是方底的半边长，yaw 为度数。最多可放六座。上述光学参数和金字塔都写在 cradle 后面。
- 在 .film 中用 `key camera.position 20f (3,3,11) spline` 或 `key camera.aim 20f (0,2,0) spline` 让镜头平滑穿过路径点。插值使用相邻点的时间和位置估计速度，弯道可能超出两点间的范围。

光学场景使用 sky、horizon 和第一盏 sun。射线只与摆架、棋盘和金字塔相交，其他普通模型不会出现在球的倒影中。玻璃的二次分支、高光、快门边界、相机采样与视频压缩会造成少量画面差异。自动拟合机位和运动见[视频导入](reverse.zh-CN.md)。

## 重做对比

使用空输出目录。只渲染 DSL 时执行前两条命令即可。生成对照原片还需要完整仓库、Python 和支持 C++20 的 clang++。

```sh
node video/cli.ts check examples/cradle.film --json
node video/cli.ts render examples/cradle.film -o out/cradle.mp4
python3 styles.py extract 551 .work/study551
bash .work/study551/run.sh
ffmpeg -i .work/study551/clips/138c.mp4 -i out/cradle.mp4 -filter_complex '[0:v]scale=in_color_matrix=bt709:out_color_matrix=bt709,format=yuv420p[ref];[1:v]scale=in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p[re];[ref][re]ssim=stats_file=out/cradle-ssim.log' -f null -
```

本机编译的原片 SHA-256 与案例 README 记录相同。按上述颜色矩阵统一格式，完整 .film 版与原版逐帧比较，144 帧的 FFmpeg SSIM All 均值为 0.991008。不同 GPU、编码器和色彩设置可能影响数值。这个分数只对应完整复刻脚本。
