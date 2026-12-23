"""Makes the placeholder voice lines in data/voices/placeholder/ from data/voice-lines.json.

Needs ffmpeg, `pip install piper-tts`, and five free voices from
https://huggingface.co/rhasspy/piper-voices (en_US, medium: kristin, norman, john,
ljspeech, joe) as <name>.onnx and <name>.onnx.json in the folder given as the first
argument. The voices were trained on public domain recordings (joe: CC0). Lines that
already have a file are skipped; delete the file to make it again.
"""

import json
import subprocess
import sys
import wave
from pathlib import Path

from piper import PiperVoice, SynthesisConfig

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "voices" / "placeholder"

RADIO = "highpass=f=330,lowpass=f=4300,acompressor=threshold=0.08:ratio=6:makeup=3,"
# Who speaks: the voice, how slowly, and how it is coloured.
SPEAKERS = {
    "base": ("kristin", 1.0, "highpass=f=120,acompressor=threshold=0.12:ratio=3:makeup=2,"),
    "civil": ("norman", 0.9, RADIO),
    "mechanical": ("john", 0.92, "asetrate=22050*0.93,aresample=22050,atempo=1.06," + RADIO),
    "electrical": ("ljspeech", 0.88, RADIO + "aecho=0.8:0.6:18:0.25,"),
    # Through a gas mask.
    "chemical": ("joe", 0.95, "asetrate=22050*0.95,aresample=22050,highpass=f=180,lowpass=f=2600,aphaser=speed=0.7:decay=0.3,acompressor=threshold=0.08:ratio=6:makeup=3,"),
}
TRIM = "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,"


def main() -> None:
    voices = Path(sys.argv[1])
    OUT.mkdir(parents=True, exist_ok=True)
    loaded: dict[str, PiperVoice] = {}
    for line in json.loads((ROOT / "data" / "voice-lines.json").read_text())["lines"]:
        target = OUT / f"{line['id']}.mp3"
        if target.exists():
            continue
        name, slow, colour = SPEAKERS[line["who"]]
        if name not in loaded:
            loaded[name] = PiperVoice.load(voices / f"{name}.onnx")
        raw = target.with_suffix(".wav")
        with wave.open(str(raw), "wb") as f:
            loaded[name].synthesize_wav(line["text"], f, syn_config=SynthesisConfig(length_scale=slow))
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-i", raw, "-af", f"{colour}{TRIM}loudnorm=I=-17:TP=-2", "-ar", "22050", "-ac", "1", "-b:a", "40k", "-map_metadata", "-1", target],
            check=True,
        )
        raw.unlink()


main()
