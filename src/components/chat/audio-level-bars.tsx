import { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';

// How tall each bar gets relative to the others, so they look balanced while following one loudness
const SHAPE = [0.6, 1, 0.8, 0.5];

/** Bars that follow microphone input, updated outside React on every frame for smooth motion. */
export function AudioLevelBars({ analyser, className }: { analyser: AnalyserNode; className?: string }) {
  const barsRef = useRef<(HTMLSpanElement | null)[]>([]);

  useEffect(() => {
    const samples = new Float32Array(analyser.fftSize);
    let level = 0;
    let frame = 0;
    const draw = (time: number) => {
      analyser.getFloatTimeDomainData(samples);
      const rms = Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length);
      level += (Math.min(1, Math.sqrt(Math.max(0, rms - 0.01) / 0.05)) - level) * 0.4;
      SHAPE.forEach((shape, index) => {
        const voice = level * shape * (0.8 + 0.2 * Math.sin(time / 90 + index * 2));
        const idle = 0.15 + 0.15 * Math.sin(time / 250 - index * 0.9);
        barsRef.current[index]?.style.setProperty('transform', `scaleY(${0.25 + Math.max(voice, idle) * 0.75})`);
      });
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [analyser]);

  return (
    <span className={cn('flex h-3.5 items-center gap-0.5', className)}>
      {SHAPE.map((shape, index) => (
        <span
          key={shape}
          ref={(element) => {
            barsRef.current[index] = element;
          }}
          className="h-full w-0.5 rounded-full bg-current"
          style={{ transform: 'scaleY(0.25)' }}
        />
      ))}
    </span>
  );
}
