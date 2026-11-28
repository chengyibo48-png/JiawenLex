import { practiceMaterials } from "@/lib/practice-sessions";
import type { StudyTask, WorkspaceData } from "@/lib/types";
import type { ViewActions } from "./views";
import { t } from "./workspace";
import { learningResumes } from "@/lib/learning-resume";

export function taskSavedAttempt(task: StudyTask, data: WorkspaceData) {
  return data.attempts.find(row => row.id === task.latest_attempt_id && row.owner_id === data.profile.id && !row.purged_at);
}

export function startStudyTask(task: StudyTask, data: WorkspaceData, actions: ViewActions) {
  const lang = data.profile.language;
  const saved = taskSavedAttempt(task, data);
  const resume = learningResumes(data, actions.sessions.sessions).find(entry => entry.task?.id === task.id);
  if (resume) actions.openPractice(resume.material.id, resume.material.skill, task.id);
  else if (saved) actions.openReview(saved.id);
  else if (task.review_attempt_id && data.attempts.some(row => row.id === task.review_attempt_id && row.owner_id === data.profile.id && !row.purged_at))
    actions.openReview(task.review_attempt_id, task.question_id ?? undefined);
  else if (task.question_id || task.review_attempt_id)
    return t(lang, "原练习已删除、清理或不可访问。", "The original attempt is unavailable.");
  else if (task.skill === "vocabulary") (actions.openVocabularyReview ?? (() => actions.setView("vocabulary")))();
  else if (task.material_id && !practiceMaterials(data).some(row => row.id === task.material_id)) {
    actions.notify(t(lang, "原资料不可访问。为此任务选择同科目的新题组。", "The original material is unavailable. Choose a replacement in the same subject."));
    actions.openPractice(null, task.skill, task.id);
  } else actions.openPractice(task.material_id, task.skill, task.id);
  return "";
}

export function taskActionLabel(task: StudyTask, data: WorkspaceData, resumes: ReturnType<typeof learningResumes>) {
  const lang = data.profile.language;
  if (resumes.some(entry => entry.task?.id === task.id)) return t(lang, "继续作答", "Resume practice");
  return taskSavedAttempt(task, data) ? t(lang, "查看结果", "View results") : t(lang, "开始", "Start");
}
