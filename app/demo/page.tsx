import type { Metadata } from "next";
import { Workspace } from "@/components/workspace";

export const metadata: Metadata = {
  title: "游客在线体验 · JiawenLex",
  description: "无需账号，使用原创示例体验雅思练习、模考、词汇和计划。",
};

export default function DemoPage() {
  return <Workspace guestDemo />;
}
