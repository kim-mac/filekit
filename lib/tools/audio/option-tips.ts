import type { OptionTipText } from '../../../components/ui/option-tip';

export const audioOptionTips = {
  convert: {
    format: ['Output format', 'Choose MP3 for sharing, WAV for editing or FLAC for smaller lossless files. Use Opus for compact speech recordings.'],
  },
  export: {
    format: ['Output format', 'Use MP3 for easy sharing, WAV for editing, or FLAC for lossless compression. Choose Opus (.opus) for compact speech or music when the receiving app supports Ogg Opus files.'],
    bitrate: ['Bitrate', 'Sets how much data is used per second of sound. Try 128 kbps for speech or 192–256 kbps for stereo music, and go lower if file size matters more.'],
    oggBitrate: ['Bitrate', 'Keep source bitrate copies the original Opus audio when only the extension changes. Choose a number to re-encode at that bitrate.'],
    variable: ['Variable bitrate', 'Uses more data for complex sounds and less for simple ones, which can improve quality at the same file size. Turn it on unless your player or workflow requires a fixed bitrate.'],
    sampleRate: ['Sample rate', 'Sets how often the sound is measured each second. Keep Source for most edits, choose 44,100 Hz for CD-quality music, or 48,000 Hz for video.'],
    channels: ['Channels', 'Mono combines sound into one channel and stereo keeps separate left and right channels. Keep Source for general use or choose Mono for a single voice.'],
    metadata: ['Keep metadata', 'Keeps titles, artists, albums, and cover art in formats that support them. Leave it off when sharing a file without its original labels or artwork.'],
  },
  trim: {
    start: ['Start time', 'Sets the beginning of the part you’ll keep or remove. Type a time for a precise cut, or drag on the waveform to place it by eye.'],
    end: ['End time', 'Sets the end of the part you’ll keep or remove. Type a time for a precise cut, or drag on the waveform to place it by eye.'],
    snap: ['Snap to zero crossings', 'Moves each cut slightly to where the sound wave crosses its center line, which reduces clicks. Leave it on unless you need the cut at an exact time.'],
  },
  fade: {
    in: ['Fade in (seconds)', 'Brings in the sound gradually at the beginning. Try a quarter of a second to soften an abrupt start or enter 0 to skip it.'],
    out: ['Fade out (seconds)', 'Lowers the sound gradually at the end. Try a quarter of a second to soften a cut, a few seconds for music, or 0 to skip it.'],
    curve: ['Fade curve', 'Changes how quickly the volume rises or falls during the fade. Start with Linear for a steady change or try Smooth for gentler ends.'],
  },
  volume: {
    mode: ['Volume adjustment', 'Gain changes the level by a set amount, Normalize peak sets the level of the loudest moment, and Normalize loudness matches how loud the whole recording feels. Use loudness to make several tracks sound consistent.'],
    gain: ['Gain (dB)', 'Raises or lowers the signal by the amount you choose. Start with small changes, since +6 dB roughly doubles signal strength and too much boost can distort loud parts.'],
    peak: ['Peak target (dBFS)', 'Sets the loudest moment relative to the digital limit of 0 dBFS. Start at −1 to leave a little room below distortion.'],
    loudness: ['Loudness target', 'Sets how loud the whole recording feels using a standard called LUFS. Start at −14 for streaming music or video and −16 for podcasts.'],
  },
  speed: {
    speed: ['Speed (×)', 'Changes how fast the recording plays and how long it lasts. Use 1× for the original pace, 0.5× for half speed, or 1.25× for slightly faster speech.'],
    pitch: ['Keep pitch', 'Keeps voices and notes at about the same pitch when you change speed. Leave it on for natural-sounding speech or turn it off for a sped-up or slowed-down effect.'],
  },
  merge: {
    crossfade: ['Crossfade (seconds)', 'Overlaps the end of one file with the start of the next so the change sounds smoother. Try a short overlap for music or use 0 to join clips without overlap.'],
  },
} as const satisfies Record<string, Record<string, OptionTipText>>;
