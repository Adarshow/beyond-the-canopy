import { FieldMetadata } from "../components/analysis/FieldMetadata";
import { useCallback, useEffect, useRef, useState } from "react";
import { RunNotice } from "../components/analysis/RunNotice";
import { LiveSpectrogram, type SignalFilter } from "../components/analysis/Spectrogram";
import { Waveform } from "../components/analysis/Waveform";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Icon } from "../components/ui/Icon";
import { PageHeader } from "../components/ui/PageHeader";
import { SegmentedControl } from "../components/ui/SegmentedControl";
import { SelectButton } from "../components/ui/SelectButton";
import { SourceStatus } from "../components/ui/SourceStatus";
import { UploadDropzone } from "../components/ui/UploadDropzone";
import { useAnalysisRun, useObjectUrls } from "../hooks/useAnalysisRun";
import { useAsync } from "../hooks/useAsync";
import { useAudioSummary } from "../hooks/useAudioSummary";
import { useObservationDrawer } from "../hooks/useObservationDrawer";
import { toneText, type Tone } from "../lib/analysis";
import { formatBytes, formatDuration, formatShortDate } from "../lib/format";
import { ACCEPT, loadRecent, modalityOf } from "../services/analysisRuns";
import { clearApiCache, resolveMediaUrl } from "../services/api";
import { acousticFromAnalysis } from "../services/acousticView";
import type { InsightMetric, WaveLine } from "../types/acoustic";
import type { AnalysisResponse, Observation } from "../types/api";

const ALL_SITES = "__all__";
const SPEEDS = [1, 2, 4] as const;

const toneClass = (tone: Tone | "default") => (tone === "default" ? "text-on-surface" : toneText[tone]);

function Line({ wave, viewBox, className }: { wave: WaveLine; viewBox: string; className: string }) {
  return (
    <svg viewBox={viewBox} className={className} aria-hidden="true">
      <path d={wave.path} fill="none" stroke={wave.color} strokeWidth={wave.width} strokeOpacity={wave.opacity} strokeDasharray={wave.dashed ? "4 4" : undefined} />
    </svg>
  );
}

function InsightCard({ metric }: { metric: InsightMetric }) {
  return (
    <article className={`h-full bg-surface-container border ${metric.highlight ? "border-lime-highlight/35" : "border-outline"} rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-sm`}>
      <header className="flex items-center justify-between gap-gutter-sm">
        <h2 className="font-label text-label-md text-on-surface-variant">{metric.label}</h2>
        <Icon name={metric.icon} className={`text-headline-sm ${metric.iconTone === "muted" ? "text-on-surface-variant" : toneClass(metric.iconTone)}`} />
      </header>
      <p className={`font-mono text-headline-md tabular-nums ${toneClass(metric.valueTone)}`}>{metric.value}</p>
      <span className="font-body text-body-sm text-on-surface-variant">{metric.caption}</span>
    </article>
  );
}

interface SessionRecording {
  observation: Observation;
  analysis: AnalysisResponse;
  file: File;
  url: string;
}

export function AcousticPage() {
  const [site, setSite] = useState(ALL_SITES);
  const load = useCallback(() => loadRecent("audio", 1, site === ALL_SITES ? undefined : site), [site]);
  const recent = useAsync(load);
  const drawer = useObservationDrawer();
  const analysis = useAnalysisRun();
  const objectUrl = useObjectUrls();
  const player = useRef<HTMLAudioElement>(null);
  const picker = useRef<HTMLInputElement>(null);

  const [pending, setPending] = useState<{ file: File; url: string } | null>(null);
  const [session, setSession] = useState<SessionRecording | null>(null);
  const [filter, setFilter] = useState<SignalFilter>("all");
  const [sites, setSites] = useState<string[]>([]);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [volume, setVolume] = useState(0.75);

  const live = recent.status === "ready" && recent.value.mode === "live" ? recent.value : null;
  const latest = live?.items.find((item) => item.analysis);
  const latestUrl = latest ? resolveMediaUrl(latest.observation.media.audio ?? latest.analysis?.modalities.audio?.media_url) : undefined;
  const liveSites = live?.sites.join("|");
  useEffect(() => {
    if (liveSites) setSites((current) => [...new Set([...current, ...liveSites.split("|")])].sort());
  }, [liveSites]);

  const summary = useAudioSummary(pending?.file ?? session?.file ?? latestUrl);

  const view = pending ? null : session
    ? acousticFromAnalysis(session.observation, session.analysis, { fileName: session.file.name, audioSrc: session.url, summary: pending ? undefined : summary })
    : latest?.analysis
      ? acousticFromAnalysis(latest.observation, latest.analysis, { audioSrc: latestUrl, summary: pending ? undefined : summary })
      : null;

  const audioSrc = pending?.url ?? view?.audioSrc;
  const duration = pending ? (summary?.duration ?? 0) : (view?.duration ?? 0);
  const progress = audioSrc ? (duration > 0 ? currentTime / duration : 0) : 0;
  const fileName = pending?.file.name ?? view?.fileName ?? "No recording selected";
  const stats = pending
    ? [
        { label: "Duration", value: summary ? formatDuration(summary.duration) : "Decoding…" },
        { label: "Sampling Rate", value: summary?.sampleRate ? `${(summary.sampleRate / 1000).toFixed(1)} kHz` : summary ? "—" : "…" },
        { label: "File Size", value: formatBytes(pending.file.size) },
      ]
    : view?.stats ?? [];

  useEffect(() => {
    setPlaying(false);
    setCurrentTime(0);
  }, [audioSrc]);

  useEffect(() => {
    if (player.current) player.current.playbackRate = speed;
  }, [speed, audioSrc]);

  useEffect(() => {
    if (player.current) player.current.volume = volume;
  }, [volume, audioSrc]);

  const refresh = useCallback(() => {
    clearApiCache();
    recent.reload();
  }, [recent]);

  const choose = ([file]: File[]) => {
    if (!file) return;
    if (modalityOf(file) !== "audio") {
      analysis.setState({ phase: "error", message: `${file.name} is not a supported audio format (WAV, FLAC, OGG, MP3, AIFF).` });
      return;
    }
    setPending({ file, url: objectUrl(file) });
    analysis.setState({ phase: "done", message: `${file.name} is ready. Choose Analyse Recording to run the acoustic pipeline.` });
  };

  const analyse = async () => {
    if (!pending) {
      analysis.setState({ phase: "error", message: "Upload or drop a field recording first, then choose Analyse Recording." });
      return;
    }
    const response = await analysis.run(pending.file, "audio", site === ALL_SITES ? {} : { site_id: site });
    if (!response) return;
    setSession({
      observation: { ...analysis.fieldMetadata, id: response.observation_id, modality: "audio", media: {}, analysis_status: response.status, created_at: new Date().toISOString(), site_id: site === ALL_SITES ? analysis.fieldMetadata.site_id : site },
      analysis: response,
      file: pending.file,
      url: pending.url,
    });
    setPending(null);
    refresh();
  };

  const togglePlay = () => {
    const audio = player.current;
    if (!audio) return;
    if (audio.paused) void audio.play().catch(() => analysis.setState({ phase: "error", message: "This recording could not be played in the browser." }));
    else audio.pause();
  };

  const seek = (fraction: number) => {
    if (player.current && duration > 0) player.current.currentTime = fraction * duration;
  };

  const shownTime = audioSrc ? currentTime : 0;
  const recordedOn = pending ? analysis.fieldMetadata.timestamp : session?.observation.timestamp ?? latest?.observation.timestamp;
  const filterOptions: { value: SignalFilter; label: string }[] = [
    { value: "all", label: "All Signals" },
    { value: "bio", label: "Biological Regions" },
    { value: "novel", label: view?.novelFilterLabel ?? "Unfamiliar" },
    { value: "noise", label: "Environmental Noise" },
  ];

  return (
    <>
      <PageHeader
        title="Acoustic Intelligence"
        inlineFrom="xl"
        description="Analyse wildlife vocalisations, detect overlapping biological signals and distinguish environmental noise using AI-powered acoustic processing."
        badge={recent.status === "ready" ? <SourceStatus source={session ? { mode: "live", label: "Live Analysis", detail: "Showing the result of your latest upload." } : recent.value.source} onRefresh={refresh} /> : null}
        actions={
          <>
            {sites.length > 0 ? (
              <SelectButton
                label="Recording array"
                icon="folder_open"
                iconClassName="text-primary"
                value={site}
                options={[{ value: ALL_SITES, label: "All Arrays" }, ...sites.map((value) => ({ value, label: value }))]}
                onChange={(value) => { setSession(null); setSite(value); }}
              />
            ) : (
              <Button icon="folder_open" trailingIcon="expand_more" className="px-gutter-md" disabled title={live ? "No named recording sites yet" : undefined}>
                All arrays
              </Button>
            )}
            <span className="text-on-surface-variant">
              {recordedOn ? formatShortDate(recordedOn) : "Date unavailable"}
            </span>
            <Button icon="auto_awesome" onClick={analyse} disabled={analysis.busy}>
              {analysis.busy ? "Analysing…" : "Analyse Recording"}
            </Button>
            <Button variant="primary" icon="upload_file" onClick={() => picker.current?.click()} disabled={analysis.busy}>
              Upload Audio
            </Button>
            <input
              ref={picker}
              type="file"
              accept={ACCEPT.audio}
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(event) => {
                choose(Array.from(event.target.files ?? []));
                event.target.value = "";
              }}
            />
          </>
        }
      />

      {recent.status === "error" && <Card role="alert">{recent.error.message} <Button onClick={refresh}>Retry</Button></Card>}
      <FieldMetadata value={analysis.fieldMetadata} onChange={analysis.setFieldMetadata} />
      <RunNotice state={analysis.state} onDismiss={() => analysis.setState({ phase: "idle" })} />

      <section aria-label="Audio Upload Workspace" className="bg-surface-container border border-outline rounded-md p-gutter-lg grid grid-cols-1 @[56rem]:grid-cols-12 gap-gutter-lg items-center">
        <div className="@[56rem]:col-span-7">
          <UploadDropzone
            variant="hero"
            icon="audio_file"
            accept={ACCEPT.audio}
            onFiles={choose}
            disabled={analysis.busy}
            title="Drop field audio recording here to process"
            hint="Supported formats: WAV, MP3, FLAC, OGG, AIFF"
            browseLabel="Browse Files"
          />
        </div>
        <div className="@[56rem]:col-span-5 bg-surface-container-low border border-outline rounded p-gutter-lg flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-sm min-w-0">
              <Icon name="graphic_eq" className="text-headline-sm text-primary shrink-0" />
              <span className="font-mono text-mono-md text-on-surface truncate" title={fileName}>
                {fileName}
              </span>
            </div>
            <Badge variant={pending ? "outline" : "known"}>{pending ? (analysis.busy ? "Analysing" : "Ready") : view?.statusLabel ?? "Awaiting recording"}</Badge>
          </div>
          <div className="grid grid-cols-3 gap-gutter-md pt-gutter-sm border-t border-outline-variant">
            {stats.map((stat) => (
              <div key={stat.label} className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-on-surface-variant">{stat.label}</span>
                <span className="font-mono text-mono-md text-on-surface tabular-nums">{stat.value}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {pending && <audio controls src={pending.url} aria-label="Preview selected recording" />}
      {view && <><section aria-label="Acoustic Intelligence Insights" className="grid grid-cols-1 @[28rem]:grid-cols-2 @[56rem]:grid-cols-5 gap-gutter-lg items-stretch">
        {view.metrics.map((metric) => (
          <InsightCard key={metric.label} metric={metric} />
        ))}
      </section>

      <section className="bg-surface-container border border-outline rounded-md p-gutter-lg flex flex-col gap-gutter-xl">
        <div className="flex flex-col gap-gutter-md">
          <header className="flex flex-wrap items-center justify-between gap-gutter-md">
            <div className="flex items-center gap-gutter-md">
              <button
                type="button"
                onClick={togglePlay}
                disabled={!audioSrc}
                title={audioSrc ? undefined : "No playable audio"}
                aria-label={playing ? "Pause recording" : "Play recording"}
                className="w-10 h-10 rounded-full bg-primary text-on-primary flex items-center justify-center hover:opacity-90 transition-opacity duration-state-change disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <Icon name={playing ? "pause" : "play_arrow"} className="text-headline-md" />
              </button>
              <div className="flex flex-col gap-gutter-xs">
                <h2 className="font-headline text-headline-md text-on-surface">Audio Waveform &amp; Playback</h2>
                <div className="flex items-center gap-gutter-sm">
                  <span className="font-mono text-mono-sm text-primary tabular-nums">{formatDuration(shownTime)}</span>
                  <span className="font-mono text-mono-sm text-on-surface-variant">/</span>
                  <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">{formatDuration(duration)}</span>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-gutter-md">
              <label className="flex items-center gap-gutter-sm bg-surface-container-low border border-outline rounded px-gutter-md py-1.5">
                <Icon name={volume === 0 ? "volume_off" : "volume_up"} className="text-headline-sm text-on-surface-variant" />
                <span className="sr-only">Volume</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={volume}
                  onChange={(event) => setVolume(Number(event.target.value))}
                  className="w-20 h-1.5 accent-primary cursor-pointer"
                />
              </label>
              <div role="group" aria-label="Playback speed" className="flex items-center gap-gutter-xs bg-surface-container-low border border-outline rounded p-1">
                {SPEEDS.map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={speed === value}
                    onClick={() => setSpeed(value)}
                    className={`px-gutter-sm py-0.5 rounded-sm font-mono text-mono-sm ${speed === value ? "bg-surface-forest text-on-primary-container" : "text-on-surface-variant hover:text-on-surface"}`}
                  >
                    {value}x
                  </button>
                ))}
              </div>
            </div>
          </header>
          {(pending ? summary?.peaks : view.peaks) ? (
            <Waveform
              peaks={(pending ? summary?.peaks : view.peaks) ?? []}
              bands={pending ? [] : view.bands}
              progress={progress}
              onSeek={audioSrc ? seek : undefined}
              label={`Waveform of ${fileName}`}
            />
          ) : (
            <div className="h-[162px] bg-surface-container-low border border-outline rounded flex items-center justify-center font-body text-body-sm text-on-surface-variant">
              {audioSrc ? "Decoding waveform…" : "Waveform unavailable"}
            </div>
          )}
          {audioSrc && (
            <audio
              ref={player}
              src={audioSrc}
              preload="metadata"
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onEnded={() => setPlaying(false)}
              onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
              className="hidden"
            />
          )}
        </div>

        <div className="flex flex-col gap-gutter-md pt-gutter-lg border-t border-outline-variant">
          <header className="flex flex-wrap items-center justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <h2 className="font-headline text-headline-md text-on-surface">Spectrogram Analysis</h2>
              <p className="font-body text-body-sm text-on-surface-variant">{view.spectrogramSubtitle}</p>
            </div>
            <SegmentedControl label="Spectrogram signal filter" options={filterOptions} value={filter} onChange={setFilter} />
          </header>
          <div className="grid grid-cols-1 @[72rem]:grid-cols-12 gap-gutter-md items-stretch">
            <div className="@[72rem]:col-span-11 bg-surface-container-low border border-outline rounded p-gutter-md">
              {view.spectrogram.kind === "live" && (
                <LiveSpectrogram src={view.spectrogram.src} events={view.spectrogram.events} duration={view.duration} filter={filter} />
              )}
            </div>
            <div className="@[72rem]:col-span-1 bg-surface-container-low border border-outline rounded p-gutter-md flex xl:flex-col items-center justify-between gap-gutter-sm">
              <span className="font-mono text-mono-sm text-on-surface-variant">0 dB</span>
              <div className="w-full h-3 xl:w-3 xl:h-48 rounded-full bg-gradient-to-r xl:bg-gradient-to-t from-surface via-primary to-lime-highlight border border-outline" />
              <span className="font-mono text-mono-sm text-on-surface-variant">-65</span>
            </div>
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-gutter-md">
        <header className="flex flex-wrap items-center justify-between gap-gutter-md">
          <div>
            <h2 className="font-headline text-headline-md text-on-surface">Detected Acoustic Signals</h2>
            <p className="font-body text-body-sm text-on-surface-variant">{view.signalsSubtitle}</p>
          </div>
          <span className="font-mono text-mono-sm text-on-surface-variant">{view.signalsSummary}</span>
        </header>
        {view.signals.length === 0 ? (
          <Card>
            <p className="font-body text-body-md text-on-surface-variant">No species, unfamiliar or noise events passed the detection thresholds for this recording.</p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 @[28rem]:grid-cols-2 @[72rem]:grid-cols-4 gap-gutter-lg items-stretch">
            {view.signals.map((signal) => (
              <article
                key={signal.id}
                className={`h-full bg-surface-container border ${signal.tone === "novel" ? "border-lime-highlight/35" : "border-outline"} rounded-md overflow-hidden flex flex-col justify-between`}
              >
                <div className="p-gutter-lg flex flex-col gap-gutter-md">
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <Badge variant={signal.badge.variant}>{signal.badge.label}</Badge>
                    <span className={`font-mono text-mono-md tabular-nums ${toneClass(signal.tone)}`}>{signal.scoreLabel}</span>
                  </div>
                  <div className="bg-surface-container-low border border-outline-variant rounded p-gutter-sm">
                    <Line wave={signal.wave} viewBox="0 0 200 40" className="w-full h-10 block" />
                  </div>
                  <div className="flex flex-col gap-gutter-xs">
                    <h3 className="font-headline text-headline-sm text-on-surface text-balance">{signal.title}</h3>
                    <p className={`font-body text-body-md ${signal.bodyTone ? toneText[signal.bodyTone] : "text-on-surface-variant"}`}>{signal.body}</p>
                    <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">{signal.range}</span>
                  </div>
                </div>
                <footer className="px-gutter-lg py-gutter-md border-t border-outline-variant flex items-center justify-between">
                  <span className={`font-mono text-mono-sm ${signal.footerTone ? toneText[signal.footerTone] : "text-on-surface-variant"}`}>{signal.footer}</span>
                  <button
                    type="button"
                    disabled={!signal.observationId}
                    title={signal.observationId ? undefined : "Available for live analyses"}
                    onClick={() => signal.observationId && drawer.open(signal.observationId)}
                    className="text-label-md font-label text-primary hover:underline disabled:opacity-60 disabled:no-underline disabled:cursor-not-allowed"
                  >
                    View Details
                  </button>
                </footer>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="grid grid-cols-1 @[72rem]:grid-cols-12 gap-gutter-xl items-stretch">
        <Card className="@[72rem]:col-span-7 flex flex-col justify-between gap-gutter-lg">
          <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-headline text-headline-md text-on-surface">Multi-Signal Analysis</h2>
              <p className="font-body text-body-sm text-on-surface-variant">{view.tracksSubtitle}</p>
            </div>
            <span className="font-mono text-mono-sm px-gutter-sm py-0.5 rounded-full bg-primary-container text-on-primary-container">{view.tracksBadge}</span>
          </header>
          <div className="flex-1 flex flex-col gap-gutter-md">
            {view.tracks.length === 0 && <p className="m-auto font-body text-body-sm text-on-surface-variant">No event segments were detected in this recording.</p>}
            {view.tracks.map((track) => (
              <div key={track.id} className="bg-surface-container-low border border-outline rounded p-gutter-md flex flex-col gap-gutter-sm">
                <div className="flex items-center justify-between gap-gutter-sm">
                  <div className="flex items-center gap-gutter-sm">
                    <span className={`w-2.5 h-2.5 rounded-full inline-block ${track.dot}`} aria-hidden="true" />
                    <span className="font-label text-label-md text-on-surface">{track.label}</span>
                  </div>
                  <span className={`font-mono text-mono-sm tabular-nums ${toneText[track.detailTone]}`}>{track.detail}</span>
                </div>
                {track.wave ? (
                  <Line wave={track.wave} viewBox="0 0 480 42" className="w-full h-10 block" />
                ) : (
                  <svg viewBox="0 0 480 42" className="w-full h-10 block" aria-hidden="true">
                    <line x1="8" y1="21" x2="472" y2="21" stroke="#1E2A23" strokeWidth="1" />
                    {track.segments?.map((segment, index) => (
                      <rect key={index} x={8 + segment.start * 464} y="10" width={Math.max(3, (segment.end - segment.start) * 464)} height="22" rx="3" fill={segment.color} fillOpacity="0.35" stroke={segment.color} strokeWidth="1" />
                    ))}
                  </svg>
                )}
              </div>
            ))}
          </div>
        </Card>

        <Card as="aside" className="@[72rem]:col-span-5 flex flex-col justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-md">
            <header className="flex items-start justify-between gap-gutter-sm">
              <div className="flex flex-col gap-gutter-xs">
                <h2 className="font-headline text-headline-md text-on-surface">Why did AI make this prediction?</h2>
                <p className="font-body text-body-sm text-on-surface-variant">{view.explain.subtitle}</p>
              </div>
              <span className={`font-mono text-mono-md tabular-nums shrink-0 ${toneText[view.explain.tone]}`}>{view.explain.scoreLabel}</span>
            </header>
            <dl className="flex flex-col gap-gutter-md">
              {view.explain.items.map((item) => (
                <div key={item.label} className="bg-surface-container-low border border-outline-variant rounded p-gutter-md flex flex-col gap-gutter-xs">
                  <dt className="font-label text-label-sm text-on-surface-variant">{item.label}</dt>
                  <dd className="font-body text-body-sm text-on-surface">{item.value}</dd>
                </div>
              ))}
              <div className="grid grid-cols-1 @[28rem]:grid-cols-2 gap-gutter-md">
                {view.explain.pair.map((item) => (
                  <div key={item.label} className="bg-surface-container-low border border-outline-variant rounded p-gutter-md flex flex-col gap-gutter-xs">
                    <dt className="font-label text-label-sm text-on-surface-variant">{item.label}</dt>
                    <dd className={item.mono ? `font-mono text-mono-sm tabular-nums ${item.tone ? toneText[item.tone] : "text-on-surface"}` : "font-body text-body-sm text-on-surface"}>{item.value}</dd>
                  </div>
                ))}
              </div>
              <div className="bg-surface-container-low border border-warning/35 rounded p-gutter-md flex flex-col gap-gutter-xs">
                <dt className="font-label text-label-sm text-warning">{view.explain.uncertaintyTitle}</dt>
                <dd className="font-body text-body-sm text-on-surface-variant">{view.explain.uncertainty}</dd>
              </div>
            </dl>
          </div>
        </Card>
      </section>
      </>}
    </>
  );
}
