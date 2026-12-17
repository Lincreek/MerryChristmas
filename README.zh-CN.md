# Merry Christmas · 互动圣诞夜

[English](README.md) · 简体中文

一张用 Three.js 实时渲染的 36 秒互动圣诞贺卡。冰蓝色彗星绕树而上，树顶的星星绽开，金色火花沿着枝叶一路点亮广场。等极光铺满夜空，你也可以亲手放一朵烟花。

![终幕中，金色粒子在圣诞树前逐渐汇成红色立体字](docs/finale.jpg)

## 本地播放

在项目根目录用 Python 3 启动静态服务器。

```sh
python3 -m http.server 8125 --bind 127.0.0.1
```

用支持 WebGL 2 的浏览器[打开贺卡](http://127.0.0.1:8125/)，选择 **点亮圣诞树** 或 **静音进入体验**。八音盒、风声和星铃由浏览器通过 Web Audio 实时合成。脚本和字体均从本地加载，无需构建或连接后端。

## 探索场景

| 彗星绕树 · 7.8 秒 | 星冠绽放 · 12.55 秒 | 极光烟花 · 25.6 秒 |
|:---:|:---:|:---:|
| ![冰蓝彗星绕过树枝](docs/comet.jpg) | ![星光勾勒出树顶的五角星](docs/star.jpg) | ![极光下的广场与烟花](docs/aurora.jpg) |

- 滚动鼠标滚轮或单指上下滑动可以前后浏览。轻触画面可显示播放控件。
- 按 ↑ / ↓ 微调 0.65 秒，按 Page Up / Page Down 跳转 4 秒，按 Home / End 回到开场或跳到终幕。
- [直接进入终幕](http://127.0.0.1:8125/?t=35.6)，拂过红色字母听星铃，轻点夜空放烟花。

## 动画实现

[时间轴与飞行轨迹](src/config.js) · [镜头设计](src/camera/shotDirector.js) · [星冠粒子](src/scene/crownCascade.js) · [声音合成](src/audio/soundEngine.js)

[第三方依赖与字体](THIRD_PARTY.md)
