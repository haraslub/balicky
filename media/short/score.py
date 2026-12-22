"""Original score and synchronized effects for the 28-second film."""

import wave

import numpy as np

RATE = 48000
rng = np.random.default_rng(42)
track = np.zeros((RATE * 28, 2))


def mix(start, waveform, pan=0):
    i = round(start * RATE)
    n = min(len(waveform), len(track) - i)
    track[i : i + n] += waveform[:n, None] * np.sqrt([1 - pan, 1 + pan])


def timebase(duration):
    return np.arange(round(duration * RATE)) / RATE


def note(start, key, duration, amp, voice="pluck", pan=0):
    t = timebase(duration)
    f = 440 * 2 ** ((key - 69) / 12)
    ph = 2 * np.pi * f * t
    a = 1 - np.exp(-t * 700)
    if voice == "bass":
        tone = np.sin(ph) + 0.25 * np.sin(ph * 2) + 0.13 * np.sin(3 * ph)
        a = (1 - np.exp(-t * 115)) * np.exp(-3.1 * t / duration)
    elif voice == "bell":
        tone = (
            np.sin(ph)
            + 0.36 * np.sin(2.003 * ph) * np.exp(-8 * t)
            + 0.18 * np.sin(3.96 * ph) * np.exp(-12 * t)
        )
        a *= np.exp(-5 * t / duration)
    elif voice == "keys":
        tone = (
            np.sin(ph + 0.16 * np.sin(2 * ph)) + 0.42 * np.sin(1.002 * ph) + 0.23 * np.sin(2 * ph)
        )
        a = (1 - np.exp(-t * 82)) * np.exp(-3 * t / duration)
    else:
        tone = (
            np.sin(ph)
            + 0.34 * np.sin(ph * 2.002) * np.exp(-11 * t)
            + 0.24 * np.sin(3.003 * ph) * np.exp(-19 * t)
        )
        a *= np.exp(-5 * t / duration)
    mix(start, amp * tone * a * np.minimum(1, (duration - t) * 42), pan)


def sweep(start, f, g, duration, amp, pan=0):
    t = timebase(duration)
    mix(
        start,
        amp
        * np.sin(2 * np.pi * (f * t + (g - f) * t * t / (2 * duration)))
        * np.sin(np.pi * t / duration) ** 1.4,
        pan,
    )


def noise(start, duration, amp, pan=0, window=4, whoosh=False):
    t = timebase(duration)
    n = np.convolve(rng.standard_normal(len(t)), np.ones(window) / np.sqrt(window), mode="same")
    env = (
        np.sin(np.pi * t / duration) ** 2
        if whoosh
        else (1 - np.exp(-t * 1200)) * np.exp(-6 * t / duration)
    )
    mix(start, amp * n * env, pan)


def groove(start, bars):
    for ts, low, chord, mel in bars:
        s = start + ts
        for offset, k in [(0, low), (0.75, low + 7), (1.5, low + 12)]:
            note(s + offset, k, 0.43, 0.115, "bass")
        for d in (0.26, 1, 1.26):
            for i, k in enumerate(chord):
                note(s + d + 0.012 * i, k, 0.39, 0.042, "pluck", -0.45 + i * 0.22)
        for i, k in enumerate(mel):
            if k:
                note(s + i * 0.25 + 0.018 * (i % 2), k, 0.69, 0.085, "bell", 0.17)
        for d in (0, 1):
            sweep(s + d, 112, 48, 0.115, 0.068)
            noise(s + d + 0.51, 0.14, 0.037, -0.1, 7)
            noise(s + d + 0.538, 0.08, 0.019, 0.1, 3)
        for i in range(8):
            noise(
                s + i * 0.25 + 0.017 * (i % 2), 0.093, 0.009 + 0.011 * (i % 2), (-1) ** i * 0.34, 1
            )


C = [60, 64, 67, 71]
F = [57, 60, 64, 65]
G = [59, 62, 65, 69]
A = [57, 60, 64, 67]
groove(0, [(0, 36, C, [76, 0, 79, 0, 81, 79, 0, 76]), (2, 41, F, [72, 0, 76, 77, 0, 76, 74, 0])])
for i, k in enumerate([67, 71, 74, 79]):
    note(4 + i * 0.12, k, 0.6, 0.072, "keys", -0.2)
for t in (0.43, 1.97):
    sweep(t, 285, 876, 0.145, 0.12)
    note(t + 0.103, 84, 0.58, 0.076, "bell")
# Urgent ostinato and clock
for i in range(11):
    t = 5 + 0.5 * i
    note(t, [45, 45, 41, 41, 38, 38, 40, 40, 40, 40, 40][i], 0.44, 0.095, "bass")
    noise(t, 0.077, 0.055, (-1) ** i * 0.28, 2)
    note(t, 87 - i % 2 * 4, 0.08, 0.036, "pluck")
    for j in range(2 if i < 6 else 4):
        note(
            t + j * (0.25 if i < 6 else 0.125),
            [64, 69, 72, 76, 65, 69, 72, 77, 62, 65, 69, 74, 64, 68, 71, 77][
                min(i // 2, 3) * 4 + j
            ],
            0.22,
            0.033,
            "pluck",
            -0.24,
        )
for i in range(4):
    t = 5.26 + i * 0.65
    for j, k in enumerate([81, 88]):
        note(t + j * 0.102, k - i, 0.45, 0.115, "bell", (-1) ** (1 + i) * 0.44)
    sweep(t, 145, 111, 0.19, 0.085)
for t in (8.34, 8.69, 9.33, 9.68):
    sweep(t, 721, 617, 0.136, 0.065)
    sweep(t, 130, 101, 0.18, 0.07)
# The promise, then a soft percussive typing rhythm.
for i, k in enumerate([53, 60, 64, 67, 69]):
    note(10.55 + i * 0.095, k, 2.1, 0.07, "keys", -0.3 + i * 0.14)
sweep(11.19, 411, 750, 0.17, 0.1)
groove(11.5, [(0, 41, F, [69, 0, 72, 0, 76, 0, 72, 0]), (2, 43, G, [71, 74, 0, 77, 79, 0, 0, 0])])
for i in range(16):
    t = 13.09 + i * 0.084 + 0.015 * rng.random()
    noise(t, 0.06, 0.062, 0.28, 4)
    sweep(t, 344 + rng.random() * 80, 170, 0.035, 0.038, 0.2)
for i, k in enumerate([79, 84, 88]):
    note(14.61 + i * 0.12, k, 1.35, 0.094, "bell")
groove(15.5, [(0, 36, C, [76, 0, 79, 0, 81, 79, 0, 76]), (2, 41, F, [72, 0, 76, 79, 0, 77, 76, 0])])
for i, k in enumerate([62, 67, 71, 74]):
    note(19.5 + i * 0.06, k, 0.97, 0.061, "keys")
for i in range(4):
    noise(15.84 + i * 0.4, 0.47, 0.031, (-1) ** i * 0.55, 26, True)
for i, k in enumerate([69, 71, 72, 74, 76, 79]):
    t = 20.62 + i * 0.161
    note(t, k, 0.146, 0.094, "bell")
    noise(t, 0.047, 0.034, 0, 6)
noise(21.69, 0.13, 0.134, 0, 7)
sweep(21.7, 210, 63, 0.12, 0.17)
noise(21.89, 0.34, 0.044, 0, 35, True)
for i, k in enumerate([72, 76, 79, 84]):
    note(21.79 + i * 0.119, k, 1.25, 0.085, "bell", -0.26 + 0.14 * i)
groove(23.5, [(0, 41, F, [77, 0, 81, 0, 84, 81, 0, 79])])
for i, k in enumerate([43, 59, 62, 67, 74]):
    note(25.5 + i * 0.04, k, 0.94, 0.062, "keys")
for i, k in enumerate([36, 55, 60, 64, 67, 72, 76, 84]):
    note(26.18 + i * 0.068, k, 1.77, 0.093, "keys" if i < 6 else "bell", -0.3 + 0.08 * i)
for t in [5, 10.5, 15.5, 20.5, 23.5]:
    noise(t - 0.25, 0.48, 0.07, 0, 37, True)
# Short stereo room reflections and controlled release.
for offset, gain in [(0.063, 0.10), (0.123, 0.08), (0.191, 0.052)]:
    delay = int(offset * RATE)
    track[delay:] += track[:-delay, ::-1] * gain
track[-24000:] *= np.linspace(1, 0, 24000)[:, None]
track = np.tanh(track * 2.55) * 0.90
with wave.open("score.wav", "wb") as out:
    out.setparams((2, 2, RATE, 0, "NONE", ""))
    out.writeframes((track * 32767).astype("<i2").tobytes())
