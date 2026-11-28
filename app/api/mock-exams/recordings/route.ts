import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, HttpError, requireUser } from "@/lib/server-auth";
import { ownedRecordingPath } from "@/lib/storage-path";

const maxBytes = 4_000_000;
const stageInput = z.coerce.number().pipe(z.union([z.literal(0), z.literal(2), z.literal(3)]));

async function getRun(request: Request) {
  const { admin, userId } = await requireUser(request);
  const params = new URL(request.url).searchParams;
  const id = z.string().uuid().parse(params.get("id"));
  const run = await admin.from("mock_runs").select("id,state,status,purged_at").eq("id", id).eq("owner_id", userId).maybeSingle();
  if (run.error) throw run.error;
  if (!run.data || run.data.status !== "completed" || run.data.purged_at || run.data.state.kind !== "speaking")
    throw new HttpError(404, "口语记录不可访问 / Speaking record unavailable");
  return { id, admin, userId };
}

export async function GET(request: Request) {
  try {
    const { id, admin, userId } = await getRun(request);
    const recordings = await admin.from("mock_recordings").select("stage,storage_path").eq("run_id", id);
    if (recordings.error) throw recordings.error;
    const urls = await Promise.all(recordings.data.map(async ({ stage, storage_path }) => {
      if (!ownedRecordingPath(storage_path, userId)) throw new HttpError(403, "Recording unavailable");
      const { data, error } = await admin.storage.from("study-audio").createSignedUrl(storage_path, 60);
      if (error) throw error;
      return [stage, data.signedUrl];
    }));
    return NextResponse.json({ recordings: Object.fromEntries(urls) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request) {
  try {
    const { id, admin, userId } = await getRun(request);
    const stage = stageInput.parse(new URL(request.url).searchParams.get("stage") ?? undefined);
    const existing = await admin.from("mock_recordings").select("stage").eq("run_id", id).eq("stage", stage).maybeSingle();
    if (existing.error) throw existing.error;
    if (existing.data) return NextResponse.json({ stage });
    const kind = request.headers.get("content-type")?.split(";")[0];
    if (kind !== "audio/webm" && kind !== "audio/mp4") throw new HttpError(400, "仅支持 WebM 或 MP4 音频 / WebM or MP4 audio required");
    const reader = request.body?.getReader();
    if (!reader) throw new HttpError(400, "Missing recording");
    const chunks: Uint8Array[] = [];
    let length = 0;
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      length += chunk.value.length;
      if (length > maxBytes) { await reader.cancel(); throw new HttpError(413, "录音超过 4 MB / Recording exceeds 4 MB"); }
      chunks.push(chunk.value);
    }
    const bytes = Buffer.concat(chunks, length);
    const signature = kind === "audio/webm" ? bytes.subarray(0, 4).toString("hex") === "1a45dfa3" : bytes.subarray(4, 8).toString() === "ftyp";
    if (!signature) throw new HttpError(400, "Recording format is invalid");
    const path = `${userId}/${crypto.randomUUID()}.${kind === "audio/webm" ? "webm" : "m4a"}`;
    const bucket = admin.storage.from("study-audio");
    const upload = await bucket.upload(path, bytes, { contentType: kind });
    if (upload.error) throw upload.error;
    const saved = await admin.from("mock_recordings").insert({ run_id: id, stage, storage_path: path });
    if (saved.error) {
      await bucket.remove([path]);
      if (saved.error.code !== "23505") throw saved.error;
    }
    return NextResponse.json({ stage });
  } catch (error) { return apiError(error); }
}
