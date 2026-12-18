# Merry Christmas

English · [简体中文](README.zh-CN.md)

A 36-second interactive Christmas card rendered in real time with Three.js. Follow an ice-blue comet up the tree, watch a shower of sparks light the square, then launch your own fireworks under the aurora.

![Merry Christmas in red foil letters and Happy New Year in gold script, framed by fireworks and the northern lights](docs/finale.jpg)

## Play locally

From the project directory, start a static server with Python 3.

```sh
python3 -m http.server 8125 --bind 127.0.0.1
```

Open [the card](http://127.0.0.1:8125/) in a WebGL 2 browser. Choose **点亮圣诞树** for sound or **静音进入体验** to start muted. The browser synthesizes the music box, wind and chimes with Web Audio. All scripts and fonts load locally. No build step or backend is required.

## Explore the scene

| Comet · 7.8 s | Starburst · 12.55 s | Aurora · 25.6 s |
|:---:|:---:|:---:|
| ![A comet spirals through the branches](docs/comet.jpg) | ![Starlight traces the tree topper](docs/star.jpg) | ![Fireworks beneath the aurora](docs/aurora.jpg) |

- Scroll or swipe vertically to move through the animation. Tap the scene to show playback controls.
- Use ↑ / ↓ to step by 0.65 seconds, Page Up / Page Down to jump four seconds, or Home / End to go to either end.
- In the finale, brush the red letters to play chimes or tap the sky to launch fireworks. [Jump to the finale](http://127.0.0.1:8125/?t=35.6).

## Inside the animation

[Timeline and flight path](src/config.js) · [Camera choreography](src/camera/shotDirector.js) · [Star particles](src/scene/crownCascade.js) · [Sound synthesis](src/audio/soundEngine.js)

[Third-party libraries and fonts](THIRD_PARTY.md)
