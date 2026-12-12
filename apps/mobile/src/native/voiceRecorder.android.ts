import { AudioModule } from "expo-audio";
import { createLiveVoiceRecorder } from "./voiceTranscription.android";

export function createVoiceRecorder(
  options: ConstructorParameters<typeof AudioModule.AudioRecorder>[0],
) {
  return createLiveVoiceRecorder() ?? new AudioModule.AudioRecorder(options);
}

/**
 * Raw PCM capture starts the microphone before recording is shown, so an environment hears the
 * first word; the compressed recorder starts late and drops it.
 */
export function createEnvironmentVoiceRecorder(
  options: ConstructorParameters<typeof AudioModule.AudioRecorder>[0],
) {
  return createLiveVoiceRecorder(true) ?? new AudioModule.AudioRecorder(options);
}
