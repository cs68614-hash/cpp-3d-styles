# 最后一圈 · 竞赛短片

[精简赛程](../examples/ring.json) → [场景生成器](../examples/ring.ts) → [完整 DSL](../examples/ring.film) → Studio / MP4。

参考[节目链接](https://www.youtube.com/watch?v=q6fgVVmdpgY)和[文字摘要](https://youtube-transcript.ai/docs/250-000-hunger-games-in-real-life)中的十二队、奖金与逐步收紧的赛区。这里改编为虚构机器人的三轮限时挑战，时长 20.5 秒，12 个镜头。没有使用原片画面、原声、人物或逐镜头跟踪数据。

![分镜](last-ring.jpg)

## 直接播放和导出

先按[项目说明](video-dsl.zh-CN.md)安装 Node 依赖、浏览器与 FFmpeg。命令都在仓库根目录执行。仅看画面可用 npm run ring。带音频时先生成一次 WAV，已有文件可以复用。

~~~sh
node examples/ring-sound.ts out/ring.wav
npm run ring -- --audio out/ring.wav
~~~

打开 http://127.0.0.1:4183/ 。可跳转到 #frame=312 看最后两队，或 #frame=408 看蓝队出局。命令行导出可以在另一个终端运行。

~~~sh
node video/cli.ts check examples/ring.film --json
node video/cli.ts board examples/ring.film -o out/ring-board.png
node video/cli.ts render examples/ring.film --audio out/ring.wav -o out/ring.mp4
~~~

## 重排一场比赛

复制 ring.json 后编辑。teams 是从 0 开始编号的颜色表。rounds 里的 open 和 close 是全片帧号，radius 是收圈后的半径，advance 列出晋级编号。选手去留来自赛程，结果事先编排。每个 close 要对齐镜头边界。shots 逐项指定时长 frames、起止机位 eye 和 to、目标 aim、镜头 lens、弹字 text 和旁白 line。prize 控制画面金额，spokenPrize 控制朗读。改变获胜队伍或方位时，也要改对应的解说、特写机位和弹字。

~~~sh
node examples/ring.ts examples/ring.json > out/remix.film
node video/cli.ts check out/remix.film --json
node examples/ring-sound.ts out/remix.wav out/remix.film
node video/cli.ts render out/remix.film --audio out/remix.wav -o out/remix.mp4
~~~

声音脚本把每镜 beat 作为解说词，按剪辑点合成节拍、提示音和转场声。普通话用 macOS 已安装的系统音色，其他平台或加 --instrumental 时仅生成配乐和音效。修改时间线后重新生成音轨，单独打开 .film 默认无声。

## 可复用的镜头指令

~~~text
shot rivals grove 42f from 312f {
  camera (0,1.85,10) aim (0,1.35,3) lens 36
  key camera.position 42f (0,1.55,8.9) linear
  score 2 of 12 remaining 96f
  punch "橙队  VS  蓝队" 0f 42f at 0.5 0.814 size 0.098 #ffec48
  beat "只剩橙队和蓝队！"
}
~~~

score 指定当前队数、总数和切入时的剩余帧数。倒计时按当前镜头帧号计算，最后一秒亮红。punch 与 title 坐标语法相同，增加弹入、描边与阴影。镜头使用 from 延续同一个世界的场景时间。
