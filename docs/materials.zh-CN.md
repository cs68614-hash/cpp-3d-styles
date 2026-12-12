# 材质、环境光和镜头后期

[《回信 · 潮雾版》](../examples/tide.film) 使用苔藓岩石做礁石，灰泥铺在塔身，钢板覆盖船壳。海岸 HDR 为表面提供环境光和反射。程序云层仍然控制天空，雾贴着海面漂移。

![第 420 帧，船与灯塔同时回光](tide.jpg)

## 在导演台试材质

按[安装说明](video-dsl.zh-CN.md)准备环境后，在仓库根目录运行 `npm run materials`，打开[材质球预览](http://127.0.0.1:4178/#frame=216)。点时间线切换样本，点左上方「资产库」中的「PBR 材质」。选材质和贴图平铺倍率，检查生成的整行指令，再点「替换整行并预览」。此前的 rough、coat 等选项会被替换，行尾注释保留。可用撤销键恢复源码，再按 Apply。下载修改过的脚本即可保存。

按钮支持 `.film` 和 `.director`。先把光标放到指定 mat 行，就可以替换该行。没有指定时，优先选当前镜头跟随的物体。对话稿请先下载展开后的导演稿。编辑后如需带声音导出，请重新开启「音轨」。

![同一棚灯下的十种材质](materials.jpg)

## 让 AI 选材质

`node video/cli.ts materials --json` 返回每个材质的 ID、中文名、指令、来源页和可用的 HDR 文件名。让 AI 从列表中选 ID，生成场景后运行 `node video/cli.ts check examples/tide.film --json`，把示例路径换成实际文件。校验会检查文件是否存在，解码是否成功则用 still 或 board 验证。

```text
director "雨后" 960x540 24fps
scene pier {
  environment "coastal_rocks.hdr" intensity 0.45 rotate -30
  sun key #fff2cc 2 at (12,15,9)
  shadow key span 12
  mat rock #ffffff pbr mossy_rock tile 2 coat 0.4 coatRough 0.18
  mat deck #ffffff pbr worn_planks tile 3
  mesh sample sphere rock at (0,1,0)
  mesh floor box deck at (0,-0.1,0) scale (9,0.2,9)
  post exposure -0.6 bloom 0.12 vignette 0.2 occlusion 0.55 grain 0.04
}
take detail pier 4s {
  frame medium sample span 4 lens 65 yaw -18 pitch 10
  orbit 36
  post bloom 0.06
}
```

## 贴图和材料参数

内置 8 套 1K 材质、2 套 2K 材质和 [Coastal Rocks](https://polyhaven.com/a/coastal_rocks)、[Kiara 1 Dawn](https://polyhaven.com/a/kiara_1_dawn) 两张 1K HDR。材质和环境来自 [Poly Haven](https://polyhaven.com/license) 与 [ambientCG](https://docs.ambientcg.com/license/)，采用 CC0 授权。另见[模型资产库](props.zh-CN.md)。[清单](../video/assets/sources.json)记录每个原始下载链接和 SHA-256。安装项目依赖后，材质库、预览和导出都可以离线运行。

| 材质及来源 | 用途 |
| --- | --- |
| [red_brick](https://polyhaven.com/a/red_brick) | 2K 红砖墙 |
| [paving_stones](https://ambientcg.com/view?id=PavingStones092) | 2K 石砖路面 |
| [mossy_rock](https://polyhaven.com/a/mossy_rock) | 礁石、潮湿山壁 |
| [metal_plate_02](https://polyhaven.com/a/metal_plate_02) | 船壳、旧钢门 |
| [worn_planks](https://polyhaven.com/a/worn_planks) | 栈桥、木地板 |
| [wood_table_001](https://polyhaven.com/a/wood_table_001) | 桌面、家具 |
| [concrete_wall_004](https://polyhaven.com/a/concrete_wall_004) | 水泥墙、桥墩 |
| [plastered_wall_02](https://polyhaven.com/a/plastered_wall_02) | 灰泥、灯塔 |
| [asphalt_02](https://polyhaven.com/a/asphalt_02) | 公路、停车场 |
| [fabric_pattern_07](https://polyhaven.com/a/fabric_pattern_07) | 格纹布、靠垫 |

- `#ffffff` 保留原底色，其他颜色会乘到底色上。tile 为 0.01–100，数值越大纹理越密。普通模型按 UV 重复，灯塔、渔船与礁石的主要表面按局部坐标投影，接缝在近景可能可见。glow、shade 和 facet 不支持贴图。GLB 使用模型自带材质。
- `coat` 和 `coatRough` 为 0–1，有清漆层时才能设置后者。rough 和 metal 在有 ORM 贴图时作为倍率，默认均为 1。
- 也可以用程序材质，例如 `mat steel #d0d2da finish brushed`。可选 brushed、enamel、oak、stone、wet、rubber。显式参数优先。参见[棚拍范例](../examples/materials.director)。
- 自备贴图放进脚本同级的 `assets/`，如 `pier_albedo.jpg`、`pier_normal.jpg`、`pier_orm.jpg` 三个文件对应 `pbr pier`。也可逐项指定，如 `mat wall #ffffff albedo "wall.png" normal "n.jpg" orm "arm.webp"`。允许只给部分通道。两种写法互斥。
- 底色按 sRGB 读取。法线用 OpenGL 方向，ORM 或 ARM 的红、绿、蓝分别为环境遮蔽、粗糙度、金属度，按线性数据读取。法线影响明暗，轮廓仍由网格决定。
- 只用英文字母、数字、下划线和连字符作为文件名主体。支持 .png、.jpg、.jpeg、.webp 和全景 .hdr，内置同名文件优先。新增本地文件要用声明了文件的脚本重启 Studio。脚本里不能使用网址或目录路径。

## 灯光、天气与后期

- environment 可用 studio、overcast、sunset，或带双引号的 HDR 文件名。intensity 为 0–10，rotate 为绕 Y 轴的角度，范围 −360 到 360。末尾加 visible 显示全景背景，程序云会遮挡它。
- `shadow key span 12` 为已声明的 sun 开启阴影。每个场景选一盏，范围以原点为中心，宽度 0.1–2000。范围太大会损失细节。
- `mist #8199ac 0.009 height 2.6 drift -1.7` 设定低雾颜色、密度 0–1、高度尺度 0.1–1000 和横向漂移 −20 到 20。`snow 0.7 wind -1` 设定降雪量 0–1 和风速 −15 到 15。见[《雪岸》](../examples/snow.director)。
- post 开启电影色调映射。exposure 为 −6 到 6 档，bloom 为 0–3，vignette、occlusion、grain 各为 0–1。scene 给定默认值，shot 或 take 仅覆盖写出的项。遮蔽由屏幕深度估算，画外物体不会参与。缺少浮点渲染目标时退回 8 位，高光范围会缩小。二维 plate 保留原始光照。

## 复现短片

```sh
node examples/reply-sound.ts out/reply.wav
node video/cli.ts render examples/tide.film --audio out/reply.wav -o out/tide.mp4
npm run look -- --audio out/reply.wav
```

在[第 420 帧](http://127.0.0.1:4177/#frame=420)查看两束光交会。已生成音轨时可以跳过第一行。
