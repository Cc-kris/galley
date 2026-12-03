import { CostBoard } from "@/components/conversation/workspace/CostBoard";

/**
 * Settings → 用量 (TASK-005).
 *
 * The board itself already owns its header (title + export + range switch),
 * so this wrapper adds no second heading — it exists so the settings shell
 * can mount the board as a tab, which is the entry point TASK-005 requires
 * ("与「模型」「运行环境」同级") and the target of the right rail's
 * 「查看汇总」 link.
 */
export function SettingsUsage() {
  return <CostBoard />;
}
