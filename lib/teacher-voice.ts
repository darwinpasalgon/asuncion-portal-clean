import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

export async function renderTeacherWelcome(text: string) {
  const root = join(process.cwd(), ".teacher-voice");
  const dir = join(root, "piper");
  const program = join(dir, process.platform === "win32" ? "piper.exe" : "piper");
  const task = run(program, ["--model", join(root, "teacher.onnx"), "--output_raw",
    "--espeak_data", join(dir, "espeak-ng-data"), "--length_scale", "0.96"], {
    encoding: "buffer", timeout: 25000, maxBuffer: 4000000, windowsHide: true,
    env: { ...process.env, LD_LIBRARY_PATH: dir },
  });
  task.child.stdin?.on("error", () => { /* The child exit is reported by task. */ });
  task.child.stdin?.end(text.replace(/[\r\n]+/g, " ") + "\n");
  const { stdout } = await task;
  if (stdout.length < 2) throw new Error("Empty welcome audio.");
  // Piper produces signed 16-bit mono PCM at 22,050 Hz. A slightly higher
  // playback sample rate gives this greeting a brighter delivery.
  const sampleRate = 22932;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + stdout.length, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(stdout.length, 40);
  return new Uint8Array(Buffer.concat([header, stdout]));
}
