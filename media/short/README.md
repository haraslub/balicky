# Balíčky • More time for hugs

Watch the 28-second vertical short with [English](balicky-en.mp4) or [Czech](balicky-cs.mp4) captions. Both editions use original music and sound effects. The in-app text stays in Czech.

The raincoat from the opening purchase appears on the daughter at the end. The phone uses the [fictional pickup pass](../../docs/pickup-pass/browser.png) from the app demo. Keep the locker digits in `pickup()` and the highlight in `product()` in sync with that image when updating it.

## Rebuild

Run from this directory. The original renders used Python 3.12 on Linux, Pycairo 1.25.1, Cairo 1.18, Quicksand Bold, URW Bookman Demi and Demi Italic, and DejaVu Sans Bold. On Ubuntu with the system Pycairo and fonts available, use a temporary virtual environment.

```sh
uv venv --system-site-packages --python /usr/bin/python3 /tmp/balicky-video
. /tmp/balicky-video/bin/activate
uv pip install numpy==2.5.5 imageio-ffmpeg==0.8.2 pillow==13.0.0
python film.py proof en
python film.py proof cs
python score.py
python film.py en cs
```

Check the proof sheets for font substitution or cropping. The last command overwrites both MP4s using the FFmpeg binary distributed with imageio-ffmpeg. Pass a single language to rebuild just that edition. Each file should decode to 840 frames at 1080 × 1920 and 30 fps, with stereo AAC audio at 48 kHz. No application server or mailbox is needed.
