# 用 GLB 模型搭建街景

[《晨雾 · 修车铺》](../examples/street.director) 是一段 12 秒静音运镜演示，四个镜头共用同一场景。地面用了 2K 铺路石，修车铺后面是红砖围墙。两辆车停在门口，树木和杂草按固定种子分布。

![修车铺四个机位](street.jpg)

## 在导演台摆放

按照[初次安装说明](video-dsl.zh-CN.md)准备环境，在项目根目录运行 `npm run street`。打开[街景](http://127.0.0.1:4179/#frame=181)，点左侧「资产库」里的「3D 模型」。

1. 选「yard / coupe」，点击「罩衣轿车」，检查预览的 prop 指令，点击「替换模型并预览」。镜头时间、实例名、位姿、父组和行尾注释都会保留。车辆下的手工接触阴影是独立对象，车身比例变化较大时要调整。
2. 选「yard / ＋ 添加道具」，输入 `5.6,0,6`，选「小乔木」再点「添加并预览」。系统会在这个 scene 末尾生成一行，实例名重名时会自动加数字。坐标以米为单位，Y 轴向上，模型底面中心为原点。默认坐标是场景原点，请检查与已有物体的距离。
3. 点击「PBR 材质」可以修改地面、围墙等独立 mat 声明。GLB 使用自己的内嵌材质。需要导出脚本时用右上方下载按钮，撤销后按 Apply 刷新预览。

也可以运行 `npm run props`，打开[模型转台](http://127.0.0.1:4180/)，每个镜头展示一个模型。

![八个模型的实际渲染](props.jpg)

## 给 AI 的输入

先运行 `node video/cli.ts assets --json`，把返回的模型、材质、环境表交给 AI。模型条目包含 id、中文名、分类、尺寸 meters（X、Y、Z）、三角面数 triangles、来源、授权说明和一行可复制的命令。相同资产在同一场景中复用时要给每个实例起不同的名字。

```text
director "院子" 960x540 24fps
scene lot {
  sky #414f64
  horizon #dbb990
  clouds 0.65 drift 0.4
  environment "kiara_1_dawn.hdr" intensity 0.35 rotate 65
  sun morning #ffdda6 2.8 at (26,16,11)
  shadow morning span 28
  post exposure -0.4 occlusion 0.8 bloom 0.1
  mat paving #bbbbbb pbr paving_stones tile 28
  mesh floor plane paving rotate (-90,0,0) scale (95,95,1)
  prop shop workshop at (0,0,-2)
  prop car covered_car at (-2,0,4) rotate (0,48,0)
  prop oak tree_small_02 at (6,0,1)
  scatter verge prop grass_bermuda_01 10 in (4.9,0,1.5) (6,0,2.6) size 1 2 seed 31
}
take arrival lot 4s {
  frame wide (0,2,1) span 17 lens 42 yaw 19 pitch 4
  orbit -18
}
```

- `prop 实例名 资产ID` 适用于 .director 和 .film，后面可写 at、rotate、scale 和 parent。实例可使用普通位移、旋转和缩放动画。车辆为静态模型，轮子没有独立的转动控制。
- `scatter 组名 prop 资产ID 数量 in 角点A 角点B size 最小倍率 最大倍率 seed 整数` 只用于 .director。给定相同的种子可复现位置、尺寸和绕 Y 轴的随机角度。数量 1–256，种子 0–100000。散布不会检测碰撞或沿地形投射，请保持两个角点的 Y 坐标符合地面高度。
- 镜头跟随模型时会朝向它的原点。需要对焦挡风玻璃或灯泡时，在对应高度放一个 group 作为对焦目标。物体较多时先渲染一帧检查构图，再增加数量。
- 自备的单文件模型继续使用 `model hero "hero.glb"`，文件放进脚本旁边的 assets 文件夹。内置同名文件优先。新增文件后用保存过的脚本重新启动 Studio。

## 资产来源和取舍

| ID | 说明 |
| --- | --- |
| workshop | 原创修车铺，正面朝 +Z。使用 Poly Haven 红砖、混凝土和钢板贴图 |
| [rollershutter_door](https://polyhaven.com/a/rollershutter_door) | 卷帘门，保留素面版本 |
| [street_lamp_02](https://polyhaven.com/a/street_lamp_02) | 壁灯，增强灯泡与玻璃的自发光。示例另配 point 照亮周围 |
| [covered_car](https://polyhaven.com/a/covered_car) | 罩衣轿车，车长约 4.38 米 |
| [retro_car](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/ToyCar) | Guido Odendahl 和 Eric Chadwick 的 CC0 ToyCar。移除展台与相机，简化玻璃和网格，放大到约 4.30 米。近景保留玩具风格 |
| [tree_small_02](https://polyhaven.com/a/tree_small_02) | 简化枝叶并合入透明通道，适合中远景 |
| [shrub_01](https://polyhaven.com/a/shrub_01) | 重排成单丛，适合路边和树下 |
| [grass_bermuda_01](https://polyhaven.com/a/grass_bermuda_01) | 多株组合成一簇，适合小范围散布 |

[来源清单](../video/assets/sources.json)记录了处理方式、下载源、外部授权链接和本地文件 SHA-256。外部资产采用 [Poly Haven CC0](https://polyhaven.com/license)、[ambientCG CC0](https://docs.ambientcg.com/license/) 或 ToyCar 页面注明的 CC0 授权。纹理与模型已打包到项目内。缩略图由本地材质或渲染的转台画面生成。

## 校验与导出

```sh
node video/cli.ts check examples/street.director --json
node video/cli.ts board examples/street.director -o out/street.png
node video/cli.ts render examples/street.director -o out/street.mp4
```

示例输出为 1280 × 640、24 fps，共 288 帧。可用 `--audio` 加入自己的配乐。
