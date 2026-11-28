import { apiFetch } from "@/lib/supabase";
import type { Feedback, Language } from "@/lib/types";
import type { ViewActions } from "./views";
import { t } from "./workspace";

export async function configuredTextFeedback(client: ViewActions["client"], lang: Language) {
  const config = await apiFetch(client, "/api/ai/config") as {
    text: boolean; provider: "deepseek" | "qwen"; workspaceId: string; textUpdatedAt: string;
  };
  if (!config.text) throw new Error(t(lang, "请先在设置中保存文本服务密钥。", "Save a text provider key in settings first."));
  return { provider: config.provider, workspaceId: config.workspaceId, updatedAt: config.textUpdatedAt };
}

export async function requestTextFeedback(
  actions: Pick<ViewActions, "client" | "notify">,
  lang: Language,
  skill: "writing" | "speaking",
  prompt: string,
  answer: string,
  expectedConfig: Awaited<ReturnType<typeof configuredTextFeedback>>,
): Promise<Feedback | null> {
  const provider = expectedConfig.provider === "qwen" ? t(lang, "阿里云百炼 Qwen", "Alibaba Cloud Model Studio Qwen") : "DeepSeek";
  if (!window.confirm(t(lang, "题目和你的作答将发送给 " + provider + "，可能产生费用。继续？", "The prompt and your answer will be sent to " + provider + " and may incur a charge. Continue?"))) return null;
  async function send(overrideBudget: boolean) {
    const response = await apiFetch(actions.client, "/api/ai/feedback", {
      method: "POST", body: JSON.stringify({ skill, prompt, answer, overrideBudget, expectedConfig }),
    }) as { feedback: Feedback; budgetNearlyUsed?: boolean };
    if (response.budgetNearlyUsed) actions.notify(t(lang, "本月 AI 费用估算已接近预算", "This month's AI estimate is near your budget"));
    return response.feedback;
  }
  try { return await send(false); }
  catch (error) {
    if (!(error instanceof Error) || error.message !== "budget_confirmation_required") throw error;
    if (!window.confirm(t(lang, "本月 AI 用量已达到预算。仍要进行这一次调用？", "Your monthly AI estimate reached the budget. Continue with this call?"))) return null;
    return send(true);
  }
}
