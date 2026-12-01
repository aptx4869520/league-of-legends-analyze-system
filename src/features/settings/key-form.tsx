"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { Check, Copy, Eye, EyeOff, LoaderCircle, Save, Trash2 } from "@/features/common/icons";
import { Tip } from "@/features/common/tip";

type Action = (formData: FormData) => void | Promise<void>;

/** 圖示按鈕：名稱懸停才出現；送出中換成轉圈，看得出按到了。 */
export function SubmitIcon({
  label,
  icon,
  className = "",
  float = false,
}: {
  label: string;
  icon: React.ReactNode;
  className?: string;
  /** 放在會裁切的捲動區（例如表格最右欄）時，名稱改成浮出說明，不在右側展開（使用者名單頁，2026-11-30）。 */
  float?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <Tip label={label} mode={float ? "float" : "expand"} align="right" nowrap>
      <button
        type="submit"
        disabled={pending}
        aria-label={label}
        className={`flex size-9 shrink-0 items-center justify-center rounded-md text-muted hover-glow hover:text-foreground ${className}`}
      >
        {pending ? <LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> : icon}
      </button>
    </Tip>
  );
}

/** 輸入金鑰：預設遮蔽，可暫時顯示以核對剛貼上的內容；已存的金鑰不會傳回頁面，只能看到末 4 碼。 */
export function KeyForm({
  action,
  name,
  label,
  placeholder,
}: {
  action: Action;
  name: string;
  label: string;
  placeholder: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <form action={action} className="flex min-w-0 flex-1 items-center gap-1">
      <input type="hidden" name="name" value={name} />
      <div className="relative min-w-0 flex-1">
        <input
          name="value"
          type={visible ? "text" : "password"}
          aria-label={label}
          autoComplete="off"
          spellCheck={false}
          required
          maxLength={500}
          placeholder={placeholder}
          className="h-9 w-full rounded-md bg-surface-raised/60 pr-9 pl-3 font-mono text-sm text-foreground ring-1 ring-transparent transition-shadow outline-none placeholder:text-muted/50 focus:ring-accent/50"
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "遮蔽輸入內容" : "顯示輸入內容"}
          className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-muted hover:text-foreground"
        >
          {visible ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
        </button>
      </div>
      <SubmitIcon label="Save" icon={<Save size={16} aria-hidden="true" />} />
    </form>
  );
}

/** 移除要按兩次：第一次圖示變紅並改成確認，移開滑鼠就取消。 */
export function RemoveKey({
  action,
  name,
  label,
  float = false,
}: {
  action: Action;
  name: string;
  label: string;
  float?: boolean;
}) {
  const [armed, setArmed] = useState(false);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (armed) return;
        e.preventDefault();
        setArmed(true);
      }}
      onPointerLeave={() => setArmed(false)}
      onBlur={() => setArmed(false)}
    >
      <input type="hidden" name="name" value={name} />
      <SubmitIcon
        float={float}
        label={armed ? `再按一次移除 ${label}` : "Remove"}
        icon={<Trash2 size={16} aria-hidden="true" className={armed ? "text-loss" : ""} />}
      />
    </form>
  );
}

/** 複製連結：圖示按鈕，複製後短暫換成勾勾（邀請連結，2026-12-01）。 */
export function CopyLink({ url, label }: { url: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Tip label={copied ? "已複製" : label} mode="float" align="right" nowrap>
      <button
        type="button"
        aria-label={label}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          } catch {
            window.prompt("複製這個連結", url);
          }
        }}
        className="flex size-9 shrink-0 items-center justify-center rounded-md text-muted hover-glow hover:text-foreground"
      >
        {copied ? (
          <Check size={16} aria-hidden="true" className="text-win" />
        ) : (
          <Copy size={16} aria-hidden="true" />
        )}
      </button>
    </Tip>
  );
}
