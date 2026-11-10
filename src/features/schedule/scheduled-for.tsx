import { formatTime } from "@/lib/format";

/**
 * 即將開打的「Scheduled for HH:MM」（使用者 2026-11-10，ADR-324／325；2026-11-11 拿掉外框，ADR-384）：
 * 系列賽看板與 LIVE 看板中間、VS 上方共用；時間為台北時間，與全站一致。
 */
export function ScheduledFor({ at, className = "" }: { at: string; className?: string }) {
  return (
    <p
      className={`mx-auto w-fit font-mono text-[11px] font-normal tracking-[0.14em] whitespace-nowrap text-muted uppercase tabular-nums ${className}`}
    >
      Scheduled for {formatTime(at)}
    </p>
  );
}
