import type { ReactNode } from "react";
import { PATH_LOW_SAMPLE } from "@/lib/stats/build-paths";
import { pct, wilson } from "@/lib/stats/rates";
import { NoteTip, Tip } from "@/features/common/tip";
import { RoleIcon, roleName } from "@/features/common/viz";
import { confidentTone } from "./build-path-label";

/** 數字本身不放標題，懸停時先寫它是什麼，再用一句話說明（使用者 2026-12-11）。 */
function Explain({
  title,
  detail,
  align,
  children,
}: {
  title: string;
  detail: string;
  align?: "left" | "right";
  children: ReactNode;
}) {
  return (
    <Tip
      mode="float"
      focusable
      align={align}
      label={`${title}：${detail}`}
      card={
        <span className="block py-0.5 tabular-nums">
          <span className="block font-semibold text-foreground">{title}</span>
          <span className="mt-0.5 block text-muted">{detail}</span>
        </span>
      }
    >
      {children}
    </Tip>
  );
}

/**
 * 勝率可能範圍：整條就是最低到最高，50% 以下的部分紅、以上的綠。
 * 方角細光束；交界是一條中間稍粗、往兩端收細的白線，不寫 50%，意思放懸停（使用者 2026-12-11 選 E）。
 */
function RateRange({ low, high }: { low: number; high: number }) {
  const even = Math.max(0, Math.min(1, (0.5 - low) / (high - low))) * 100;
  const glow = even > 50 ? "var(--loss)" : "var(--win)";
  return (
    <span className="inline-flex items-center gap-2 text-xs">
      <span>{pct(low, 0)}</span>
      <span className="relative block h-1 w-24">
        <span
          className="absolute inset-0 flex"
          style={{ boxShadow: `0 0 8px color-mix(in oklab, ${glow} 45%, transparent)` }}
        >
          <span
            style={{
              width: `${even}%`,
              background:
                "linear-gradient(270deg, color-mix(in oklab, var(--loss) 60%, transparent), var(--loss))",
            }}
          />
          <span
            className="flex-1"
            style={{
              background:
                "linear-gradient(90deg, color-mix(in oklab, var(--win) 60%, transparent), var(--win))",
            }}
          />
        </span>
        {even > 0 && even < 100 && (
          <span
            className="absolute -inset-y-1.5 w-[2px] -translate-x-1/2 bg-foreground"
            style={{ left: `${even}%`, clipPath: "polygon(50% 0, 100% 50%, 50% 100%, 0 50%)" }}
          />
        )}
      </span>
      <span>{pct(high, 0)}</span>
    </span>
  );
}

/** 流派摘要：路線占比、勝率、可能範圍、場數。 */
export function BuildPathSummary({
  games,
  wins,
  roles,
}: {
  games: number;
  wins: number;
  roles: Array<[string, number]>;
}) {
  const ci = wilson(wins, games)!;
  const verdict =
    ci.low > 0.5
      ? "整條綠色：最低也高於 50%，確實贏多輸少。"
      : ci.high < 0.5
        ? "整條紅色：最高也低於 50%，確實輸多贏少。"
        : "紅色低於 50%、綠色高於 50%；兩種都有，代表還看不出贏多或輸多。";
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 pb-2 text-sm tabular-nums">
      <span className="inline-flex items-center gap-3">
        {roles.slice(0, 2).map(([role, share]) => (
          <Explain
            key={role}
            title="Role 路線占比"
            detail={`${pct(share)} 的場次走 ${roleName(role, "en")}`}
          >
            <span className="inline-flex items-center gap-1">
              <RoleIcon role={role} size={14} />
              {pct(share, 0)}
            </span>
          </Explain>
        ))}
      </span>
      <Explain
        title="Win Rate 勝率"
        detail={`${wins.toLocaleString()} 勝 ${(games - wins).toLocaleString()} 敗`}
      >
        <span className={`text-lg leading-none font-bold ${confidentTone(wins, games)}`}>
          {pct(wins / games)}
        </span>
      </Explain>
      <Explain
        align="right"
        title={`勝率的可能範圍　${pct(ci.low)}～${pct(ci.high)}`}
        detail={verdict}
      >
        <RateRange low={ci.low} high={ci.high} />
      </Explain>
      <span className="inline-flex items-center gap-1.5 text-muted">
        <Explain align="right" title="Games 場數" detail="用這個流派打的對局數">
          <span>{games.toLocaleString()} Games</span>
        </Explain>
        {games < PATH_LOW_SAMPLE && (
          <NoteTip align="right" label={`只有 ${games} 場，勝率僅供參考`} />
        )}
      </span>
    </div>
  );
}
