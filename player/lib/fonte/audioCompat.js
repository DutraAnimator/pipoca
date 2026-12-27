// Pipoca: áudio de filmes no navegador (Tesla e outros).
//
// O navegador não decodifica AC-3, E-AC-3, DTS nem TrueHD: o vídeo toca mudo.
// Aqui o arquivo é lido por partes (pedidos com Range), o vídeo é só
// reempacotado em MP4 fragmentado (sem recodificar), o áudio é decodificado em
// WebAssembly, misturado em estéreo e recodificado em Opus (ou AAC). Vídeo e
// áudio entram no mesmo <video> por Media Source Extensions.
//
// Bibliotecas: mediabunny e @mediabunny/ac3, dts, truehd, aac-encoder (MPL-2.0;
// os codecs vêm do FFmpeg/libavcodec, LGPL-2.1). Ideia inspirada no fork
// NuvioWeb (gitea.com/moon_light/NuvioWeb, GPL-3.0).
import {
  ALL_FORMATS,
  AudioSample,
  AudioSampleSink,
  AudioSampleSource,
  EncodedAudioPacketSource,
  EncodedPacketSink,
  EncodedVideoPacketSource,
  Input,
  Mp4OutputFormat,
  NullTarget,
  Output,
  UrlSource,
  CanvasSink,
  canEncodeAudio
} from "mediabunny";

const TAG = "[Pipoca áudio]";
const log = (...args) => console.info(TAG, ...args);
const warn = (...args) => console.warn(TAG, ...args);

const NATIVE_CHECK = {
  ac3: 'audio/mp4; codecs="ac-3"',
  eac3: 'audio/mp4; codecs="ec-3"',
  dts: 'audio/mp4; codecs="dtsc"',
  truehd: 'audio/mp4; codecs="mlpa"'
};
const COPYABLE = new Set(["aac", "opus", "mp3", "flac", "ac3", "eac3"]);
const WASM_DECODERS = {
  ac3: () => import("@mediabunny/ac3").then((m) => m.registerAc3Decoder()),
  dts: () => import("@mediabunny/dts").then((m) => m.registerDtsDecoder()),
  truehd: () => import("@mediabunny/truehd").then((m) => m.registerTrueHdDecoder())
};
const pluginFor = (codec) => (codec === "ac3" || codec === "eac3" ? "ac3" : WASM_DECODERS[codec] ? codec : null);
const CODEC_LABEL = { ac3: "Dolby Digital", eac3: "Dolby Digital Plus", dts: "DTS", truehd: "Dolby TrueHD" };

const loads = new Map();
function once(key, loader) {
  if (!loads.has(key)) {
    loads.set(
      key,
      loader().catch((error) => {
        loads.delete(key);
        throw error;
      })
    );
  }
  return loads.get(key);
}
const loadDecoder = (codec) => (pluginFor(codec) ? once(`dec:${pluginFor(codec)}`, WASM_DECODERS[pluginFor(codec)]) : Promise.resolve());

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// iPhone e iPad (iOS 17.1+) não têm MediaSource, só ManagedMediaSource: serve igual.
function classeMSE() {
  if (typeof MediaSource !== "undefined") return MediaSource;
  if (typeof ManagedMediaSource !== "undefined") return ManagedMediaSource; // eslint-disable-line no-undef
  return null;
}
function mse(type) {
  try {
    const MS = classeMSE();
    return Boolean(MS) && MS.isTypeSupported(type);
  } catch (_) {
    return false;
  }
}
function withTimeout(promise, ms, label) {
  let timer = null;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label}: tempo esgotado`)), ms);
    })
  ]).finally(() => clearTimeout(timer));
}
function crossOrigin(url) {
  try {
    return new URL(url, location.href).origin !== location.origin;
  } catch (_) {
    return true;
  }
}

/** Opus pelo WebCodecs; se não houver, AAC em WebAssembly. */
const OUT_BITRATE = { opus: 160000, aac: 192000 };
function pickOutputCodec() {
  return once("out", async () => {
    const config = { numberOfChannels: 2, sampleRate: 48000 };
    const force = globalThis.__pipocaAudioForce; // só para testes: "aac-wasm"
    if (!force && mse('audio/mp4; codecs="opus"')) {
      try {
        if (await canEncodeAudio("opus", { ...config, bitrate: OUT_BITRATE.opus })) return "opus";
      } catch (_) {
        // tenta AAC
      }
    }
    if (mse('audio/mp4; codecs="mp4a.40.2"')) {
      if (!force) try {
        if (await canEncodeAudio("aac", { ...config, bitrate: OUT_BITRATE.aac })) return "aac";
      } catch (_) {
        // tenta o codificador em WebAssembly
      }
      try {
        await import("@mediabunny/aac-encoder").then((m) => m.registerAacEncoder());
        if (await canEncodeAudio("aac", { ...config, bitrate: OUT_BITRATE.aac })) return "aac";
      } catch (error) {
        warn("codificador AAC", error);
      }
    }
    return null;
  });
}

// ---------- mistura para estéreo (diálogo à frente) ----------
// Ordem de canais do FFmpeg: FL FR FC LFE BL BR (SL SR).
const C = 0.85; // centro (diálogo)
const S = 0.6; // surround
const L = 0.3; // LFE
const MIX = {
  1: [[0.8, 0.8]],
  2: [
    [1, 0],
    [0, 1]
  ],
  3: [
    [1, 0],
    [0, 1],
    [C, C]
  ],
  4: [
    [1, 0],
    [0, 1],
    [S, 0],
    [0, S]
  ],
  5: [
    [1, 0],
    [0, 1],
    [C, C],
    [S, 0],
    [0, S]
  ],
  6: [
    [1, 0],
    [0, 1],
    [C, C],
    [L, L],
    [S, 0],
    [0, S]
  ],
  7: [
    [1, 0],
    [0, 1],
    [C, C],
    [L, L],
    [S * 0.7, S * 0.7],
    [S, 0],
    [0, S]
  ],
  8: [
    [1, 0],
    [0, 1],
    [C, C],
    [L, L],
    [S * 0.8, 0],
    [0, S * 0.8],
    [S, 0],
    [0, S]
  ]
};
const GAIN = { 1: 1, 2: 1, 3: 0.8, 4: 0.8, 5: 0.72, 6: 0.72, 7: 0.68, 8: 0.65 };
let planes = [];
function toStereo(sample) {
  const channels = sample.numberOfChannels;
  const frames = sample.numberOfFrames;
  const weights = MIX[channels] || [
    [1, 0],
    [0, 1]
  ];
  const gain = GAIN[channels] ?? 0.6;
  const out = new Float32Array(frames * 2);
  const left = out.subarray(0, frames);
  const right = out.subarray(frames);
  for (let ch = 0; ch < Math.min(channels, weights.length); ch++) {
    const [wl, wr] = weights[ch];
    if (!wl && !wr) continue;
    let plane = planes[ch];
    if (!plane || plane.length < frames) plane = planes[ch] = new Float32Array(frames);
    sample.copyTo(plane, { planeIndex: ch, format: "f32-planar" });
    const kl = wl * gain;
    const kr = wr * gain;
    for (let i = 0; i < frames; i++) {
      const x = plane[i];
      left[i] += x * kl;
      right[i] += x * kr;
    }
  }
  // limitador suave: nada passa de 1, quase nada muda abaixo de 0,8
  for (let i = 0; i < out.length; i++) {
    const x = out[i];
    const a = x < 0 ? -x : x;
    if (a > 0.8) out[i] = (x < 0 ? -1 : 1) * (0.8 + 0.2 * Math.tanh((a - 0.8) / 0.2));
  }
  return new AudioSample({
    data: out,
    format: "f32-planar",
    numberOfChannels: 2,
    sampleRate: sample.sampleRate,
    timestamp: sample.timestamp
  });
}

// ---------- rede ----------
// Alguns servidores de debrid deixam uma resposta aberta sem mandar bytes:
// a leitura falha depois de um tempo e o mediabunny pede de novo.
function stallGuard(body, onBytes, ms = 12000) {
  const reader = body.getReader();
  return new ReadableStream({
    async pull(controller) {
      let timer = null;
      const stalled = new Promise((_, reject) => {
        timer = setTimeout(() => {
          reader.cancel().catch(() => {});
          reject(new Error("servidor parou de mandar dados"));
        }, ms);
      });
      try {
        const { done, value } = await Promise.race([reader.read(), stalled]);
        if (done) controller.close();
        else {
          onBytes();
          controller.enqueue(value);
        }
      } catch (error) {
        controller.error(error);
      } finally {
        clearTimeout(timer);
      }
    },
    cancel(reason) {
      return reader.cancel(reason);
    }
  });
}

function openInput(url, state) {
  return new Input({
    formats: ALL_FORMATS,
    source: new UrlSource(url, {
      maxCacheSize: 48 * 1024 * 1024,
      parallelism: 2,
      fetchFn: async (resource, init) => {
        const response = await fetch(resource, init);
        state.lastBytes = Date.now();
        if (!response.body) return response;
        return new Response(
          stallGuard(response.body, () => {
            state.lastBytes = Date.now();
          }),
          { status: response.status, statusText: response.statusText, headers: response.headers }
        );
      },
      getRetryDelay: (attempts, error) => {
        const corsLike = error instanceof TypeError && navigator.onLine !== false && crossOrigin(url) && !state.everRead;
        if (corsLike) return null;
        if (state.probing) return attempts < 2 ? 0.5 : null;
        return attempts < 10 ? Math.min(0.5 * 2 ** attempts, 5) : null;
      },
      handleUnhandledError: (error) => warn("leitura", error?.message || error)
    })
  });
}

// ---------- faixas ----------
async function describeTracks(audioTracks, outputCodec) {
  const list = [];
  for (const [index, track] of audioTracks.entries()) {
    const [codec, codecString, language, name, disposition, channelCount, sampleRate] = await Promise.all([
      track.getCodec(),
      track.getCodecParameterString().catch(() => null),
      track.getLanguageCode().catch(() => "und"),
      track.getName().catch(() => null),
      track.getDisposition().catch(() => null),
      track.getNumberOfChannels().catch(() => 0),
      track.getSampleRate().catch(() => 0)
    ]);
    const nativeKnownBad = NATIVE_CHECK[codec] && (forceConversion() || !mse(NATIVE_CHECK[codec]));
    const copy = Boolean(codec && codecString) && COPYABLE.has(codec) && !nativeKnownBad && mse(`audio/mp4; codecs="${codecString}"`);
    let mode = "unsupported";
    if (copy) mode = "copy";
    else if (outputCodec && (pluginFor(codec) || (await track.canDecode().catch(() => false)))) mode = "transcode";
    list.push({
      index,
      language: language && language !== "und" ? language : "",
      name: name || "",
      codec: String(codec || ""),
      codecString: String(codecString || ""),
      codecLabel: CODEC_LABEL[codec] || String(codec || "").toUpperCase(),
      channelCount,
      sampleRate,
      isDefault: Boolean(disposition?.default),
      mode
    });
  }
  return list;
}
const defaultIndex = (tracks) => (tracks.find((t) => t.isDefault) || tracks[0])?.index ?? -1;

// Para diagnóstico: localStorage "pipoca.audio.forcar" = "1" converte mesmo se o
// navegador disser que toca Dolby/DTS.
function forceConversion() {
  try {
    return globalThis.localStorage?.getItem("pipoca.audio.forcar") === "1";
  } catch (_) {
    return false;
  }
}

/** Diz, sem rede, se este navegador pode precisar da conversão. */
export function browserMayNeedConversion() {
  return forceConversion() || Object.values(NATIVE_CHECK).some((type) => !mse(type));
}

/**
 * Lê o cabeçalho do arquivo e decide.
 * Resolve com { convert: false, reason } ou { convert: true, probe }.
 */
export async function probe(url, { timeoutMs = 12000, multiplas = false, sempre = false } = {}) {
  if (!classeMSE() || typeof WebAssembly === "undefined") {
    return { convert: false, reason: "navegador sem MSE ou WebAssembly" };
  }
  const state = { probing: true, everRead: false, lastBytes: Date.now() };
  const input = openInput(url, state);
  const fail = (reason) => {
    try {
      input.dispose();
    } catch (_) {
      // nada
    }
    return { convert: false, reason };
  };
  try {
    const [videoTrack, audioTracks] = await withTimeout(
      Promise.all([input.getPrimaryVideoTrack(), input.getAudioTracks()]),
      timeoutMs,
      "leitura do arquivo"
    );
    state.everRead = true;
    if (!videoTrack) return fail("sem faixa de vídeo");
    if (!audioTracks.length) return fail("sem faixa de áudio");
    const outputCodec = await pickOutputCodec();
    const tracks = await describeTracks(audioTracks, outputCodec);
    const first = tracks[defaultIndex(tracks)];
    // multiplas: com mais de uma faixa tocável, o Pipoca Player usa esta sessão mesmo sem
    // converter nada, para dar para escolher o áudio (o navegador sozinho não deixa).
    const tocaveis = tracks.filter((t) => t.mode !== "unsupported").length;
    // sempre: o navegador não abre o arquivo sozinho (MKV no Safari), então passa por aqui
    // mesmo sem converter nada, só reembalando.
    if (first.mode === "copy" && !(multiplas && tocaveis > 1) && !sempre) return fail(`áudio ${first.codec} já toca no navegador`);
    const usable = first.mode !== "unsupported" ? first : tracks.find((t) => t.mode !== "unsupported");
    if (!usable) return fail(outputCodec ? "nenhuma faixa de áudio conversível" : "navegador não codifica Opus nem AAC");

    const videoCodec = await videoTrack.getCodec();
    const videoCodecString = await videoTrack.getCodecParameterString();
    if (!videoCodec || !videoCodecString || !mse(`video/mp4; codecs="${videoCodecString}"`)) {
      return fail(`vídeo ${videoCodecString || videoCodec || "?"} não toca por MSE`);
    }
    if (usable.mode === "transcode") await withTimeout(loadDecoder(usable.codec), 25000, "decodificador");
    // Duração pelos metadados: calcular varre o arquivo e demora em MKV grandes.
    let duration = await input.getDurationFromMetadata().catch(() => null);
    if (!duration) duration = await withTimeout(input.computeDuration(), 5000, "duração").catch(() => null);
    const videoDecoderConfig = await videoTrack.getDecoderConfig();
    state.probing = false;
    log("vai converter", {
      video: videoCodecString,
      faixas: tracks.map((t) => `${t.index}:${t.codec}/${t.channelCount}ch/${t.language || "?"}${t.isDefault ? "*" : ""}=${t.mode}`).join(" "),
      saida: outputCodec
    });
    return {
      convert: true,
      probe: {
        url,
        input,
        state,
        videoTrack,
        videoCodec,
        videoCodecString,
        videoDecoderConfig,
        audioTracks,
        tracks,
        initialIndex: usable.index,
        outputCodec,
        duration: Number.isFinite(duration) && duration > 0 ? duration : null
      }
    };
  } catch (error) {
    return fail(String(error?.message || error));
  }
}

/** Uma reprodução num <video>. */
export class Session {
  constructor(video, probeResult, options = {}) {
    this.video = video;
    this.p = probeResult;
    this.tracks = probeResult.tracks;
    this.selectedIndex = probeResult.initialIndex;
    this.ahead = options.aheadSeconds ?? 40;
    this.behind = options.behindSeconds ?? 20;
    this.maxQueueBytes = options.maxQueueBytes ?? 24 * 1024 * 1024;
    this.onFatal = options.onFatal || (() => {});
    this.mediaSource = null;
    this.sourceBuffer = null;
    this.currentMime = "";
    this.objectUrl = null;
    this.queue = [];
    this.queueBytes = 0;
    this.pumping = false;
    this.run = null;
    this.runCounter = 0;
    this.failures = 0;
    this.closed = false;
    this.appendedMedia = false;
    this.waiters = [];
    this.videoSink = new EncodedPacketSink(this.p.videoTrack);
    this.audio = null;
    this.handlers = {
      seeking: () => this.onSeeking(),
      timeupdate: () => this.wake(),
      play: () => this.wake()
    };
  }

  get url() {
    return this.p.url;
  }

  async prepareAudio(index) {
    const info = this.tracks[index];
    if (!info || info.mode === "unsupported") throw new Error("faixa de áudio não toca no navegador");
    const track = this.p.audioTracks[index];
    if (info.mode === "copy") {
      return {
        index,
        info,
        copy: true,
        packetSink: new EncodedPacketSink(track),
        decoderConfig: await track.getDecoderConfig()
      };
    }
    await withTimeout(loadDecoder(info.codec), 25000, "decodificador");
    return { index, info, copy: false, sampleSink: new AudioSampleSink(track) };
  }

  /** Liga a sessão ao <video>. */
  async attach(startTime = 0) {
    this.audio = await this.prepareAudio(this.selectedIndex);
    const MS = classeMSE();
    const ms = new MS();
    // ManagedMediaSource (iPhone) só abre com o AirPlay desligado para este vídeo.
    if (typeof MediaSource === "undefined") this.video.disableRemotePlayback = true;
    this.mediaSource = ms;
    this.objectUrl = URL.createObjectURL(ms);
    const opened = new Promise((resolve) => ms.addEventListener("sourceopen", resolve, { once: true }));
    this.video.src = this.objectUrl;
    await withTimeout(opened, 10000, "MediaSource");
    if (this.closed) return;
    if (this.p.duration) {
      try {
        ms.duration = this.p.duration;
      } catch (_) {
        // tenta depois do primeiro append
      }
    }
    for (const [type, handler] of Object.entries(this.handlers)) this.video.addEventListener(type, handler);
    this.startRun(Math.max(0, startTime || 0));
  }

  /** A faixa escolhida, contando uma troca que ainda está carregando. */
  get currentIndex() {
    return this.pendingIndex ?? this.selectedIndex;
  }

  /** Troca a faixa de áudio, continuando do ponto atual. */
  async selectAudio(index) {
    if (this.closed) return false;
    if (index === this.currentIndex) return true;
    this.pendingIndex = index;
    try {
      const audio = await this.prepareAudio(index);
      if (this.closed || this.pendingIndex !== index) return false;
      this.selectedIndex = index;
      this.audio = audio;
      log("faixa de áudio", index, audio.info.codec, audio.info.language);
      this.startRun(this.video.currentTime || 0, { reset: true });
      return true;
    } finally {
      if (this.pendingIndex === index) this.pendingIndex = null;
    }
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.cancelRun();
    for (const [type, handler] of Object.entries(this.handlers)) this.video.removeEventListener(type, handler);
    this.queue = [];
    this.queueBytes = 0;
    try {
      this.p.input.dispose();
    } catch (_) {
      // nada
    }
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
    this.wake();
  }

  // ---------- busca ----------
  ranges() {
    const out = [];
    try {
      const b = this.sourceBuffer?.buffered;
      for (let i = 0; b && i < b.length; i++) out.push([b.start(i), b.end(i)]);
    } catch (_) {
      // SourceBuffer removido
    }
    return out;
  }

  onSeeking() {
    if (this.closed) return;
    const time = this.video.currentTime;
    const ranges = this.ranges();
    if (ranges.some(([s, e]) => time >= s - 0.3 && time < e - 0.5)) return;
    const run = this.run;
    if (run && !run.cancelled) {
      const frontier = ranges.length ? ranges[ranges.length - 1][1] : run.start;
      if (time >= frontier - 0.5 && time <= Math.max(frontier, run.producedUntil) + 8) {
        this.wake();
        return;
      }
    }
    log("busca para", time.toFixed(1));
    this.startRun(time, { reset: true });
  }

  cancelRun() {
    const run = this.run;
    if (!run) return;
    run.cancelled = true;
    this.run = null;
    run.output?.cancel().catch(() => {});
    this.wake();
  }

  startRun(time, { reset = false } = {}) {
    this.cancelRun();
    const run = {
      id: ++this.runCounter,
      start: time,
      producedUntil: time,
      cancelled: false,
      output: null,
      init: [],
      mimeType: null,
      reset: reset && this.ranges().length > 0
    };
    this.run = run;
    this.queue = [];
    this.queueBytes = 0;
    this.execute(run).catch((error) => {
      if (run.cancelled || this.closed) return;
      this.failures += 1;
      warn(`falhou (${this.failures})`, error?.message || error);
      if (this.failures > 4) {
        this.onFatal(error);
        return;
      }
      setTimeout(() => {
        if (this.closed || this.run !== run) return;
        this.startRun(Math.max(0, this.video.currentTime || run.start), { reset: true });
      }, 1500 * this.failures);
    });
  }

  // ---------- espera ----------
  wake() {
    const waiters = this.waiters;
    this.waiters = [];
    waiters.forEach((resolve) => resolve());
  }
  waitForChange(ms = 500) {
    return new Promise((resolve) => {
      this.waiters.push(resolve);
      setTimeout(resolve, ms);
    });
  }
  async throttle(run, timestamp) {
    while (!run.cancelled && !this.closed) {
      const now = Math.max(this.video.currentTime || 0, run.start);
      if (timestamp <= now + this.ahead && this.queueBytes <= this.maxQueueBytes) return;
      await this.waitForChange(400);
    }
  }

  // ---------- produção ----------
  async execute(run) {
    const { videoCodec, videoDecoderConfig } = this.p;
    const audio = this.audio;
    const key =
      (await this.videoSink.getKeyPacket(run.start, { verifyKeyPackets: true })) ||
      (await this.videoSink.getFirstKeyPacket());
    if (!key || run.cancelled) return;
    const t0 = key.timestamp;
    run.producedUntil = Math.max(run.producedUntil, t0);

    const output = new Output({
      target: new NullTarget(),
      format: new Mp4OutputFormat({
        fastStart: "fragmented",
        minimumFragmentDuration: 1,
        onFtyp: (data) => run.init.push(data.slice()),
        onMoov: (data) => {
          run.init.push(data.slice());
          this.enqueue(run, "init", concat(run.init));
          run.init = [];
        },
        onMoof: (data) => {
          run.moof = data.slice();
        },
        onMdat: (data) => {
          if (!run.moof) return;
          this.enqueue(run, "media", concat([run.moof, data]));
          run.moof = null;
        }
      })
    });
    run.output = output;
    const videoSource = new EncodedVideoPacketSource(videoCodec);
    output.addVideoTrack(videoSource);
    const audioSource = audio.copy
      ? new EncodedAudioPacketSource(audio.info.codec)
      : new AudioSampleSource({
          codec: this.p.outputCodec,
          bitrate: OUT_BITRATE[this.p.outputCodec] || 160000,
          transform: { numberOfChannels: 2, sampleRate: 48000 }
        });
    // O MP4 só aceita idioma de 3 letras (eng, por); MKV às vezes traz "en", "pt-BR".
    const lang = /^[a-z]{3}$/.test(audio.info.language) ? audio.info.language : null;
    output.addAudioTrack(audioSource, lang ? { languageCode: lang } : {});
    await output.start();
    output.getMimeType().then(
      (mime) => {
        run.mimeType = mime;
        this.pump();
      },
      () => {}
    );

    const videoLoop = async () => {
      let first = true;
      for await (const packet of this.videoSink.packets(key)) {
        if (run.cancelled || this.closed) return;
        await this.throttle(run, packet.timestamp);
        if (run.cancelled || this.closed) return;
        await videoSource.add(packet, first ? { decoderConfig: videoDecoderConfig } : undefined);
        first = false;
        if (packet.timestamp > run.producedUntil) run.producedUntil = packet.timestamp;
      }
      videoSource.close();
    };

    const audioLoop = async () => {
      if (audio.copy) {
        const start = (await audio.packetSink.getPacket(t0)) || (await audio.packetSink.getFirstPacket());
        let first = true;
        if (start) {
          for await (const packet of audio.packetSink.packets(start)) {
            if (run.cancelled || this.closed) return;
            await this.throttle(run, packet.timestamp);
            if (run.cancelled || this.closed) return;
            await audioSource.add(packet, first ? { decoderConfig: audio.decoderConfig } : undefined);
            first = false;
          }
        }
      } else {
        for await (const sample of audio.sampleSink.samples(t0)) {
          if (run.cancelled || this.closed) {
            sample.close();
            return;
          }
          await this.throttle(run, sample.timestamp);
          if (run.cancelled || this.closed) {
            sample.close();
            return;
          }
          let stereo = null;
          try {
            stereo = sample.numberOfChannels === 2 ? sample : toStereo(sample);
            await audioSource.add(stereo);
          } finally {
            if (stereo && stereo !== sample) stereo.close();
            sample.close();
          }
        }
      }
      audioSource.close();
    };

    await Promise.all([videoLoop(), audioLoop()]);
    if (run.cancelled || this.closed) return;
    await output.finalize();
    if (run.cancelled || this.closed) return;
    this.enqueue(run, "end");
  }

  // ---------- entrega ao MSE ----------
  enqueue(run, kind, data = null) {
    if (run !== this.run || run.cancelled || this.closed) return;
    this.queue.push({ run, kind, data });
    this.queueBytes += data ? data.byteLength : 0;
    this.pump();
  }

  async idle() {
    const sb = this.sourceBuffer;
    if (!sb || !sb.updating) return;
    await new Promise((resolve) => sb.addEventListener("updateend", resolve, { once: true }));
  }

  async sbDo(fn) {
    await this.idle();
    if (this.closed) return;
    fn();
    await this.idle();
  }

  async ensureSourceBuffer(mime) {
    if (!this.sourceBuffer) {
      this.sourceBuffer = this.mediaSource.addSourceBuffer(mime);
      this.currentMime = mime;
      log("MSE", mime);
    } else if (mime !== this.currentMime) {
      await this.idle();
      this.sourceBuffer.changeType(mime);
      this.currentMime = mime;
      log("MSE muda para", mime);
    }
  }

  async pump() {
    if (this.pumping) return;
    this.pumping = true;
    try {
      while (!this.closed && this.queue.length) {
        const item = this.queue[0];
        if (item.run !== this.run || item.run.cancelled) {
          this.queue.shift();
          this.queueBytes -= item.data ? item.data.byteLength : 0;
          continue;
        }
        if (!item.run.mimeType) break; // getMimeType chama pump de novo
        if (this.mediaSource.readyState === "closed") break;
        if (item.run.reset) {
          item.run.reset = false;
          await this.clearBuffer();
          continue;
        }
        if (item.kind === "init") await this.ensureSourceBuffer(item.run.mimeType);
        if (item.kind === "end") {
          this.queue.shift();
          await this.idle();
          if (this.mediaSource.readyState === "open" && !this.queue.length) {
            try {
              this.mediaSource.endOfStream();
            } catch (_) {
              // nada
            }
          }
          continue;
        }
        try {
          await this.sbDo(() => this.sourceBuffer.appendBuffer(item.data));
          this.queue.shift();
          this.queueBytes -= item.data.byteLength;
          if (item.kind === "media") {
            this.failures = 0;
            if (!this.appendedMedia) {
              this.appendedMedia = true;
              if (this.p.duration && Math.abs((this.mediaSource.duration || 0) - this.p.duration) > 0.5) {
                try {
                  this.mediaSource.duration = this.p.duration;
                } catch (_) {
                  // nada
                }
              }
            }
          }
          this.wake();
          await this.evict(false);
        } catch (error) {
          if (error?.name === "QuotaExceededError") {
            // arquivo pesado (4K): guarda menos segundos à frente
            this.ahead = Math.max(12, Math.round(this.ahead * 0.7));
            if (!(await this.evict(true))) await this.waitForChange(1000);
            continue;
          }
          throw error;
        }
      }
    } catch (error) {
      if (!this.closed) {
        warn("MSE", error?.message || error);
        const run = this.run;
        this.failures += 1;
        if (this.failures > 4 || !run) this.onFatal(error);
        else this.startRun(this.video.currentTime || 0, { reset: true });
      }
    } finally {
      this.pumping = false;
    }
  }

  async clearBuffer() {
    const sb = this.sourceBuffer;
    if (!sb) return;
    try {
      await this.idle();
      if (this.ranges().length) await this.sbDo(() => sb.remove(0, Infinity));
    } catch (error) {
      warn("limpar buffer", error?.message || error);
    }
  }

  async evict(force) {
    const sb = this.sourceBuffer;
    if (!sb) return false;
    const now = this.video.currentTime || 0;
    try {
      const ranges = this.ranges();
      if (!ranges.length) return false;
      const keep = force ? 6 : this.behind;
      const [start] = ranges[0];
      if (now - keep - start > (force ? 1 : 15)) {
        await this.sbDo(() => sb.remove(start, now - keep));
        return true;
      }
      if (force) {
        const far = ranges.find(([s]) => s > now + this.ahead);
        if (far) {
          await this.sbDo(() => sb.remove(far[0], far[1]));
          return true;
        }
      }
    } catch (error) {
      warn("liberar buffer", error?.message || error);
    }
    return false;
  }
}

function concat(parts) {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.byteLength, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
}


// ---------------------------------------------------------------------------
// Miniaturas da barra (como as da Netflix, mas feitas na hora): abre uma fonte
// leve do mesmo filme e decodifica só o quadro-chave mais perto do ponto da
// barra, em tamanho pequeno (WebCodecs). O filme que está tocando não é tocado.
export class Miniaturas {
  constructor(url, { largura = 256 } = {}) {
    this.url = url;
    this.largura = largura;
    this.cache = new Map();
    this.fila = null;
    this.ocupado = false;
    this.aberta = null;
  }

  static suportado() {
    return typeof VideoDecoder !== "undefined" && typeof OffscreenCanvas !== "undefined";
  }

  abrir() {
    this.aberta ||= (async () => {
      const input = new Input({
        formats: ALL_FORMATS,
        source: new UrlSource(this.url, { maxCacheSize: 16 * 1024 * 1024, parallelism: 1 })
      });
      this.input = input;
      const track = await input.getPrimaryVideoTrack();
      if (!track || !(await track.canDecode())) throw new Error("sem vídeo que o navegador decodifique");
      const w = this.largura;
      const h = Math.max(2, Math.round((w * track.displayHeight) / Math.max(1, track.displayWidth) / 2) * 2);
      // A duração confere se é o filme mesmo (e não o vídeo de "falhou" que alguns add-ons mandam).
      try {
        this.duracao = await input.computeDuration();
      } catch (_) {
        this.duracao = 0;
      }
      this.pacotes = new EncodedPacketSink(track);
      this.telas = new CanvasSink(track, { width: w, height: h, fit: "fill", poolSize: 0 });
      log("miniaturas prontas", w + "x" + h);
      return true;
    })();
    return this.aberta;
  }

  /** O quadro (canvas) do ponto t, em segundos; null se não deu. Pedidos rápidos: vale o último. */
  /** Fecha a leitura (para trocar por outra fonte). */
  fechar() {
    try {
      this.input?.dispose?.();
    } catch (_) {}
    this.cache.clear();
  }

  quadro(t) {
    return new Promise((resolve) => {
      if (this.fila) this.fila.resolve(null);
      this.fila = { t, resolve };
      this._proximo();
    });
  }

  async _proximo() {
    if (this.ocupado || !this.fila) return;
    const { t, resolve } = this.fila;
    this.fila = null;
    this.ocupado = true;
    try {
      await this.abrir();
      const chave = await this.pacotes.getKeyPacket(Math.max(0, t));
      if (!chave) { resolve(null); return; }
      const k = Math.round(chave.timestamp * 10) / 10;
      let tela = this.cache.get(k);
      if (!tela) {
        const embrulho = await this.telas.getCanvas(chave.timestamp);
        tela = embrulho ? embrulho.canvas : null;
        if (tela) {
          this.cache.set(k, tela);
          if (this.cache.size > 120) this.cache.delete(this.cache.keys().next().value);
        }
      }
      resolve(tela);
    } catch (error) {
      warn("miniatura", error?.message || error);
      resolve(null);
    } finally {
      this.ocupado = false;
      this._proximo();
    }
  }

  close() {
    try { this.input?.dispose(); } catch (_) {}
    this.cache.clear();
  }
}
