import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

// The portal synthesizes greetings locally. Only public model files are downloaded at build time.
const dir = join(process.cwd(), ".teacher-voice");
const release = "https://github.com/rhasspy/piper/releases/download/2023.11.14-2";
const model = "https://huggingface.co/rhasspy/piper-voices/resolve/a2a2ad2739cb8a08e4fca97d6d08cd635d8333b7/en/en_US/ljspeech/medium/en_US-ljspeech-medium.onnx";
const windows = process.platform === "win32";
const archive = windows ? "piper_windows_amd64.zip" : "piper_linux_x86_64.tar.gz";
if (process.arch !== "x64" || !["win32","linux"].includes(process.platform)) throw new Error("Prepare the teacher voice on Linux or Windows x64.");
await mkdir(dir, { recursive: true });

async function download(url, name, hash) {
  const path = join(dir, name);
  const matches = data => createHash("sha256").update(data).digest("hex") === hash;
  const cached = await readFile(path).catch(() => null);
  if (cached && matches(cached)) return;
  const response = await fetch(url);
  if (!response.ok) throw new Error("Voice asset unavailable: " + name + " (" + response.status + ")");
  const data = Buffer.from(await response.arrayBuffer());
  if (!matches(data)) throw new Error("Voice asset checksum mismatch: " + name);
  await writeFile(path, data);
}
await Promise.all([
  download(release + "/" + archive, archive, windows ? "f3c58906402b24f3a96d92145f58acba6d86c9b5db896d207f78dc80811efcea" : "a50cb45f355b7af1f6d758c1b360717877ba0a398cc8cbe6d2a7a3a26e225992"),
  download(model, "teacher.onnx", "6f52a751e2349abe7a76735eb09dc1875298c77ea2342ffd2fef79ff81b87f22"),
  download(model + ".json", "teacher.onnx.json", "141d612cc0a95ed7efc1ca936b845c2364967f2e9217c5dbfcf69fc4d6c65860"),
]);
const files = windows ? [] : ["piper/piper", "piper/libpiper_phonemize.so", "piper/libpiper_phonemize.so.1", "piper/libpiper_phonemize.so.1.2.0", "piper/libespeak-ng.so", "piper/libespeak-ng.so.1", "piper/libespeak-ng.so.1.52.0.1", "piper/libonnxruntime.so", "piper/libonnxruntime.so.1.14.1", "piper/espeak-ng-data"];
execFileSync("tar", ["-xf", join(dir, archive), "-C", dir, ...files]);
const voiceDir = join(dir, "piper");
const smoke = execFileSync(join(voiceDir, windows ? "piper.exe" : "piper"), ["--model", join(dir, "teacher.onnx"), "--output_raw", "--espeak_data", join(voiceDir, "espeak-ng-data")], {
  input: "Welcome!\n", timeout: 30000, maxBuffer: 2000000, env: { ...process.env, LD_LIBRARY_PATH: voiceDir },
});
if (smoke.length < 2000) throw new Error("Teacher voice did not produce audio.");
