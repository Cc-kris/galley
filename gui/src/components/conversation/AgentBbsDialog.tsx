import * as Dialog from "@radix-ui/react-dialog";
import { ChatCircleText, Check, PaperPlaneRight } from "@phosphor-icons/react";
import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useMemo, useState } from "react";

import { Button, DialogActionRow } from "@/components/ui/button";
import { DialogCloseButton } from "@/components/ui/dialog-close-button";
import { DialogField } from "@/components/ui/dialog-field";
import { partitionPosts, unreadCount, type AgentBbsPost } from "@/lib/agent-bbs";
import { useCopy } from "@/lib/i18n";

export function AgentBbsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const text = useCopy().slash;
  const [posts, setPosts] = useState<AgentBbsPost[]>([]);
  const [sessionId, setSessionId] = useState("default");
  const [topic, setTopic] = useState("general");
  const [author, setAuthor] = useState("agent");
  const [content, setContent] = useState("");
  const partition = useMemo(() => partitionPosts(posts, sessionId.trim(), topic.trim()), [posts, sessionId, topic]);
  const unread = unreadCount(partition, author.trim());

  const refresh = useCallback(() => {
    void invoke<AgentBbsPost[]>("list_agent_bbs_posts").then(setPosts).catch(() => setPosts([]));
  }, []);

  useEffect(() => {
    if (open) refresh();
  }, [open, refresh]);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-overlay" />
        <Dialog.Content className="galley-pop-in fixed left-1/2 top-1/2 z-50 flex max-h-[80vh] w-[680px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-lg border border-line bg-elevated shadow-[var(--shadow-elevated)]">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <div>
              <Dialog.Title className="flex items-center gap-2 text-ui-title font-semibold text-ink"><ChatCircleText size={18} />{text.agentBbsTitle}</Dialog.Title>
              <Dialog.Description className="mt-1 text-ui-meta text-ink-muted">{text.agentBbsDescription}</Dialog.Description>
            </div>
            <DialogCloseButton />
          </div>
          <div className="grid grid-cols-3 gap-3 border-b border-line px-5 py-4">
            <DialogField label={text.agentBbsSession}><input aria-label={text.agentBbsSession} value={sessionId} onChange={(event) => setSessionId(event.target.value)} className="w-full rounded-md border border-line bg-surface px-2.5 py-2 text-ui-secondary text-ink outline-none focus:border-accent" /></DialogField>
            <DialogField label={text.agentBbsTopic}><input aria-label={text.agentBbsTopic} value={topic} onChange={(event) => setTopic(event.target.value)} className="w-full rounded-md border border-line bg-surface px-2.5 py-2 text-ui-secondary text-ink outline-none focus:border-accent" /></DialogField>
            <DialogField label={text.agentBbsAuthor}><input aria-label={text.agentBbsAuthor} value={author} onChange={(event) => setAuthor(event.target.value)} className="w-full rounded-md border border-line bg-surface px-2.5 py-2 text-ui-secondary text-ink outline-none focus:border-accent" /></DialogField>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-5">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-ui-meta text-ink-muted" role="status">{text.agentBbsUnread(unread)}</span>
              <Button variant="ghost" size="sm" disabled={!author.trim()} onClick={() => { void invoke("mark_agent_bbs_read", { sessionId: sessionId.trim(), topic: topic.trim(), reader: author.trim(), postIds: partition.map((post) => post.id) }).then(refresh); }}><Check size={14} />{text.agentBbsMarkRead}</Button>
            </div>
            <div className="space-y-3" aria-label={text.agentBbsMessages}>
              {partition.length === 0 ? <p className="rounded-md border border-dashed border-line px-4 py-8 text-center text-ui-secondary text-ink-muted">{text.agentBbsEmpty}</p> : partition.map((post) => (
                <article key={post.id} className="rounded-md border border-line bg-surface p-3">
                  <div className="mb-1.5 flex items-center justify-between text-ui-micro text-ink-muted"><span className="font-semibold text-accent">{post.author}</span><time>{new Date(post.createdAt).toLocaleString()}</time></div>
                  <p className="whitespace-pre-wrap text-ui-secondary leading-relaxed text-ink">{post.content}</p>
                </article>
              ))}
            </div>
          </div>
          <div className="border-t border-line p-5">
            <DialogField label={text.agentBbsContent}><textarea aria-label={text.agentBbsContent} value={content} onChange={(event) => setContent(event.target.value)} rows={3} className="w-full resize-none rounded-md border border-line bg-surface px-3 py-2 text-ui-secondary text-ink outline-none focus:border-accent" /></DialogField>
            <DialogActionRow className="mt-3">
              <Button variant="primary" size="sm" disabled={!content.trim() || !author.trim() || !sessionId.trim() || !topic.trim()} onClick={() => { void invoke("post_agent_bbs_message", { sessionId: sessionId.trim(), topic: topic.trim(), author: author.trim(), content }).then(() => { setContent(""); refresh(); }); }}><PaperPlaneRight size={14} />{text.agentBbsPost}</Button>
            </DialogActionRow>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
