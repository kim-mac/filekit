"""Generate local inputs for measure-format-examples.mjs in its temporary directory."""

import os
import subprocess
import sys
import wave

import numpy as np
from PIL import Image, ImageDraw, ImageFont
import pillow_heif

ffmpeg = os.environ.get("FILEKIT_FFMPEG")
if not ffmpeg:
    from imageio_ffmpeg import get_ffmpeg_exe
    ffmpeg = get_ffmpeg_exe()


def encode(*args):
    subprocess.run([ffmpeg, "-nostdin", "-v", "error", "-y", *args], check=True, timeout=300)
    print("Generated", args[-1], flush=True)


def music():
    # Pan the plucked notes over a centered bass line, kick and hi-hats.
    rng = np.random.default_rng(57)
    rate = 48000
    t = np.arange(rate // 4) / rate
    with wave.open("music.wav", "wb") as wav:
        wav.setparams((2, 2, rate, 0, "NONE", ""))
        for i in range(240):
            root = [110, 87.307, 130.813, 98][i // 16 % 4]
            note = root * [2, 3, 4, 3, 5, 4, 6, 3][i % 8]
            phase = 2 * np.pi * note * t
            pluck = (.26 * np.sin(phase) + .09 * np.sin(2 * phase)) * np.exp(-20 * t)
            bass = .22 * np.sin(2 * np.pi * root * t) * np.exp(-6 * t)
            beat = (.34 * np.sin(2 * np.pi * (55 * t - np.exp(-45 * t))) if i % 2 == 0
                    else .15 * rng.standard_normal(t.size)) * np.exp(-35 * t)
            stereo = (bass + beat)[:, None] + pluck[:, None] * ([1, .4] if i % 3 else [.4, 1])
            stereo *= np.clip(np.minimum(t, .25 - t) * 250, 0, 1)[:, None]
            wav.writeframes((stereo * 30000).astype("<i2").tobytes())
    for codec, bitrate, ext in [("libmp3lame", "192k", "mp3"), ("libopus", "128k", "opus"), ("aac", "160k", "aac")]:
        encode("-i", "music.wav", "-c:a", codec, "-b:a", bitrate, "music." + ext)


def screencast():
    # Scroll through a series of reports under a moving pointer, with the stereo mix playing.
    sheet = Image.new("RGB", (1920, 4320), "#f5f6f9")
    draw = ImageDraw.Draw(sheet)
    rng = np.random.default_rng(1080)
    title, label = ImageFont.load_default(36), ImageFont.load_default(22)
    for top in range(0, sheet.height, 540):
        draw.rounded_rectangle((80, top + 20, 1840, top + 520), 18, "white", "#d9dfe8")
        draw.text((128, top + 55), f"Daily ridership  /  Station {top // 540 + 1}", "#19324b", title)
        for day, value in enumerate(rng.integers(50, 300, 28)):
            x = 135 + day * 60
            draw.rectangle((x, top + 440 - value, x + 40, top + 440), "#3187a6" if day % 7 < 5 else "#69b796")
            draw.text((x, top + 450), f"{day + 1:02}", "#19324b", label)
            draw.text((x, top + 405 - value), str(value), "#19324b", label)
    sheet.save("reports.png")
    pointer = Image.new("RGBA", (36, 48))
    ImageDraw.Draw(pointer).polygon([(2, 2), (3, 39), (13, 30), (21, 46), (28, 42), (20, 27), (34, 26)],
                                    "black", "white", width=2)
    pointer.save("pointer.png")
    filters = ("[0:v]crop=1920:1080:0:'1620*(1-cos(PI*t/30))'[page];"
               "[page][1:v]overlay=x='925+740*sin(0.8*t)':y='510+310*cos(1.3*t)'")
    encode("-loop", "1", "-framerate", "30", "-i", "reports.png", "-i", "pointer.png", "-i", "music.wav",
           "-filter_complex", filters, "-map", "2:a", "-t", "30", "-pix_fmt", "yuv420p",
           "-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-c:a", "aac", "-b:a", "160k", "screen.mov")
    encode("-i", "screen.mov", "-i", "music.wav", "-map", "0:v", "-map", "1:a", "-t", "30",
           "-c:v", "libvpx-vp9", "-row-mt", "1", "-speed", "5", "-crf", "30", "-b:v", "0",
           "-c:a", "libopus", "-b:a", "128k", "screen.webm")
    encode("-i", "screen.webm", "-c", "copy", "screen.mkv")


def landscape():
    # Layer seeded noise at several scales for clouds, rocky ridges, foliage and lake ripples.
    w, h = 4032, 3024
    rng = np.random.default_rng(12)
    x = np.linspace(0, 1, w, dtype=np.float32)
    y = np.linspace(0, 1, h, dtype=np.float32)[:, None]

    def noise(nx, ny):
        grid = Image.fromarray(rng.standard_normal((ny, nx), dtype=np.float32))
        return np.asarray(grid.resize((w, h), Image.Resampling.BICUBIC))

    texture = sum(noise(4 << i, 4 << i) * .78 ** i for i in range(10))
    sky = np.clip(y * 1.6 + np.maximum(0, texture - 1) * .19, 0, 1)
    rgb = [60, 130, 198] + sky[..., None] * np.array([175, 107, 44], np.float32)
    for i, color in enumerate([[120, 141, 161], [72, 100, 117], [52, 84, 56]]):
        ridge = .36 + .11 * i + .09 * np.sin(10 * x + 2 * i) + .032 * texture
        shade = (texture * 9 + noise(460, 240) * 14 + noise(1850, 1200) * (10 + 8 * i))
        visible = y > ridge
        rgb[visible] = color + shade[visible, None]
    water = np.clip((1.44 - y + .006 * noise(90, 1100)) * h, 0, h - 1).astype(int)
    shore = int(h * .72)
    rgb[shore:] = rgb[water[shore:], np.arange(w)] * .72 + [8, 27, 45]
    rgb += rng.normal(0, 4, (h, w, 1))
    photo = Image.fromarray(rgb.clip(0, 255).astype(np.uint8))
    pillow_heif.from_pillow(photo).save("landscape.heic", quality=62)
    assert pillow_heif.open_heif("landscape.heic").size == (w, h)
    print("Generated landscape.heic", flush=True)


if __name__ == "__main__":
    os.chdir(sys.argv[1])
    music()
    screencast()
    landscape()
