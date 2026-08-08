"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { supabase, type Message } from "@/lib/supabase-client";

const NOTE_COLORS = ["note-yellow", "note-green", "note-blue", "note-gold"];

/** 根据 id 生成稳定的随机倾斜角度 */
function getTilt(id: number): number {
  const tilt = ((id * 37) % 7) - 3; // -3 ~ 3
  return tilt;
}

/** 相对时间格式化 */
function relativeTime(dateStr: string): string {
  const now = Date.now();
  const past = new Date(dateStr).getTime();
  const diff = Math.floor((now - past) / 1000); // 秒

  if (diff < 60) return "刚刚";
  if (diff < 3600) return `${Math.floor(diff / 60)} 分钟前`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} 小时前`;
  if (diff < 604800) return `${Math.floor(diff / 86400)} 天前`;
  // 超过一周显示日期
  const d = new Date(dateStr);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

export default function Home() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // 加载留言
  const loadMessages = useCallback(async () => {
    const { data, error } = await supabase
      .from("messages")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      setError("留言加载失败，请稍后刷新重试");
      console.error(error);
    } else {
      setMessages(data || []);
      setError(null);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadMessages();

    // 实时订阅新留言
    const channel = supabase
      .channel("messages-realtime")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages" },
        (payload) => {
          const newMsg = payload.new as Message;
          setMessages((prev) => {
            if (prev.some((m) => m.id === newMsg.id)) return prev;
            return [newMsg, ...prev];
          });
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadMessages]);

  // 提交留言
  const handleSubmit = async () => {
    const trimmed = input.trim();
    if (!trimmed || submitting) return;

    setSubmitting(true);
    const { error } = await supabase
      .from("messages")
      .insert({ content: trimmed });

    if (error) {
      setError("发送失败，请稍后重试");
      console.error(error);
    } else {
      setInput("");
      setError(null);
      inputRef.current?.focus();
    }
    setSubmitting(false);
  };

  // 键盘快捷键 Ctrl/Cmd + Enter 发送
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      handleSubmit();
    }
  };

  const canSubmit = input.trim().length > 0 && !submitting;

  return (
    <main className="flex-1 w-full max-w-2xl mx-auto px-4 py-8 sm:py-12">
      {/* 标题区 */}
      <header className="text-center mb-8">
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-foreground">
          LPT 匿名留言墙
        </h1>
        <p className="mt-2 text-sm sm:text-base text-foreground/60">
          不用真名，随便写——对新学期的期待、想对自己说的话、想对战友说的话
        </p>
      </header>

      {/* 输入区 — 空白便签 */}
      <section className="mb-10">
        <div
          className="note-yellow sticker-shadow-lg rounded-sm p-4 sm:p-5"
          style={{ transform: "rotate(-1deg)" }}
        >
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="写下你想说的话..."
            rows={3}
            maxLength={500}
            className="w-full bg-transparent resize-none outline-none text-foreground placeholder:text-foreground/40 text-base leading-relaxed"
          />
          <div className="flex items-center justify-between mt-3">
            <span className="text-xs text-foreground/40">
              {input.length}/500
            </span>
            <button
              onClick={handleSubmit}
              disabled={!canSubmit}
              className={`
                btn-press px-5 py-2 rounded-full text-sm font-semibold transition-all
                ${
                  canSubmit
                    ? "bg-foreground text-background sticker-shadow hover:opacity-90 cursor-pointer"
                    : "bg-foreground/15 text-foreground/40 cursor-not-allowed"
                }
              `}
            >
              {submitting ? "贴中..." : "贴上墙"}
            </button>
          </div>
        </div>
        {error && (
          <p className="mt-2 text-center text-sm text-red-500">{error}</p>
        )}
      </section>

      {/* 留言墙 */}
      {loading ? (
        <div className="text-center text-foreground/40 py-12">加载中...</div>
      ) : messages.length === 0 ? (
        <div className="text-center text-foreground/40 py-12">
          墙上还空空的，来贴第一条吧
        </div>
      ) : (
        <div className="space-y-4">
          {messages.map((msg, index) => {
            const tilt = getTilt(msg.id);
            const colorClass = NOTE_COLORS[msg.id % NOTE_COLORS.length];
            return (
              <div
                key={msg.id}
                className={`
                  ${colorClass} sticker-shadow rounded-sm p-4 sm:p-5
                  animate-stick transition-transform hover:scale-[1.02]
                `}
                style={
                  {
                    "--tilt": `${tilt}deg`,
                    transform: `rotate(${tilt}deg)`,
                    zIndex: messages.length - index,
                  } as React.CSSProperties
                }
              >
                <p className="text-foreground whitespace-pre-wrap break-words text-base leading-relaxed">
                  {msg.content}
                </p>
                <p className="mt-3 text-xs text-foreground/45">
                  {relativeTime(msg.created_at)}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {/* 底部留白 */}
      <div className="h-8" />
    </main>
  );
}
