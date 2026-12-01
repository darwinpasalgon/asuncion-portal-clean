declare module "mespeak" {
  const engine: {
    loadConfig(data: object): void;
    loadVoice(data: object): void;
    speak(text: string, options: { rawdata: "buffer"; variant: string; pitch: number; speed: number }): Uint8Array;
  };
  export default engine;
}
